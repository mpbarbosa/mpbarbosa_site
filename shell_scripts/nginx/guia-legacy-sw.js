// guia-legacy-sw.js
// -----------------
// Kill switch for the Guia Turístico service workers registered at
// https://mpbarbosa.com/guia_js/ (scope /guia_js/) and /guia_js/v1/, before
// the app moved to https://guia.mpbarbosa.com.
//
// nginx serves this file at /guia_js/service-worker.js and
// /guia_js/v1/service-worker.js while every other /guia_js/ URL 301s to the
// subdomain. A browser refuses to follow a redirect when it re-fetches a
// service-worker script, so redirecting the script too would leave the old
// worker installed, and serving the old app from cache when offline, forever.
// Instead the update check gets this byte-different script, which installs,
// deletes only this app's caches, unregisters itself, and sends any open tab
// under its scope to the same path on the new host.
//
// Installed by shell_scripts/setup_guia_redirect.sh. No fetch handler: with
// this worker active, requests go straight to the network (and the 301).

const NEW_ORIGIN = 'https://guia.mpbarbosa.com';
const CACHE_PREFIX = 'guia-turistico-';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const scopePath = new URL(self.registration.scope).pathname; // /guia_js/ or /guia_js/v1/

    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX)).map((n) => caches.delete(n)));

    await self.registration.unregister();

    // Only tabs inside this worker's scope: other mpbarbosa.com pages share
    // the origin and must not be navigated away.
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await Promise.all(windows.map((client) => {
      const url = new URL(client.url);
      if (!url.pathname.startsWith(scopePath)) return null;
      const path = url.pathname.replace(/^\/guia_js\/?/, '/');
      return client.navigate(NEW_ORIGIN + path + url.search + url.hash).catch(() => null);
    }));
  })());
});
