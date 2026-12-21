/**
 * AlignIQ Client Error Telemetry & Noise-Filtered Sentry Bridge (v1.0)
 * - Captures uncaught runtime errors & unhandled promise rejections on iOS/Android
 * - Drops noisy browser/network artifacts (AbortError, Safari "Load failed",
 *   ChunkLoadError, browser extensions, and background/hidden-tab noise)
 * - Deduplicates errors into a local 25-event ring buffer for instant Owner inspection
 * - Optional Sentry streaming: set window.ALIGNIQ_SENTRY_DSN = 'https://...' to enable
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'aligniq_telemetry_errors_v1';
  const MAX_STORED = 25;
  const RELEASE = 'aligniq-v31.0';

  // Optional: Paste your free Sentry DSN here (or set window.ALIGNIQ_SENTRY_DSN before this script)
  const SENTRY_DSN = global.ALIGNIQ_SENTRY_DSN || '';

  const IGNORE_PATTERNS = [
    /AbortError/i,
    /The operation was aborted/i,
    /^Load failed$/i,
    /Failed to fetch/i,
    /NetworkError when attempting to fetch/i,
    /ChunkLoadError/i,
    /ResizeObserver loop/i,
    /Script error\.?$/i,
    /chrome-extension:\/\//i,
    /moz-extension:\/\//i,
    /safari-extension:\/\//i,
  ];

  const _seenThisSession = new Map();

  function shouldIgnore(message, source) {
    // Ignore backgrounded-tab transient errors (common on iOS Safari wake/sleep)
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return true;
    }
    const msg = String(message || '').trim();
    const src = String(source || '').trim();
    if (!msg) return true;
    for (const rx of IGNORE_PATTERNS) {
      if (rx.test(msg) || (src && rx.test(src))) return true;
    }
    return false;
  }

  function loadStored() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveStored(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_STORED)));
    } catch {}
  }

  function parseSentryDsn(dsn) {
    try {
      const u = new URL(dsn);
      const pubKey = u.username;
      const parts = u.pathname.split('/').filter(Boolean);
      const projectId = parts.pop();
      const prefix = parts.length ? '/' + parts.join('/') : '';
      if (!pubKey || !projectId) return null;
      return {
        endpoint: `${u.protocol}//${u.host}${prefix}/api/${projectId}/envelope/?sentry_key=${encodeURIComponent(pubKey)}&sentry_version=7`,
        dsn,
      };
    } catch {
      return null;
    }
  }

  function sendToSentry(entry) {
    const parsed = parseSentryDsn(SENTRY_DSN);
    if (!parsed || typeof fetch !== 'function') return;
    try {
      const eventId = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())).replace(/-/g, '').slice(0, 32);
      const header = JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString(), dsn: parsed.dsn });
      const itemHeader = JSON.stringify({ type: 'event' });
      const payload = JSON.stringify({
        event_id: eventId,
        timestamp: Date.now() / 1000,
        platform: 'javascript',
        level: 'error',
        release: RELEASE,
        environment: location.hostname === 'localhost' ? 'local' : 'production',
        message: entry.message,
        tags: {
          viewport: entry.viewport,
          standalone: String(entry.standalone),
        },
        extra: {
          source: entry.source,
          stack: entry.stack,
          url: entry.url,
          ua: entry.ua,
        },
      });
      const body = `${header}\n${itemHeader}\n${payload}`;
      fetch(parsed.endpoint, { method: 'POST', body, keepalive: true }).catch(() => {});
    } catch {}
  }

  function recordError(kind, message, source, stack) {
    if (shouldIgnore(message, source)) return;

    const fingerprint = `${kind}|${String(message).slice(0, 140)}|${String(source || '').slice(0, 100)}`;
    const now = Date.now();
    const last = _seenThisSession.get(fingerprint) || 0;
    // Deduplicate identical errors within 30 seconds
    if (now - last < 30000) return;
    _seenThisSession.set(fingerprint, now);

    const entry = {
      at: new Date(now).toISOString(),
      kind,
      message: String(message || '').slice(0, 300),
      source: String(source || '').slice(0, 160),
      stack: String(stack || '').slice(0, 600),
      url: typeof location !== 'undefined' ? location.pathname + location.hash : '',
      viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
      standalone: Boolean(
        typeof window !== 'undefined' &&
        (window.navigator?.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches)
      ),
      ua: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 120) : '',
      release: RELEASE,
    };

    const list = loadStored();
    list.unshift(entry);
    saveStored(list);
    sendToSentry(entry);
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('error', (ev) => {
      const msg = ev?.message || ev?.error?.message || '';
      const src = ev?.filename ? `${ev.filename}:${ev.lineno || 0}` : '';
      const stack = ev?.error?.stack || '';
      recordError('window.error', msg, src, stack);
    });

    global.addEventListener('unhandledrejection', (ev) => {
      const reason = ev?.reason;
      const msg = typeof reason === 'string' ? reason : reason?.message || '';
      const stack = reason?.stack || '';
      recordError('unhandledrejection', msg, '', stack);
    });
  }

  global.AlignIQTelemetry = {
    release: RELEASE,
    getRecentErrors: loadStored,
    clearErrors: () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
    },
    captureMessage: (msg, context = '') => recordError('manual', msg, context, ''),
  };
})(typeof window !== 'undefined' ? window : globalThis);
