// sw.js — AlignIQ Network-First App-Shell Service Worker (v2.7)
// Scoped strictly to same-origin static shell files.
// Cross-origin APIs (Cloudflare Worker, ESPN, MLB Stats API, Firebase, CDNs) and live JSON reports bypass SW completely.

const CACHE_NAME = 'aligniq-shell-v17';

const STATIC_EXT_RE = /\.(?:html|css|js|png|jpe?g|svg|ico|webp|woff2?)$/i;

const CORE_SHELL_PATHS = [
  './',
  './index.html',
  './styles.css',
  './scoring_engine.js',
  './media_resolver.js',
  './analytics_studio.js',
  './player_metrics.js',
  './investor_features.js',
  './telemetry.js',
  './modules/core_utils.js',
  './modules/state_store.js',
  './app.js',
  './security.js',
  './audit_analytics.js'
];

function isCacheableAppShell(request) {
  if (request.method !== 'GET') return false;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;

  // Never intercept manifest.json, app icons, or live JSON reports (prevents Android WebAPK icon-update false positives)
  if (url.pathname.endsWith('.json')) {
    return false;
  }
  if (/\/icon(?:-[0-9]+)?\.png$/i.test(url.pathname)) {
    return false;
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
    return;
  }

  const url = new URL(event.request.url);
  const canonicalKey = `${url.origin}${url.pathname}`;

  // Stale-While-Revalidate for versioned static shell assets (instant boot + silent refresh)
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(canonicalKey);
      const netPromise = fetch(event.request)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            cache.put(canonicalKey, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(netPromise);
        return cached;
      }
      const fresh = await netPromise;
      if (fresh) return fresh;
      if (event.request.mode === 'navigate') {
        const indexUrl = new URL('./index.html', self.location.href);
        const fallback = await cache.match(`${indexUrl.origin}${indexUrl.pathname}`);
        if (fallback) return fallback;
      }
      return Response.error();
    })
  );
});