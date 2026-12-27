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
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub?.endpoint) {
      const prevEndpoint = getCachedPushEndpoint();
      setCachedPushEndpoint(sub.endpoint);
      // Silently re-sync if endpoint rotated or device_id wasn't tagged yet
      if (prevEndpoint && prevEndpoint !== sub.endpoint) {
        const json = sub.toJSON();
        if (json.keys?.p256dh && json.keys?.auth) {
          api
            .subscribePush({
              endpoint: sub.endpoint,
              p256dh: json.keys.p256dh,
              auth: json.keys.auth,
              user_agent: navigator.userAgent.slice(0, 190),
              previous_endpoint: prevEndpoint,
              device_id: getOrCreateDeviceId(),
            })
            .catch(() => {});
        }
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

  const prevEndpoint = getCachedPushEndpoint();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(public_key),
    });
  }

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
