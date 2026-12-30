/* Dorulet Service Worker — Rich Web Push, Distinct Vibration Signatures, Action Buttons & Real Deep-Linking */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    type: 'recuerdo',
    title: 'Nuevo recuerdo en Dorulet',
    body: 'Se guardó un nuevo momento en tu Álbum.',
    image: null,
    icon: '/icon-512.png',
    badge: '/badge-96.png',
    tag: 'dorulet-memory',
    deepLink: '/',
    mapDeepLink: '/?tab=analytics&fromPush=1',
    hasLocation: false,
    experienceId: null,
    score: null,
  };

  if (event.data) {
    try {
      payload = Object.assign(payload, event.data.json());
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const kind = payload.type || 'recuerdo';
  const isSpecial = kind === 'doru' || kind === 'achievement' || kind === 'wrapped';

  // Tactile vibration signature (Android): recognizable in pocket without looking
  // Doru / Achievement / Wrapped: heartbeat-star pattern [80, 50, 140, 50, 200]
  // Everyday Recuerdo: crisp single pulse [100]
  const options = {
    body: payload.body,
    icon: payload.icon || '/icon-512.png',
    badge: '/badge-96.png',
    tag: payload.tag || 'dorulet-memory',
    renotify: true,
    vibrate: isSpecial ? [80, 50, 140, 50, 200] : [100],
    data: {
      url: payload.deepLink || '/',
      mapUrl: payload.mapDeepLink || '/?tab=analytics&fromPush=1',
      experienceId: payload.experienceId || null,
      type: kind,
    },
  };

  if (payload.image) {
    options.image = payload.image;
  }

  // Quick action buttons (Android Chrome / Desktop; gracefully ignored on iOS Safari)
  if (payload.experienceId) {
    const actions = [{ action: 'open-card', title: 'Ver carta' }];
    if (payload.hasLocation) {
      actions.push({ action: 'open-map', title: 'Abrir en Mapa' });
    }
    options.actions = actions;
  } else if (kind === 'wrapped') {
    options.actions = [{ action: 'open-wrapped', title: 'Ver Modo Story' }];
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        const visibleClients = clientList.filter(
          (c) => c.visibilityState === 'visible' && c.url.startsWith(self.location.origin)
        );

        // Notify any open Dorulet tab to refresh data & play in-app chime/banner
        if (visibleClients.length > 0 && payload.tag !== 'dorulet-test') {
          visibleClients.forEach((client) => {
            try {
              client.postMessage({
                type: 'DORULET_PUSH_IN_APP',
                payload,
              });
            } catch {
              // ignore postMessage error
            }
          });
        }

        // CRITICAL for iOS Safari 16.4+ & Android PWA reliability:
        // ALWAYS call showNotification() on every push event so Apple WebKit never revokes
        // the PushSubscription under userVisibleOnly:true and locked-screen alerts never get dropped.
        return self.registration.showNotification(payload.title, options);
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action || '';

  let targetPath = data.url || '/';
  if (action === 'open-map') {
    targetPath = data.mapUrl || '/?tab=analytics&fromPush=1';
  }
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            client.postMessage({
              type: 'DORULET_DEEP_LINK',
              action,
              experienceId: data.experienceId || null,
              kind: data.type || 'recuerdo',
              url: targetPath,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
