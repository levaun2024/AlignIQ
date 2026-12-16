// worker.js — AlignIQ Production Edge Gateway & FinOps Telemetry Worker (v2.3)
// Bindings required in Cloudflare (alighiq-gate):
//   Secrets:   ODDS_API_KEY, FIREBASE_API_KEY, GITHUB_TOKEN
//   Variables: OWNER_EMAIL
//   Optional:  PANDASCORE_API_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_ID_MONTHLY, STRIPE_PRICE_ID_ANNUAL, ODDS_MONTHLY_QUOTA, ODDS_CACHE_TTL_SEC, ALLOWED_ORIGINS, GITHUB_REPO
//   KV:        SECURITY_KV

const WORKER_VERSION = '2.6.0';
const DEFAULT_MONTHLY_QUOTA = 20000;
const DEFAULT_ODDS_CACHE_TTL_SEC = 1800; // 30 minutes
const PRIZEPICKS_LEAGUES_TTL_SEC = 1800; // 30 minutes
const PRIZEPICKS_PROJ_TTL_SEC = 420;     // 7 minutes
const KALSHI_MARKETS_TTL_SEC = 420;      // 7 minutes
const DEFAULT_GITHUB_REPO = 'levaun2024/AlignIQ';
const DEFAULT_WORKFLOW_FILE = 'daily_agents.yml';

const BROWSER_SAFE_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const DEFAULT_KALSHI_SPORTS_SERIES = [
  // Esports
  'KXCS2GAME',
  'KXVALORANTGAME',
  'KXLOLGAME',
  'KXDOTA2GAME',
  'KXRLGAME',
  'KXCODGAME',
  // Table Tennis & Badminton
  'KXTTGAME',
  'KXTABLETENNIS',
  'KXBADMINTON',
  // Period Boards
  'KXNBA1Q',
  'KXNFL1H',
  'KXNFL1Q',
  // Expanded Global Soccer
  'KXUCLGAME',
  'KXSERIEAGAME',
  'KXLALIGAGAME',
  'KXBUNDESLIGAGAME',
  'KXLIGUE1GAME',
  'KXLIGAMXGAME',
  // Tennis, Golf & Cricket
  'KXATPMATCH',
  'KXWTAMATCH',
  'KXPGATOUR',
  'KXDPWORLDTOUR',
  'KXCRICKETMATCH'
];

const DEFAULT_ALLOWED_ORIGINS = new Set([
  'https://levaun2024.github.io',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:8000',
  'http://localhost:8080',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8000',
  'http://127.0.0.1:8080'
]);

const ALLOWED_ODDS_PATH_RE =
  /^\/v4\/sports(?:\/[a-z0-9_]+\/(?:odds|events(?:\/[a-zA-Z0-9_-]+\/odds)?))?\/?$/;

const ALLOWED_STANDARD_REGIONS = new Set(['us', 'us_ex', 'us_dfs']);
const ALLOWED_OWNER_REGIONS = new Set(['us', 'us2', 'us_ex', 'us_dfs']);
const ALLOWED_MARKETS = new Set([
  'h2h',
  'spreads',
  'totals',
  'player_points',
  'player_rebounds',
  'player_assists',
  'player_threes',
  'player_pass_yds',
  'player_rush_yds',
  'player_reception_yds',
  'player_anytime_td',
  'player_shots_on_goal',
  'batter_hits',
  'pitcher_strikeouts'
]);

const KV_KEYS = Object.freeze({
  BANS: 'bans',
  USERS: 'users',
  FINOPS: 'finops_state',
  ODDS_PREFIX: 'odds_cache:v3:',
  PP_LEAGUES_PREFIX: 'pp_leagues:v1:',
  PP_PROJ_PREFIX: 'pp_proj:v1:',
  KALSHI_PREFIX: 'kalshi_mkts:v1:',
  PANDASCORE_PREFIX: 'pandascore:v1:',
  OPENDOTA_PREFIX: 'opendota:v1:',
  SUBS_PREFIX: 'sub:v1:',
  SUBS_INDEX: 'subs_index:v1'
});

const EMPTY_BANS = Object.freeze({
  countries: [],
  regions: [],
  ips: [],
  emails: [],
  devices: []
});

// In-isolate FinOps HIT write-coalescing buffer (prevents KV 1-write/sec/key contention)
const FINOPS_HIT_FLUSH_INTERVAL_MS = 30000;
let hitWriteBuffer = {
  hits: 0,
  savedCredits: 0,
  lastWriteMs: 0
};

// --- CONFIG & CORS HELPERS ---

function cleanEnv(val, fallback = '') {
  return typeof val === 'string' ? val.trim() : fallback;
}

function toIntOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function clampInt(val, min, max, fallback) {
  const n = toIntOrNull(val);
  if (n === null) return fallback;
  return Math.max(min, Math.min(max, n));
}

function getOddsCacheTtlSec(env) {
  const raw = toIntOrNull(cleanEnv(env?.ODDS_CACHE_TTL_SEC));
  if (raw === null) return DEFAULT_ODDS_CACHE_TTL_SEC;
  return Math.max(60, Math.min(7200, raw));
}

function getAllowedOrigins(env) {
  const custom = cleanEnv(env?.ALLOWED_ORIGINS);
  if (!custom) return DEFAULT_ALLOWED_ORIGINS;
  const merged = new Set(DEFAULT_ALLOWED_ORIGINS);
  for (const part of custom.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (trimmed) merged.add(trimmed);
  }
  return merged;
}

function resolveCorsOrigin(request, env) {
  const reqOrigin = (request.headers.get('Origin') || '').trim().replace(/\/+$/, '');
  if (!reqOrigin) return 'https://levaun2024.github.io';
  const allowed = getAllowedOrigins(env);
  if (allowed.has(reqOrigin)) return reqOrigin;
  return 'https://levaun2024.github.io';
}

function isOriginPermitted(request, env) {
  const reqOrigin = (request.headers.get('Origin') || '').trim().replace(/\/+$/, '');
  if (!reqOrigin) return true;
  return getAllowedOrigins(env).has(reqOrigin);
}

function buildCorsHeaders(request, env, extra = {}) {
  return {
    'Access-Control-Allow-Origin': resolveCorsOrigin(request, env),
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Device-Id, X-Force-Refresh',
    'Access-Control-Expose-Headers':
      'x-requests-remaining, x-requests-used, x-requests-last, X-AlignIQ-Cache, X-AlignIQ-Cache-TTL, X-AlignIQ-Quota-Limit, X-AlignIQ-Worker-Version',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'X-AlignIQ-Worker-Version': WORKER_VERSION,
    ...extra
  };
}

function jsonResponse(request, env, data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: buildCorsHeaders(request, env, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    })
  });
}

function buildExternalFeedHeaders(extra = {}) {
  return {
    'User-Agent': BROWSER_SAFE_UA,
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    ...extra
  };
}

function isBypassRequested(request, url, user) {
  if (!user?.isOwner) return false;
  if (request.headers.get('X-Force-Refresh') === '1') return true;
  for (const key of ['refresh', 'force', 'nocache', 'live']) {
    const val = url.searchParams.get(key);
    if (val === '1' || val === 'true') return true;
  }
  return false;
}

// --- UTILITY HELPERS ---

function utcPeriodKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function utcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function normalizeBans(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const norm = (arr) =>
    Array.isArray(arr)
      ? [...new Set(arr.map((v) => String(v || '').trim()).filter(Boolean))]
      : [];
  return {
    countries: norm(src.countries),
    regions: norm(src.regions),
    ips: norm(src.ips),
    emails: norm(src.emails),
    devices: norm(src.devices)
  };
}

// --- FIREBASE AUTHENTICATION & ACCESS CONTROL ---

function extractBearerToken(request) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) return '';
  return authHeader.slice(7).trim();
}

async function verifyFirebaseUser(request, env) {
  const idToken = extractBearerToken(request);
  if (!idToken) {
    return { ok: false, status: 401, error: 'Sign-in required.' };
  }

  const fbKey = cleanEnv(env.FIREBASE_API_KEY);
  if (!fbKey) {
    return { ok: false, status: 500, error: 'Gateway auth secret is not configured.' };
  }

  const fbRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    }
  );

  if (!fbRes.ok) {
    return { ok: false, status: 401, error: 'Invalid or expired session token.' };
  }

  const fbData = await fbRes.json().catch(() => null);
  const account = fbData?.users?.[0];
  if (!account || account.disabled) {
    return { ok: false, status: 401, error: 'Invalid or disabled account.' };
  }

  const email = String(account.email || '').trim().toLowerCase();
  const ownerEmail = cleanEnv(env.OWNER_EMAIL).toLowerCase();
  const isOwner = Boolean(ownerEmail && email && email === ownerEmail);

  const cf = request.cf || {};
  const clientInfo = {
    uid: account.localId || '',
    email,
    isOwner,
    ip: request.headers.get('CF-Connecting-IP') || 'unknown',
    country: String(cf.country || '').trim(),
    region: String(cf.region || cf.regionCode || '').trim(),
    city: String(cf.city || '').trim(),
    deviceId: String(request.headers.get('X-Device-Id') || '').trim()
  };

  return { ok: true, user: clientInfo };
}

function checkBanMatch(bans, user) {
  if (user.isOwner) return null; // Owner is always exempt from accidental self-lockout

  const matchCI = (list, val) => {
    if (!val) return false;
    const target = val.toLowerCase();
    return list.some((item) => item.toLowerCase() === target);
  };

  if (matchCI(bans.emails, user.email)) return 'This account has been restricted.';
  if (matchCI(bans.devices, user.deviceId)) return 'This device has been restricted.';
  if (matchCI(bans.ips, user.ip)) return 'Access from this network address is restricted.';
  if (matchCI(bans.countries, user.country)) return `Access from region (${user.country}) is restricted.`;
  if (matchCI(bans.regions, user.region)) return `Access from ${user.region} is restricted.`;
  return null;
}

async function getSecurityState(env) {
  const [rawBans, rawUsers] = await Promise.all([
    env.SECURITY_KV.get(KV_KEYS.BANS, 'json').catch(() => null),
    env.SECURITY_KV.get(KV_KEYS.USERS, 'json').catch(() => null)
  ]);
  return {
    bans: normalizeBans(rawBans || EMPTY_BANS),
    users: Array.isArray(rawUsers) ? rawUsers : []
  };
}

async function recordUserSession(env, user) {
  try {
    const existing = (await env.SECURITY_KV.get(KV_KEYS.USERS, 'json').catch(() => [])) || [];
    const list = Array.isArray(existing) ? existing : [];
    const key = user.email || user.uid;
    const nowIso = new Date().toISOString();

    const filtered = list.filter((u) => (u.email || u.uid) !== key);
    filtered.unshift({
      email: user.email,
      uid: user.uid,
      ip: user.ip,
      country: user.country,
      region: user.region,
      city: user.city,
      deviceId: user.deviceId,
      isOwner: user.isOwner,
      lastSeen: nowIso
    });

    await env.SECURITY_KV.put(KV_KEYS.USERS, JSON.stringify(filtered.slice(0, 200)));
  } catch {
    // Non-fatal: KV 1-write/sec concurrency guard
  }
}

// --- FINOPS TELEMETRY (NADIA OKAFOR / FINOPS LEAD) ---

function createFreshFinOpsState(quotaLimit, now = new Date()) {
  return {
    quota_limit: quotaLimit,
    billing_period: utcPeriodKey(now),
    requests_remaining: quotaLimit,
    requests_used: 0,
    requests_last: 0,
    cache: {
      hits: 0,
      misses: 0,
      bypasses: 0,
      upstream_errors: 0,
      estimated_credits_saved: 0
    },
    daily_burn: {},
    last_endpoint: '',
    last_status: 200,
    last_updated: now.toISOString()
  };
}

async function loadFinOpsState(env) {
  const quotaLimit = toIntOrNull(cleanEnv(env.ODDS_MONTHLY_QUOTA)) || DEFAULT_MONTHLY_QUOTA;
  const now = new Date();
  const currentPeriod = utcPeriodKey(now);
  const stored = await env.SECURITY_KV.get(KV_KEYS.FINOPS, 'json').catch(() => null);

  if (!stored || typeof stored !== 'object' || stored.billing_period !== currentPeriod) {
    return createFreshFinOpsState(quotaLimit, now);
  }

  return {
    ...createFreshFinOpsState(quotaLimit, now),
    ...stored,
    quota_limit: quotaLimit,
    cache: {
      hits: 0,
      misses: 0,
      bypasses: 0,
      upstream_errors: 0,
      estimated_credits_saved: 0,
      ...(stored.cache || {})
    },
    daily_burn: stored.daily_burn && typeof stored.daily_burn === 'object' ? stored.daily_burn : {}
  };
}

async function recordFinOpsEvent(env, event) {
  try {
    const nowMs = Date.now();

    // Coalesce bursty cache HIT telemetry writes in-isolate to prevent KV write contention
    if (event.cacheStatus === 'HIT') {
      const savedCost = Math.max(1, event.estimatedCost || 1);
      hitWriteBuffer.hits += 1;
      hitWriteBuffer.savedCredits += savedCost;
      if (nowMs - hitWriteBuffer.lastWriteMs < FINOPS_HIT_FLUSH_INTERVAL_MS) {
        return;
      }
    }

    const flushedHits = hitWriteBuffer.hits;
    const flushedSaved = hitWriteBuffer.savedCredits;
    hitWriteBuffer = { hits: 0, savedCredits: 0, lastWriteMs: nowMs };

    const state = await loadFinOpsState(env);
    const now = new Date(nowMs);
    const dayKey = utcDateKey(now);

    if (!state.daily_burn[dayKey]) {
      state.daily_burn[dayKey] = {
        calls: 0,
        hits: 0,
        misses: 0,
        bypasses: 0,
        credits_spent: 0
      };
    }

    const day = state.daily_burn[dayKey];

    if (flushedHits > 0) {
      state.cache.hits += flushedHits;
      state.cache.estimated_credits_saved += flushedSaved;
      day.hits += flushedHits;
      day.calls += flushedHits;
    }

    if (event.cacheStatus !== 'HIT') {
      day.calls += 1;
      if (event.cacheStatus === 'BYPASS') {
        state.cache.bypasses += 1;
        day.bypasses += 1;
      } else {
        state.cache.misses += 1;
        day.misses += 1;
      }
    }

    if (event.upstreamError) {
      state.cache.upstream_errors += 1;
    }

    if (event.remaining !== null && event.remaining !== undefined) {
      state.requests_remaining = event.remaining;
    }
    if (event.used !== null && event.used !== undefined) {
      state.requests_used = event.used;
    }
    if (event.lastCost !== null && event.lastCost !== undefined) {
      state.requests_last = event.lastCost;
      day.credits_spent += Math.max(0, event.lastCost);
    }

    // Keep rolling 35 days of burn telemetry
    const sortedDays = Object.keys(state.daily_burn).sort();
    while (sortedDays.length > 35) {
      const oldest = sortedDays.shift();
      delete state.daily_burn[oldest];
    }

    state.last_endpoint = event.endpoint || state.last_endpoint;
    state.last_status = event.status || 200;
    state.last_updated = now.toISOString();

    await env.SECURITY_KV.put(KV_KEYS.FINOPS, JSON.stringify(state));
  } catch {
    // Non-fatal: protects user requests if concurrent calls hit KV's 1-write/sec/key limit
  }
}

function buildFinOpsReport(state, env) {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const dayOfMonth = Math.max(1, now.getUTCDate());
  const daysRemaining = Math.max(0, daysInMonth - dayOfMonth);
  const ttlSec = getOddsCacheTtlSec(env);

  const quota = state.quota_limit || DEFAULT_MONTHLY_QUOTA;
  const used = Math.max(0, state.requests_used ?? 0);
  const remaining = Math.max(0, state.requests_remaining ?? Math.max(0, quota - used));
  const usedPct = Number(((used / quota) * 100).toFixed(2));

  const hits = (state.cache.hits || 0) + hitWriteBuffer.hits;
  const saved = (state.cache.estimated_credits_saved || 0) + hitWriteBuffer.savedCredits;
  const totalCalls = hits + (state.cache.misses || 0) + (state.cache.bypasses || 0);
  const hitRatioPct = totalCalls > 0 ? Number(((hits / totalCalls) * 100).toFixed(1)) : 0;

  const avgDailyBurn = Number((used / dayOfMonth).toFixed(1));
  const projectedMonthEndUsed = Math.round(avgDailyBurn * daysInMonth);
  const projectedRemaining = quota - projectedMonthEndUsed;

  let status = 'HEALTHY';
  if (usedPct >= 85 || projectedMonthEndUsed > quota) {
    status = 'CRITICAL';
  } else if (usedPct >= 65 || projectedMonthEndUsed > quota * 0.85) {
    status = 'WATCH';
  }

  const nextReset = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0)).toISOString();

  return {
    agent: {
      name: 'Nadia Okafor',
      badge: 'FINOPS LEAD'
    },
    billing_period: state.billing_period,
    quota_limit: quota,
    requests_used: used,
    requests_remaining: remaining,
    requests_last: state.requests_last || 0,
    used_pct: usedPct,
    next_reset_utc: nextReset,
    cache: {
      ttl_seconds: ttlSec,
      hits,
      misses: state.cache.misses || 0,
      bypasses: state.cache.bypasses || 0,
      upstream_errors: state.cache.upstream_errors || 0,
      total_requests: totalCalls,
      hit_ratio_pct: hitRatioPct,
      estimated_credits_saved: saved
    },
    forecast: {
      status,
      days_elapsed: dayOfMonth,
      days_remaining: daysRemaining,
      days_in_month: daysInMonth,
      avg_daily_burn: avgDailyBurn,
      projected_month_end_used: projectedMonthEndUsed,
      projected_remaining: projectedRemaining
    },
    daily_burn: state.daily_burn || {},
    last_endpoint: state.last_endpoint || '',
    last_status: state.last_status || 200,
    last_updated: state.last_updated
  };
}

// --- ZERO-CREDIT PRIZEPICKS & KALSHI EDGE PROXIES (SHARED KV CACHE) ---

async function fetchPrizePicksUpstream(pathAndQuery, env) {
  const customBase = cleanEnv(env?.PRIZEPICKS_PROXY_URL).replace(/\/+$/, '');
  const candidateHosts = [];
  if (customBase && /^https:\/\//i.test(customBase)) {
    candidateHosts.push(customBase);
  }
  candidateHosts.push('https://api.prizepicks.com', 'https://partner-api.prizepicks.com');

  let lastStatus = 0;
  let lastMessage = 'PrizePicks upstream unavailable';
  let edgeBlocked = false;

  for (const host of candidateHosts) {
    const upstreamUrl = `${host}${pathAndQuery}`;
    try {
      const upstreamRes = await fetch(upstreamUrl, {
        method: 'GET',
        headers: buildExternalFeedHeaders({
          Origin: 'https://app.prizepicks.com',
          Referer: 'https://app.prizepicks.com/',
          'X-Device-ID': 'aligniq-web-client'
        })
      });
      lastStatus = upstreamRes.status;
      const text = await upstreamRes.text();
      let parsed = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }

      if (upstreamRes.ok && parsed && Array.isArray(parsed.data)) {
        return { ok: true, status: upstreamRes.status, parsed, host, edgeBlocked: false };
      }
      if (upstreamRes.status === 403 || upstreamRes.status === 429) {
        edgeBlocked = true;
        lastMessage = 'PrizePicks datacenter/edge IP geo-filtered; attempting direct client fallback.';
      } else {
        lastMessage = `PrizePicks upstream returned HTTP ${upstreamRes.status}.`;
      }
    } catch (err) {
      lastMessage = err?.message || 'PrizePicks upstream fetch failed.';
    }
  }

  return { ok: false, status: lastStatus, parsed: null, host: '', edgeBlocked, message: lastMessage };
}

async function handlePrizePicksLeagues(request, env, ctx, url, user) {
  const bypassCache = isBypassRequested(request, url, user);
  const cacheKey = `${KV_KEYS.PP_LEAGUES_PREFIX}all`;

  if (!bypassCache) {
    const cached = await env.SECURITY_KV.get(cacheKey, 'json').catch(() => null);
    if (cached && typeof cached === 'object' && Array.isArray(cached.data)) {
      return jsonResponse(request, env, cached, 200, {
        'X-AlignIQ-Cache': 'HIT',
        'X-AlignIQ-Cache-TTL': String(PRIZEPICKS_LEAGUES_TTL_SEC)
      });
    }
  }

  try {
    const result = await fetchPrizePicksUpstream('/leagues', env);
    if (!result.ok || !result.parsed) {
      return jsonResponse(
        request,
        env,
        {
          ok: false,
          fallback: true,
          edge_blocked: Boolean(result.edgeBlocked),
          source: 'prizepicks',
          endpoint: 'leagues',
          upstream_status: result.status,
          message: result.message || 'PrizePicks leagues feed unavailable on edge IP.',
          data: [],
          included: [],
          fetched_at: new Date().toISOString()
        },
        200,
        {
          'X-AlignIQ-Cache': 'FALLBACK',
          'X-AlignIQ-Cache-TTL': '0'
        }
      );
    }

    const parsed = result.parsed;
    const payload = {
      ok: true,
      fallback: false,
      edge_blocked: false,
      source: 'prizepicks',
      endpoint: 'leagues',
      data: parsed.data,
      included: Array.isArray(parsed.included) ? parsed.included : [],
      fetched_at: new Date().toISOString()
    };

    ctx.waitUntil(
      env.SECURITY_KV.put(cacheKey, JSON.stringify(payload), {
        expirationTtl: PRIZEPICKS_LEAGUES_TTL_SEC
      }).catch(() => {})
    );

    return jsonResponse(request, env, payload, 200, {
      'X-AlignIQ-Cache': bypassCache ? 'BYPASS' : 'MISS',
      'X-AlignIQ-Cache-TTL': String(PRIZEPICKS_LEAGUES_TTL_SEC)
    });
  } catch (err) {
    return jsonResponse(
      request,
      env,
      {
        ok: false,
        fallback: true,
        source: 'prizepicks',
        endpoint: 'leagues',
        upstream_status: 0,
        message: err?.message || 'PrizePicks leagues request failed.',
        data: [],
        included: [],
        fetched_at: new Date().toISOString()
      },
      200,
      {
        'X-AlignIQ-Cache': 'FALLBACK',
        'X-AlignIQ-Cache-TTL': '0'
      }
    );
  }
}

async function handlePrizePicksProjections(request, env, ctx, url, user) {
  const bypassCache = isBypassRequested(request, url, user);
  const cleanParams = new URLSearchParams();

  const leagueId = cleanEnv(url.searchParams.get('league_id'));
  if (leagueId && /^[a-zA-Z0-9_-]{1,32}$/.test(leagueId)) {
    cleanParams.set('league_id', leagueId);
  }

  const perPage = clampInt(url.searchParams.get('per_page'), 1, 500, 250);
  cleanParams.set('per_page', String(perPage));

  const singleStat = cleanEnv(url.searchParams.get('single_stat'));
  if (singleStat === 'true' || singleStat === 'false') {
    cleanParams.set('single_stat', singleStat);
  }

  const gameMode = cleanEnv(url.searchParams.get('game_mode'));
  if (gameMode && /^[a-zA-Z0-9_-]{1,32}$/.test(gameMode)) {
    cleanParams.set('game_mode', gameMode);
  }

  const sortedEntries = [...cleanParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  const canonicalQuery = new URLSearchParams(sortedEntries).toString();
  const cacheHash = await sha256Hex(canonicalQuery);
  const cacheKey = `${KV_KEYS.PP_PROJ_PREFIX}${cacheHash}`;

  if (!bypassCache) {
    const cached = await env.SECURITY_KV.get(cacheKey, 'json').catch(() => null);
    if (cached && typeof cached === 'object' && Array.isArray(cached.data)) {
      return jsonResponse(request, env, cached, 200, {
        'X-AlignIQ-Cache': 'HIT',
        'X-AlignIQ-Cache-TTL': String(PRIZEPICKS_PROJ_TTL_SEC)
      });
    }
  }

  try {
    const result = await fetchPrizePicksUpstream(`/projections?${canonicalQuery}`, env);
    if (!result.ok || !result.parsed) {
      return jsonResponse(
        request,
        env,
        {
          ok: false,
          fallback: true,
          edge_blocked: Boolean(result.edgeBlocked),
          source: 'prizepicks',
          endpoint: 'projections',
          upstream_status: result.status,
          message: result.message || 'PrizePicks projections feed unavailable on edge IP.',
          data: [],
          included: [],
          fetched_at: new Date().toISOString()
        },
        200,
        {
          'X-AlignIQ-Cache': 'FALLBACK',
          'X-AlignIQ-Cache-TTL': '0'
        }
      );
    }

    const parsed = result.parsed;
    const payload = {
      ok: true,
      fallback: false,
      edge_blocked: false,
      source: 'prizepicks',
      endpoint: 'projections',
      data: parsed.data,
      included: Array.isArray(parsed.included) ? parsed.included : [],
      fetched_at: new Date().toISOString()
    };

    ctx.waitUntil(
      env.SECURITY_KV.put(cacheKey, JSON.stringify(payload), {
        expirationTtl: PRIZEPICKS_PROJ_TTL_SEC
      }).catch(() => {})
    );

    return jsonResponse(request, env, payload, 200, {
      'X-AlignIQ-Cache': bypassCache ? 'BYPASS' : 'MISS',
      'X-AlignIQ-Cache-TTL': String(PRIZEPICKS_PROJ_TTL_SEC)
    });
  } catch (err) {
    return jsonResponse(
      request,
      env,
      {
        ok: false,
        fallback: true,
        source: 'prizepicks',
        endpoint: 'projections',
        upstream_status: 0,
        message: err?.message || 'PrizePicks projections request failed.',
        data: [],
        included: [],
        fetched_at: new Date().toISOString()
      },
      200,
      {
        'X-AlignIQ-Cache': 'FALLBACK',
        'X-AlignIQ-Cache-TTL': '0'
      }
    );
  }
}

async function fetchKalshiSeriesMarkets(seriesTicker, status, limit) {
  const qs = new URLSearchParams();
  qs.set('status', status);
  qs.set('limit', String(limit));
  if (seriesTicker) qs.set('series_ticker', seriesTicker);

  const res = await fetch(
    `https://api.elections.kalshi.com/trade-api/v2/markets?${qs.toString()}`,
    {
      method: 'GET',
      headers: buildExternalFeedHeaders({ Referer: 'https://kalshi.com/' })
    }
  );
  if (!res.ok) {
    return { ok: false, status: res.status, series: seriesTicker, markets: [] };
  }
  const data = await res.json().catch(() => null);
  const markets = Array.isArray(data?.markets) ? data.markets : [];
  return {
    ok: true,
    status: res.status,
    series: seriesTicker,
    markets: markets.map((m) => ({
      ...m,
      series_ticker: m.series_ticker || seriesTicker || ''
    }))
  };
}

async function handleKalshiMarkets(request, env, ctx, url, user) {
  const bypassCache = isBypassRequested(request, url, user);
  const rawStatus = cleanEnv(url.searchParams.get('status'), 'open').toLowerCase();
  const status = ['open', 'closed', 'settled', 'unopened'].includes(rawStatus) ? rawStatus : 'open';
  const rawSeries = cleanEnv(url.searchParams.get('series_ticker'));
  const boardMode = cleanEnv(url.searchParams.get('board')).toLowerCase();
  const limit = clampInt(url.searchParams.get('limit'), 1, 200, 60);

  let seriesList = [];
  if (rawSeries) {
    seriesList = [
      ...new Set(
        rawSeries
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[A-Z0-9_-]{2,40}$/.test(s))
      )
    ].slice(0, 26);
  } else if (boardMode === 'sports' || !url.searchParams.has('event_ticker')) {
    seriesList = DEFAULT_KALSHI_SPORTS_SERIES.slice();
  }

  const eventTicker = cleanEnv(url.searchParams.get('event_ticker')).toUpperCase();
  const cacheSig = JSON.stringify({ status, limit, seriesList, eventTicker });
  const cacheHash = await sha256Hex(cacheSig);
  const cacheKey = `${KV_KEYS.KALSHI_PREFIX}${cacheHash}`;

  if (!bypassCache) {
    const cached = await env.SECURITY_KV.get(cacheKey, 'json').catch(() => null);
    if (cached && typeof cached === 'object' && Array.isArray(cached.markets)) {
      return jsonResponse(request, env, cached, 200, {
        'X-AlignIQ-Cache': 'HIT',
        'X-AlignIQ-Cache-TTL': String(KALSHI_MARKETS_TTL_SEC)
      });
    }
  }

  try {
    let allMarkets = [];
    const seriesCounts = {};
    const partialErrors = [];
    let anySuccess = false;

    if (eventTicker && /^[A-Z0-9_-]{2,64}$/.test(eventTicker)) {
      const qs = new URLSearchParams({ status, limit: String(limit), event_ticker: eventTicker });
      const res = await fetch(
        `https://api.elections.kalshi.com/trade-api/v2/markets?${qs.toString()}`,
        { method: 'GET', headers: buildExternalFeedHeaders({ Referer: 'https://kalshi.com/' }) }
      );
      if (res.ok) {
        const data = await res.json().catch(() => null);
        allMarkets = Array.isArray(data?.markets) ? data.markets : [];
        anySuccess = true;
      } else {
        partialErrors.push({ event_ticker: eventTicker, status: res.status });
      }
    } else {
      const perSeriesLimit = seriesList.length > 6 ? Math.min(limit, 40) : limit;
      const settled = await Promise.allSettled(
        seriesList.map((s) => fetchKalshiSeriesMarkets(s, status, perSeriesLimit))
      );

      for (const item of settled) {
        if (item.status === 'fulfilled' && item.value.ok) {
          anySuccess = true;
          const cnt = item.value.markets.length;
          if (cnt > 0) {
            seriesCounts[item.value.series] = cnt;
            allMarkets.push(...item.value.markets);
          }
        } else if (item.status === 'fulfilled') {
          partialErrors.push({ series: item.value.series, status: item.value.status });
        } else {
          partialErrors.push({ series: 'unknown', status: 0 });
        }
      }
    }

    if (!anySuccess && allMarkets.length === 0) {
      return jsonResponse(
        request,
        env,
        {
          ok: false,
          fallback: true,
          source: 'kalshi',
          status,
          message: 'Kalshi public v2 markets feed temporarily unavailable or rate-limited.',
          markets: [],
          series_counts: {},
          partial_errors: partialErrors,
          fetched_at: new Date().toISOString()
        },
        200,
        {
          'X-AlignIQ-Cache': 'FALLBACK',
          'X-AlignIQ-Cache-TTL': '0'
        }
      );
    }

    const payload = {
      ok: true,
      fallback: false,
      source: 'kalshi',
      status,
      count: allMarkets.length,
      series_counts: seriesCounts,
      partial_errors: partialErrors,
      markets: allMarkets,
      fetched_at: new Date().toISOString()
    };

    ctx.waitUntil(
      env.SECURITY_KV.put(cacheKey, JSON.stringify(payload), {
        expirationTtl: KALSHI_MARKETS_TTL_SEC
      }).catch(() => {})
    );

    return jsonResponse(request, env, payload, 200, {
      'X-AlignIQ-Cache': bypassCache ? 'BYPASS' : 'MISS',
      'X-AlignIQ-Cache-TTL': String(KALSHI_MARKETS_TTL_SEC)
    });
  } catch (err) {
    return jsonResponse(
      request,
      env,
      {
        ok: false,
        fallback: true,
        source: 'kalshi',
        status,
        message: err?.message || 'Kalshi markets request failed.',
        markets: [],
        series_counts: {},
        fetched_at: new Date().toISOString()
      },
      200,
      {
        'X-AlignIQ-Cache': 'FALLBACK',
        'X-AlignIQ-Cache-TTL': '0'
      }
    );
  }
}

// --- ODDS API PROXY WITH SHARED 30-MIN KV CACHE & CREDIT GUARDRAILS ---

function sanitizeCsvParam(rawVal, allowSet, maxItems, fallback) {
  const parts = String(rawVal || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && allowSet.has(s));
  const unique = [...new Set(parts)].slice(0, maxItems);
  return unique.length ? unique.join(',') : fallback;
}

// --- ESPORTS TELEMETRY PROXIES (PANDASCORE FREE TIER + OPENDOTA 0-KEY, 0 ODDS CREDITS) ---

const PANDASCORE_TTL_SEC = 420; // 7 minutes
const OPENDOTA_TTL_SEC = 600;   // 10 minutes

const PANDASCORE_GAME_MAP = Object.freeze({
  CS2: 'csgo',
  CSGO: 'csgo',
  VAL: 'valorant',
  VALORANT: 'valorant',
  LOL: 'lol',
  DOTA2: 'dota2',
  RL: 'rl',
  COD: 'codmw',
  CODMW: 'codmw'
});

function normalizePandaScoreMatch(m) {
  const opps = Array.isArray(m?.opponents) ? m.opponents : [];
  const teams = opps.map((o) => {
    const t = o?.opponent || {};
    return {
      id: t.id || null,
      name: t.name || t.acronym || 'Team',
      acronym: t.acronym || '',
      logo: t.image_url || '',
      location: t.location || ''
    };
  });
  const games = Array.isArray(m?.games) ? m.games : [];
  const maps = games.map((gm, idx) => ({
    position: gm.position || idx + 1,
    status: gm.status || 'not_started',
    map_name: gm.map?.name || gm.detailed_stats?.map?.name || '',
    winner_id: gm.winner?.id || null,
    length_sec: gm.length || null,
    begin_at: gm.begin_at || null
  }));
  const results = Array.isArray(m?.results) ? m.results : [];
  return {
    id: m?.id || null,
    name: m?.name || '',
    slug: m?.slug || '',
    status: m?.status || 'not_started',
    number_of_games: m?.number_of_games || maps.length || 3,
    begin_at: m?.begin_at || m?.scheduled_at || null,
    league: m?.league?.name || '',
    serie: m?.serie?.full_name || m?.serie?.name || '',
    tournament: m?.tournament?.name || '',
    teams,
    scores: results.map((r) => ({ team_id: r.team_id, score: r.score })),
    maps,
    live_url: m?.official_stream_url || (Array.isArray(m?.streams_list) && m.streams_list[0]?.raw_url) || ''
  };
}

async function handlePandaScoreProxy(request, env, ctx, url, user) {
  const token = cleanEnv(env?.PANDASCORE_API_KEY);
  const rawGame = cleanEnv(url.searchParams.get('game') || 'CS2').toUpperCase();
  const gameSlug = PANDASCORE_GAME_MAP[rawGame] || 'csgo';
  const rawScope = cleanEnv(url.searchParams.get('scope') || 'running').toLowerCase();
  const scope = ['running', 'upcoming', 'past'].includes(rawScope) ? rawScope : 'running';
  const teamQuery = cleanEnv(url.searchParams.get('team')).toLowerCase();
  const perPage = Math.max(1, Math.min(30, toIntOrNull(url.searchParams.get('per_page')) || 15));
  const bypassCache = user.isOwner && request.headers.get('X-Force-Refresh') === '1';

  if (!token) {
    return jsonResponse(
      request,
      env,
      {
        ok: true,
        configured: false,
        source: 'pandascore',
        game: rawGame,
        scope,
        matches: [],
        note: 'Add free PANDASCORE_API_KEY secret in Cloudflare Worker (alighiq-gate) to stream live Esports maps & match stats.',
        fetched_at: new Date().toISOString()
      },
      200,
      { 'X-AlignIQ-Cache': 'UNCONFIGURED', 'X-AlignIQ-Cache-TTL': '0' }
    );
  }

  const cacheSig = JSON.stringify({ gameSlug, scope, teamQuery, perPage });
  const cacheHash = await sha256Hex(cacheSig);
  const cacheKey = `${KV_KEYS.PANDASCORE_PREFIX}${cacheHash}`;

  if (!bypassCache) {
    const cached = await env.SECURITY_KV.get(cacheKey, 'json').catch(() => null);
    if (cached && typeof cached === 'object' && Array.isArray(cached.matches)) {
      return jsonResponse(request, env, cached, 200, {
        'X-AlignIQ-Cache': 'HIT',
        'X-AlignIQ-Cache-TTL': String(PANDASCORE_TTL_SEC)
      });
    }
  }

  try {
    const endpoint = `https://api.pandascore.co/${encodeURIComponent(gameSlug)}/matches/${encodeURIComponent(scope)}?per_page=${perPage}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': 'AlignIQ-Edge-Gateway/2.5'
      }
    });

    if (!res.ok) {
      return jsonResponse(
        request,
        env,
        {
          ok: false,
          configured: true,
          fallback: true,
          source: 'pandascore',
          game: rawGame,
          scope,
          upstream_status: res.status,
          matches: [],
          fetched_at: new Date().toISOString()
        },
        200,
        { 'X-AlignIQ-Cache': 'FALLBACK', 'X-AlignIQ-Cache-TTL': '0' }
      );
    }

    const raw = await res.json().catch(() => []);
    let matches = (Array.isArray(raw) ? raw : []).map(normalizePandaScoreMatch);
    if (teamQuery) {
      matches = matches.filter((m) =>
        m.teams.some((t) => (t.name || '').toLowerCase().includes(teamQuery) || (t.acronym || '').toLowerCase().includes(teamQuery)) ||
        (m.name || '').toLowerCase().includes(teamQuery)
      );
    }

    const payload = {
      ok: true,
      configured: true,
      fallback: false,
      source: 'pandascore',
      game: rawGame,
      scope,
      count: matches.length,
      matches,
      fetched_at: new Date().toISOString()
    };

    ctx.waitUntil(
      env.SECURITY_KV.put(cacheKey, JSON.stringify(payload), { expirationTtl: PANDASCORE_TTL_SEC }).catch(() => {})
    );

    return jsonResponse(request, env, payload, 200, {
      'X-AlignIQ-Cache': 'MISS',
      'X-AlignIQ-Cache-TTL': String(PANDASCORE_TTL_SEC)
    });
  } catch (err) {
    return jsonResponse(
      request,
      env,
      {
        ok: false,
        configured: true,
        fallback: true,
        source: 'pandascore',
        game: rawGame,
        scope,
        error: err?.message || 'PandaScore upstream error.',
        matches: [],
        fetched_at: new Date().toISOString()
      },
      200,
      { 'X-AlignIQ-Cache': 'FALLBACK', 'X-AlignIQ-Cache-TTL': '0' }
    );
  }
}

async function handleOpenDotaProxy(request, env, ctx, url, user) {
  const rawScope = cleanEnv(url.searchParams.get('scope') || 'proMatches').toLowerCase();
  const scope = rawScope === 'live' ? 'live' : 'proMatches';
  const teamQuery = cleanEnv(url.searchParams.get('team')).toLowerCase();
  const bypassCache = user.isOwner && request.headers.get('X-Force-Refresh') === '1';

  const cacheHash = await sha256Hex(JSON.stringify({ scope, teamQuery }));
  const cacheKey = `${KV_KEYS.OPENDOTA_PREFIX}${cacheHash}`;

  if (!bypassCache) {
    const cached = await env.SECURITY_KV.get(cacheKey, 'json').catch(() => null);
    if (cached && typeof cached === 'object' && Array.isArray(cached.matches)) {
      return jsonResponse(request, env, cached, 200, {
        'X-AlignIQ-Cache': 'HIT',
        'X-AlignIQ-Cache-TTL': String(OPENDOTA_TTL_SEC)
      });
    }
  }

  try {
    const endpoint = scope === 'live'
      ? 'https://api.opendota.com/api/live'
      : 'https://api.opendota.com/api/proMatches';
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'AlignIQ-Edge-Gateway/2.5' }
    });
    if (!res.ok) {
      return jsonResponse(
        request,
        env,
        { ok: false, fallback: true, source: 'opendota', scope, matches: [], upstream_status: res.status, fetched_at: new Date().toISOString() },
        200,
        { 'X-AlignIQ-Cache': 'FALLBACK', 'X-AlignIQ-Cache-TTL': '0' }
      );
    }
    const raw = await res.json().catch(() => []);
    let list = Array.isArray(raw) ? raw.slice(0, 40) : [];
    if (teamQuery) {
      list = list.filter((m) =>
        String(m.radiant_name || m.team_name_radiant || '').toLowerCase().includes(teamQuery) ||
        String(m.dire_name || m.team_name_dire || '').toLowerCase().includes(teamQuery)
      );
    }
    const matches = list.slice(0, 20).map((m) => ({
      match_id: m.match_id || null,
      league_name: m.league_name || 'Dota 2 Pro',
      radiant_name: m.radiant_name || m.team_name_radiant || 'Radiant',
      dire_name: m.dire_name || m.team_name_dire || 'Dire',
      radiant_score: m.radiant_score ?? 0,
      dire_score: m.dire_score ?? 0,
      radiant_win: m.radiant_win ?? null,
      duration_sec: m.duration ?? m.game_time ?? 0,
      start_time: m.start_time || null
    }));

    const payload = {
      ok: true,
      fallback: false,
      source: 'opendota',
      scope,
      count: matches.length,
      matches,
      fetched_at: new Date().toISOString()
    };

    ctx.waitUntil(
      env.SECURITY_KV.put(cacheKey, JSON.stringify(payload), { expirationTtl: OPENDOTA_TTL_SEC }).catch(() => {})
    );

    return jsonResponse(request, env, payload, 200, {
      'X-AlignIQ-Cache': 'MISS',
      'X-AlignIQ-Cache-TTL': String(OPENDOTA_TTL_SEC)
    });
  } catch (err) {
    return jsonResponse(
      request,
      env,
      { ok: false, fallback: true, source: 'opendota', scope, error: err?.message || 'OpenDota upstream error.', matches: [], fetched_at: new Date().toISOString() },
      200,
      { 'X-AlignIQ-Cache': 'FALLBACK', 'X-AlignIQ-Cache-TTL': '0' }
    );
  }
}

async function handleOddsProxy(request, env, ctx, url, user) {
  const oddsKey = cleanEnv(env.ODDS_API_KEY);
  if (!oddsKey) {
    return jsonResponse(
      request,
      env,
      {
        error_code: 'ODDS_KEY_MISSING',
        message: 'ODDS_API_KEY secret is not configured in Cloudflare Workers.'
      },
      500
    );
  }

  const upstreamPath = url.pathname.replace(/^\/odds/, '') || '/v4/sports';
  if (!ALLOWED_ODDS_PATH_RE.test(upstreamPath)) {
    return jsonResponse(
      request,
      env,
      { error: 'Requested odds endpoint is not permitted.' },
      403
    );
  }

  const cleanParams = new URLSearchParams();
  let requestedBypass = request.headers.get('X-Force-Refresh') === '1';
  const regionAllowSet = user.isOwner ? ALLOWED_OWNER_REGIONS : ALLOWED_STANDARD_REGIONS;

  for (const [k, v] of url.searchParams.entries()) {
    const lk = k.toLowerCase();
    if (lk === 'apikey' || lk === 't' || lk === '_t') continue;
    if (lk === 'refresh' || lk === 'force' || lk === 'nocache' || lk === 'live') {
      if (v === '1' || v === 'true') requestedBypass = true;
      continue;
    }
    if (lk === 'regions') {
      cleanParams.set('regions', sanitizeCsvParam(v, regionAllowSet, 3, 'us_ex,us_dfs'));
      continue;
    }
    if (lk === 'markets') {
      cleanParams.set('markets', sanitizeCsvParam(v, ALLOWED_MARKETS, 4, 'h2h,spreads,totals'));
      continue;
    }
    if (['oddsformat', 'includelinks', 'includesids', 'dateformat', 'eventids', 'commencetimefrom', 'commencetimeto'].includes(lk)) {
      cleanParams.set(k, v);
    }
  }

  // Enforce safe default regions for odds endpoints so no stray call pulls global books
  if (upstreamPath.includes('/odds') && !cleanParams.has('regions')) {
    cleanParams.set('regions', 'us_ex,us_dfs');
  }

  // Only Owner can force a live cache bypass; regular traffic uses shared KV cache
  const bypassCache = Boolean(requestedBypass && user.isOwner);
  const ttlSec = getOddsCacheTtlSec(env);

  // Build deterministic cache key safely under 512 bytes
  const sortedEntries = [...cleanParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  const canonicalQuery = new URLSearchParams(sortedEntries).toString();
  const canonicalSignature = `${upstreamPath}?${canonicalQuery}`;
  const cacheHash = await sha256Hex(canonicalSignature);
  const cacheKey = `${KV_KEYS.ODDS_PREFIX}${cacheHash}`;

  // 1. Check shared KV cache first unless Owner explicitly requested a live refresh
  if (!bypassCache) {
    const cached = await env.SECURITY_KV.get(cacheKey, 'json').catch(() => null);
    if (cached && typeof cached.body === 'string') {
      const finops = await loadFinOpsState(env);
      const headers = buildCorsHeaders(request, env, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-AlignIQ-Cache': 'HIT',
        'X-AlignIQ-Cache-TTL': String(ttlSec),
        'X-AlignIQ-Quota-Limit': String(finops.quota_limit),
        'x-requests-remaining': String(finops.requests_remaining ?? ''),
        'x-requests-used': String(finops.requests_used ?? ''),
        'x-requests-last': String(cached.lastCost ?? finops.requests_last ?? 0)
      });

      ctx.waitUntil(
        recordFinOpsEvent(env, {
          cacheStatus: 'HIT',
          estimatedCost: cached.lastCost || 1,
          endpoint: upstreamPath,
          status: 200
        })
      );

      return new Response(cached.body, { status: 200, headers });
    }
  }

  // 2. Fetch live from The Odds API
  const upstreamUrl = new URL(`https://api.the-odds-api.com${upstreamPath}`);
  for (const [k, v] of sortedEntries) {
    upstreamUrl.searchParams.append(k, v);
  }
  upstreamUrl.searchParams.set('apiKey', oddsKey);

  const upstreamRes = await fetch(upstreamUrl.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  const bodyText = await upstreamRes.text();
  const remaining = toIntOrNull(upstreamRes.headers.get('x-requests-remaining'));
  const used = toIntOrNull(upstreamRes.headers.get('x-requests-used'));
  const lastCost = toIntOrNull(upstreamRes.headers.get('x-requests-last'));
  const cacheStatus = bypassCache ? 'BYPASS' : 'MISS';

  const quotaLimit = toIntOrNull(cleanEnv(env.ODDS_MONTHLY_QUOTA)) || DEFAULT_MONTHLY_QUOTA;
  const responseHeaders = buildCorsHeaders(request, env, {
    'Content-Type': upstreamRes.headers.get('Content-Type') || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-AlignIQ-Cache': cacheStatus,
    'X-AlignIQ-Cache-TTL': String(ttlSec),
    'X-AlignIQ-Quota-Limit': String(quotaLimit),
    ...(remaining !== null ? { 'x-requests-remaining': String(remaining) } : {}),
    ...(used !== null ? { 'x-requests-used': String(used) } : {}),
    ...(lastCost !== null ? { 'x-requests-last': String(lastCost) } : {})
  });

  // Cache only HTTP 200 OK payloads for configured TTL (default 30 min)
  if (upstreamRes.ok) {
    ctx.waitUntil(
      env.SECURITY_KV.put(
        cacheKey,
        JSON.stringify({
          body: bodyText,
          lastCost: lastCost ?? 1,
          cachedAt: new Date().toISOString()
        }),
        { expirationTtl: ttlSec }
      ).catch(() => {})
    );
  }

  ctx.waitUntil(
    recordFinOpsEvent(env, {
      cacheStatus,
      remaining,
      used,
      lastCost,
      upstreamError: !upstreamRes.ok,
      endpoint: upstreamPath,
      status: upstreamRes.status
    })
  );

  return new Response(bodyText, {
    status: upstreamRes.status,
    headers: responseHeaders
  });
}

// --- GITHUB OWNER COMMAND HELPERS (CEO APPROVAL GATE & WORKFLOW DISPATCH) ---

async function githubFetch(env, path, options = {}) {
  const token = cleanEnv(env.GITHUB_TOKEN);
  if (!token) {
    return { ok: false, status: 500, data: { error: 'GITHUB_TOKEN secret is not configured.' } };
  }
  const repo = cleanEnv(env.GITHUB_REPO, DEFAULT_GITHUB_REPO);
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'AlignIQ-Edge-Gateway/2.3',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

async function handleGetApprovals(request, env) {
  const res = await githubFetch(env, '/contents/owner_approvals.json');
  if (res.status === 404) {
    return jsonResponse(request, env, { decisions: {}, history: [], updated_at: null });
  }
  if (!res.ok) {
    return jsonResponse(request, env, { error: res.data?.message || 'Unable to load owner approvals.' }, res.status);
  }
  try {
    const parsed = JSON.parse(base64ToUtf8(res.data.content));
    return jsonResponse(request, env, { ...parsed, _sha: res.data.sha });
  } catch {
    return jsonResponse(request, env, { error: 'Malformed owner_approvals.json in repository.' }, 500);
  }
}

async function handleSaveApproval(request, env, user) {
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== 'object') {
    return jsonResponse(request, env, { error: 'Invalid JSON body.' }, 400);
  }

  const proposalId = String(payload.proposal_id || payload.id || '').trim();
  const decision = String(payload.decision || payload.status || '').trim().toUpperCase();
  const note = String(payload.note || '').trim().slice(0, 600);
  const title = String(payload.title || '').trim().slice(0, 200);

  const allowedDecisions = ['APPROVED', 'MODIFIED', 'DECLINED', 'REJECTED', 'DEFERRED', 'PENDING'];
  if (!proposalId || !allowedDecisions.includes(decision)) {
    return jsonResponse(
      request,
      env,
      { error: `Required fields: proposal_id and decision (${allowedDecisions.join(' | ')}).` },
      400
    );
  }

  // Load existing owner_approvals.json from GitHub
  const currentRes = await githubFetch(env, '/contents/owner_approvals.json');
  let sha = undefined;
  let doc = { decisions: {}, history: [], updated_at: null };

  if (currentRes.ok && currentRes.data?.content) {
    sha = currentRes.data.sha;
    try {
      const parsed = JSON.parse(base64ToUtf8(currentRes.data.content));
      if (parsed && typeof parsed === 'object') {
        doc = {
          decisions: parsed.decisions && typeof parsed.decisions === 'object' ? parsed.decisions : {},
          history: Array.isArray(parsed.history) ? parsed.history : [],
          updated_at: parsed.updated_at || null
        };
      }
    } catch {
      // Reset to clean structure if corrupted
    }
  } else if (currentRes.status !== 404) {
    return jsonResponse(request, env, { error: currentRes.data?.message || 'GitHub read failed.' }, currentRes.status);
  }

  const qaTranscript = Array.isArray(payload.qa_transcript)
    ? payload.qa_transcript.slice(-20).map((m) => ({
        role: String(m?.role || 'ceo').slice(0, 20),
        text: String(m?.text || '').slice(0, 800),
        at: m?.at || new Date().toISOString()
      }))
    : [];

  const nowIso = new Date().toISOString();
  const entry = {
    proposal_id: proposalId,
    title: title || proposalId,
    decision,
    archived: decision !== 'PENDING',
    note,
    category: payload.category || null,
    lane: payload.lane || null,
    owner_agent: payload.owner_agent || null,
    league: payload.league || null,
    proposed_weights: payload.proposed_weights || null,
    parameter_patch: payload.parameter_patch && typeof payload.parameter_patch === 'object' ? payload.parameter_patch : null,
    original_proposal: payload.original_proposal && typeof payload.original_proposal === 'object' ? payload.original_proposal : null,
    qa_transcript: qaTranscript,
    decided_by: user.email,
    decided_at: nowIso
  };

  doc.decisions[proposalId] = entry;
  doc.history.unshift(entry);
  doc.history = doc.history.slice(0, 250);
  doc.updated_at = nowIso;

  const putRes = await githubFetch(env, '/contents/owner_approvals.json', {
    method: 'PUT',
    body: JSON.stringify({
      message: `chore(ceo-gate): ${decision.toLowerCase()} ${proposalId}`,
      content: utf8ToBase64(JSON.stringify(doc, null, 2) + '\n'),
      ...(sha ? { sha } : {})
    })
  });

  if (!putRes.ok) {
    return jsonResponse(request, env, { error: putRes.data?.message || 'GitHub commit failed.' }, putRes.status);
  }

  return jsonResponse(request, env, { ok: true, entry, updated_at: nowIso });
}

async function handleWorkflowDispatch(request, env) {
  const payload = await request.json().catch(() => ({}));
  const workflow = String(payload.workflow || DEFAULT_WORKFLOW_FILE).trim();
  const ref = String(payload.ref || 'main').trim();
  const inputs = payload.inputs && typeof payload.inputs === 'object' ? payload.inputs : {};

  if (!/^[a-zA-Z0-9._-]+\.ya?ml$/.test(workflow)) {
    return jsonResponse(request, env, { error: 'Invalid workflow filename.' }, 400);
  }

  const res = await githubFetch(env, `/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, {
    method: 'POST',
    body: JSON.stringify({ ref, inputs })
  });

  if (!res.ok) {
    return jsonResponse(request, env, { error: res.data?.message || 'Workflow dispatch failed.' }, res.status);
  }

  return jsonResponse(request, env, {
    ok: true,
    workflow,
    ref,
    dispatched_at: new Date().toISOString()
  });
}

async function handleClearOddsCache(request, env) {
  let deleted = 0;
  let cursor = undefined;

  // Clear odds, PrizePicks, Kalshi, and legacy v2 cache prefixes
  for (const prefix of [
    KV_KEYS.ODDS_PREFIX,
    'odds_cache:v2:',
    KV_KEYS.PP_LEAGUES_PREFIX,
    KV_KEYS.PP_PROJ_PREFIX,
    KV_KEYS.KALSHI_PREFIX,
    KV_KEYS.PANDASCORE_PREFIX,
    KV_KEYS.OPENDOTA_PREFIX
  ]) {
    cursor = undefined;
    do {
      const page = await env.SECURITY_KV.list({ prefix, cursor });
      if (page.keys.length) {
        await Promise.all(page.keys.map((k) => env.SECURITY_KV.delete(k.name)));
        deleted += page.keys.length;
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }

  return jsonResponse(request, env, { ok: true, deleted_keys: deleted });
}

// --- STRIPE BILLING, AUTO-EXPIRING SUBSCRIPTIONS & OWNER SUB MANAGER ---

function normEmailKey(email) {
  return String(email || '').trim().toLowerCase();
}

async function getSubscriptionRecord(env, email) {
  const key = normEmailKey(email);
  if (!key || !env?.SECURITY_KV) return null;
  return await env.SECURITY_KV.get(`${KV_KEYS.SUBS_PREFIX}${key}`, 'json').catch(() => null);
}

function evaluateSubscriptionTier(sub, isOwner) {
  if (isOwner) {
    return { tier: 'pro', active: true, source: 'owner', status: 'owner', currentPeriodEnd: null, plan: 'owner' };
  }
  if (!sub || typeof sub !== 'object') {
    return { tier: 'free', active: false, source: 'none', status: 'none', currentPeriodEnd: null, plan: 'free' };
  }
  const now = Date.now();
  const expMs = Number(sub.currentPeriodEndMs || 0);
  const validStatus = sub.status === 'active' || sub.status === 'trialing';
  const isUnexpired = expMs > now;
  if (validStatus && isUnexpired) {
    return {
      tier: 'pro',
      active: true,
      source: sub.source || 'stripe',
      status: sub.status,
      plan: sub.plan || 'monthly',
      currentPeriodEnd: new Date(expMs).toISOString(),
      currentPeriodEndMs: expMs,
      cancelAtPeriodEnd: Boolean(sub.cancelAtPeriodEnd),
      stripeCustomerId: sub.stripeCustomerId || ''
    };
  }
  return {
    tier: 'free',
    active: false,
    source: sub.source || 'stripe',
    status: expMs > 0 && expMs <= now ? 'expired' : (sub.status || 'canceled'),
    plan: sub.plan || 'monthly',
    currentPeriodEnd: expMs > 0 ? new Date(expMs).toISOString() : null,
    currentPeriodEndMs: expMs,
    cancelAtPeriodEnd: Boolean(sub.cancelAtPeriodEnd),
    stripeCustomerId: sub.stripeCustomerId || ''
  };
}

async function saveSubscriptionRecord(env, email, record) {
  const key = normEmailKey(email);
  if (!key || !env?.SECURITY_KV) return;
  const payload = { ...record, email: key, updatedAt: new Date().toISOString() };
  await env.SECURITY_KV.put(`${KV_KEYS.SUBS_PREFIX}${key}`, JSON.stringify(payload));
  const idx = (await env.SECURITY_KV.get(KV_KEYS.SUBS_INDEX, 'json').catch(() => [])) || [];
  const next = [key, ...idx.filter((e) => e !== key)].slice(0, 500);
  await env.SECURITY_KV.put(KV_KEYS.SUBS_INDEX, JSON.stringify(next));
}

async function listAllSubscriptions(env) {
  if (!env?.SECURITY_KV) return [];
  const idx = (await env.SECURITY_KV.get(KV_KEYS.SUBS_INDEX, 'json').catch(() => [])) || [];
  const rows = await Promise.all(
    idx.slice(0, 150).map(async (em) => {
      const rec = await getSubscriptionRecord(env, em);
      if (!rec) return null;
      const evalRes = evaluateSubscriptionTier(rec, false);
      return {
        email: em,
        tier: evalRes.tier,
        active: evalRes.active,
        status: evalRes.status,
        plan: evalRes.plan,
        source: evalRes.source,
        currentPeriodEnd: evalRes.currentPeriodEnd,
        updatedAt: rec.updatedAt || null
      };
    })
  );
  return rows.filter(Boolean);
}

async function stripeApiCall(env, endpoint, formParams = null) {
  const secret = cleanEnv(env?.STRIPE_SECRET_KEY);
  if (!secret) return { ok: false, configured: false, status: 503, error: 'Stripe billing is not configured yet.' };
  const opts = {
    method: formParams ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(formParams ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {})
    }
  };
  if (formParams) {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(formParams)) {
      if (v !== undefined && v !== null && v !== '') body.set(k, String(v));
    }
    opts.body = body.toString();
  }
  const res = await fetch(`https://api.stripe.com/v1${endpoint}`, opts);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, configured: true, status: res.status, data, error: data?.error?.message || '' };
}

async function verifyStripeWebhookSignature(rawBody, sigHeader, secret) {
  if (!sigHeader || !secret) return false;
  const parts = {};
  for (const item of String(sigHeader).split(',')) {
    const [k, v] = item.split('=');
    if (k && v) {
      if (!parts[k]) parts[k] = [];
      parts[k].push(v.trim());
    }
  }
  const ts = Number(parts.t?.[0] || 0);
  const v1List = parts.v1 || [];
  if (!ts || !v1List.length) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ts}.${rawBody}`));
  const expectedHex = [...new Uint8Array(sigBuf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return v1List.some((cand) => cand.length === expectedHex.length && cand.toLowerCase() === expectedHex);
}

async function handleCreateCheckout(request, env, user) {
  const secret = cleanEnv(env?.STRIPE_SECRET_KEY);
  const monthlyPrice = cleanEnv(env?.STRIPE_PRICE_ID_MONTHLY);
  const annualPrice = cleanEnv(env?.STRIPE_PRICE_ID_ANNUAL);
  if (!secret || !monthlyPrice) {
    return jsonResponse(request, env, {
      ok: false,
      configured: false,
      error: 'Stripe checkout is not configured yet. Owner needs to add STRIPE_SECRET_KEY and STRIPE_PRICE_ID_MONTHLY in Cloudflare Worker secrets.'
    }, 200);
  }
  const body = await request.json().catch(() => ({}));
  const plan = body?.plan === 'annual' && annualPrice ? 'annual' : 'monthly';
  const priceId = plan === 'annual' ? annualPrice : monthlyPrice;
  const origin = resolveCorsOrigin(request, env);
  const successUrl = `${origin}/AlignIQ/?billing=success`;
  const cancelUrl = `${origin}/AlignIQ/?billing=cancel`;

  const res = await stripeApiCall(env, '/checkout/sessions', {
    mode: 'subscription',
    'line_items[0][price]': priceId,
    'line_items[0][quantity]': '1',
    customer_email: user.email,
    client_reference_id: user.uid,
    'metadata[email]': normEmailKey(user.email),
    'metadata[uid]': user.uid,
    'metadata[plan]': plan,
    'subscription_data[metadata][email]': normEmailKey(user.email),
    'subscription_data[metadata][uid]': user.uid,
    'subscription_data[metadata][plan]': plan,
    allow_promotion_codes: 'true',
    success_url: successUrl,
    cancel_url: cancelUrl
  });

  if (!res.ok || !res.data?.url) {
    return jsonResponse(request, env, { ok: false, configured: true, error: res.error || 'Unable to start Stripe Checkout.' }, 502);
  }
  return jsonResponse(request, env, { ok: true, configured: true, url: res.data.url, plan });
}

async function handleBillingPortal(request, env, user) {
  const sub = await getSubscriptionRecord(env, user.email);
  if (!sub?.stripeCustomerId) {
    return jsonResponse(request, env, { ok: false, error: 'No Stripe customer record found for this account.' }, 404);
  }
  const origin = resolveCorsOrigin(request, env);
  const res = await stripeApiCall(env, '/billing_portal/sessions', {
    customer: sub.stripeCustomerId,
    return_url: `${origin}/AlignIQ/`
  });
  if (!res.ok || !res.data?.url) {
    return jsonResponse(request, env, { ok: false, error: res.error || 'Unable to open Billing Portal.' }, 502);
  }
  return jsonResponse(request, env, { ok: true, url: res.data.url });
}

async function handleStripeWebhook(request, env) {
  const webhookSecret = cleanEnv(env?.STRIPE_WEBHOOK_SECRET);
  if (!webhookSecret) {
    return new Response(JSON.stringify({ error: 'Webhook secret not configured.' }), { status: 503 });
  }
  const rawBody = await request.text();
  const sigHeader = request.headers.get('Stripe-Signature') || '';
  const valid = await verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret);
  if (!valid) {
    return new Response(JSON.stringify({ error: 'Invalid Stripe signature.' }), { status: 400 });
  }

  const event = JSON.parse(rawBody);
  const type = event?.type || '';
  const obj = event?.data?.object || {};

  if (type === 'checkout.session.completed') {
    const email = normEmailKey(obj.customer_details?.email || obj.customer_email || obj.metadata?.email);
    if (email) {
      const plan = obj.metadata?.plan || 'monthly';
      const defaultPeriodMs = Date.now() + (plan === 'annual' ? 366 : 32) * 86400 * 1000;
      let periodEndMs = defaultPeriodMs;
      if (obj.subscription) {
        const subRes = await stripeApiCall(env, `/subscriptions/${encodeURIComponent(obj.subscription)}`);
        if (subRes.ok && subRes.data?.current_period_end) {
          periodEndMs = Number(subRes.data.current_period_end) * 1000;
        }
      }
      await saveSubscriptionRecord(env, email, {
        uid: obj.client_reference_id || obj.metadata?.uid || '',
        stripeCustomerId: obj.customer || '',
        stripeSubscriptionId: obj.subscription || '',
        status: 'active',
        plan,
        source: 'stripe',
        currentPeriodEndMs: periodEndMs,
        cancelAtPeriodEnd: false
      });
    }
  } else if (type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
    let email = normEmailKey(obj.metadata?.email);
    if (!email && obj.customer) {
      const custRes = await stripeApiCall(env, `/customers/${encodeURIComponent(obj.customer)}`);
      if (custRes.ok && custRes.data?.email) email = normEmailKey(custRes.data.email);
    }
    if (email) {
      const prev = (await getSubscriptionRecord(env, email)) || {};
      const periodEndMs = obj.current_period_end ? Number(obj.current_period_end) * 1000 : (prev.currentPeriodEndMs || 0);
      await saveSubscriptionRecord(env, email, {
        ...prev,
        stripeCustomerId: obj.customer || prev.stripeCustomerId || '',
        stripeSubscriptionId: obj.id || prev.stripeSubscriptionId || '',
        status: type === 'customer.subscription.deleted' ? 'canceled' : (obj.status || 'canceled'),
        plan: obj.metadata?.plan || prev.plan || 'monthly',
        source: 'stripe',
        currentPeriodEndMs: type === 'customer.subscription.deleted' ? Math.min(periodEndMs, Date.now()) : periodEndMs,
        cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end)
      });
    }
  } else if (type === 'invoice.paid' || type === 'invoice.payment_failed') {
    const email = normEmailKey(obj.customer_email || obj.subscription_details?.metadata?.email);
    if (email) {
      const prev = (await getSubscriptionRecord(env, email)) || {};
      const linePeriodEnd = obj.lines?.data?.[0]?.period?.end ? Number(obj.lines.data[0].period.end) * 1000 : 0;
      await saveSubscriptionRecord(env, email, {
        ...prev,
        stripeCustomerId: obj.customer || prev.stripeCustomerId || '',
        stripeSubscriptionId: obj.subscription || prev.stripeSubscriptionId || '',
        status: type === 'invoice.paid' ? 'active' : 'past_due',
        source: 'stripe',
        currentPeriodEndMs: type === 'invoice.paid' ? (linePeriodEnd || Date.now() + 32 * 86400 * 1000) : Math.min(prev.currentPeriodEndMs || Date.now(), Date.now())
      });
    }
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
}

// --- MAIN REQUEST ROUTER ---

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // Public health check (exposes zero secrets or internal config)
    if (path === '/health' && request.method === 'GET') {
      return jsonResponse(request, env, {
        ok: true,
        service: 'alighiq-gate',
        version: WORKER_VERSION,
        cache_ttl_sec: getOddsCacheTtlSec(env),
        routes: ['/odds/*', '/prizepicks/leagues', '/prizepicks/projections', '/kalshi/markets', '/esports/pandascore', '/esports/opendota'],
        timestamp: new Date().toISOString()
      });
    }

    // POST /billing/webhook — Stripe server-to-server signed webhook (HMAC-SHA256 verified)
    if (path === '/billing/webhook' && request.method === 'POST') {
      return handleStripeWebhook(request, env);
    }

    // Retire legacy /youtube route with 410 Gone
    if (path === '/youtube' || path.startsWith('/youtube/')) {
      return jsonResponse(request, env, { error: 'Route retired.' }, 410);
    }

    // Reject requests from disallowed browser origins
    if (!isOriginPermitted(request, env)) {
      return jsonResponse(request, env, { error: 'Origin not allowed.' }, 403);
    }

    // All remaining routes require verified Firebase authentication
    const authResult = await verifyFirebaseUser(request, env);
    if (!authResult.ok) {
      return jsonResponse(request, env, { error: authResult.error }, authResult.status);
    }

    const user = authResult.user;
    const { bans, users } = await getSecurityState(env);
    const banReason = checkBanMatch(bans, user);

    // POST /session — verify access, record active session, return Owner status
    if (path === '/session' && request.method === 'POST') {
      if (banReason) {
        return jsonResponse(request, env, { allowed: false, isOwner: false, reason: banReason }, 403);
      }
      ctx.waitUntil(recordUserSession(env, user));
      const subRec = user.isOwner ? null : await getSubscriptionRecord(env, user.email);
      const subEval = evaluateSubscriptionTier(subRec, user.isOwner);
      return jsonResponse(request, env, {
        allowed: true,
        isOwner: user.isOwner,
        tier: subEval.tier,
        subscription: subEval,
        stripeConfigured: Boolean(cleanEnv(env?.STRIPE_SECRET_KEY) && cleanEnv(env?.STRIPE_PRICE_ID_MONTHLY)),
        email: user.email
      });
    }

    if (banReason) {
      return jsonResponse(request, env, { error: banReason }, 403);
    }

    // GET /odds/* — authenticated Odds API proxy with shared 30-min KV cache + FinOps telemetry
    if (path.startsWith('/odds/') && request.method === 'GET') {
      return handleOddsProxy(request, env, ctx, url, user);
    }

    // GET /prizepicks/leagues — 0-credit PrizePicks leagues proxy (30-min KV cache + clean fallback)
    if (path === '/prizepicks/leagues' && request.method === 'GET') {
      return handlePrizePicksLeagues(request, env, ctx, url, user);
    }

    // GET /prizepicks/projections — 0-credit PrizePicks projections proxy (7-min KV cache + clean fallback)
    if (path === '/prizepicks/projections' && request.method === 'GET') {
      return handlePrizePicksProjections(request, env, ctx, url, user);
    }

    // GET /kalshi/markets — 0-credit Kalshi public v2 markets proxy (7-min KV cache + clean fallback)
    if (path === '/kalshi/markets' && request.method === 'GET') {
      return handleKalshiMarkets(request, env, ctx, url, user);
    }

    // GET /esports/pandascore — 0-credit PandaScore free-tier Esports proxy (7-min KV cache + clean fallback)
    if (path === '/esports/pandascore' && request.method === 'GET') {
      return handlePandaScoreProxy(request, env, ctx, url, user);
    }

    // GET /esports/opendota — 0-credit OpenDota public Dota2 proxy (10-min KV cache + clean fallback)
    if (path === '/esports/opendota' && request.method === 'GET') {
      return handleOpenDotaProxy(request, env, ctx, url, user);
    }

    // Authenticated Stripe Billing routes
    if (path === '/billing/checkout' && request.method === 'POST') {
      return handleCreateCheckout(request, env, user);
    }
    if (path === '/billing/portal' && request.method === 'POST') {
      return handleBillingPortal(request, env, user);
    }
    if (path === '/billing/status' && request.method === 'GET') {
      const subRec = user.isOwner ? null : await getSubscriptionRecord(env, user.email);
      return jsonResponse(request, env, {
        ok: true,
        subscription: evaluateSubscriptionTier(subRec, user.isOwner),
        stripeConfigured: Boolean(cleanEnv(env?.STRIPE_SECRET_KEY) && cleanEnv(env?.STRIPE_PRICE_ID_MONTHLY))
      });
    }

    // --- OWNER-ONLY COMMAND ROUTES ---
    if (path.startsWith('/admin/') || path.startsWith('/owner/')) {
      if (!user.isOwner) {
        return jsonResponse(request, env, { error: 'Owner authorization required.' }, 403);
      }

      if (path === '/admin/state' && request.method === 'GET') {
        return jsonResponse(request, env, { bans, users });
      }

      if (path === '/admin/subscriptions' && request.method === 'GET') {
        const subs = await listAllSubscriptions(env);
        return jsonResponse(request, env, {
          ok: true,
          stripeConfigured: Boolean(cleanEnv(env?.STRIPE_SECRET_KEY) && cleanEnv(env?.STRIPE_PRICE_ID_MONTHLY)),
          subscriptions: subs
        });
      }

      if (path === '/admin/subscriptions/manage' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const targetEmail = normEmailKey(body?.email);
        const action = String(body?.action || '').trim().toLowerCase();
        const days = Math.max(1, Math.min(3650, toIntOrNull(body?.days) || 30));
        if (!targetEmail || !targetEmail.includes('@')) {
          return jsonResponse(request, env, { error: 'Valid subscriber email required.' }, 400);
        }
        const prev = (await getSubscriptionRecord(env, targetEmail)) || {};
        if (action === 'grant') {
          await saveSubscriptionRecord(env, targetEmail, {
            ...prev,
            status: 'active',
            plan: days >= 360 ? 'annual' : 'monthly',
            source: 'manual',
            currentPeriodEndMs: Date.now() + days * 86400 * 1000,
            cancelAtPeriodEnd: false
          });
        } else if (action === 'revoke') {
          await saveSubscriptionRecord(env, targetEmail, {
            ...prev,
            status: 'canceled',
            source: prev.source || 'manual',
            currentPeriodEndMs: Date.now() - 1000,
            cancelAtPeriodEnd: true
          });
        } else {
          return jsonResponse(request, env, { error: 'Action must be grant or revoke.' }, 400);
        }
        const subs = await listAllSubscriptions(env);
        return jsonResponse(request, env, { ok: true, subscriptions: subs });
      }

      if (path === '/admin/update' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        const listName = String(body?.list || '').trim();
        const value = String(body?.value || '').trim();
        const action = String(body?.action || '').trim();

        if (!['countries', 'regions', 'ips', 'emails', 'devices'].includes(listName) || !value) {
          return jsonResponse(request, env, { error: 'Valid list and value are required.' }, 400);
        }

        const updated = normalizeBans(bans);
        if (action === 'add') {
          if (!updated[listName].some((v) => v.toLowerCase() === value.toLowerCase())) {
            updated[listName].push(value);
          }
        } else if (action === 'remove') {
          updated[listName] = updated[listName].filter((v) => v.toLowerCase() !== value.toLowerCase());
        } else {
          return jsonResponse(request, env, { error: 'Action must be add or remove.' }, 400);
        }

        await env.SECURITY_KV.put(KV_KEYS.BANS, JSON.stringify(updated));
        return jsonResponse(request, env, { ok: true, bans: updated });
      }

      if (path === '/admin/finops' && request.method === 'GET') {
        const state = await loadFinOpsState(env);
        return jsonResponse(request, env, buildFinOpsReport(state, env));
      }

      if (path === '/admin/finops/reset' && request.method === 'POST') {
        const quotaLimit = toIntOrNull(cleanEnv(env.ODDS_MONTHLY_QUOTA)) || DEFAULT_MONTHLY_QUOTA;
        const fresh = createFreshFinOpsState(quotaLimit);
        hitWriteBuffer = { hits: 0, savedCredits: 0, lastWriteMs: Date.now() };
        await env.SECURITY_KV.put(KV_KEYS.FINOPS, JSON.stringify(fresh));
        return jsonResponse(request, env, { ok: true, finops: buildFinOpsReport(fresh, env) });
      }

      if (path === '/admin/cache/clear' && request.method === 'POST') {
        return handleClearOddsCache(request, env);
      }

      if ((path === '/admin/approvals' || path === '/owner/approvals') && request.method === 'GET') {
        return handleGetApprovals(request, env);
      }
      if (
        (path === '/admin/approvals' ||
          path === '/admin/approve' ||
          path === '/owner/approve') &&
        request.method === 'POST'
      ) {
        return handleSaveApproval(request, env, user);
      }

      if ((path === '/admin/dispatch' || path === '/owner/dispatch') && request.method === 'POST') {
        return handleWorkflowDispatch(request, env);
      }
    }

    return jsonResponse(request, env, { error: 'Route not found.' }, 404);
  }
};