// Network first, so updates show at once; the saved copy is used offline.
const CACHE = 'balaji-v14';
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && url.hostname !== 'www.gstatic.com')) return;
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    if (res.ok) caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request)));
});

// Push reminders, shown even when the app is closed.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json().data || {}; } catch {}
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Balaji Milk Delivery', { body: d.body || 'Open the app.', icon: 'icon-192.png', tag: d.kind || 'reminder', renotify: true, requireInteraction: true, vibrate: [500, 150, 500, 150, 500, 150, 500] }),
    self.clients.matchAll({ type: 'window' }).then(list => list.forEach(c => c.postMessage({ reminder: d.title, kind: d.kind }))),
  ]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list[0] ? list[0].focus() : self.clients.openWindow('/')));
});
