/* RDA admin: shows a phone alert when a new enquiry comes in (web push). It does nothing else. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = {}; }
  var id = Number(d.id) > 0 ? Math.floor(Number(d.id)) : 0;
  e.waitUntil(self.registration.showNotification(String(d.title || 'New enquiry').slice(0, 80), {
    body: String(d.body || 'Open the admin to see it.').slice(0, 200),
    icon: '../static/img/icon-192.png', badge: '../static/img/icon-192.png',
    tag: id ? 'rda-' + id : 'rda-test', data: { hash: id ? '#order/' + id : '#orders' }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = self.registration.scope + ((e.notification.data && e.notification.data.hash) || '#orders');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (ws) {
    for (var i = 0; i < ws.length; i++) if (ws[i].url.indexOf(self.registration.scope) === 0 && 'focus' in ws[i]) { ws[i].navigate(url); return ws[i].focus(); }
    return self.clients.openWindow(url);
  }));
});
