/* eslint-disable no-undef */
/**
 * PraktiKu Pertemuan-9 — Web Push / Firebase Cloud Messaging Service Worker
 * Menangani notifikasi FCM background dan klik notifikasi menuju rute relevan.
 * Tidak menyimpan private key atau secret apa pun.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'PraktiKu', body: event.data ? event.data.text() : '' } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || 'PraktiKu — Pemberitahuan';
  const body = notif.body || data.message || 'Ada pembaruan baru pada praktikum Anda.';
  const link =
    data.link ||
    (payload.fcmOptions && payload.fcmOptions.link) ||
    (data.billId ? `/bills/${data.billId}` : '/notifications');

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: data.eventKey || data.type || 'praktiku-fcm',
      renotify: false,
      data: { ...data, link },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const rawLink = typeof data.link === 'string' && data.link.trim() ? data.link.trim() : '/notifications';
  const targetUrl = new URL(rawLink, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
