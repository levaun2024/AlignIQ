import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Utils = require('../modules/core_utils.js');
const StoreMod = require('../modules/state_store.js');

test('core_utils: HTML escaping prevents XSS injection', () => {
  assert.equal(Utils.esc('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(Utils.esc(null), '');
});

test('core_utils: safeUrl blocks javascript: URIs and allows https://', () => {
  assert.equal(Utils.safeUrl('javascript:alert(1)'), '');
  assert.equal(Utils.safeUrl('https://kalshi.com/markets/123'), 'https://kalshi.com/markets/123');
});

test('core_utils: odds & currency formatters handle edge values cleanly', () => {
  assert.equal(Utils.fmtMl(150), '+150');
  assert.equal(Utils.fmtMl(-110), '-110');
  assert.equal(Utils.fmtMl(0), '—');
  assert.equal(Utils.fmtMl(NaN), '—');
  assert.equal(Utils.fmtCurrency(42.5), '+$42.50');
  assert.equal(Utils.fmtCurrency(-12), '-$12.00');
  assert.equal(Utils.toNum('42.5'), 42.5);
  assert.equal(Utils.toNum(false, -1), -1);
});

test('core_utils: ISO date shifting handles month/year rollover', () => {
  assert.equal(Utils.shiftIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(Utils.shiftIsoDate('2026-03-01', -1), '2026-02-28');
  assert.equal(Utils.shiftIsoDate('invalid', 1), '');
});

test('core_utils: DDIA schema validators reject malformed API payloads safely', () => {
  assert.deepEqual(Utils.validateEspnScoreboard(null), { ok: false, events: [] });
  assert.equal(Utils.validateEspnScoreboard({ events: [{ id: '1', competitions: [] }, { bad: true }] }).events.length, 1);
  assert.equal(Utils.validatePrizePicksPayload({ data: [{ id: 'p1' }] }).ok, true);
  assert.equal(Utils.validatePrizePicksPayload({ data: [] }).ok, false);
  assert.equal(Utils.validateKalshiPayload({ markets: [{ ticker: 'KXNBA' }] }).ok, true);
});

test('state_store: observable get/set/update & QuotaExceeded fallback', () => {
  const backing = new Map();
  const mockStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => {
      if (k === 'quota_fail') throw new Error('QuotaExceededError');
      backing.set(k, v);
    },
  };
  const store = StoreMod.createStore(mockStorage);

  let notified = null;
  const unsub = store.subscribe('watchlist', (val) => { notified = val; });
  store.setJson('watchlist', ['game-1']);
  assert.deepEqual(store.getJson('watchlist', []), ['game-1']);
  assert.deepEqual(notified, ['game-1']);

  store.updateJson('watchlist', (arr) => [...arr, 'game-2'], []);
  assert.deepEqual(store.getJson('watchlist', []), ['game-1', 'game-2']);
  unsub();

  // QuotaExceeded must never throw
  assert.doesNotThrow(() => store.setJson('quota_fail', { ok: true }));
});
