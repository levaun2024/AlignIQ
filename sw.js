// sw.js — AlignIQ Network-First App-Shell Service Worker (v2.5)
// Scoped strictly to same-origin static shell files.
// Cross-origin APIs (Cloudflare Worker, ESPN, MLB Stats API, Firebase, CDNs) and live JSON reports bypass SW completely.

const CACHE_NAME = 'aligniq-shell-v6';

const STATIC_EXT_RE = /\.(?:html|css|js|png|jpe?g|svg|ico|webp|woff2?)$/i;

const CORE_SHELL_PATHS = [
  './',
  './index.html',
  './styles.css',
  './scoring_engine.js',
  './player_metrics.js',
  './app.js',
  './security.js',
  './audit_analytics.js',
  './manifest.json',
  './icon.png'
];

function isCacheableAppShell(request) {
  if (request.method !== 'GET') return false;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;

  // Never intercept live JSON reports, archives, fighters, daily briefs, approvals, or council state
  if (url.pathname.endsWith('.json')) {
    return url.pathname.endsWith('/manifest.json');
  }

  // Allow document navigations (root / or index.html) and static shell assets
  if (request.mode === 'navigate' || url.pathname.endsWith('/')) {
    return true;
  }

  return STATIC_EXT_RE.test(url.pathname);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_SHELL_PATHS.map((path) =>
            fetch(path, { cache: 'no-store' })
              .then((res) => {
                if (res && res.ok && res.type === 'basic') {
                  const u = new URL(path, self.location.href);
                  return cache.put(`${u.origin}${u.pathname}`, res.clone());
                }
                return null;
              })
              .catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (!isCacheableAppShell(event.request)) {
    // Pass cross-origin API calls and live JSON data straight to the network untouched
    return;
  }

  const url = new URL(event.request.url);
  // Normalize cache key to origin + pathname so ?v= bumps never leave orphaned copies
  const canonicalKey = `${url.origin}${url.pathname}`;

  event.respondWith(
    fetch(event.request, { cache: 'no-store' })
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(canonicalKey, copy))
            .catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(canonicalKey);
        if (hit) return hit;
        if (event.request.mode === 'navigate') {
          const indexUrl = new URL('./index.html', self.location.href);
          return caches.match(`${indexUrl.origin}${indexUrl.pathname}`);
        }
        return Response.error();
      })
  );
});
