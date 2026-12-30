import { api, getCachedPushEndpoint, setCachedPushEndpoint } from '../api';
import type { PushDeviceInfo } from '../types';

const DEVICE_ID_STORAGE_KEY = 'dorulet_device_id';

export function getOrCreateDeviceId(): string {
  try {
    let existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!existing) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().slice(0, 12)
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      existing = rand;
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return 'web';
  }
}

export interface PushCapability {
  supported: boolean;
  needsIosHomeScreen: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  endpoint: string | null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches
  );
}

export async function registerDoruletServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    // Wait briefly for the Service Worker to become ready so pushManager.getSubscription()
    // never returns null during a fresh PWA deploy / SW update!
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration | null>((resolve) =>
        window.setTimeout(() => resolve(reg), 2500)
      ),
    ]);
    return ready || reg;
  } catch {
    return null;
  }
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function subscriptionMatchesVapidKey(
  sub: PushSubscription,
  expectedPublicKeyB64: string
): boolean {
  try {
    const existingBuf = sub.options?.applicationServerKey;
    if (!existingBuf) return false;
    const existingBytes = new Uint8Array(existingBuf);
    const expectedBytes = urlBase64ToUint8Array(expectedPublicKeyB64);
    return uint8ArraysEqual(existingBytes, expectedBytes);
  } catch {
    return false;
  }
}

async function ensureFreshSubscriptionWithServerKey(
  reg: ServiceWorkerRegistration,
  publicKey: string
): Promise<{ sub: PushSubscription; prevEndpoint: string }> {
  const prevCached = getCachedPushEndpoint();
  let sub = await reg.pushManager.getSubscription();
  let prevEndpoint = prevCached;

  // If browser still holds a subscription signed with an old/different VAPID key,
  // rotate it cleanly so FCM / Apple APNs never reject pushes with 401/403!
  if (sub && !subscriptionMatchesVapidKey(sub, publicKey)) {
    prevEndpoint = sub.endpoint || prevCached;
    try {
      await sub.unsubscribe();
    } catch {
      // ignore unsubscribe error
    }
    sub = null;
  }

  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  return { sub, prevEndpoint };
}

/**
 * Silently ensures that whenever a logged-in user already granted notification permission
 * on this device (iOS Home Screen PWA or Android Chrome), their PushSubscription uses the
 * current server VAPID key and is linked to their user_id in Azure SQL (survives logout/re-login
 * and legacy VAPID key migrations!).
 */
export async function syncPushSubscriptionIfGranted(): Promise<void> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window) ||
    Notification.permission !== 'granted'
  ) {
    return;
  }
  try {
    const reg = await registerDoruletServiceWorker();
    if (!reg) return;
    const { public_key } = await api.getPushPublicKey();
    if (!public_key) return;
    const existing = await reg.pushManager.getSubscription();
    // Only auto-resubscribe if the user previously had an active subscription or cached endpoint
    if (!existing && !getCachedPushEndpoint()) return;

    const { sub, prevEndpoint } = await ensureFreshSubscriptionWithServerKey(reg, public_key);
    const json = sub.toJSON();
    if (!sub.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;

    await api.subscribePush({
      endpoint: sub.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      user_agent: navigator.userAgent.slice(0, 190),
      previous_endpoint:
        prevEndpoint && prevEndpoint !== sub.endpoint ? prevEndpoint : undefined,
      device_id: getOrCreateDeviceId(),
    });
    setCachedPushEndpoint(sub.endpoint);
  } catch {
    // Non-fatal background sync
  }
}

export async function getPushCapability(): Promise<PushCapability> {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      needsIosHomeScreen: false,
      permission: 'unsupported',
      subscribed: false,
      endpoint: null,
    };
  }

  const iosWithoutPwa = isIosDevice() && !isStandalonePwa();
  const hasApis =
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  if (!hasApis) {
    return {
      supported: false,
      needsIosHomeScreen: iosWithoutPwa,
      permission: 'unsupported',
      subscribed: false,
      endpoint: null,
    };
  }

  try {
    const reg = await registerDoruletServiceWorker();
    let sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub?.endpoint) {
      const prevEndpoint = getCachedPushEndpoint();
      // Always verify server VAPID key match & ensure DB has this device linked to current user_id
      try {
        const { public_key } = await api.getPushPublicKey();
        if (public_key && reg) {
          const fresh = await ensureFreshSubscriptionWithServerKey(reg, public_key);
          sub = fresh.sub;
          const json = sub.toJSON();
          if (sub.endpoint && json.keys?.p256dh && json.keys?.auth) {
            await api.subscribePush({
              endpoint: sub.endpoint,
              p256dh: json.keys.p256dh,
              auth: json.keys.auth,
              user_agent: navigator.userAgent.slice(0, 190),
              previous_endpoint:
                fresh.prevEndpoint && fresh.prevEndpoint !== sub.endpoint
                  ? fresh.prevEndpoint
                  : prevEndpoint && prevEndpoint !== sub.endpoint
                  ? prevEndpoint
                  : undefined,
              device_id: getOrCreateDeviceId(),
            });
          }
        }
      } catch {
        // ignore network hiccup while reading capability
      }
      if (sub?.endpoint) {
        setCachedPushEndpoint(sub.endpoint);
      }
    } else if (getCachedPushEndpoint() && Notification.permission !== 'granted') {
      setCachedPushEndpoint('');
    }
    return {
      supported: true,
      needsIosHomeScreen: iosWithoutPwa,
      permission: Notification.permission,
      subscribed: Boolean(sub),
      endpoint: sub?.endpoint ?? null,
    };
  } catch {
    return {
      supported: false,
      needsIosHomeScreen: iosWithoutPwa,
      permission: 'Notification' in window ? Notification.permission : 'unsupported',
      subscribed: false,
      endpoint: null,
    };
  }
}

export async function enablePushNotifications(): Promise<{
  subscribed: boolean;
  subscribedCount: number;
  devices: PushDeviceInfo[];
}> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error(
      isIosDevice() && !isStandalonePwa()
        ? 'En iPhone, primero agrega Dorulet a tu pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ese ícono.'
        : 'Este navegador no soporta notificaciones push.'
    );
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Permiso de notificaciones bloqueado. Actívalo en los ajustes del navegador.');
  }

  const reg = await registerDoruletServiceWorker();
  if (!reg) {
    throw new Error('No se pudo inicializar el servicio de notificaciones.');
  }

  const { public_key } = await api.getPushPublicKey();
  if (!public_key) {
    throw new Error('El servidor aún no tiene lista la llave de notificaciones.');
  }

  const { sub, prevEndpoint } = await ensureFreshSubscriptionWithServerKey(reg, public_key);

  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh || '';
  const auth = json.keys?.auth || '';
  if (!sub.endpoint || !p256dh || !auth) {
    throw new Error('Suscripción incompleta del navegador.');
  }

  const res = await api.subscribePush({
    endpoint: sub.endpoint,
    p256dh,
    auth,
    user_agent: navigator.userAgent.slice(0, 190),
    previous_endpoint: prevEndpoint && prevEndpoint !== sub.endpoint ? prevEndpoint : undefined,
    device_id: getOrCreateDeviceId(),
  });
  setCachedPushEndpoint(sub.endpoint);
  return {
    subscribed: true,
    subscribedCount: res.subscribed_count,
    devices: res.devices || [],
  };
}

export async function disablePushNotifications(): Promise<{
  subscribed: boolean;
  subscribedCount: number;
  devices: PushDeviceInfo[];
}> {
  let endpoint = getCachedPushEndpoint();
  try {
    const reg = await registerDoruletServiceWorker();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      endpoint = sub.endpoint;
      await sub.unsubscribe();
    }
  } catch {
    // ignore local unsubscribe failure
  }

  setCachedPushEndpoint('');
  if (endpoint) {
    const res = await api.unsubscribePush(endpoint);
    return {
      subscribed: false,
      subscribedCount: res.subscribed_count,
      devices: res.devices || [],
    };
  }
  return { subscribed: false, subscribedCount: 0, devices: [] };
}
