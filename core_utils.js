/**
 * AlignIQ Strangler-Fig Module 1: Core Utilities & Runtime Schema Guards (v1.0)
 * Pure, stateless, UMD-compatible (Browser window.AlignIQUtils + Node.js tests).
 * Extracted from app.js per Ousterhout ("Deep Modules") & Kleppmann ("DDIA" schema guards).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AlignIQUtils = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(u) {
    const s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  function toNum(v, fallback = null) {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function cleanTeamTitle(name) {
    return String(name || '').replace(/\s*\bB2B\b\s*$/i, '').trim();
  }

  function fmtMl(ml, proFormatter) {
    if (typeof proFormatter === 'function') {
      return proFormatter(ml);
    }
    const n = Number(ml);
    if (!Number.isFinite(n) || n === 0) return '—';
    const iv = Math.round(n);
    return iv > 0 ? `+${iv}` : `${iv}`;
  }

  function fmtSigned(n, suffix = '') {
    const num = Number(n);
    if (!Number.isFinite(num)) return '—';
    return `${num > 0 ? '+' : ''}${num}${suffix}`;
  }

  function fmtCurrency(n) {
    const num = Number(n || 0);
    if (!Number.isFinite(num)) return '$0.00';
    const sign = num > 0 ? '+' : num < 0 ? '-' : '';
    return `${sign}$${Math.abs(num).toFixed(2)}`;
  }

  function getTodayEtStr(offsetDays = 0, nowDate = new Date()) {
    const etNow = new Date(nowDate.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    etNow.setDate(etNow.getDate() + offsetDays);
    const y = etNow.getFullYear();
    const m = String(etNow.getMonth() + 1).padStart(2, '0');
    const d = String(etNow.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function etDateFromIsoUtc(isoUtc) {
    if (!isoUtc) return '';
    const dt = new Date(isoUtc);
    if (Number.isNaN(dt.getTime())) return '';
    const et = new Date(dt.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const y = et.getFullYear();
    const m = String(et.getMonth() + 1).padStart(2, '0');
    const d = String(et.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftIsoDate(isoDate, deltaDays) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ''))) return '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return dt.toISOString().slice(0, 10);
  }

  function formatDisplayDate(isoDate, nowDate = new Date()) {
    const today = getTodayEtStr(0, nowDate);
    if (isoDate === today) return 'Today';
    if (isoDate === getTodayEtStr(-1, nowDate)) return 'Yesterday';
    if (isoDate === getTodayEtStr(1, nowDate)) return 'Tomorrow';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ''))) return String(isoDate || '');
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function formatTipoff(isoUtc) {
    if (!isoUtc) return '';
    const dt = new Date(isoUtc);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  function normalizeTeamKey(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\b(state|university|college|fc|sc|cf|united)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // --- DDIA Runtime Schema Boundary Validators (Forward/Backward Safe) ---
  function validateEspnScoreboard(payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, events: [] };
    const events = Array.isArray(payload.events)
      ? payload.events.filter((ev) => ev && typeof ev === 'object' && Array.isArray(ev.competitions))
      : [];
    return { ok: true, events };
  }

  function validatePrizePicksPayload(payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, data: [], included: [] };
    const data = Array.isArray(payload.data) ? payload.data : [];
    const included = Array.isArray(payload.included) ? payload.included : [];
    return { ok: data.length > 0, data, included };
  }

  function validateKalshiPayload(payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, markets: [] };
    const markets = Array.isArray(payload.markets) ? payload.markets : [];
    return { ok: markets.length > 0, markets };
  }

  return {
    version: '1.0.0',
    esc,
    safeUrl,
    toNum,
    cleanTeamTitle,
    fmtMl,
    fmtSigned,
    fmtCurrency,
    getTodayEtStr,
    etDateFromIsoUtc,
    shiftIsoDate,
    formatDisplayDate,
    formatTipoff,
    normalizeTeamKey,
    validateEspnScoreboard,
    validatePrizePicksPayload,
    validateKalshiPayload,
  };
});
