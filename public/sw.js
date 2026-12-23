// Network first, so updates show at once; the saved copy is used offline.
const CACHE = 'balaji-v26';
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && url.hostname !== 'www.gstatic.com')) return;
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    if (res.ok) caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request)));
});

// Save the app on install, so it can open (and say there is no internet) while offline.
const FIREBASE = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'festive.js', 'offline.js', 'manifest.webmanifest', 'icon-192.png', 'rider.png', FIREBASE + 'app.js', FIREBASE + 'auth.js', FIREBASE + 'firestore.js'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(url => c.add(url)))));
});
