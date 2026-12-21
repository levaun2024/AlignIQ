/**
 * AlignIQ Strangler-Fig Module 2: Safe Observable State Store (v1.0)
 * Centralizes crash-proof localStorage persistence, QuotaExceeded handling,
 * pub/sub change notifications, and cross-tab synchronization.
 * UMD-compatible (Browser window.AlignIQStore + Node.js unit tests).
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AlignIQStore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  function createStore(storageAdapter) {
    const listeners = new Map();
    const memFallback = new Map();

    function getStorage() {
      if (storageAdapter) return storageAdapter;
      try {
        return root && root.localStorage ? root.localStorage : null;
      } catch {
        return null;
      }
    }

    function notify(key, value) {
      const subs = listeners.get(key);
      if (subs) {
        subs.forEach((fn) => {
          try { fn(value, key); } catch {}
        });
      }
      const wildcard = listeners.get('*');
      if (wildcard) {
        wildcard.forEach((fn) => {
          try { fn(value, key); } catch {}
        });
      }
    }

    function getJson(key, fallback = null) {
      const st = getStorage();
      try {
        const raw = st ? st.getItem(key) : memFallback.get(key);
        if (raw === null || raw === undefined) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    }

    function setJson(key, value) {
      const serialized = JSON.stringify(value);
      memFallback.set(key, serialized);
      const st = getStorage();
      if (st) {
        try {
          st.setItem(key, serialized);
        } catch {
          // QuotaExceededError or private-mode restriction: stay live via memFallback
        }
      }
      notify(key, value);
      return value;
    }

    function updateJson(key, updaterFn, fallback = {}) {
      const current = getJson(key, fallback);
      const next = updaterFn(current);
      return setJson(key, next);
    }

    function subscribe(key, fn) {
      if (typeof fn !== 'function') return () => {};
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(fn);
      return () => {
        listeners.get(key)?.delete(fn);
      };
    }

    // Cross-tab sync in browser environments
    if (root && typeof root.addEventListener === 'function' && !storageAdapter) {
      root.addEventListener('storage', (ev) => {
        if (!ev || !ev.key) return;
        try {
          const val = ev.newValue !== null ? JSON.parse(ev.newValue) : null;
          notify(ev.key, val);
        } catch {}
      });
    }

    return {
      version: '1.0.0',
      getJson,
      setJson,
      updateJson,
      subscribe,
    };
  }

  const defaultStore = createStore(null);
  defaultStore.createStore = createStore;
  return defaultStore;
});
