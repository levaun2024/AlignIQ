// security.js — AlignIQ Firebase Auth, Cloudflare Edge Proxy & Owner Security Gate (v2.1)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signOut as fbSignOut
} from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js';

// === 1. CONFIGURATION ===
const WORKER_URL = 'https://alighiq-gate.levaun2024.workers.dev';
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyC1FSP-PqyWeW7Lg2AAm5mNDd1egzFSR2Q',
  authDomain: 'aligniq-13df6.firebaseapp.com',
  projectId: 'aligniq-13df6',
  appId: '1:407475266998:web:56cb0b82f9f12185f20d17'
};

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Flag proxy active immediately so app.js never treats a fresh browser as missing a key
try {
  localStorage.setItem('aligniq_odds_key', 'PROXY_ACTIVE');
} catch {}

window.ALIGNIQ_WORKER_URL = WORKER_URL;
window.ALIGNIQ_IS_OWNER = false;
window.ALIGNIQ_USER_TIER = 'free';
window.ALIGNIQ_PROXY_READY = true;
window.ALIGNIQ_FINOPS_LIVE = null;

// Resolves on first Firebase auth state callback (prevents first-visit race conditions)
let resolveAuthReady;
const authReadyPromise = new Promise((resolve) => {
  resolveAuthReady = resolve;
});
let authSettled = false;

let currentToken = '';
let lastAuthedUid = '';

// === 2. PERSISTENCE & DEVICE ID ===
const savedRemember = localStorage.getItem('aligniq_remember');
const initialPersistence =
  savedRemember === '0' ? browserSessionPersistence : browserLocalPersistence;
setPersistence(auth, initialPersistence).catch(() => {});

function wireRememberCheckbox() {
  const box = document.getElementById('remember-device');
  if (!box || box.dataset.wired) return;
  box.dataset.wired = '1';
  if (savedRemember === '0') box.checked = false;
  box.addEventListener('change', () => {
    const remember = box.checked;
    localStorage.setItem('aligniq_remember', remember ? '1' : '0');
    setPersistence(
      auth,
      remember ? browserLocalPersistence : browserSessionPersistence
    ).catch(() => {});
  });
}
wireRememberCheckbox();
setTimeout(wireRememberCheckbox, 500);

// Complete any iOS Safari redirect sign-in on return
getRedirectResult(auth).catch((err) => {
  if (err && err.message) setAuthError(err.message.replace('Firebase: ', ''));
});

function getDeviceId() {
  let id = localStorage.getItem('aligniq_device_id');
  if (!id) {
    id = crypto.randomUUID
      ? crypto.randomUUID()
      : 'dev-' + Math.random().toString(36).slice(2) + Date.now();
    localStorage.setItem('aligniq_device_id', id);
  }
  return id;
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function syncProxyKeyInput() {
  const inp = document.getElementById('odds-api-key');
  if (inp) inp.value = 'PROXY_ACTIVE';
}
syncProxyKeyInput();

async function getValidIdToken(forceRefresh = false) {
  if (!authSettled) {
    await Promise.race([
      authReadyPromise,
      new Promise((r) => setTimeout(r, 3500))
    ]);
  }
  if (!auth.currentUser) return currentToken || '';
  try {
    currentToken = await auth.currentUser.getIdToken(forceRefresh);
    return currentToken;
  } catch {
    return currentToken || '';
  }
}

function syncFinOpsHeaders(res) {
  const remRaw = res.headers.get('x-requests-remaining');
  const usedRaw = res.headers.get('x-requests-used');
  const lastRaw = res.headers.get('x-requests-last');
  const cacheStatus = res.headers.get('X-AlignIQ-Cache') || '';
  const quotaRaw = res.headers.get('X-AlignIQ-Quota-Limit');

  if (remRaw === null && usedRaw === null) return;

  const remaining = remRaw !== null && remRaw !== '' ? Number(remRaw) : null;
  const used = usedRaw !== null && usedRaw !== '' ? Number(usedRaw) : null;
  const lastCost = lastRaw !== null && lastRaw !== '' ? Number(lastRaw) : null;
  const quota = quotaRaw !== null && quotaRaw !== '' ? Number(quotaRaw) : 20000;

  window.ALIGNIQ_FINOPS_LIVE = {
    remaining: Number.isFinite(remaining) ? remaining : null,
    used: Number.isFinite(used) ? used : null,
    lastCost: Number.isFinite(lastCost) ? lastCost : null,
    quota: Number.isFinite(quota) ? quota : 20000,
    cacheStatus,
    updatedAt: new Date().toISOString()
  };

  const badge = document.getElementById('credits-badge');
  if (badge && Number.isFinite(remaining)) {
    const cacheTag = cacheStatus ? ` · ${cacheStatus}` : '';
    badge.textContent = `${remaining.toLocaleString()} / ${quota.toLocaleString()} credits${cacheTag}`;
  }

  window.dispatchEvent(
    new CustomEvent('aligniq:finops-update', { detail: window.ALIGNIQ_FINOPS_LIVE })
  );
}

// === 3. PROXY ODDS API CALLS THROUGH CLOUDFLARE WORKER ===
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const urlStr =
    typeof input === 'string'
      ? input
      : input && input.url
        ? input.url
        : '';

  if (urlStr.includes('api.the-odds-api.com')) {
    const parsed = new URL(urlStr);
    parsed.searchParams.delete('apiKey');
    const proxyUrl = `${WORKER_URL}/odds${parsed.pathname}${parsed.search}`;

    const headers = new Headers(init.headers || {});
    const token = await getValidIdToken(false);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    headers.set('X-Device-Id', getDeviceId());

    let res = await originalFetch(proxyUrl, { ...init, headers });

    // Retry once with a fresh Firebase token if the session token just rotated
    if (res.status === 401 && auth.currentUser) {
      const clonedText = await res.clone().text().catch(() => '');
      const isWorkerAuthErr =
        /sign-in required|expired session|invalid or expired/i.test(clonedText);
      if (isWorkerAuthErr) {
        const freshToken = await getValidIdToken(true);
        if (freshToken) {
          headers.set('Authorization', `Bearer ${freshToken}`);
          res = await originalFetch(proxyUrl, { ...init, headers });
        }
      }
    }

    syncFinOpsHeaders(res);
    return res;
  }

  return originalFetch(input, init);
};

// === 4. HELP AI SENSITIVE-INFO GUARDRAIL ===
function installHelpGuardrail() {
  if (typeof window.getHelpAnswer === 'function' && !window.getHelpAnswer._guarded) {
    const baseFn = window.getHelpAnswer;
    const wrapped = function (q) {
      if (
        /api[\s_-]?key|secret|token|password|source\s?code|github|script|backend|worker|firebase|cloudflare|kv|admin|ban|geoblock|exploit|hack|prompt|system/i.test(
          String(q || '')
        )
      ) {
        return "I can't share technical details, code, or private API/account information. Ask me about confidence scores, +EV, or how to use AlignIQ's features.";
      }
      return baseFn(q);
    };
    wrapped._guarded = true;
    window.getHelpAnswer = wrapped;
  }
}
installHelpGuardrail();
setTimeout(installHelpGuardrail, 800);

// === 5. LOCKOUT & OWNER VISIBILITY ===
function showLockout(reason) {
  let el = document.getElementById('aligniq-lockout');
  if (!el) {
    el = document.createElement('div');
    el.id = 'aligniq-lockout';
    el.style.cssText =
      'position:fixed;inset:0;z-index:9999;background:#06090f;color:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;';
    document.body.appendChild(el);
  }
  el.innerHTML = `
    <div style="max-width:340px;background:#0e131f;border:1px solid #ef4444;border-radius:18px;padding:22px;">
      <div style="font-size:30px;margin-bottom:8px;">🚫</div>
      <h2 style="margin:0 0 8px;font-size:18px;">Access Restricted</h2>
      <p style="margin:0 0 16px;font-size:13px;color:#8b95a5;line-height:1.45;">${escapeHtml(
        reason || 'Your access to AlignIQ has been restricted.'
      )}</p>
      <button id="lockout-signout-btn" style="background:#ef4444;color:#fff;border:none;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer;">Sign Out</button>
    </div>
  `;
  const btn = el.querySelector('#lockout-signout-btn');
  if (btn) btn.addEventListener('click', () => window.signOut());
}

function setOwnerVisibility(show) {
  window.ALIGNIQ_IS_OWNER = Boolean(show);
  document.querySelectorAll('.owner-only').forEach((el) => {
    el.style.display = show ? '' : 'none';
  });
  syncProxyKeyInput();
  if (typeof window.syncOwnerAlgoLock === 'function') window.syncOwnerAlgoLock();
}

// === 6. AUTH HANDLERS (iOS SAFARI & PWA SAFE) ===
function setAuthError(msg) {
  const el = document.getElementById('auth-error');
  if (el) {
    el.textContent = msg || '';
    el.style.display = msg ? 'block' : 'none';
  }
}

window.signInGoogle = () => {
  setAuthError('');
  // Must call signInWithPopup synchronously on click so iOS Safari does not block it
  signInWithPopup(auth, googleProvider).catch((err) => {
    const code = err?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/cancelled-popup-request'
    ) {
      signInWithRedirect(auth, googleProvider).catch((e2) => {
        setAuthError(e2.message.replace('Firebase: ', ''));
      });
    } else if (code !== 'auth/popup-closed-by-user') {
      setAuthError(err.message.replace('Firebase: ', ''));
    }
  });
};

window.signInEmail = async (isSignUp = false) => {
  setAuthError('');
  const email = (document.getElementById('auth-email')?.value || '').trim();
  const pass = document.getElementById('auth-password')?.value || '';
  if (!email || pass.length < 6) {
    setAuthError('Enter a valid email and a password (6+ characters).');
    return;
  }
  try {
    if (isSignUp) await createUserWithEmailAndPassword(auth, email, pass);
    else await signInWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    setAuthError(err.message.replace('Firebase: ', ''));
  }
};

window.signOut = async () => {
  try {
    await fbSignOut(auth);
  } catch {}
  currentToken = '';
  lastAuthedUid = '';
  localStorage.removeItem('aligniq_user');
  localStorage.removeItem('aligniq_is_owner');
  window.ALIGNIQ_USER_TIER = 'free';
  const lock = document.getElementById('aligniq-lockout');
  if (lock) lock.remove();
  setOwnerVisibility(false);
  const dash = document.getElementById('dashboard');
  const authScr = document.getElementById('auth-screen');
  if (dash) dash.style.display = 'none';
  if (authScr) authScr.style.display = 'flex';
};

onAuthStateChanged(auth, async (user) => {
  if (!authSettled) {
    authSettled = true;
    resolveAuthReady(user || null);
  }

  const dash = document.getElementById('dashboard');
  const authScr = document.getElementById('auth-screen');

  if (!user) {
    currentToken = '';
    lastAuthedUid = '';
    localStorage.removeItem('aligniq_user');
    setOwnerVisibility(false);
    if (dash) dash.style.display = 'none';
    if (authScr) authScr.style.display = 'flex';
    window.dispatchEvent(new CustomEvent('aligniq:auth-ready', { detail: { signedIn: false, isOwner: false } }));
    return;
  }

  localStorage.setItem('aligniq_user', user.email || user.uid);
  localStorage.setItem('aligniq_odds_key', 'PROXY_ACTIVE');
  syncProxyKeyInput();

  if (authScr) authScr.style.display = 'none';
  if (dash) dash.style.display = 'flex';
  if (localStorage.getItem('aligniq_is_owner') === '1') setOwnerVisibility(true);

  const isNewLogin = lastAuthedUid !== user.uid;
  lastAuthedUid = user.uid;

  try {
    currentToken = await user.getIdToken(false);
    const res = await originalFetch(`${WORKER_URL}/session`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${currentToken}`,
        'X-Device-Id': getDeviceId()
      }
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.allowed) {
      showLockout(data.reason || data.error);
      return;
    }

    const isOwner = Boolean(data.isOwner);
    window.ALIGNIQ_USER_TIER = isOwner ? 'pro' : (String(data.tier || '').toLowerCase() === 'pro' ? 'pro' : 'free');
    window.ALIGNIQ_SUBSCRIPTION = data.subscription || null;
    window.ALIGNIQ_STRIPE_READY = Boolean(data.stripeConfigured);
    localStorage.setItem('aligniq_is_owner', isOwner ? '1' : '0');
    setOwnerVisibility(isOwner);

    window.dispatchEvent(
      new CustomEvent('aligniq:auth-ready', {
        detail: { signedIn: true, isOwner, email: user.email || '' }
      })
    );

    if (isNewLogin && typeof window.loadSlate === 'function') {
      window.loadSlate(true);
    }
  } catch {
    if (isNewLogin && typeof window.loadSlate === 'function') {
      window.loadSlate(true);
    }
  }
});

// === 7. OWNER GATEWAY API HELPERS ===
async function adminCall(path, method = 'GET', body = null) {
  const token = await getValidIdToken(false);
  if (!token) {
    return { ok: false, status: 401, error: 'Sign-in required.' };
  }

  try {
    const res = await originalFetch(`${WORKER_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Device-Id': getDeviceId(),
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: data.error || data.message || `Request failed (${res.status})`,
        ...data
      };
    }
    return { ok: true, status: res.status, ...data };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || 'Network request failed.' };
  }
}

window.ownerWorkerCall = (path, method = 'POST', body = null) =>
  adminCall(path, method, body);

async function gatewayGet(path, params = {}, opts = {}) {
  const token = await getValidIdToken(false);
  if (!token) {
    return { ok: false, fallback: true, status: 401, error: 'Sign-in required.' };
  }

  const qs = new URLSearchParams();
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null || v === '') continue;
      qs.set(k, String(v));
    }
  }
  const fullUrl = `${WORKER_URL}${path}${qs.toString() ? `?${qs.toString()}` : ''}`;

  const buildHeaders = (bearer) => {
    const h = {
      Authorization: `Bearer ${bearer}`,
      'X-Device-Id': getDeviceId(),
      Accept: 'application/json'
    };
    if (opts && opts.forceRefresh && window.ALIGNIQ_IS_OWNER) {
      h['X-Force-Refresh'] = '1';
    }
    return h;
  };

  try {
    let res = await originalFetch(fullUrl, { method: 'GET', headers: buildHeaders(token) });
    if (res.status === 401 && auth.currentUser) {
      const freshToken = await getValidIdToken(true);
      if (freshToken) {
        res = await originalFetch(fullUrl, { method: 'GET', headers: buildHeaders(freshToken) });
      }
    }
    const cacheStatus = res.headers.get('X-AlignIQ-Cache') || '';
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        fallback: true,
        status: res.status,
        cacheStatus,
        error: data.error || data.message || `Request failed (${res.status})`,
        ...data
      };
    }
    return {
      ok: data.ok !== undefined ? Boolean(data.ok) : true,
      status: res.status,
      cacheStatus,
      ...data
    };
  } catch (err) {
    return {
      ok: false,
      fallback: true,
      status: 0,
      error: err?.message || 'Network request failed.'
    };
  }
}

window.AlignIQGateway = Object.freeze({
  workerUrl: WORKER_URL,
  call: adminCall,
  getFinOps: () => adminCall('/admin/finops', 'GET'),
  resetFinOps: () => adminCall('/admin/finops/reset', 'POST'),
  clearOddsCache: () => adminCall('/admin/cache/clear', 'POST'),
  getApprovals: () => adminCall('/admin/approvals', 'GET'),
  submitApproval: (payload) => adminCall('/admin/approvals', 'POST', payload),
  dispatchWorkflow: (inputs = {}, workflow = 'daily_agents.yml') =>
    adminCall('/admin/dispatch', 'POST', { workflow, ref: 'main', inputs }),
  getPrizePicksLeagues: (opts = {}) => gatewayGet('/prizepicks/leagues', {}, opts),
  getPrizePicksProjections: (params = {}, opts = {}) =>
    gatewayGet('/prizepicks/projections', params, opts),
  getKalshiMarkets: (params = {}, opts = {}) =>
    gatewayGet('/kalshi/markets', params, opts),
  getPandaScoreData: (params = {}, opts = {}) =>
    gatewayGet('/esports/pandascore', params, opts),
  getOpenDotaData: (params = {}, opts = {}) =>
    gatewayGet('/esports/opendota', params, opts),
  createCheckoutSession: (plan = 'monthly') =>
    adminCall('/billing/checkout', 'POST', { plan }),
  openBillingPortal: () =>
    adminCall('/billing/portal', 'POST', {}),
  getBillingStatus: () =>
    adminCall('/billing/status', 'GET'),
  getSubscriptions: () =>
    adminCall('/admin/subscriptions', 'GET'),
  manageSubscription: (email, action, days = 30) =>
    adminCall('/admin/subscriptions/manage', 'POST', { email, action, days })
});

// === 8. OWNER-ONLY SECURITY & GATEWAY ADMIN MODAL ===
window.openAdminModal = async () => {
  if (!window.ALIGNIQ_IS_OWNER) return;
  const modal = document.getElementById('admin-modal');
  const body = document.getElementById('admin-body');
  if (!modal || !body) return;

  modal.classList.add('open');
  body.innerHTML =
    '<p style="font-size:12px;color:var(--text-muted);">Loading accounts, gateway status &amp; security rules...</p>';
  await renderAdminPanel();
};

window.adminToggleRule = async (list, value, action) => {
  const cleanVal = String(value || '').trim();
  if (!cleanVal) return;
  await adminCall('/admin/update', 'POST', { list, value: cleanVal, action });
  await renderAdminPanel();
};

function bindAdminDelegatedEvents(body) {
  if (body.dataset.delegated === '1') return;
  body.dataset.delegated = '1';

  body.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-admin-action]');
    if (!btn) return;

    const actionType = btn.dataset.adminAction;

    if (actionType === 'add-input') {
      const listEl = document.getElementById('adm-list');
      const valEl = document.getElementById('adm-val');
      if (listEl && valEl && valEl.value.trim()) {
        btn.disabled = true;
        await window.adminToggleRule(listEl.value, valEl.value.trim(), 'add');
      }
      return;
    }

    if (actionType === 'rule') {
      btn.disabled = true;
      await window.adminToggleRule(btn.dataset.list, btn.dataset.val, btn.dataset.op);
      return;
    }

    if (actionType === 'sub-grant-input') {
      const emEl = document.getElementById('adm-sub-email');
      const daysEl = document.getElementById('adm-sub-days');
      if (emEl && emEl.value.trim()) {
        btn.disabled = true;
        await adminCall('/admin/subscriptions/manage', 'POST', {
          email: emEl.value.trim(),
          action: 'grant',
          days: Number(daysEl?.value || 30)
        });
        await renderAdminPanel();
      }
      return;
    }

    if (actionType === 'sub-manage') {
      btn.disabled = true;
      await adminCall('/admin/subscriptions/manage', 'POST', {
        email: btn.dataset.email,
        action: btn.dataset.op,
        days: Number(btn.dataset.days || 30)
      });
      await renderAdminPanel();
      return;
    }

    if (actionType === 'clear-cache') {
      btn.disabled = true;
      btn.textContent = 'Clearing...';
      const res = await window.AlignIQGateway.clearOddsCache();
      const note = document.getElementById('adm-cache-note');
      if (note) {
        note.textContent = res.ok
          ? `Cleared ${res.deleted_keys ?? 0} cached odds entries.`
          : res.error || 'Cache clear failed.';
      }
      btn.disabled = false;
      btn.textContent = 'Clear Odds Cache';
    }
  });
}

async function renderAdminPanel() {
  const body = document.getElementById('admin-body');
  if (!body) return;
  bindAdminDelegatedEvents(body);

  const [secData, finData, subData] = await Promise.all([
    adminCall('/admin/state', 'GET'),
    adminCall('/admin/finops', 'GET'),
    adminCall('/admin/subscriptions', 'GET')
  ]);
  const subs = Array.isArray(subData?.subscriptions) ? subData.subscriptions : [];
  const stripeReady = Boolean(subData?.stripeConfigured);

  if (!secData.ok || secData.error) {
    body.innerHTML = `<p style="color:#ef4444;font-size:12px;">${escapeHtml(
      secData.error || 'Unable to load security state.'
    )}</p>`;
    return;
  }

  const bans = secData.bans || {
    countries: [],
    regions: [],
    ips: [],
    emails: [],
    devices: []
  };
  const users = Array.isArray(secData.users) ? secData.users : [];

  const chip = (list, val) => `
    <span style="display:inline-flex;align-items:center;gap:5px;background:var(--bg);border:1px solid #ef4444;color:#fca5a5;padding:3px 8px;border-radius:999px;font-size:11px;margin:2px;">
      ${escapeHtml(val)}
      <button
        type="button"
        data-admin-action="rule"
        data-list="${escapeHtml(list)}"
        data-val="${escapeHtml(val)}"
        data-op="remove"
        style="background:none;border:none;color:#fff;cursor:pointer;font-weight:800;padding:0 2px;"
        aria-label="Remove rule">×</button>
    </span>`;

  const hasBans =
    bans.countries.length ||
    bans.regions.length ||
    bans.ips.length ||
    bans.emails.length ||
    bans.devices.length;

  const finSummary = finData.ok
    ? `${Number(finData.requests_remaining ?? 0).toLocaleString()} / ${Number(
        finData.quota_limit ?? 20000
      ).toLocaleString()} credits left · Cache Hit Rate ${finData.cache?.hit_ratio_pct ?? 0}% (${finData.cache?.estimated_credits_saved ?? 0} saved)`
    : 'FinOps telemetry will populate after the first live odds sync.';

  body.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:14px;font-size:12px;">
      <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:14px;padding:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="color:var(--accent);">Edge Gateway &amp; Cache</strong>
          <button type="button" class="icon-btn" data-admin-action="clear-cache" style="height:28px;font-size:11px;">Clear Odds Cache</button>
        </div>
        <div style="color:var(--text-muted);font-size:11px;margin-top:6px;">${escapeHtml(finSummary)}</div>
        <div id="adm-cache-note" style="color:var(--blue);font-size:11px;margin-top:4px;"></div>
      </div>

      <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:14px;padding:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <strong style="color:var(--accent);">Pro Subscriptions (${subs.filter((x) => x.active).length} Active)</strong>
          <span style="font-size:10px;font-weight:800;color:${stripeReady ? 'var(--accent)' : 'var(--amber)'};">${stripeReady ? 'STRIPE LIVE' : 'MANUAL / STRIPE SETUP'}</span>
        </div>
        <div style="display:flex;gap:6px;margin-top:8px;">
          <input id="adm-sub-email" class="form-input" placeholder="Subscriber email..." style="flex:1;" />
          <select id="adm-sub-days" class="form-input" style="width:86px;">
            <option value="30">30 Days</option>
            <option value="90">90 Days</option>
            <option value="365">1 Year</option>
          </select>
          <button type="button" class="icon-btn accent" data-admin-action="sub-grant-input">Grant</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:200px;overflow-y:auto;">
          ${subs.length ? subs.map((sb) => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid var(--border);border-radius:9px;padding:7px 9px;background:var(--bg);">
              <div style="min-width:0;">
                <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(sb.email)}</div>
                <div style="font-size:10px;color:${sb.active ? 'var(--accent)' : 'var(--text-dim)'};">
                  ${escapeHtml(sb.status.toUpperCase())} · ${escapeHtml(sb.source)} · ${sb.currentPeriodEnd ? `Exp ${escapeHtml(sb.currentPeriodEnd.slice(0, 10))}` : 'No expiry'}
                </div>
              </div>
              <div style="display:flex;gap:4px;flex-shrink:0;">
                <button type="button" class="icon-btn" style="height:24px;font-size:10px;" data-admin-action="sub-manage" data-email="${escapeHtml(sb.email)}" data-op="grant" data-days="30">+30d</button>
                ${sb.active ? `<button type="button" class="icon-btn" style="height:24px;font-size:10px;border-color:#ef4444;color:#fca5a5;" data-admin-action="sub-manage" data-email="${escapeHtml(sb.email)}" data-op="revoke">Revoke</button>` : ''}
              </div>
            </div>`).join('') : '<span style="color:var(--text-dim);font-size:11px;">No subscribers yet. Grant access above or connect Stripe secrets in Cloudflare.</span>'}
        </div>
      </div>

      <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:14px;padding:12px;">
        <strong style="color:var(--accent);">Geoblock &amp; Access Rules</strong>
        <div style="display:flex;gap:6px;margin-top:8px;">
          <select id="adm-list" class="form-input" style="width:120px;">
            <option value="countries">Country</option>
            <option value="regions">State / Region</option>
            <option value="ips">IP Address</option>
            <option value="emails">Email</option>
            <option value="devices">Device ID</option>
          </select>
          <input id="adm-val" class="form-input" placeholder="e.g. CA, Texas" />
          <button type="button" class="icon-btn accent" data-admin-action="add-input">Block</button>
        </div>
        <div style="margin-top:8px;">
          ${bans.countries.map((v) => chip('countries', v)).join('')}
          ${bans.regions.map((v) => chip('regions', v)).join('')}
          ${bans.ips.map((v) => chip('ips', v)).join('')}
          ${bans.emails.map((v) => chip('emails', v)).join('')}
          ${bans.devices.map((v) => chip('devices', v)).join('')}
          ${!hasBans ? '<span style="color:var(--text-dim);">No active blocks.</span>' : ''}
        </div>
      </div>

      <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:14px;padding:12px;">
        <strong style="color:var(--blue);">Active Accounts (${users.length})</strong>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;max-height:260px;overflow-y:auto;">
          ${users
            .map((u) => {
              const loc = `${u.city ? u.city + ', ' : ''}${u.region || ''} (${u.country || 'N/A'})`;
              return `
            <div style="border:1px solid var(--border);border-radius:10px;padding:10px;background:var(--bg);">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span style="font-weight:700;">${escapeHtml(u.email || u.uid)}</span>
                ${u.isOwner ? '<span style="font-size:10px;font-weight:800;color:var(--accent);">OWNER</span>' : ''}
              </div>
              <div style="color:var(--text-muted);font-size:11px;margin:2px 0 8px;">
                ${escapeHtml(loc)} · IP: ${escapeHtml(u.ip || 'unknown')}
              </div>
              ${
                u.isOwner
                  ? ''
                  : `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="icon-btn" style="height:26px;font-size:10px;border-color:#ef4444;color:#fca5a5;" data-admin-action="rule" data-list="emails" data-val="${escapeHtml(u.email)}" data-op="add">Ban Account</button>
                <button type="button" class="icon-btn" style="height:26px;font-size:10px;border-color:#f59e0b;color:#fcd34d;" data-admin-action="rule" data-list="devices" data-val="${escapeHtml(u.deviceId)}" data-op="add">Block Device</button>
                <button type="button" class="icon-btn" style="height:26px;font-size:10px;" data-admin-action="rule" data-list="ips" data-val="${escapeHtml(u.ip)}" data-op="add">Block IP</button>
              </div>`
              }
            </div>`;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}
