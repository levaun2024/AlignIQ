// sw.js — AlignIQ Network-First App-Shell Service Worker (v2.0)
// Scoped strictly to same-origin static shell files.
// Cross-origin APIs (Cloudflare Worker, ESPN, Firebase, CDNs) and live JSON reports bypass SW completely.

const CACHE_NAME = 'aligniq-shell-v2';

const STATIC_EXT_RE = /\.(?:html|css|js|png|svg|ico|webp|woff2?)$/i;

function isCacheableAppShell(request) {
  if (request.method !== 'GET') return false;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;

  // Never intercept live JSON reports, archives, or council state
  if (url.pathname.endsWith('.json')) {
    return url.pathname.endsWith('/manifest.json');
  }

  // Allow document navigations (root / or index.html) and static shell assets
  if (request.mode === 'navigate' || url.pathname.endsWith('/')) {
    return true;
  }

  return STATIC_EXT_RE.test(url.pathname);
}

self.addEventListener('install', () => {
  self.skipWaiting();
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
      .catch(() => caches.match(canonicalKey))
  );
});
