// Þjónustuþráður appsins: tekur við áminningum í símann og opnar appið þegar ýtt er á þær. Geymir ekkert og breytir engu í því hvernig appið hleðst.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.titill || 'GFK iðkendaapp', { body: d.texti || '', icon: 'icon.svg', badge: 'icon.svg', tag: d.merki || 'gfk-aminning', data: { slod: d.slod || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const slod = e.notification.data?.slod || './';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { try { await c.navigate(slod); return c.focus(); } catch (x) {} }
    return self.clients.openWindow(slod);
  })());
});
