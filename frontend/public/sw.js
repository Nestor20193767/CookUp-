/* Dorulet Service Worker — Web Push Rich Notifications + In-App Sound Relay + Deep-Link Focus */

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
    body: 'Se guardó un nuevo momento en tu archivo.',
    image: null,
    icon: '/icon-512.png',
    badge: '/badge-96.png',
    tag: 'dorulet-memory',
    deepLink: '/',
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

  const isDoru = payload.type === 'doru';
  const options = {
    body: payload.body,
    icon: payload.icon || '/icon-512.png',
    badge: '/badge-96.png',
    tag: payload.tag || 'dorulet-memory',
    renotify: true,
    vibrate: isDoru ? [16, 60, 24, 60, 42] : [16],
    data: {
      url: payload.deepLink || '/',
      experienceId: payload.experienceId || null,
      type: payload.type || 'recuerdo',
    },
  };

  if (payload.image) {
    options.image = payload.image;
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        const visibleClients = clientList.filter(
          (c) => c.visibilityState === 'visible' && c.url.startsWith(self.location.origin)
        );

        // If Dorulet is open right now, deliver in-app banner + trigger custom Web Audio Dorulet sound
        if (visibleClients.length > 0 && payload.tag !== 'dorulet-test') {
          visibleClients.forEach((client) => {
            client.postMessage({
              type: 'DORULET_PUSH_IN_APP',
              payload,
            });
          });
          return undefined;
        }

        // Otherwise (app closed/background or explicit Push test), show native OS rich notification
        return self.registration.showNotification(payload.title, options);
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetPath = data.url || '/';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            client.postMessage({
              type: 'DORULET_OPEN_EXPERIENCE',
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
