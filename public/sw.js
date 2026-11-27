// Minimal service worker: lets browsers treat Orbit as an installable app.
// It deliberately caches nothing, so you always get the latest version and your data is never stored by it.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* network as usual */ });
