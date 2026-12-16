// investor_features.js — AlignIQ v24 Commercial, UX, Retention & Analytics Suite (window.AlignIQPro)
// Modules included:
//   1. User Preferences (Simple vs Sharp Mode, American/Decimal/Cents Odds Format, Dark/OLED/Light Theme, Bankroll, Favorite Sports)
//   2. 30-Second Interactive Onboarding (FTUE)
//   3. Interactive Quant Glossary Tooltips
//   4. Branded 1080x1350 Viral PNG Share Card Generator (Matchup + Daily Recap)
//   5. Auto-Graded Personal Bet Tracker + Bankroll Equity Curve + Live Mid-Game Hedge Calculator
//   6. Parlay / Pick'em Correlation Engine
//   7. Daily "Top 5" Morning Executive Digest
//   8. AlignIQ Pro Plans, Affiliate Deep-Link Builder & Legal/Compliance Modals

(function (global) {
  'use strict';

  const VERSION = '24.0';
  const PREFS_KEY = 'aligniq_pro_prefs_v1';

  const DEFAULT_PREFS = {
    experienceMode: 'sharp', // 'simple' | 'sharp'
    oddsFormat: 'american',  // 'american' | 'decimal' | 'cents'
    theme: 'dark',           // 'dark' | 'oled' | 'light'
    bankroll: 1000,
    favoriteSports: [],
    onboarded: false
  };

  // Affiliate parameter map (populate approved partner codes when ready)
  const AFFILIATE_PARAMS = {
    kalshi: { utm_source: 'aligniq', utm_medium: 'app' },
    polymarket: { utm_source: 'aligniq', utm_medium: 'app' },
    novig: { utm_source: 'aligniq', utm_medium: 'app' },
    prizepicks: { utm_source: 'aligniq', utm_medium: 'app' },
    underdog: { utm_source: 'aligniq', utm_medium: 'app' },
    betopenly: { utm_source: 'aligniq', utm_medium: 'app' },
    sleeper: { utm_source: 'aligniq', utm_medium: 'app' }
  };

  const GLOSSARY = {
    CLV: {
      title: 'Closing Line Value (CLV%)',
      body: 'Measures whether the odds you locked in were better than the final market price right before tipoff. Consistently beating the closing line (+CLV) is the strongest long-term indicator of a profitable edge.',
      example: 'Locking -110 (52.4%) on a team that closes at -135 (57.4%) yields +5.0% CLV.'
    },
    BRIER: {
      title: 'Brier Score (Calibration)',
      body: 'Measures how accurate probability predictions are from 0.00 (perfect) to 1.00 (worst). A random coin flip scores 0.2500. Lower is better—sub-0.2000 indicates strong real-world calibration.',
      example: 'Predicting 75% on a winner scores (0.75 - 1)² = 0.0625.'
    },
    NOVIG: {
      title: 'No-Vig Fair Probability',
      body: 'The market’s true implied win probability after stripping out the sportsbook or exchange fee ("vig" or "hold"). Used as the sharp baseline to spot mispriced lines.',
      example: 'A -110 / -110 market implies 52.38% each side (4.76% hold); No-Vig Fair is 50.0% / 50.0%.'
    },
    KELLY: {
      title: '1/4 Kelly Bankroll Sizing',
      body: 'A conservative bankroll formula that scales wager size to your mathematical edge while cutting variance by 75% compared to Full Kelly. Never bets when edge is negative.',
      example: 'With a $1,000 bankroll and 2.5u (2.5%) 1/4 Kelly signal, suggested stake is $25.'
    },
    EV: {
      title: 'Net Expected Value (+EV%)',
      body: 'Your projected long-term percentage profit per dollar risked after accounting for exchange/platform fees. Positive EV (+EV) means your true win probability beats the price you are paying.',
      example: 'Model 58% win prob at +100 (50% implied) yields +16.0% EV.'
    },
    HOLD: {
      title: 'Market Hold (Overround)',
      body: 'The built-in fee margin across both sides of a market. Peer exchanges like Kalshi and Novig often run 0%–2% hold, compared to 4.5%–6% at traditional sportsbooks. Negative hold = Arbitrage.',
      example: 'Best Away +105 and Best Home +102 creates a negative hold (guaranteed arb profit).'
    }
  };

  let _prefs = loadPrefs();
  let _bankrollChart = null;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return { ...DEFAULT_PREFS, ...(raw && typeof raw === 'object' ? raw : {}) };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(patch = {}) {
    _prefs = { ..._prefs, ...patch };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(_prefs));
    } catch {}
    applyTheme(_prefs.theme);
    document.documentElement.setAttribute('data-exp-mode', _prefs.experienceMode);
    document.documentElement.setAttribute('data-odds-fmt', _prefs.oddsFormat);
    return _prefs;
  }

  function applyTheme(theme) {
    const t = ['dark', 'oled', 'light'].includes(theme) ? theme : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    const meta = document.getElementById('meta-theme-color');
    if (meta) {
      meta.setAttribute('content', t === 'light' ? '#f8fafc' : t === 'oled' ? '#000000' : '#06090f');
    }
  }

  // --- GLOBAL ODDS FORMATTER (AMERICAN / DECIMAL / CENTS) ---

  function americanToDecimal(ml) {
    const n = Number(ml);
    if (!Number.isFinite(n) || n === 0) return null;
    return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
  }

  function americanToImplied(ml) {
    const d = americanToDecimal(ml);
    return d ? 1 / d : null;
  }

  function formatOdds(ml, forceFmt = null) {
    const n = Number(ml);
    if (!Number.isFinite(n) || n === 0) return '—';
    const fmt = forceFmt || _prefs.oddsFormat || 'american';
    if (fmt === 'decimal') {
      const d = americanToDecimal(n);
      return d ? d.toFixed(2) : '—';
    }
    if (fmt === 'cents') {
      const imp = americanToImplied(n);
      return imp ? `${Math.round(imp * 100)}¢` : '—';
    }
    const iv = Math.round(n);
    return iv > 0 ? `+${iv}` : String(iv);
  }

  function appendAffiliateParams(rawUrl, bookKey) {
    const s = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(s)) return '';
    try {
      const u = new URL(s);
      const params = AFFILIATE_PARAMS[String(bookKey || '').toLowerCase()] || { utm_source: 'aligniq' };
      for (const [k, v] of Object.entries(params)) {
        if (!u.searchParams.has(k)) u.searchParams.set(k, v);
      }
      return u.toString();
    } catch {
      return s;
    }
  }

  // --- DYNAMIC MODAL HOST ---

  function ensureProModal() {
    let el = document.getElementById('aligniq-pro-modal');
    if (!el) {
      el = document.createElement('div');
      el.id = 'aligniq-pro-modal';
      el.className = 'modal-backdrop';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.onclick = (e) => {
        if (e.target === el) el.classList.remove('open');
      };
      el.innerHTML = `
        <div class="modal-sheet">
          <div class="modal-head">
            <h2 id="aligniq-pro-title">AlignIQ</h2>
            <button type="button" class="close-btn" onclick="document.getElementById('aligniq-pro-modal').classList.remove('open')" aria-label="Close">×</button>
          </div>
          <div id="aligniq-pro-body" style="padding:14px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;"></div>
        </div>`;
      document.body.appendChild(el);
    }
    return el;
  }

  function openProModalShell(title, bodyHtml) {
    const modal = ensureProModal();
    const tEl = modal.querySelector('#aligniq-pro-title');
    const bEl = modal.querySelector('#aligniq-pro-body');
    if (tEl) tEl.textContent = title;
    if (bEl) bEl.innerHTML = bodyHtml;
    modal.classList.add('open');
  }

  function closeProModalShell() {
    document.getElementById('aligniq-pro-modal')?.classList.remove('open');
  }

  // --- 1. INTERACTIVE QUANT GLOSSARY ---

  function openGlossary(termKey) {
    const key = String(termKey || '').toUpperCase();
    const item = GLOSSARY[key] || GLOSSARY.EV;
    const allTabs = Object.keys(GLOSSARY)
      .map(
        (k) =>
          `<button type="button" class="mini-btn ${k === key ? 'saved' : ''}" onclick="window.AlignIQPro.openGlossary('${k}')">${k}</button>`
      )
      .join('');

    openProModalShell(
      'Quant Glossary (Plain English)',
      `
        <div style="display:flex;gap:5px;flex-wrap:wrap;">${allTabs}</div>
        <div class="dossier-card">
          <div class="dossier-card-title"><span>${esc(item.title)}</span><span class="status-tag info">Guide</span></div>
          <div style="font-size:12.5px;color:var(--text);line-height:1.55;">${esc(item.body)}</div>
          <div class="dense-takeaway" style="margin-top:8px;">
            <div style="font-size:11.5px;color:var(--text-muted);"><strong style="color:var(--accent);">Example:</strong> ${esc(item.example)}</div>
          </div>
        </div>
      `
    );
  }

  // --- 2. 30-SECOND INTERACTIVE ONBOARDING (FTUE) ---

  function openOnboardingModal() {
    const apps = [
      { key: 'kalshi', label: 'Kalshi' },
      { key: 'polymarket', label: 'Polymarket US' },
      { key: 'novig', label: 'Novig' },
      { key: 'prizepicks', label: 'PrizePicks' },
      { key: 'underdog', label: 'Underdog' },
      { key: 'betopenly', label: 'BetOpenly' },
      { key: 'sleeper', label: 'Sleeper' }
    ];
    const sports = ['NBA', 'NFL', 'NHL', 'NCAAB', 'NCAAW', 'MLB', 'UFC', 'EPL', 'UCL', 'CS2', 'VALORANT', 'TENNIS', 'PGA'];

    let savedBooks = [];
    try {
      savedBooks = JSON.parse(localStorage.getItem('aligniq_my_books_v1') || '[]');
    } catch {}
    if (!Array.isArray(savedBooks)) savedBooks = [];

    const html = `
      <div class="dense-takeaway">
        <div style="font-size:12px;color:var(--text);line-height:1.45;">
          <strong>Welcome to AlignIQ.</strong> Tailor your platforms, favorite leagues, bankroll, and display mode in 20 seconds.
        </div>
      </div>

      <div class="dossier-card">
        <div class="dossier-card-title"><span>1. Which Exchanges &amp; DFS Apps Do You Use?</span></div>
        <div id="ob-apps" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
          ${apps
            .map((a) => {
              const on = !savedBooks.length || savedBooks.includes(a.key);
              return `<button type="button" class="mini-btn ob-app-btn ${on ? 'saved' : ''}" data-key="${a.key}" onclick="this.classList.toggle('saved')">${esc(a.label)}</button>`;
            })
            .join('')}
        </div>
      </div>

      <div class="dossier-card">
        <div class="dossier-card-title"><span>2. Pin Your Favorite Sports</span></div>
        <div id="ob-sports" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
          ${sports
            .map((lg) => {
              const on = (_prefs.favoriteSports || []).includes(lg);
              return `<button type="button" class="mini-btn ob-sport-btn ${on ? 'saved' : ''}" data-lg="${lg}" onclick="this.classList.toggle('saved')">${esc(lg)}</button>`;
            })
            .join('')}
        </div>
      </div>

      <div class="dossier-card">
        <div class="dossier-card-title"><span>3. Display Mode, Odds Format &amp; Bankroll</span></div>
        <div class="form-grid" style="margin-top:4px;">
          <div class="form-group">
            <label>Experience Mode</label>
            <select id="ob-mode" class="form-input">
              <option value="sharp" ${_prefs.experienceMode === 'sharp' ? 'selected' : ''}>Sharp Quant Mode (EV, CLV, 1/4 Kelly)</option>
              <option value="simple" ${_prefs.experienceMode === 'simple' ? 'selected' : ''}>Simple Mode (Plain-English Picks)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Odds Format</label>
            <select id="ob-odds" class="form-input">
              <option value="american" ${_prefs.oddsFormat === 'american' ? 'selected' : ''}>American (-110 / +145)</option>
              <option value="decimal" ${_prefs.oddsFormat === 'decimal' ? 'selected' : ''}>Decimal (1.91 / 2.45)</option>
              <option value="cents" ${_prefs.oddsFormat === 'cents' ? 'selected' : ''}>Contract Cents (52¢ / 41¢)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Theme</label>
            <select id="ob-theme" class="form-input">
              <option value="dark" ${_prefs.theme === 'dark' ? 'selected' : ''}>Dark Slate (Default)</option>
              <option value="oled" ${_prefs.theme === 'oled' ? 'selected' : ''}>OLED True Black</option>
              <option value="light" ${_prefs.theme === 'light' ? 'selected' : ''}>High-Contrast Light</option>
            </select>
          </div>
          <div class="form-group">
            <label>Bankroll ($ USD)</label>
            <input id="ob-bankroll" class="form-input tnum" type="number" min="50" step="50" value="${esc(_prefs.bankroll || 1000)}" />
          </div>
        </div>
      </div>

      <button type="button" class="primary-btn" onclick="window.AlignIQPro.saveOnboarding()">Save &amp; Personalize AlignIQ</button>
    `;

    openProModalShell('Personalize AlignIQ', html);
  }

  function saveOnboarding() {
    const appBtns = [...document.querySelectorAll('#ob-apps .ob-app-btn.saved')];
    const selectedApps = appBtns.map((b) => b.getAttribute('data-key')).filter(Boolean);
    const sportBtns = [...document.querySelectorAll('#ob-sports .ob-sport-btn.saved')];
    const favSports = sportBtns.map((b) => b.getAttribute('data-lg')).filter(Boolean);
    const mode = document.getElementById('ob-mode')?.value || 'sharp';
    const odds = document.getElementById('ob-odds')?.value || 'american';
    const theme = document.getElementById('ob-theme')?.value || 'dark';
    const bankroll = Math.max(50, Number(document.getElementById('ob-bankroll')?.value || 1000));

    savePrefs({
      experienceMode: mode,
      oddsFormat: odds,
      theme,
      bankroll,
      favoriteSports: favSports,
      onboarded: true
    });

    if (selectedApps.length) {
      try {
        localStorage.setItem('aligniq_my_books_v1', JSON.stringify(selectedApps));
      } catch {}
    }

    closeProModalShell();
    if (typeof global.showToast === 'function') {
      global.showToast(`Saved: ${mode === 'simple' ? 'Simple' : 'Sharp'} Mode · ${odds.toUpperCase()} · $${bankroll.toLocaleString()}`);
    }
    if (typeof global.onAlignIQPrefsChanged === 'function') {
      global.onAlignIQPrefsChanged(_prefs, selectedApps);
    }
  }

  // --- 3. BRANDED 1080x1350 VIRAL PNG SHARE CARD GENERATOR ---

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function shareCanvasAsPng(canvas, filename, shareTitle, shareText) {
    return new Promise((resolve) => {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ title: shareTitle, text: shareText, files: [file] });
            resolve(true);
            return;
          } catch {}
        }
        // Desktop / fallback instant PNG download
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        if (typeof global.showToast === 'function') global.showToast('Branded PNG Share Card downloaded!');
        resolve(true);
      }, 'image/png');
    });
  }

  async function shareMatchupCard(g, cardInfo) {
    if (!g) return false;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
    bg.addColorStop(0, '#050914');
    bg.addColorStop(0.5, '#0b1324');
    bg.addColorStop(1, '#050b16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1350);

    // Subtle emerald & blue ambient orbs
    const orb1 = ctx.createRadialGradient(180, 220, 10, 180, 220, 420);
    orb1.addColorStop(0, 'rgba(16, 185, 129, 0.22)');
    orb1.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, 1080, 1350);

    const orb2 = ctx.createRadialGradient(900, 1080, 10, 900, 1080, 460);
    orb2.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
    orb2.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, 1080, 1350);

    // Header brand
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText('Align', 80, 125);
    const alignW = ctx.measureText('Align').width;
    ctx.fillStyle = '#10b981';
    ctx.fillText('IQ', 80 + alignW, 125);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText('VERIFIED QUANTITATIVE PROJECTION', 80, 168);

    // League pill
    drawRoundedRect(ctx, 820, 82, 180, 56, 28);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(g.league || 'SPORTS').toUpperCase(), 910, 119);
    ctx.textAlign = 'left';

    // Matchup card container
    drawRoundedRect(ctx, 70, 230, 940, 880, 36);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Matchup Teams
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(`${g.date || ''} · ${g.statusDetail || 'Scheduled'}`, 120, 300);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 46px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(`${g.away?.name || 'Away'}`, 120, 385);
    ctx.fillStyle = '#64748b';
    ctx.font = '800 30px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(g.isCombat || g.isEsports ? 'VS' : '@', 120, 442);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 46px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(`${g.home?.name || 'Home'}`, 120, 505);

    // Big Pick Box
    drawRoundedRect(ctx, 115, 570, 850, 220, 28);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.13)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const pickName = cardInfo?.pickedTeam?.name || g.home?.name || 'Pick';
    const conf = cardInfo?.confidence ?? g.scored?.confidence ?? 55;
    const tier = g.scored?.confidenceTier || 'MODERATE';
    const priceStr = g.bestPickOffer ? `${formatOdds(g.bestPickOffer.ml)} (${g.bestPickOffer.book})` : 'Model Projection';

    ctx.fillStyle = '#10b981';
    ctx.font = '800 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(`OFFICIAL MODEL PICK · ${tier}`, 155, 625);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(pickName.slice(0, 26), 155, 700);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(`Best Price: ${priceStr}`, 155, 755);

    // 3 Metric Tiles
    const evStr = g.evPct > 0 ? `+${g.evPct}% EV` : `${g.evPct ?? 0}% EV`;
    const tiles = [
      { lbl: 'MODEL CONF', val: `${conf}%`, col: '#10b981' },
      { lbl: 'NET EDGE', val: evStr, col: '#38bdf8' },
      { lbl: '1/4 KELLY', val: `${g.kellyUnits ?? 0}u`, col: '#f59e0b' }
    ];
    tiles.forEach((t, i) => {
      const tx = 115 + i * 292;
      drawRoundedRect(ctx, tx, 835, 266, 195, 24);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.65)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 22px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
      ctx.fillText(t.lbl, tx + 28, 892);
      ctx.fillStyle = t.col;
      ctx.font = '900 46px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
      ctx.fillText(t.val, tx + 28, 968);
    });

    // Footer Compliance
    ctx.fillStyle = '#64748b';
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText('AlignIQ Sports Analytics · For analytical & entertainment purposes only. 21+ / 18+ DFS.', 80, 1210);
    ctx.fillText('Gambling problem? Call 1-800-GAMBLER · levaun2024.github.io/AlignIQ', 80, 1250);

    const safeName = `${g.league || 'pick'}_${g.away?.abbr || 'away'}_${g.home?.abbr || 'home'}.png`.replace(/[^a-zA-Z0-9_.-]/g, '');
    return shareCanvasAsPng(canvas, safeName, `AlignIQ Pick: ${pickName}`, `AlignIQ (${g.league}): ${pickName} (${conf}% ${tier})`);
  }

  async function shareDailyRecapCard(stats) {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');

    const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
    bg.addColorStop(0, '#050914');
    bg.addColorStop(1, '#0c1729');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1080);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText('Align', 80, 130);
    ctx.fillStyle = '#10b981';
    ctx.fillText('IQ', 80 + ctx.measureText('Align').width, 130);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(`VERIFIED PRE-GAME AUDIT RECAP · ${stats?.date || ''}`, 80, 180);

    drawRoundedRect(ctx, 80, 240, 920, 560, 36);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#10b981';
    ctx.font = '900 112px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(String(stats?.todayRecord || '0-0'), 140, 415);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 42px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(`Today Win Rate: ${stats?.todayPct || '—'}`, 140, 505);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 32px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText(`60-Day Archive: ${stats?.archiveRecord || '—'} · Priced ML ROI: ${stats?.pricedRoi || '—'}`, 140, 585);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText('Immutable Pre-Game Locks · Audited by 12-Agent Council', 140, 665);

    ctx.fillStyle = '#64748b';
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText('Analytics & entertainment only. Past performance does not guarantee future results. 21+.', 80, 960);

    return shareCanvasAsPng(canvas, `AlignIQ_Recap_${stats?.date || 'today'}.png`, 'AlignIQ Verified Recap', `AlignIQ Verified Recap: ${stats?.todayRecord || ''}`);
  }

  // --- 4. AUTO-GRADED PERSONAL TRACKER + BANKROLL CURVE + LIVE HEDGE CALCULATOR ---

  function autoGradeBets(bets, archivedByEventId) {
    if (!Array.isArray(bets) || !(archivedByEventId instanceof Map)) return 0;
    let updated = 0;
    for (const b of bets) {
      if (!b || b.status !== 'OPEN' || !b.gameId) continue;
      const arch = archivedByEventId.get(String(b.gameId));
      if (!arch || String(arch.status || '').toUpperCase() !== 'GRADED') continue;
      const winnerSide = String(arch.final_score?.winner_side || '').toLowerCase();
      if (winnerSide !== 'home' && winnerSide !== 'away' && winnerSide !== 'draw') continue;

      const pickLow = String(b.pick || '').toLowerCase();
      const homeName = String(arch.home_team?.name || '').toLowerCase();
      const homeShort = String(arch.home_team?.short || '').toLowerCase();
      const awayName = String(arch.away_team?.name || '').toLowerCase();
      const awayShort = String(arch.away_team?.short || '').toLowerCase();

      let betSide = '';
      if ((homeName && pickLow.includes(homeName)) || (homeShort && pickLow.includes(homeShort))) betSide = 'home';
      else if ((awayName && pickLow.includes(awayName)) || (awayShort && pickLow.includes(awayShort))) betSide = 'away';
      if (!betSide) continue;

      const stake = Number(b.stake || 0);
      const dec = americanToDecimal(b.odds || -110) || 1.909;
      if (winnerSide === 'draw') {
        b.status = 'PUSH';
        b.pnl = 0;
      } else if (betSide === winnerSide) {
        b.status = 'WIN';
        b.pnl = Math.round(stake * (dec - 1) * 100) / 100;
      } else {
        b.status = 'LOSS';
        b.pnl = -Math.round(stake * 100) / 100;
      }
      b.autoGraded = true;
      updated += 1;
    }
    return updated;
  }

  function mountBankrollChart(canvasId, bets) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof global.Chart !== 'function') return;
    if (_bankrollChart) {
      try { _bankrollChart.destroy(); } catch {}
      _bankrollChart = null;
    }
    const settled = (bets || [])
      .filter((b) => b.status === 'WIN' || b.status === 'LOSS' || b.status === 'PUSH')
      .slice()
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    if (!settled.length) return;

    let running = Number(_prefs.bankroll || 1000);
    const labels = ['Start'];
    const data = [running];
    settled.forEach((b, idx) => {
      running = Math.round((running + Number(b.pnl || 0)) * 100) / 100;
      labels.push(b.date ? b.date.slice(5) : `#${idx + 1}`);
      data.push(running);
    });

    const isUp = running >= Number(_prefs.bankroll || 1000);
    const stroke = isUp ? '#10b981' : '#ef4444';
    const style = getComputedStyle(document.documentElement);
    const muted = style.getPropertyValue('--text-muted').trim() || '#94a3b8';

    _bankrollChart = new global.Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Bankroll ($)',
            data,
            borderColor: stroke,
            backgroundColor: isUp ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
            fill: true,
            tension: 0.25,
            pointRadius: 2.5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { ticks: { color: muted, font: { size: 10 } }, grid: { display: false } },
          y: { ticks: { color: muted, font: { size: 10 }, callback: (v) => `$${v}` }, grid: { color: 'rgba(148,163,184,0.14)' } }
        },
        plugins: { legend: { display: false } }
      }
    });
  }

  function openHedgeCalculatorModal(bet) {
    const origStake = Number(bet?.stake || 50);
    const origOdds = Number(bet?.odds || 150);
    const html = `
      <div class="dense-takeaway">
        <div style="font-size:11.5px;color:var(--text);">
          <strong>Live Mid-Game Hedge / Cash-Out Arbitrage:</strong> Lock in guaranteed profit on Kalshi, Novig, or any book by hedging the opposite side live.
        </div>
      </div>
      <div class="dossier-card">
        <div class="form-grid">
          <div class="form-group">
            <label>Original Stake ($)</label>
            <input id="hg-stake" class="form-input tnum" type="number" value="${origStake}" oninput="window.AlignIQPro.computeHedge()" />
          </div>
          <div class="form-group">
            <label>Original Odds (American)</label>
            <input id="hg-orig-ml" class="form-input tnum" type="number" value="${origOdds}" oninput="window.AlignIQPro.computeHedge()" />
          </div>
          <div class="form-group" style="grid-column:1 / -1;">
            <label>Live Opposite Side Odds (American, e.g. +140 or -120)</label>
            <input id="hg-opp-ml" class="form-input tnum" type="number" value="140" oninput="window.AlignIQPro.computeHedge()" />
          </div>
        </div>
        <div id="hg-result" style="margin-top:8px;"></div>
      </div>`;
    openProModalShell(`Live Hedge · ${bet?.pick || 'Open Bet'}`, html);
    computeHedge();
  }

  function computeHedge() {
    const out = document.getElementById('hg-result');
    if (!out) return;
    const s1 = Math.max(0, Number(document.getElementById('hg-stake')?.value || 0));
    const d1 = americanToDecimal(document.getElementById('hg-orig-ml')?.value || 150);
    const d2 = americanToDecimal(document.getElementById('hg-opp-ml')?.value || 140);
    if (!s1 || !d1 || !d2) {
      out.innerHTML = '<div style="font-size:11.5px;color:var(--text-muted);">Enter valid stake and American odds.</div>';
      return;
    }
    const payout1 = s1 * d1;
    const hedgeStake = payout1 / d2;
    const guaranteedProfit = payout1 - s1 - hedgeStake;
    const roi = ((guaranteedProfit / (s1 + hedgeStake)) * 100).toFixed(2);
    out.innerHTML = `
      <div class="metric-grid-3">
        <div class="metric-tile">
          <div class="metric-tile-lbl">Hedge Stake</div>
          <div class="metric-tile-val tnum" style="color:var(--blue);">$${hedgeStake.toFixed(2)}</div>
          <div class="metric-tile-sub">Bet opposite side</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Guaranteed P/L</div>
          <div class="metric-tile-val tnum" style="color:${guaranteedProfit >= 0 ? 'var(--accent)' : 'var(--red)'};">${guaranteedProfit >= 0 ? '+' : ''}$${guaranteedProfit.toFixed(2)}</div>
          <div class="metric-tile-sub">Either outcome</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Locked ROI</div>
          <div class="metric-tile-val tnum">${roi}%</div>
          <div class="metric-tile-sub">Total $${(s1 + hedgeStake).toFixed(0)}</div>
        </div>
      </div>`;
  }

  // --- 5. PARLAY / PICK'EM CORRELATION ENGINE ---

  function analyzeSlipCorrelations(slip) {
    const legs = Array.isArray(slip) ? slip : [];
    if (legs.length < 2) return { status: 'neutral', html: '' };

    const byGame = new Map();
    for (const l of legs) {
      const gid = String(l.gameId || l.id || '');
      if (!byGame.has(gid)) byGame.set(gid, []);
      byGame.get(gid).push(l);
    }

    const warnings = [];
    const positives = [];

    for (const [, gLegs] of byGame.entries()) {
      if (gLegs.length < 2) continue;
      const nonProps = gLegs.filter((l) => !l.isProp);
      if (nonProps.length >= 2) {
        const distinctPicks = new Set(nonProps.map((l) => String(l.pick || '').toLowerCase()));
        if (distinctPicks.size >= 2) {
          warnings.push(`Conflicting sides in ${gLegs[0].matchup}: opposing moneylines cannot both win.`);
        }
      }
      const props = gLegs.filter((l) => l.isProp);
      if (props.length >= 2) {
        positives.push(`Same-game player stack in ${gLegs[0].matchup} (${props.length} props) — positively correlated pace/script.`);
      } else if (props.length >= 1 && nonProps.length >= 1) {
        positives.push(`Game-script correlation in ${gLegs[0].matchup}: team outcome + player prop aligned.`);
      }
    }

    if (!warnings.length && !positives.length) {
      return {
        status: 'clean',
        html: `<div style="font-size:11px;color:var(--accent);background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.28);border-radius:8px;padding:6px 8px;">✓ Correlation Check: All ${legs.length} legs are independent across separate matchups.</div>`
      };
    }

    return {
      status: warnings.length ? 'warn' : 'positive',
      html: `
        <div style="display:flex;flex-direction:column;gap:5px;">
          ${warnings
            .map(
              (w) =>
                `<div style="font-size:11px;color:#f87171;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.38);border-radius:8px;padding:6px 8px;">▲ <strong>Negative Correlation:</strong> ${esc(w)}</div>`
            )
            .join('')}
          ${positives
            .map(
              (p) =>
                `<div style="font-size:11px;color:#38bdf8;background:rgba(56,189,248,0.1);border:1px solid rgba(56,189,248,0.35);border-radius:8px;padding:6px 8px;">✦ <strong>Positive Correlation:</strong> ${esc(p)}</div>`
            )
            .join('')}
        </div>`
    };
  }

  // --- 6. DAILY "TOP 5" MORNING EXECUTIVE DIGEST ---

  function openMorningDigestModal(games, live60d, selectedDate) {
    const active = (games || []).filter((g) => g.statusState !== 'post');
    const topLocks = active
      .slice()
      .sort((a, b) => (b.scored?.confidence || 0) - (a.scored?.confidence || 0))
      .slice(0, 3);
    const bestEv = active
      .filter((g) => (g.evPct || 0) > 0)
      .sort((a, b) => (b.evPct || 0) - (a.evPct || 0))[0];

    const todayRec = document.getElementById('acc-record')?.textContent?.replace(/^Today:\s*/i, '') || '—';
    const todayPct = document.getElementById('acc-pct')?.textContent || '—';
    const pricedRoi = live60d?.priced_ml_only?.roi_pct != null ? `${live60d.priced_ml_only.roi_pct >= 0 ? '+' : ''}${live60d.priced_ml_only.roi_pct}%` : '—';

    const lockRows = topLocks
      .map((g) => {
        const pt = g.scored?.pick === 'home' ? g.home : g.away;
        return `
          <div class="injury-row" style="cursor:pointer;" onclick="window.AlignIQPro.closeModal(); openDetailModal('${esc(g.id)}');">
            <div>
              <span class="league-pill">${esc(g.league)}</span>
              <strong style="margin-left:5px;">${esc(pt?.name || '')}</strong>
              <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">${esc(g.away?.short)} @ ${esc(g.home?.short)} · ${g.bestPickOffer ? `${formatOdds(g.bestPickOffer.ml)} (${esc(g.bestPickOffer.book)})` : 'Model Lock'}</div>
            </div>
            <span class="tier-pill ${(g.scored?.confidenceTier || 'moderate').toLowerCase()}">${esc(g.scored?.confidence)}% ${esc(g.scored?.confidenceTier)}</span>
          </div>`;
      })
      .join('');

    const html = `
      <div class="metric-grid-3">
        <div class="metric-tile">
          <div class="metric-tile-lbl">Today Verified</div>
          <div class="metric-tile-val tnum">${esc(todayRec)}</div>
          <div class="metric-tile-sub">${esc(todayPct)} WR</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">60d Priced ROI</div>
          <div class="metric-tile-val tnum" style="color:var(--accent);">${esc(pricedRoi)}</div>
          <div class="metric-tile-sub">${esc(live60d?.priced_ml_only?.record || '—')}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Active Slate</div>
          <div class="metric-tile-val tnum">${active.length}</div>
          <div class="metric-tile-sub">${esc(selectedDate || 'Today')}</div>
        </div>
      </div>

      <div class="dossier-card">
        <div class="dossier-card-title"><span>Top 3 High-Conviction Locks</span><span class="status-tag ok">Morning Brief</span></div>
        ${lockRows || '<div style="font-size:11.5px;color:var(--text-muted);">No upcoming games on this date.</div>'}
      </div>

      ${
        bestEv
          ? `<div class="dossier-card" style="border-color:var(--accent-border);cursor:pointer;" onclick="window.AlignIQPro.closeModal(); openDetailModal('${esc(bestEv.id)}');">
              <div class="dossier-card-title"><span>#1 +EV Mispricing</span><span class="status-tag ok">+${esc(bestEv.evPct)}% EV</span></div>
              <div style="font-size:12px;"><strong>${esc(bestEv.scored?.pick === 'home' ? bestEv.home?.name : bestEv.away?.name)}</strong> · ${esc(bestEv.away?.short)} @ ${esc(bestEv.home?.short)}</div>
              <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">Best Price: ${bestEv.bestPickOffer ? `${formatOdds(bestEv.bestPickOffer.ml)} on ${esc(bestEv.bestPickOffer.book)}` : 'Pending'} · 1/4 Kelly ${esc(bestEv.kellyUnits)}u</div>
            </div>`
          : ''
      }

      <button type="button" class="primary-btn" onclick="window.AlignIQPro.shareDailyRecapCard({ date: '${esc(selectedDate || '')}', todayRecord: '${esc(todayRec)}', todayPct: '${esc(todayPct)}', archiveRecord: '${esc(live60d?.record || '')}', pricedRoi: '${esc(pricedRoi)}' })">
        Share Branded Daily Recap (PNG)
      </button>
    `;

    openProModalShell('Morning Executive Digest', html);
  }

  // --- 7. PRO PLANS & LEGAL / COMPLIANCE MODALS ---

  function isProUser() {
    return Boolean(global.ALIGNIQ_IS_OWNER) || String(global.ALIGNIQ_USER_TIER || 'free').toLowerCase() === 'pro';
  }

  function openProModal() {
    const hasPro = isProUser();
    const isOwner = Boolean(global.ALIGNIQ_IS_OWNER);
    const html = `
      <div class="dense-takeaway">
        <div style="font-size:12px;color:var(--text);line-height:1.45;">
          <strong>Your Plan:</strong> ${isOwner ? '<span style="color:var(--accent);font-weight:800;">Owner (Full Pro Access)</span>' : hasPro ? '<span style="color:var(--accent);font-weight:800;">AlignIQ Pro Active</span>' : '<span style="color:var(--blue);font-weight:800;">Free Tier</span> · Upgrade to unlock Pro tools.'}
        </div>
      </div>

      <div class="dossier-card" ${!hasPro ? 'style="border-color:rgba(56,189,248,0.45);"' : ''}>
        <div class="dossier-card-title">
          <span>Free Tier</span>
          <span class="status-tag ${!hasPro ? 'ok' : 'info'}">${!hasPro ? 'Current Plan ✓' : '$0 / mo'}</span>
        </div>
        <div style="font-size:11.5px;color:var(--text-muted);line-height:1.5;">
          • Full multi-sport Slate (NBA, NFL, NHL, NCAAB, Soccer, Esports)<br/>
          • Live Kalshi, Novig &amp; DFS odds comparison<br/>
          • Public Verified Pre-Game Audit Archive &amp; Manual Tracker
        </div>
      </div>

      <div class="dossier-card" style="border-color:var(--accent-border);background:rgba(16,185,129,0.06);">
        <div class="dossier-card-title">
          <span>AlignIQ Pro</span>
          <span class="status-tag ${hasPro ? 'ok' : 'info'}">${hasPro ? 'Active ✓' : '$24.99 / mo · $179 / yr'}</span>
        </div>
        <div style="font-size:11.5px;color:var(--text);line-height:1.55;">
          ✓ Unlimited <strong>+EV &amp; Cross-Exchange Arbitrage</strong> scanner<br/>
          ✓ Full <strong>PrizePicks &amp; DFS Props</strong> with L5/L10 hit-rate charts<br/>
          ✓ <strong>1/4 Kelly</strong> bankroll sizing &amp; <strong>Auto-Graded Bet Tracker</strong><br/>
          ✓ <strong>Parlay Correlation Engine</strong> &amp; Live Mid-Game Hedge Calculator<br/>
          ✓ Full <strong>Boardroom Audit Dossiers</strong> &amp; Factor Post-Mortems
        </div>
        ${
          hasPro
            ? `<div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;">
                 <button type="button" class="secondary-btn" disabled>
                   ${isOwner ? 'Owner Pro Access Active ✓' : `AlignIQ Pro Active ✓${window.ALIGNIQ_SUBSCRIPTION?.currentPeriodEnd ? ' · Renews/Exp ' + window.ALIGNIQ_SUBSCRIPTION.currentPeriodEnd.slice(0, 10) : ''}`}
                 </button>
                 ${!isOwner && window.ALIGNIQ_SUBSCRIPTION?.source === 'stripe'
                   ? `<button type="button" class="mini-btn" style="height:34px;font-size:11.5px;" onclick="window.AlignIQPro.openStripePortal(this)">Manage or Cancel Subscription</button>`
                   : ''}
               </div>`
            : `<div style="display:flex;flex-direction:column;gap:7px;margin-top:10px;">
                 <button type="button" class="primary-btn" onclick="window.AlignIQPro.startCheckout('monthly', this)">Subscribe Monthly — $24.99 / mo</button>
                 <button type="button" class="secondary-btn" style="height:38px;font-size:12px;" onclick="window.AlignIQPro.startCheckout('annual', this)">Subscribe Annual — $179 / yr (Save 40%)</button>
                 <div id="pro-checkout-msg" style="font-size:11px;color:var(--amber);text-align:center;min-height:14px;"></div>
               </div>`
        }
      </div>
    `;
    openProModalShell('AlignIQ Plans & Membership', html);
  }

  function openLegalModal(tab = 'terms') {
    const isPrivacy = tab === 'privacy';
    const html = `
      <div style="display:flex;gap:6px;">
        <button type="button" class="mini-btn ${!isPrivacy ? 'saved' : ''}" onclick="window.AlignIQPro.openLegalModal('terms')">Terms &amp; Disclaimer</button>
        <button type="button" class="mini-btn ${isPrivacy ? 'saved' : ''}" onclick="window.AlignIQPro.openLegalModal('privacy')">Privacy &amp; Affiliates</button>
      </div>
      <div class="dossier-card" style="font-size:11.5px;color:var(--text-muted);line-height:1.55;">
        ${
          !isPrivacy
            ? `
            <strong style="color:var(--text);">Analytical &amp; Entertainment Tool Only</strong><br/>
            AlignIQ is a sports data analytics and market-research platform. AlignIQ does not accept wagers, operate a sportsbook, or guarantee financial outcomes. Historical backtests are isolated simulations and do not guarantee future results.<br/><br/>
            <strong style="color:var(--text);">Age &amp; Responsible Gaming (21+ / 18+ DFS)</strong><br/>
            Users must meet the legal age requirement in their jurisdiction (21+ for sportsbooks/exchanges, 18+ where permitted for DFS). If you or someone you know has a gambling problem, call <strong>1-800-GAMBLER</strong> or visit <a href="https://www.ncpgambling.org/" target="_blank" rel="noopener noreferrer" style="color:var(--blue);">ncpgambling.org</a>.`
            : `
            <strong style="color:var(--text);">Data &amp; Privacy</strong><br/>
            Authentication is secured via Firebase Auth and Cloudflare Edge Gateway. Personal bet tracker entries, bankroll settings, and display preferences are stored locally in your browser unless cloud sync is enabled.<br/><br/>
            <strong style="color:var(--text);">Affiliate Link Disclosure</strong><br/>
            Outbound deep links to supported prediction exchanges and DFS platforms (such as Kalshi, PrizePicks, Underdog, or Novig) may include referral parameters that help fund AlignIQ’s data infrastructure at zero extra cost to you.`
        }
      </div>
    `;
    openProModalShell('Legal, Privacy & Responsible Gaming', html);
  }

  // Initialize theme & data attributes immediately on load
  applyTheme(_prefs.theme);
  document.documentElement.setAttribute('data-exp-mode', _prefs.experienceMode);
  document.documentElement.setAttribute('data-odds-fmt', _prefs.oddsFormat);

  global.AlignIQPro = {
    VERSION,
    getPrefs: () => ({ ..._prefs }),
    savePrefs,
    applyTheme,
    formatOdds,
    appendAffiliateParams,
    openGlossary,
    openOnboardingModal,
    saveOnboarding,
    shareMatchupCard,
    shareDailyRecapCard,
    autoGradeBets,
    mountBankrollChart,
    openHedgeCalculatorModal,
    computeHedge,
    analyzeSlipCorrelations,
    openMorningDigestModal,
    isProUser,
    openProModal,
    async startCheckout(plan = 'monthly', btnEl = null) {
      const msgEl = document.getElementById('pro-checkout-msg');
      if (btnEl) btnEl.disabled = true;
      if (msgEl) msgEl.textContent = 'Opening secure Stripe Checkout...';
      try {
        const res = await window.AlignIQGateway?.createCheckoutSession?.(plan);
        if (res && res.ok && res.url) {
          window.location.href = res.url;
          return;
        }
        if (msgEl) msgEl.textContent = res?.error || 'Checkout temporarily unavailable. Please try again shortly.';
      } catch (err) {
        if (msgEl) msgEl.textContent = err?.message || 'Unable to start checkout.';
      }
      if (btnEl) btnEl.disabled = false;
    },
    async openStripePortal(btnEl = null) {
      if (btnEl) btnEl.disabled = true;
      try {
        const res = await window.AlignIQGateway?.openBillingPortal?.();
        if (res && res.ok && res.url) {
          window.location.href = res.url;
          return;
        }
        if (window.showToast) window.showToast(res?.error || 'Unable to open billing portal.');
      } catch {}
      if (btnEl) btnEl.disabled = false;
    },
    openLegalModal,
    closeModal: closeProModalShell
  };
})(typeof window !== 'undefined' ? window : globalThis);
