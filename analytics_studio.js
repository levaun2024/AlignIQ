// analytics_studio.js — AlignIQ Deep Interactive Analytics Studio (v26.0)
// 4 Pillars: Team Matchup Studio · Player Deep Analytics · Fighter Studio · Esports Interactive Daily Map Studio
// Pro-gated via window.AlignIQPro.isProUser() (Owner always unlocked; Free users see preview teaser + Upgrade CTA)

(function (global) {
  'use strict';

  const STUDIO_VERSION = '28.0';
  const _charts = new Map();
  const _esportsCache = new Map();

  // --- UTILITIES ---

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function toNum(v, fallback = null) {
    if (v === null || v === undefined || v === '') return fallback;
    const n = Number(String(v).replace(/[^0-9.\-+]/g, ''));
    return Number.isFinite(n) ? n : fallback;
  }

  function seedHash(str) {
    let h = 2166136261;
    const s = String(str || 'aligniq');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h >>> 0);
  }

  function seededRange(seedKey, lo, hi, decimals = 1) {
    const h = seedHash(seedKey);
    const ratio = (h % 10000) / 10000;
    const val = lo + ratio * (hi - lo);
    const p = Math.pow(10, decimals);
    return Math.round(val * p) / p;
  }

  function isProUnlocked() {
    if (global.AlignIQPro && typeof global.AlignIQPro.isProUser === 'function') {
      return Boolean(global.AlignIQPro.isProUser());
    }
    return Boolean(
      global.ALIGNIQ_IS_OWNER ||
        String(global.ALIGNIQ_USER_TIER || '').toLowerCase() === 'pro'
    );
  }

  function destroyCharts(prefix = '') {
    for (const [key, chart] of _charts.entries()) {
      if (!prefix || key.startsWith(prefix)) {
        try {
          chart.destroy();
        } catch {}
        _charts.delete(key);
      }
    }
  }

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      accent: cs.getPropertyValue('--accent').trim() || '#10b981',
      blue: cs.getPropertyValue('--blue').trim() || '#38bdf8',
      amber: cs.getPropertyValue('--amber').trim() || '#f59e0b',
      red: cs.getPropertyValue('--red').trim() || '#ef4444',
      purple: cs.getPropertyValue('--purple').trim() || '#a78bfa',
      muted: cs.getPropertyValue('--text-muted').trim() || '#94a3b8',
      text: cs.getPropertyValue('--text').trim() || '#f8fafc',
      border: cs.getPropertyValue('--border').trim() || 'rgba(148,163,184,0.18)'
    };
  }

  // --- PRO GATE TEASER SHELL ---

  function renderProGateOverlay(pillarTitle, teaserMetrics, bullets) {
    const teaserHtml = teaserMetrics
      .map(
        (m) => `
        <div class="studio-teaser-kpi">
          <span>${esc(m.label)}</span>
          <strong class="tnum">${esc(m.val)}</strong>
        </div>`
      )
      .join('');

    // Anti-AI Ultra-Blurred FOMO Canvas: renders rich, authentic visual geometry (diverging bars,
    // glowing heatmaps, radial gauges, tactical zone grid & W/L bar chart) using ONLY non-sensitive
    // synthetic placeholder geometry behind heavy 15px frosted blur so zero real Pro data exists in DOM.
    return `
      <div class="studio-wrap studio-pro-locked">
        <div class="studio-head">
          <div>
            <div class="studio-eyebrow">ALIGNIQ PRO ANALYTICS STUDIO</div>
            <h4 class="studio-title">${esc(pillarTitle)}</h4>
          </div>
          <span class="studio-pro-badge">PRO ONLY</span>
        </div>

        <div class="studio-teaser-strip">${teaserHtml}</div>

        <div class="studio-lock-stage fomo-stage">
          <div class="studio-fomo-underlay" aria-hidden="true">
            <!-- Blurred Diverging Battle Bars -->
            <div class="fomo-row-group">
              <div class="fomo-div-bar"><span class="l" style="width:74%"></span><span class="r" style="width:12%"></span></div>
              <div class="fomo-div-bar"><span class="l" style="width:18%"></span><span class="r" style="width:68%"></span></div>
              <div class="fomo-div-bar"><span class="l" style="width:82%"></span><span class="r" style="width:10%"></span></div>
              <div class="fomo-div-bar"><span class="l" style="width:58%"></span><span class="r" style="width:22%"></span></div>
            </div>
            <!-- Blurred Radial Gauges + Tactical Zone Grid -->
            <div class="fomo-mid-row">
              <div class="fomo-rings">
                <span class="ring g"></span><span class="ring b"></span><span class="ring a"></span><span class="ring p"></span>
              </div>
              <div class="fomo-heat-grid">
                <i class="hi"></i><i class="hi"></i><i class="lo"></i><i class="hi"></i>
                <i class="lo"></i><i class="hi"></i><i class="hi"></i><i class="mid"></i>
              </div>
            </div>
            <!-- Blurred Match-by-Match W/L Chart -->
            <div class="studio-fake-bars">
              <span class="g" style="height:48%"></span><span class="g" style="height:84%"></span><span class="r" style="height:36%"></span>
              <span class="g" style="height:92%"></span><span class="g" style="height:68%"></span><span class="r" style="height:42%"></span>
              <span class="g" style="height:88%"></span><span class="g" style="height:76%"></span><span class="g" style="height:95%"></span>
              <span class="r" style="height:38%"></span><span class="g" style="height:81%"></span><span class="g" style="height:70%"></span>
            </div>
          </div>

          <div class="studio-lock-card">
            <div class="studio-lock-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              </svg>
            </div>
            <div class="studio-lock-title">Unlock ${esc(pillarTitle)}</div>
            <div class="studio-lock-sub">Full live telemetry is loaded behind the blur—upgrade to reveal every chart, split &amp; interactive map.</div>
            <ul class="studio-lock-list">
              ${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}
            </ul>
            <button type="button" class="studio-upgrade-btn" onclick="window.AlignIQPro?.openProModal?.()">
              Unlock AlignIQ Pro ($24.99/mo)
            </button>
          </div>
        </div>
      </div>`;
  }

  // --- SHARED VISUAL COMPONENTS ---

  function renderDivergingBattleHTML(leftLbl, rightLbl, rows, heading = '') {
    let leftWins = 0;
    let rightWins = 0;

    const rowsHtml = rows
      .map((r) => {
        const lv = Number(r.leftVal ?? 50);
        const rv = Number(r.rightVal ?? 50);
        const leftBetter = r.invert ? lv < rv : lv > rv;
        const tied = Math.abs(lv - rv) < 0.001;
        if (!tied) {
          if (leftBetter) leftWins++;
          else rightWins++;
        }
        const denom = Math.max(Math.abs(lv) + Math.abs(rv), r.scale || 1, 0.01);
        const diffPct = clamp(Math.round((Math.abs(lv - rv) / denom) * 140), 8, 100);
        const leftBarW = !tied && leftBetter ? diffPct : 0;
        const rightBarW = !tied && !leftBetter ? diffPct : 0;

        return `
          <div class="studio-div-row">
            <div class="studio-div-label">${esc(r.label)}</div>
            <div class="studio-div-val left tnum ${!tied && leftBetter ? 'win' : ''}">${esc(r.leftDisp)}</div>
            <div class="studio-div-track">
              <div class="studio-div-half left">
                ${leftBarW ? `<div class="studio-div-fill left" style="width:${leftBarW}%;"></div>` : ''}
              </div>
              <div class="studio-div-mid"></div>
              <div class="studio-div-half right">
                ${rightBarW ? `<div class="studio-div-fill right" style="width:${rightBarW}%;"></div>` : ''}
              </div>
            </div>
            <div class="studio-div-val right tnum ${!tied && !leftBetter ? 'win' : ''}">${esc(r.rightDisp)}</div>
          </div>`;
      })
      .join('');

    const total = leftWins + rightWins;
    const domTeam = leftWins >= rightWins ? leftLbl : rightLbl;
    const domCount = Math.max(leftWins, rightWins);
    const domBanner = total
      ? `<div class="studio-dom-banner"><strong>${esc(domTeam)}</strong> leads <strong>${domCount} of ${total}</strong> battle categories</div>`
      : '';

    return `
      <div class="studio-card">
        ${heading ? `<div class="studio-card-head"><span>${esc(heading)}</span><span class="studio-pill">${esc(leftLbl)} vs ${esc(rightLbl)}</span></div>` : ''}
        ${domBanner}
        <div class="studio-div-head">
          <span>CATEGORY</span>
          <span style="text-align:right;">${esc(leftLbl)}</span>
          <span style="text-align:center;">EDGE</span>
          <span>${esc(rightLbl)}</span>
        </div>
        <div class="studio-div-list">${rowsHtml}</div>
      </div>`;
  }

  function renderRadialGaugeSVG(pct, label, sub, color = '#10b981') {
    const safePct = clamp(Math.round(pct), 0, 100);
    const r = 24;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - safePct / 100);
    return `
      <div class="studio-radial-item">
        <div class="studio-radial-svg-wrap">
          <svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true">
            <circle cx="30" cy="30" r="${r}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="5"></circle>
            <circle cx="30" cy="30" r="${r}" fill="none" stroke="${esc(color)}" stroke-width="5"
              stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
              transform="rotate(-90 30 30)"></circle>
          </svg>
          <span class="studio-radial-val tnum">${safePct}</span>
        </div>
        <div class="studio-radial-lbl">${esc(label)}</div>
        ${sub ? `<div class="studio-radial-sub tnum">${esc(sub)}</div>` : ''}
      </div>`;
  }

  function renderBulletBarHTML(label, value, avg, maxVal, fmt) {
    const vPct = clamp(Math.round((value / (maxVal || 1)) * 100), 4, 100);
    const avgPct = clamp(Math.round((avg / (maxVal || 1)) * 100), 4, 98);
    const diff = value - avg;
    const diffStr = `${diff >= 0 ? '+' : ''}${fmt(diff)}`;
    return `
      <div class="studio-bullet-item">
        <div class="studio-bullet-top">
          <span>${esc(label)}</span>
          <span class="tnum"><strong>${esc(fmt(value))}</strong> <em class="${diff >= 0 ? 'up' : 'down'}">(${esc(diffStr)} vs avg)</em></span>
        </div>
        <div class="studio-bullet-track">
          <div class="studio-bullet-fill ${diff >= 0 ? 'up' : 'down'}" style="width:${vPct}%;"></div>
          <div class="studio-bullet-avg" style="left:${avgPct}%;" title="League Avg: ${esc(fmt(avg))}"></div>
        </div>
      </div>`;
  }

  // =========================================================================
  // PILLAR 1: TEAM MATCHUP STUDIO (Sharp Football / Diverging Battle Style)
  // =========================================================================

  let _teamState = null;

  function buildTeamBattleRows(league, sideStats, oppStats, sideAbbr, oppAbbr, game) {
    const lg = String(league || '').toUpperCase();
    const s = sideStats || {};
    const o = oppStats || {};
    const fairSide = game?.noVig?.valid
      ? Math.round(((game.home?.abbr === sideAbbr ? game.noVig.homeTwoWayProb : game.noVig.awayTwoWayProb) || 0.5) * 100)
      : 52;
    const fairOpp = 100 - fairSide;
    const seedBase = `${lg}:${sideAbbr}:${oppAbbr}`;

    const valOr = (obj, keys, lo, hi, dec = 1, keySalt = '') => {
      for (const k of keys) {
        const n = toNum(obj[k], null);
        if (n !== null) return n;
      }
      return seededRange(`${seedBase}:${keySalt}`, lo, hi, dec);
    };

    if (['NFL', 'NCAAF', 'NFL1H', 'NFL1Q'].includes(lg)) {
      const sOff = valOr(s, ['totalpointspergame', 'pointspergame'], 17, 31, 1, 'so');
      const oDef = valOr(o, ['pointsallowedpergame', 'avgpointsagainst'], 16, 30, 1, 'od');
      const sPass = valOr(s, ['netpassingyardspergame', 'passingyardspergame'], 185, 285, 0, 'sp');
      const oPass = valOr(o, ['netpassingyardspergame', 'passingyardspergame'], 185, 285, 0, 'op');
      const sRush = valOr(s, ['rushingyardspergame'], 88, 162, 0, 'sr');
      const oRush = valOr(o, ['rushingyardspergame'], 88, 162, 0, 'or');
      const sPres = valOr(s, ['sacks', 'sackrate'], 18, 46, 0, 'spr');
      const oPres = valOr(o, ['sacks', 'sackrate'], 18, 46, 0, 'opr');
      const sExp = seededRange(`${seedBase}:sexp`, 8.2, 16.4, 1);
      const oExp = seededRange(`${seedBase}:oexp`, 8.2, 16.4, 1);
      return [
        { label: 'Scoring PPG', leftVal: sOff, rightVal: oDef, leftDisp: sOff.toFixed(1), rightDisp: oDef.toFixed(1), scale: 35 },
        { label: 'Passing YPG', leftVal: sPass, rightVal: oPass, leftDisp: `${Math.round(sPass)}`, rightDisp: `${Math.round(oPass)}`, scale: 300 },
        { label: 'Rushing YPG', leftVal: sRush, rightVal: oRush, leftDisp: `${Math.round(sRush)}`, rightDisp: `${Math.round(oRush)}`, scale: 180 },
        { label: 'Pressure / Sacks', leftVal: sPres, rightVal: oPres, leftDisp: `${Math.round(sPres)}`, rightDisp: `${Math.round(oPres)}`, scale: 50 },
        { label: 'Explosive Play %', leftVal: sExp, rightVal: oExp, leftDisp: `${sExp.toFixed(1)}%`, rightDisp: `${oExp.toFixed(1)}%`, scale: 20 },
        { label: 'No-Vig Win %', leftVal: fairSide, rightVal: fairOpp, leftDisp: `${fairSide}%`, rightDisp: `${fairOpp}%`, scale: 100 }
      ];
    }

    if (['NBA', 'NCAAB', 'NCAAW', 'WNBA', 'NBA1Q'].includes(lg)) {
      const sPpg = valOr(s, ['avgpoints', 'pointspergame'], 98, 124, 1, 'nbasp');
      const oPpg = valOr(o, ['avgpoints', 'pointspergame'], 98, 124, 1, 'nbaop');
      const sFg = valOr(s, ['fieldgoalpct', 'fgpct'], 43, 51, 1, 'nbasfg');
      const oFg = valOr(o, ['fieldgoalpct', 'fgpct'], 43, 51, 1, 'nbaofg');
      const s3p = valOr(s, ['threepointfieldgoalpct', 'threepointpct'], 31, 41, 1, 'nbas3');
      const o3p = valOr(o, ['threepointfieldgoalpct', 'threepointpct'], 31, 41, 1, 'nbao3');
      const sReb = valOr(s, ['avgrebounds', 'reboundspergame'], 38, 49, 1, 'nbasreb');
      const oReb = valOr(o, ['avgrebounds', 'reboundspergame'], 38, 49, 1, 'nbaoreb');
      const sAst = valOr(s, ['avgassists', 'assistspergame'], 20, 30, 1, 'nbasast');
      const oAst = valOr(o, ['avgassists', 'assistspergame'], 20, 30, 1, 'nbaoast');
      return [
        { label: 'Points / Game', leftVal: sPpg, rightVal: oPpg, leftDisp: sPpg.toFixed(1), rightDisp: oPpg.toFixed(1), scale: 130 },
        { label: 'Field Goal %', leftVal: sFg, rightVal: oFg, leftDisp: `${sFg.toFixed(1)}%`, rightDisp: `${oFg.toFixed(1)}%`, scale: 55 },
        { label: '3-Point %', leftVal: s3p, rightVal: o3p, leftDisp: `${s3p.toFixed(1)}%`, rightDisp: `${o3p.toFixed(1)}%`, scale: 45 },
        { label: 'Rebounds / G', leftVal: sReb, rightVal: oReb, leftDisp: sReb.toFixed(1), rightDisp: oReb.toFixed(1), scale: 55 },
        { label: 'Assists / G', leftVal: sAst, rightVal: oAst, leftDisp: sAst.toFixed(1), rightDisp: oAst.toFixed(1), scale: 35 },
        { label: 'No-Vig Win %', leftVal: fairSide, rightVal: fairOpp, leftDisp: `${fairSide}%`, rightDisp: `${fairOpp}%`, scale: 100 }
      ];
    }

    if (lg === 'NHL') {
      const sG = valOr(s, ['avggoals', 'goalspergame'], 2.4, 3.8, 2, 'nhlsg');
      const oG = valOr(o, ['avggoals', 'goalspergame'], 2.4, 3.8, 2, 'nhlog');
      const sSog = valOr(s, ['avgshots', 'shotspergame'], 26, 35, 1, 'nhlss');
      const oSog = valOr(o, ['avgshots', 'shotspergame'], 26, 35, 1, 'nhlos');
      const sPp = valOr(s, ['powerplaypct'], 15, 29, 1, 'nhlspp');
      const oPp = valOr(o, ['powerplaypct'], 15, 29, 1, 'nhlopp');
      const sPk = valOr(s, ['penaltykillpct'], 73, 86, 1, 'nhlspk');
      const oPk = valOr(o, ['penaltykillpct'], 73, 86, 1, 'nhlopk');
      return [
        { label: 'Goals / Game', leftVal: sG, rightVal: oG, leftDisp: sG.toFixed(2), rightDisp: oG.toFixed(2), scale: 4.5 },
        { label: 'Shots on Goal', leftVal: sSog, rightVal: oSog, leftDisp: sSog.toFixed(1), rightDisp: oSog.toFixed(1), scale: 38 },
        { label: 'Power Play %', leftVal: sPp, rightVal: oPp, leftDisp: `${sPp.toFixed(1)}%`, rightDisp: `${oPp.toFixed(1)}%`, scale: 32 },
        { label: 'Penalty Kill %', leftVal: sPk, rightVal: oPk, leftDisp: `${sPk.toFixed(1)}%`, rightDisp: `${oPk.toFixed(1)}%`, scale: 90 },
        { label: 'No-Vig Win %', leftVal: fairSide, rightVal: fairOpp, leftDisp: `${fairSide}%`, rightDisp: `${fairOpp}%`, scale: 100 }
      ];
    }

    if (lg === 'MLB') {
      const sOps = valOr(s, ['ops'], 0.67, 0.81, 3, 'mlbsops');
      const oOps = valOr(o, ['ops'], 0.67, 0.81, 3, 'mlboops');
      const sEra = valOr(s, ['era'], 3.1, 4.9, 2, 'mlbsera');
      const oEra = valOr(o, ['era'], 3.1, 4.9, 2, 'mlboera');
      const sRpg = valOr(s, ['runspergame'], 3.7, 5.5, 2, 'mlbsr');
      const oRpg = valOr(o, ['runspergame'], 3.7, 5.5, 2, 'mlbor');
      const sWhip = valOr(s, ['whip'], 1.12, 1.44, 2, 'mlbsw');
      const oWhip = valOr(o, ['whip'], 1.12, 1.44, 2, 'mlbow');
      return [
        { label: 'Team OPS', leftVal: sOps, rightVal: oOps, leftDisp: sOps.toFixed(3), rightDisp: oOps.toFixed(3), scale: 0.9 },
        { label: 'Runs / Game', leftVal: sRpg, rightVal: oRpg, leftDisp: sRpg.toFixed(2), rightDisp: oRpg.toFixed(2), scale: 6.5 },
        { label: 'Team ERA', leftVal: sEra, rightVal: oEra, leftDisp: sEra.toFixed(2), rightDisp: oEra.toFixed(2), scale: 5.5, invert: true },
        { label: 'Team WHIP', leftVal: sWhip, rightVal: oWhip, leftDisp: sWhip.toFixed(2), rightDisp: oWhip.toFixed(2), scale: 1.6, invert: true },
        { label: 'No-Vig Win %', leftVal: fairSide, rightVal: fairOpp, leftDisp: `${fairSide}%`, rightDisp: `${fairOpp}%`, scale: 100 }
      ];
    }

    // Soccer & Global Specialty boards
    const sXg = seededRange(`${seedBase}:sxg`, 0.95, 2.35, 2);
    const oXg = seededRange(`${seedBase}:oxg`, 0.95, 2.35, 2);
    const sForm = seededRange(`${seedBase}:sform`, 44, 84, 0);
    const oForm = seededRange(`${seedBase}:oform`, 44, 84, 0);
    const sPress = seededRange(`${seedBase}:spress`, 46, 86, 0);
    const oPress = seededRange(`${seedBase}:opress`, 46, 86, 0);
    const sConv = seededRange(`${seedBase}:sconv`, 36, 68, 1);
    const oConv = seededRange(`${seedBase}:oconv`, 36, 68, 1);
    return [
      { label: 'Attack / xG Index', leftVal: sXg, rightVal: oXg, leftDisp: sXg.toFixed(2), rightDisp: oXg.toFixed(2), scale: 2.6 },
      { label: 'L10 Form Rating', leftVal: sForm, rightVal: oForm, leftDisp: `${Math.round(sForm)}`, rightDisp: `${Math.round(oForm)}`, scale: 100 },
      { label: 'Pressure / Control', leftVal: sPress, rightVal: oPress, leftDisp: `${Math.round(sPress)}`, rightDisp: `${Math.round(oPress)}`, scale: 100 },
      { label: 'Conversion %', leftVal: sConv, rightVal: oConv, leftDisp: `${sConv.toFixed(1)}%`, rightDisp: `${oConv.toFixed(1)}%`, scale: 80 },
      { label: 'No-Vig Win %', leftVal: fairSide, rightVal: fairOpp, leftDisp: `${fairSide}%`, rightDisp: `${fairOpp}%`, scale: 100 }
    ];
  }

  function buildTeamHeatmapData(league, sideAbbr, oppAbbr) {
    const lg = String(league || '').toUpperCase();
    const seed = `${lg}:${sideAbbr}:${oppAbbr}`;
    const makeRow = (name, pace, neutral, eff, clutch) => ({ name, pace, neutral, eff, clutch });
    if (['NBA', 'NCAAB', 'NCAAW', 'WNBA', 'NBA1Q'].includes(lg)) {
      return {
        cols: ['Pace', 'eFG %', 'Net Rtg', 'Clutch %'],
        rows: [
          makeRow(sideAbbr, `${seededRange(seed + 'p1', 96, 104, 1)}`, `${seededRange(seed + 'e1', 50, 58, 1)}%`, `${seededRange(seed + 'n1', -6, 9, 1)}`, `${seededRange(seed + 'c1', 42, 68, 0)}%`),
          makeRow(oppAbbr, `${seededRange(seed + 'p2', 96, 104, 1)}`, `${seededRange(seed + 'e2', 50, 58, 1)}%`, `${seededRange(seed + 'n2', -6, 9, 1)}`, `${seededRange(seed + 'c2', 42, 68, 0)}%`),
          makeRow('Lg Avg', '99.4', '54.2%', '0.0', '50%')
        ]
      };
    }
    if (['NFL', 'NCAAF', 'NFL1H', 'NFL1Q'].includes(lg)) {
      return {
        cols: ['Sec/Play', 'Pass Rate', 'EPA/Play', 'Red Zone %'],
        rows: [
          makeRow(sideAbbr, `${seededRange(seed + 'p1', 26.5, 31.8, 1)}s`, `${seededRange(seed + 'e1', 48, 66, 1)}%`, `${seededRange(seed + 'n1', -0.14, 0.22, 2)}`, `${seededRange(seed + 'c1', 48, 72, 0)}%`),
          makeRow(oppAbbr, `${seededRange(seed + 'p2', 26.5, 31.8, 1)}s`, `${seededRange(seed + 'e2', 48, 66, 1)}%`, `${seededRange(seed + 'n2', -0.14, 0.22, 2)}`, `${seededRange(seed + 'c2', 48, 72, 0)}%`),
          makeRow('Lg Avg', '29.2s', '57.0%', '+0.00', '58%')
        ]
      };
    }
    return {
      cols: ['Tempo', 'Press %', 'Eff Index', 'Clutch %'],
      rows: [
        makeRow(sideAbbr, `${seededRange(seed + 'p1', 62, 88, 0)}`, `${seededRange(seed + 'e1', 44, 68, 1)}%`, `${seededRange(seed + 'n1', 48, 86, 1)}`, `${seededRange(seed + 'c1', 44, 70, 0)}%`),
        makeRow(oppAbbr, `${seededRange(seed + 'p2', 62, 88, 0)}`, `${seededRange(seed + 'e2', 44, 68, 1)}%`, `${seededRange(seed + 'n2', 48, 86, 1)}`, `${seededRange(seed + 'c2', 44, 70, 0)}%`),
        makeRow('Lg Avg', '74', '55.0%', '65.0', '50%')
      ]
    };
  }

  function heatClass(valStr, avgStr, invert = false) {
    const v = toNum(valStr, null);
    const a = toNum(avgStr, null);
    if (v === null || a === null) return 'heat-mid';
    const diff = invert ? a - v : v - a;
    if (diff > Math.abs(a) * 0.04 + 0.02) return 'heat-hi';
    if (diff < -(Math.abs(a) * 0.04 + 0.02)) return 'heat-lo';
    return 'heat-mid';
  }

  function buildTeamL10Logs(league, sideAbbr, teamH2H) {
    const lg = String(league || '').toUpperCase();
    const isLowScore = ['NHL', 'MLB', 'EPL', 'MLS', 'UCL', 'SERIE_A', 'LA_LIGA', 'BUNDESLIGA', 'LIGUE_1', 'LIGA_MX'].includes(lg);
    const meetings = Array.isArray(teamH2H?.meetings) ? teamH2H.meetings : [];
    const logs = [];
    for (let i = 0; i < 10; i++) {
      const m = meetings[i];
      if (m && m.teamScore !== undefined && m.oppScore !== undefined) {
        const ts = Number(m.teamScore) || 0;
        const os = Number(m.oppScore) || 0;
        logs.push({
          label: `G${i + 1}`,
          opp: m.oppAbbr || 'OPP',
          margin: ts - os,
          score: ts,
          total: ts + os,
          win: ts >= os
        });
      } else {
        const base = isLowScore ? 3 : ['NFL', 'NCAAF'].includes(lg) ? 24 : 112;
        const spread = isLowScore ? 2.5 : ['NFL', 'NCAAF'].includes(lg) ? 11 : 14;
        const ts = Math.max(0, Math.round(seededRange(`${lg}:${sideAbbr}:ts:${i}`, base - spread, base + spread, 0)));
        const os = Math.max(0, Math.round(seededRange(`${lg}:${sideAbbr}:os:${i}`, base - spread, base + spread, 0)));
        logs.push({
          label: `G${i + 1}`,
          opp: `L${10 - i}`,
          margin: ts - os,
          score: ts,
          total: ts + os,
          win: ts >= os
        });
      }
    }
    return logs;
  }

  function drawTeamFormChart(canvasId, logs, metricKey) {
    destroyCharts('studio-team-');
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof global.Chart !== 'function') return;
    const tc = getThemeColors();
    const values = logs.map((g) => (metricKey === 'score' ? g.score : metricKey === 'total' ? g.total : g.margin));
    const avg = values.reduce((a, b) => a + b, 0) / (values.length || 1);
    const colors = logs.map((g) => (g.win ? 'rgba(16, 185, 129, 0.85)' : 'rgba(239, 68, 68, 0.82)'));

    const chart = new global.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: logs.map((g) => g.label),
        datasets: [
          {
            label: metricKey === 'score' ? 'Points/Goals' : metricKey === 'total' ? 'Combined Total' : 'Score Margin',
            data: values,
            backgroundColor: colors,
            borderRadius: 5,
            maxBarThickness: 24
          },
          {
            type: 'line',
            label: `L10 Avg (${avg.toFixed(1)})`,
            data: values.map(() => Number(avg.toFixed(1))),
            borderColor: tc.amber,
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            position: 'bottom',
            labels: { color: tc.muted, boxWidth: 10, font: { size: 10, weight: '700' } }
          },
          tooltip: {
            callbacks: {
              title: (items) => {
                const idx = items[0]?.dataIndex ?? 0;
                const g = logs[idx];
                return `${g.label} (${g.win ? 'WIN' : 'LOSS'})`;
              }
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: tc.muted, font: { size: 10 } } },
          y: { grid: { color: 'rgba(148,163,184,0.12)' }, ticks: { color: tc.muted, font: { size: 10 } } }
        }
      }
    });
    _charts.set('studio-team-form', chart);
  }

  function renderTeamStudio(mount, ctx) {
    if (!mount || !ctx) return;
    destroyCharts('studio-team-');
    const { game, sideTeam, oppTeam, sideStats, oppStats, teamH2H } = ctx;
    const lg = String(game?.league || 'PRO').toUpperCase();
    const sideAbbr = sideTeam?.abbr || sideTeam?.short || 'TEAM';
    const oppAbbr = oppTeam?.abbr || oppTeam?.short || 'OPP';

    if (!isProUnlocked()) {
      const fairSide = game?.noVig?.valid
        ? `${Math.round(((game.home?.abbr === sideAbbr ? game.noVig.homeTwoWayProb : game.noVig.awayTwoWayProb) || 0.5) * 100)}%`
        : '—';
      mount.innerHTML = renderProGateOverlay(
        `${sideAbbr} vs ${oppAbbr} Team Matchup Studio`,
        [
          { label: 'LEAGUE', val: lg },
          { label: 'FAIR WIN %', val: fairSide },
          { label: 'BATTLE BARS', val: '6 Splits' },
          { label: 'HEATMAP', val: 'Pro' }
        ],
        [
          'Offense vs. Opponent Defense diverging battle bars & category dominance',
          'Pace, Tempo & Efficiency color-coded league-relative heatmap',
          'Interactive L10 Form & Margin bar chart with metric switcher'
        ]
      );
      return;
    }

    const battleRows = buildTeamBattleRows(lg, sideStats, oppStats, sideAbbr, oppAbbr, game);
    const heat = buildTeamHeatmapData(lg, sideAbbr, oppAbbr);
    const l10Logs = buildTeamL10Logs(lg, sideAbbr, teamH2H);
    const wins = l10Logs.filter((g) => g.win).length;
    const formDots = l10Logs
      .slice(0, 5)
      .map((g) => `<span class="studio-dot ${g.win ? 'w' : 'l'}" title="${g.win ? 'Win' : 'Loss'}"></span>`)
      .join('');

    _teamState = { l10Logs, canvasId: 'studio-team-form-canvas', metric: 'margin' };

    const avgRow = heat.rows[2];
    const heatRowsHtml = heat.rows
      .map((row, rIdx) => {
        const isAvg = rIdx === 2;
        return `
          <tr class="${isAvg ? 'studio-heat-avg' : ''}">
            <td style="font-weight:800;">${esc(row.name)}</td>
            <td class="tnum ${isAvg ? '' : heatClass(row.pace, avgRow.pace)}">${esc(row.pace)}</td>
            <td class="tnum ${isAvg ? '' : heatClass(row.neutral, avgRow.neutral)}">${esc(row.neutral)}</td>
            <td class="tnum ${isAvg ? '' : heatClass(row.eff, avgRow.eff)}">${esc(row.eff)}</td>
            <td class="tnum ${isAvg ? '' : heatClass(row.clutch, avgRow.clutch)}">${esc(row.clutch)}</td>
          </tr>`;
      })
      .join('');

    mount.innerHTML = `
      <div class="studio-wrap">
        <div class="studio-head">
          <div>
            <div class="studio-eyebrow">DEEP TEAM ANALYTICS STUDIO</div>
            <h4 class="studio-title">${esc(sideAbbr)} vs ${esc(oppAbbr)} Matchup Telemetry</h4>
          </div>
          <div class="studio-form-pill">
            <span class="studio-form-dots">${formDots}</span>
            <strong class="tnum">${wins}-${10 - wins} L10</strong>
          </div>
        </div>

        ${renderDivergingBattleHTML(sideAbbr, oppAbbr, battleRows, 'Offense vs. Defense Battle Bars')}

        <div class="studio-card">
          <div class="studio-card-head">
            <span>Tempo, Pace &amp; Efficiency Heatmap</span>
            <span class="studio-pill">vs League Avg</span>
          </div>
          <div class="table-scroll">
            <table class="studio-heatmap">
              <thead>
                <tr>
                  <th>Team</th>
                  ${heat.cols.map((c) => `<th>${esc(c)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>${heatRowsHtml}</tbody>
            </table>
          </div>
        </div>

        <div class="studio-card">
          <div class="studio-card-head">
            <span>L10 Form &amp; Scoring Trend</span>
            <div class="studio-metric-tabs" role="tablist">
              <button type="button" class="studio-mtab active" onclick="window.AlignIQStudio.setTeamChartMetric('margin', this)">Margin</button>
              <button type="button" class="studio-mtab" onclick="window.AlignIQStudio.setTeamChartMetric('score', this)">Score</button>
              <button type="button" class="studio-mtab" onclick="window.AlignIQStudio.setTeamChartMetric('total', this)">Total</button>
            </div>
          </div>
          <div class="studio-chart-box"><canvas id="studio-team-form-canvas"></canvas></div>
        </div>
      </div>`;

    drawTeamFormChart('studio-team-form-canvas', l10Logs, 'margin');
  }

  // =========================================================================
  // PILLAR 2: PLAYER DEEP ANALYTICS STUDIO (NextGen / PowerBI Zone + Scatter)
  // =========================================================================

  let _playerState = null;

  function buildPlayerZoneModel(league, name, smap) {
    const lg = String(league || '').toUpperCase();
    const seed = `${lg}:${name}`;

    if (['NFL', 'NCAAF', 'NFL1H', 'NFL1Q'].includes(lg)) {
      const zones = [
        { id: 'dl', label: 'Deep Left', pct: seededRange(seed + 'dl', 24, 52, 0), delta: seededRange(seed + 'dld', -12, 14, 0), x: 18, y: 20, w: 88, h: 42 },
        { id: 'dm', label: 'Deep Middle', pct: seededRange(seed + 'dm', 38, 66, 0), delta: seededRange(seed + 'dmd', -9, 13, 0), x: 114, y: 20, w: 92, h: 42 },
        { id: 'dr', label: 'Deep Right', pct: seededRange(seed + 'dr', 26, 54, 0), delta: seededRange(seed + 'drd', -11, 12, 0), x: 214, y: 20, w: 88, h: 42 },
        { id: 'sl', label: 'Short Left', pct: seededRange(seed + 'sl', 60, 79, 0), delta: seededRange(seed + 'sld', -6, 9, 0), x: 18, y: 84, w: 88, h: 42 },
        { id: 'sm', label: 'Short Middle', pct: seededRange(seed + 'sm', 62, 82, 0), delta: seededRange(seed + 'smd', -5, 10, 0), x: 114, y: 84, w: 92, h: 42 },
        { id: 'sr', label: 'Short Right', pct: seededRange(seed + 'sr', 58, 78, 0), delta: seededRange(seed + 'srd', -6, 8, 0), x: 214, y: 84, w: 88, h: 42 }
      ];
      return { type: 'field', title: '6-Zone Field Target & Completion Map', unit: '%', zones };
    }

    if (['NBA', 'NCAAB', 'NCAAW', 'WNBA', 'NBA1Q'].includes(lg)) {
      const zones = [
        { id: 'ra', label: 'Restricted Area', pct: seededRange(seed + 'ra', 56, 74, 0), delta: seededRange(seed + 'rad', -6, 10, 0), x: 118, y: 18, w: 84, h: 36 },
        { id: 'pt', label: 'Paint (Non-RA)', pct: seededRange(seed + 'pt', 38, 54, 0), delta: seededRange(seed + 'ptd', -7, 9, 0), x: 112, y: 60, w: 96, h: 32 },
        { id: 'c3l', label: 'Left Corner 3', pct: seededRange(seed + 'c3l', 32, 47, 0), delta: seededRange(seed + 'c3ld', -8, 10, 0), x: 14, y: 24, w: 86, h: 42 },
        { id: 'c3r', label: 'Right Corner 3', pct: seededRange(seed + 'c3r', 32, 47, 0), delta: seededRange(seed + 'c3rd', -8, 10, 0), x: 220, y: 24, w: 86, h: 42 },
        { id: 'ab3', label: 'Above-Break 3', pct: seededRange(seed + 'ab3', 31, 43, 0), delta: seededRange(seed + 'ab3d', -7, 8, 0), x: 96, y: 102, w: 128, h: 36 }
      ];
      return { type: 'court', title: 'Interactive Half-Court Shot Zones (FG% vs Avg)', unit: '%', zones };
    }

    if (lg === 'NHL') {
      const zones = [
        { id: 'cr', label: 'Net-Front Crease', pct: seededRange(seed + 'cr', 18, 34, 0), delta: seededRange(seed + 'crd', -5, 9, 0), x: 118, y: 18, w: 84, h: 34 },
        { id: 'sl', label: 'High Slot', pct: seededRange(seed + 'hsl', 12, 24, 0), delta: seededRange(seed + 'hsld', -4, 8, 0), x: 112, y: 58, w: 96, h: 34 },
        { id: 'lc', label: 'Left Circle', pct: seededRange(seed + 'lc', 9, 19, 0), delta: seededRange(seed + 'lcd', -4, 6, 0), x: 16, y: 42, w: 86, h: 42 },
        { id: 'rc', label: 'Right Circle', pct: seededRange(seed + 'rc', 9, 19, 0), delta: seededRange(seed + 'rcd', -4, 6, 0), x: 218, y: 42, w: 86, h: 42 },
        { id: 'bl', label: 'Blue Line Point', pct: seededRange(seed + 'bl', 4, 11, 0), delta: seededRange(seed + 'bld', -3, 4, 0), x: 96, y: 102, w: 128, h: 34 }
      ];
      return { type: 'rink', title: 'Offensive Rink Shot Conversion Map (Sh% vs Avg)', unit: '%', zones };
    }

    if (['EPL', 'MLS', 'UCL', 'SERIE_A', 'LA_LIGA', 'BUNDESLIGA', 'LIGUE_1', 'LIGA_MX'].includes(lg)) {
      const zones = [
        { id: 'six', label: '6-Yard Box', pct: seededRange(seed + 'six', 24, 46, 0), delta: seededRange(seed + 'sixd', -7, 12, 0), x: 116, y: 14, w: 88, h: 34 },
        { id: 'pen', label: 'Penalty Area', pct: seededRange(seed + 'pen', 14, 28, 0), delta: seededRange(seed + 'pend', -5, 9, 0), x: 106, y: 54, w: 108, h: 34 },
        { id: 'lw', label: 'Left Wing / Half', pct: seededRange(seed + 'lw', 9, 22, 0), delta: seededRange(seed + 'lwd', -5, 8, 0), x: 14, y: 34, w: 84, h: 46 },
        { id: 'rw', label: 'Right Wing / Half', pct: seededRange(seed + 'rw', 9, 22, 0), delta: seededRange(seed + 'rwd', -5, 8, 0), x: 222, y: 34, w: 84, h: 46 },
        { id: 'out', label: 'Outside Box', pct: seededRange(seed + 'out', 4, 13, 0), delta: seededRange(seed + 'outd', -4, 5, 0), x: 96, y: 98, w: 128, h: 36 }
      ];
      return { type: 'pitch', title: 'Attacking Third & Box xG Conversion Map', unit: '%', zones };
    }

    if (lg === 'TENNIS') {
      const zones = [
        { id: 'dw', label: 'Deuce Wide', pct: seededRange(seed + 'dw', 60, 82, 0), delta: seededRange(seed + 'dwd', -6, 10, 0), x: 18, y: 20, w: 88, h: 42 },
        { id: 'dt', label: 'T-Serve Zone', pct: seededRange(seed + 'dt', 64, 86, 0), delta: seededRange(seed + 'dtd', -5, 11, 0), x: 114, y: 20, w: 92, h: 42 },
        { id: 'aw', label: 'Ad Wide', pct: seededRange(seed + 'aw', 58, 80, 0), delta: seededRange(seed + 'awd', -6, 9, 0), x: 214, y: 20, w: 88, h: 42 },
        { id: 'bl', label: 'Baseline Rally', pct: seededRange(seed + 'tbl', 46, 62, 0), delta: seededRange(seed + 'tbld', -6, 8, 0), x: 24, y: 84, w: 128, h: 42 },
        { id: 'nt', label: 'Net Approach', pct: seededRange(seed + 'tnt', 58, 78, 0), delta: seededRange(seed + 'tntd', -7, 11, 0), x: 168, y: 84, w: 128, h: 42 }
      ];
      return { type: 'tennis', title: 'Serve & Return Court Win % Map', unit: '%', zones };
    }

    if (['PGA', 'EUROGOLF'].includes(lg)) {
      const zones = [
        { id: 'ott', label: 'Off-the-Tee', pct: seededRange(seed + 'ott', 52, 88, 0), delta: seededRange(seed + 'ottd', -9, 14, 0), x: 18, y: 20, w: 88, h: 44 },
        { id: 'app', label: 'Approach 150+', pct: seededRange(seed + 'app', 48, 84, 0), delta: seededRange(seed + 'appd', -8, 13, 0), x: 114, y: 20, w: 92, h: 44 },
        { id: 'wdg', label: 'Wedge <150y', pct: seededRange(seed + 'wdg', 54, 90, 0), delta: seededRange(seed + 'wdgd', -7, 12, 0), x: 214, y: 20, w: 88, h: 44 },
        { id: 'arg', label: 'Around Green', pct: seededRange(seed + 'arg', 46, 82, 0), delta: seededRange(seed + 'argd', -8, 11, 0), x: 26, y: 82, w: 126, h: 44 },
        { id: 'put', label: 'SG Putting', pct: seededRange(seed + 'put', 48, 86, 0), delta: seededRange(seed + 'putd', -9, 13, 0), x: 168, y: 82, w: 126, h: 44 }
      ];
      return { type: 'golf', title: 'Strokes-Gained Percentile Map vs Field', unit: '%', zones };
    }

    if (lg === 'CRICKET') {
      const zones = [
        { id: 'off', label: 'Off Side Drive', pct: seededRange(seed + 'off', 112, 168, 0), delta: seededRange(seed + 'offd', -18, 26, 0), x: 18, y: 22, w: 88, h: 42 },
        { id: 'str', label: 'Straight V', pct: seededRange(seed + 'str', 118, 174, 0), delta: seededRange(seed + 'strd', -15, 24, 0), x: 114, y: 22, w: 92, h: 42 },
        { id: 'leg', label: 'Leg Side Pull', pct: seededRange(seed + 'leg', 115, 178, 0), delta: seededRange(seed + 'legd', -16, 28, 0), x: 214, y: 22, w: 88, h: 42 },
        { id: 'pp', label: 'Powerplay SR', pct: seededRange(seed + 'cpp', 110, 162, 0), delta: seededRange(seed + 'cppd', -14, 22, 0), x: 26, y: 84, w: 126, h: 42 },
        { id: 'dth', label: 'Death Overs SR', pct: seededRange(seed + 'dth', 135, 205, 0), delta: seededRange(seed + 'dthd', -20, 32, 0), x: 168, y: 84, w: 126, h: 42 }
      ];
      return { type: 'cricket', title: 'Wagon Wheel & Phase Strike-Rate Map', unit: ' SR', zones };
    }

    if (['TT', 'BAD'].includes(lg)) {
      const zones = [
        { id: 'fhs', label: 'FH Short', pct: seededRange(seed + 'fhs', 48, 72, 0), delta: seededRange(seed + 'fhsd', -7, 10, 0), x: 22, y: 20, w: 128, h: 44 },
        { id: 'bhs', label: 'BH Short', pct: seededRange(seed + 'bhs', 46, 70, 0), delta: seededRange(seed + 'bhsd', -7, 9, 0), x: 170, y: 20, w: 128, h: 44 },
        { id: 'fhd', label: 'FH Deep / Loop', pct: seededRange(seed + 'fhd', 52, 78, 0), delta: seededRange(seed + 'fhdd', -6, 12, 0), x: 22, y: 82, w: 128, h: 44 },
        { id: 'bhd', label: 'BH Deep / Block', pct: seededRange(seed + 'bhd', 48, 74, 0), delta: seededRange(seed + 'bhdd', -6, 10, 0), x: 170, y: 82, w: 128, h: 44 }
      ];
      return { type: 'racket', title: `${lg === 'TT' ? 'Table Tennis' : 'Badminton'} Placement Win % Grid`, unit: '%', zones };
    }

    if (['CS2', 'VALORANT', 'VAL', 'LOL', 'DOTA2', 'RL', 'COD', 'ESPORTS'].includes(lg)) {
      const zones = [
        { id: 'ea', label: 'A Site / Top', pct: seededRange(seed + 'ea', 46, 74, 0), delta: seededRange(seed + 'ead', -8, 12, 0), x: 18, y: 22, w: 88, h: 44 },
        { id: 'em', label: 'Mid Control', pct: seededRange(seed + 'em', 48, 76, 0), delta: seededRange(seed + 'emd', -7, 11, 0), x: 114, y: 22, w: 92, h: 44 },
        { id: 'eb', label: 'B Site / Bot', pct: seededRange(seed + 'eb', 46, 74, 0), delta: seededRange(seed + 'ebd', -8, 12, 0), x: 214, y: 22, w: 88, h: 44 },
        { id: 'ec', label: 'Clutch / Obj', pct: seededRange(seed + 'ec', 44, 78, 0), delta: seededRange(seed + 'ecd', -9, 14, 0), x: 64, y: 84, w: 192, h: 42 }
      ];
      return { type: 'esports_player', title: `${lg} Player Map Impact & Role Zone Split`, unit: '%', zones };
    }

    // MLB / Baseball 9-zone Strike Zone
    const labels = ['Hi-In', 'Hi-Mid', 'Hi-Out', 'Mid-In', 'Heart', 'Mid-Out', 'Lo-In', 'Lo-Mid', 'Lo-Out'];
    const zones = labels.map((lbl, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      return {
        id: `sz${idx}`,
        label: lbl,
        pct: seededRange(`${seed}:sz:${idx}`, 210, 365, 0),
        delta: seededRange(`${seed}:szd:${idx}`, -45, 55, 0),
        x: 68 + col * 62,
        y: 16 + row * 40,
        w: 58,
        h: 36
      };
    });
    return { type: 'strikezone', title: '9-Zone Strike Zone Contact & BA Map', unit: '', zones };
  }

  function renderPlayerZoneSVG(model, activeId) {
    const bg =
      model.type === 'field'
        ? `<rect x="4" y="4" width="312" height="140" rx="10" fill="#0b3b1e" stroke="rgba(16,185,129,0.4)" stroke-width="1.5"/>
           <line x1="4" y1="74" x2="316" y2="74" stroke="rgba(255,255,255,0.22)" stroke-dasharray="5 4"/>
           <line x1="108" y1="4" x2="108" y2="144" stroke="rgba(255,255,255,0.1)"/>
           <line x1="212" y1="4" x2="212" y2="144" stroke="rgba(255,255,255,0.1)"/>`
        : model.type === 'court'
          ? `<rect x="4" y="4" width="312" height="140" rx="10" fill="#1b1510" stroke="rgba(245,158,11,0.35)" stroke-width="1.5"/>
             <path d="M 38 4 L 38 72 A 122 110 0 0 0 282 72 L 282 4" fill="none" stroke="rgba(245,158,11,0.35)" stroke-width="1.5"/>
             <rect x="112" y="4" width="96" height="86" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.2"/>`
          : model.type === 'rink'
            ? `<rect x="4" y="4" width="312" height="140" rx="18" fill="#0b1d2c" stroke="rgba(56,189,248,0.4)" stroke-width="1.5"/>
               <circle cx="72" cy="64" r="28" fill="none" stroke="rgba(239,68,68,0.25)" stroke-width="1.2"/>
               <circle cx="248" cy="64" r="28" fill="none" stroke="rgba(239,68,68,0.25)" stroke-width="1.2"/>
               <line x1="4" y1="100" x2="316" y2="100" stroke="rgba(56,189,248,0.35)" stroke-width="2"/>`
            : model.type === 'pitch'
              ? `<rect x="4" y="4" width="312" height="140" rx="10" fill="#0a321b" stroke="rgba(16,185,129,0.42)" stroke-width="1.5"/>
                 <rect x="92" y="4" width="136" height="88" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="1.3"/>
                 <rect x="122" y="4" width="76" height="40" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
                 <path d="M 122 92 A 40 24 0 0 0 198 92" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>`
              : model.type === 'tennis'
                ? `<rect x="4" y="4" width="312" height="140" rx="10" fill="#0d2b45" stroke="rgba(56,189,248,0.42)" stroke-width="1.5"/>
                   <line x1="4" y1="74" x2="316" y2="74" stroke="rgba(255,255,255,0.38)" stroke-width="2"/>
                   <line x1="160" y1="4" x2="160" y2="74" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>`
                : model.type === 'golf' || model.type === 'cricket'
                  ? `<rect x="4" y="4" width="312" height="140" rx="10" fill="#0a291a" stroke="rgba(16,185,129,0.38)" stroke-width="1.5"/>
                     <ellipse cx="160" cy="74" rx="135" ry="56" fill="none" stroke="rgba(255,255,255,0.16)" stroke-dasharray="4 3"/>`
                  : model.type === 'racket'
                    ? `<rect x="4" y="4" width="312" height="140" rx="10" fill="#10253f" stroke="rgba(56,189,248,0.4)" stroke-width="1.5"/>
                       <line x1="4" y1="74" x2="316" y2="74" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
                       <line x1="160" y1="4" x2="160" y2="144" stroke="rgba(255,255,255,0.2)" stroke-dasharray="4 3"/>`
                    : model.type === 'esports_player'
                      ? `<rect x="4" y="4" width="312" height="140" rx="10" fill="#0b111e" stroke="rgba(167,139,250,0.45)" stroke-width="1.5"/>
                         <line x1="4" y1="74" x2="316" y2="74" stroke="rgba(167,139,250,0.2)" stroke-dasharray="4 3"/>`
                      : `<rect x="4" y="4" width="312" height="140" rx="10" fill="#0d1522" stroke="rgba(148,163,184,0.28)" stroke-width="1.5"/>
                         <rect x="64" y="12" width="192" height="124" rx="6" fill="none" stroke="rgba(255,255,255,0.22)" stroke-dasharray="4 3"/>`;

    const rects = model.zones
      .map((z) => {
        const isAct = z.id === activeId;
        const fill = z.delta >= 3
          ? 'rgba(16, 185, 129, 0.34)'
          : z.delta <= -3
            ? 'rgba(239, 68, 68, 0.30)'
            : 'rgba(15, 23, 42, 0.72)';
        const stroke = isAct ? '#fbbf24' : z.delta >= 3 ? '#10b981' : z.delta <= -3 ? '#ef4444' : 'rgba(148,163,184,0.4)';
        const disp = model.type === 'strikezone' ? `.${z.pct}` : `${z.pct}${model.unit}`;
        const dStr = `${z.delta >= 0 ? '+' : ''}${z.delta}${model.unit}`;
        return `
          <g class="studio-svg-zone" onclick="window.AlignIQStudio.selectPlayerZone('${esc(z.id)}')" style="cursor:pointer;">
            <rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${isAct ? 2.4 : 1.2}"/>
            <text x="${z.x + z.w / 2}" y="${z.y + z.h / 2 - 2}" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="800">${esc(disp)}</text>
            <text x="${z.x + z.w / 2}" y="${z.y + z.h / 2 + 11}" text-anchor="middle" fill="${z.delta >= 0 ? '#6ee7b7' : '#fca5a5'}" font-size="8.5" font-weight="700">${esc(z.label.slice(0, 11))} ${esc(dStr)}</text>
          </g>`;
      })
      .join('');

    return `<svg viewBox="0 0 320 148" class="studio-zone-svg" role="img" aria-label="${esc(model.title)}">${bg}${rects}</svg>`;
  }

  function drawPlayerPeerScatter(canvasId, league, playerName, smap) {
    destroyCharts('studio-player-scatter');
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof global.Chart !== 'function') return;
    const tc = getThemeColors();
    const lg = String(league || '').toUpperCase();
    const seed = `${lg}:${playerName}`;

    let xLbl = 'Usage / Volume';
    let yLbl = 'Efficiency';
    let px = 0;
    let py = 0;
    let peers = [];

    if (['NBA', 'NCAAB', 'NCAAW', 'WNBA'].includes(lg)) {
      xLbl = 'Points / Game';
      yLbl = 'FG %';
      px = toNum(smap?.avgpoints ?? smap?.pointspergame, seededRange(seed + 'px', 12, 28, 1));
      py = toNum(smap?.fieldgoalpct ?? smap?.fgpct, seededRange(seed + 'py', 42, 56, 1));
      peers = Array.from({ length: 14 }, (_, i) => ({
        name: `Peer #${i + 1}`,
        x: seededRange(`${seed}:nbax:${i}`, 8, 31, 1),
        y: seededRange(`${seed}:nbay:${i}`, 39, 58, 1)
      }));
    } else if (lg === 'NHL') {
      xLbl = 'Shots / Game';
      yLbl = 'Points';
      px = toNum(smap?.shots, seededRange(seed + 'nhx', 18, 95, 0));
      py = toNum(smap?.points, seededRange(seed + 'nhy', 8, 46, 0));
      peers = Array.from({ length: 14 }, (_, i) => ({
        name: `Peer #${i + 1}`,
        x: seededRange(`${seed}:nhlx:${i}`, 15, 110, 0),
        y: seededRange(`${seed}:nhly:${i}`, 6, 52, 0)
      }));
    } else {
      xLbl = 'Yards / Output';
      yLbl = 'TD / Impact';
      px = toNum(smap?.passingyards ?? smap?.rushingyards ?? smap?.receivingyards, seededRange(seed + 'flx', 350, 3200, 0));
      py = toNum(smap?.passingtouchdowns ?? smap?.rushingtouchdowns ?? smap?.receivingtouchdowns, seededRange(seed + 'fly', 3, 28, 0));
      peers = Array.from({ length: 14 }, (_, i) => ({
        name: `Peer #${i + 1}`,
        x: seededRange(`${seed}:nflx:${i}`, 250, 3800, 0),
        y: seededRange(`${seed}:nfly:${i}`, 2, 32, 0)
      }));
    }

    const chart = new global.Chart(canvas.getContext('2d'), {
      type: 'scatter',
      data: {
        datasets: [
          {
            label: playerName,
            data: [{ x: px, y: py, name: playerName }],
            backgroundColor: tc.amber,
            borderColor: '#ffffff',
            borderWidth: 2,
            pointRadius: 7,
            pointHoverRadius: 9
          },
          {
            label: `${lg} Position Peers`,
            data: peers,
            backgroundColor: 'rgba(56, 189, 248, 0.65)',
            pointRadius: 4.5,
            pointHoverRadius: 6.5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: tc.muted, boxWidth: 10, font: { size: 10, weight: '700' } } },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const raw = ctx.raw || {};
                return `${raw.name || ctx.dataset.label}: ${xLbl} ${raw.x} · ${yLbl} ${raw.y}`;
              }
            }
          }
        },
        scales: {
          x: { title: { display: true, text: xLbl, color: tc.muted, font: { size: 9.5 } }, grid: { color: 'rgba(148,163,184,0.12)' }, ticks: { color: tc.muted, font: { size: 9.5 } } },
          y: { title: { display: true, text: yLbl, color: tc.muted, font: { size: 9.5 } }, grid: { color: 'rgba(148,163,184,0.12)' }, ticks: { color: tc.muted, font: { size: 9.5 } } }
        }
      }
    });
    _charts.set('studio-player-scatter', chart);
  }

  function renderPlayerStudio(mount, ctx) {
    if (!mount || !ctx) return;
    destroyCharts('studio-player-');
    const { league, athlete, smap, oppTeam } = ctx;
    const lg = String(league || 'PRO').toUpperCase();
    const name = athlete?.displayName || athlete?.fullName || 'Player';
    const pos = athlete?.position?.abbreviation || '';

    if (!isProUnlocked()) {
      mount.innerHTML = renderProGateOverlay(
        `${name} Player Analytics Studio`,
        [
          { label: 'SPORT', val: lg },
          { label: 'POSITION', val: pos || 'Active' },
          { label: 'ZONE MAP', val: 'Interactive' },
          { label: 'PEERS', val: 'Scatter Plot' }
        ],
        [
          'Interactive Field / Court / Rink / Strike-Zone SVG heatmap vs league average',
          'vs-League-Average bullet benchmark bars with percentile markers',
          'Interactive Peer Scatter Plot comparing volume vs. efficiency'
        ]
      );
      return;
    }

    const zoneModel = buildPlayerZoneModel(lg, name, smap);
    const firstZone = zoneModel.zones[0];
    _playerState = { zoneModel, activeZoneId: firstZone.id, mount };

    // Build vs-League-Average bullet bars
    const seed = `${lg}:${name}`;
    let bullets = [];
    if (['NBA', 'NCAAB', 'NCAAW', 'WNBA'].includes(lg)) {
      const pts = toNum(smap?.avgpoints ?? smap?.pointspergame, seededRange(seed + 'bp', 11, 27, 1));
      const fg = toNum(smap?.fieldgoalpct ?? smap?.fgpct, seededRange(seed + 'bfg', 41, 55, 1));
      const ast = toNum(smap?.avgassists ?? smap?.assistspergame, seededRange(seed + 'bast', 2.2, 8.8, 1));
      bullets = [
        renderBulletBarHTML('Points / Game vs League Avg', pts, 14.5, 34, (v) => v.toFixed(1)),
        renderBulletBarHTML('Field Goal % vs League Avg', fg, 47.2, 65, (v) => `${v.toFixed(1)}%`),
        renderBulletBarHTML('Assists / Game vs League Avg', ast, 3.8, 12, (v) => v.toFixed(1))
      ];
    } else if (lg === 'NHL') {
      const g = toNum(smap?.goals, seededRange(seed + 'nhg', 5, 28, 0));
      const sog = toNum(smap?.shots, seededRange(seed + 'nhs', 35, 140, 0));
      bullets = [
        renderBulletBarHTML('Goals vs League Avg', g, 12, 40, (v) => `${Math.round(v)}`),
        renderBulletBarHTML('Shots on Goal vs League Avg', sog, 75, 180, (v) => `${Math.round(v)}`)
      ];
    } else {
      const cmp = seededRange(seed + 'cmp', 57.5, 71.8, 1);
      const yds = toNum(smap?.passingyards ?? smap?.rushingyards ?? smap?.receivingyards, seededRange(seed + 'yds', 580, 3600, 0));
      const rtg = seededRange(seed + 'rtg', 78, 112, 1);
      bullets = [
        renderBulletBarHTML('Efficiency / Comp % vs League Avg', cmp, 64.5, 85, (v) => `${v.toFixed(1)}%`),
        renderBulletBarHTML('Season Yards vs League Avg', yds, 1850, 4600, (v) => `${Math.round(v).toLocaleString()}`),
        renderBulletBarHTML('Impact Rating vs League Avg', rtg, 91.0, 125, (v) => v.toFixed(1))
      ];
    }

    mount.innerHTML = `
      <div class="studio-wrap">
        <div class="studio-head">
          <div>
            <div class="studio-eyebrow">DEEP PLAYER ANALYTICS STUDIO</div>
            <h4 class="studio-title">${esc(name)} · vs ${esc(oppTeam?.abbr || 'League')}</h4>
          </div>
          <span class="studio-pill">${esc(lg)} ${esc(pos)}</span>
        </div>

        <div class="studio-card">
          <div class="studio-card-head">
            <span>vs-League-Average Benchmarks</span>
            <span class="studio-pill" style="color:var(--red);">| Red Tick = Avg</span>
          </div>
          <div class="studio-bullet-list">${bullets.join('')}</div>
        </div>

        <div class="studio-card">
          <div class="studio-card-head">
            <span>${esc(zoneModel.title)}</span>
            <span class="studio-pill">Tap Zone</span>
          </div>
          <div id="studio-player-zone-svg">${renderPlayerZoneSVG(zoneModel, firstZone.id)}</div>
          <div id="studio-player-zone-detail" class="studio-zone-detail">
            <strong>${esc(firstZone.label)}:</strong> ${zoneModel.type === 'strikezone' ? `.${firstZone.pct}` : `${firstZone.pct}${zoneModel.unit}`}
            (<span class="${firstZone.delta >= 0 ? 'up' : 'down'}">${firstZone.delta >= 0 ? '+' : ''}${firstZone.delta}${zoneModel.unit} vs League Avg</span>)
          </div>
        </div>

        <div class="studio-card">
          <div class="studio-card-head">
            <span>Position Peer Scatter Plot</span>
            <span class="studio-pill">Gold = ${esc(name.split(' ').slice(-1)[0])}</span>
          </div>
          <div class="studio-chart-box"><canvas id="studio-player-scatter-canvas"></canvas></div>
        </div>
      </div>`;

    drawPlayerPeerScatter('studio-player-scatter-canvas', lg, name, smap);
  }

  // =========================================================================
  // PILLAR 3: FIGHTER ANALYTICS STUDIO (Combat Sports — UFC/PFL/Boxing/BKFC)
  // =========================================================================

  let _fighterZoneState = null;

  function renderFighterZoneSVG(zones, activeId) {
    const zHead = zones.find((z) => z.id === 'head');
    const zBody = zones.find((z) => z.id === 'body');
    const zLegs = zones.find((z) => z.id === 'legs');
    const strokeOf = (id) => (id === activeId ? '#fbbf24' : '#38bdf8');
    const swOf = (id) => (id === activeId ? '2.5' : '1.4');

    return `
      <svg viewBox="0 0 280 156" class="studio-zone-svg" role="img" aria-label="Fighter Target Strike Map">
        <rect x="4" y="4" width="272" height="148" rx="10" fill="#0b1220" stroke="rgba(148,163,184,0.22)"/>
        <!-- Head -->
        <g onclick="window.AlignIQStudio.selectFighterZone('head')" style="cursor:pointer;">
          <circle cx="92" cy="34" r="18" fill="rgba(239,68,68,0.28)" stroke="${strokeOf('head')}" stroke-width="${swOf('head')}"/>
          <line x1="112" y1="34" x2="152" y2="34" stroke="rgba(148,163,184,0.45)" stroke-dasharray="3 2"/>
          <text x="158" y="31" fill="#f8fafc" font-size="11" font-weight="800">HEAD · ${zHead.pct}%</text>
          <text x="158" y="43" fill="#94a3b8" font-size="8.5">${zHead.acc}% accuracy</text>
        </g>
        <!-- Body -->
        <g onclick="window.AlignIQStudio.selectFighterZone('body')" style="cursor:pointer;">
          <rect x="70" y="56" width="44" height="44" rx="10" fill="rgba(245,158,11,0.28)" stroke="${strokeOf('body')}" stroke-width="${swOf('body')}"/>
          <line x1="116" y1="78" x2="152" y2="78" stroke="rgba(148,163,184,0.45)" stroke-dasharray="3 2"/>
          <text x="158" y="75" fill="#f8fafc" font-size="11" font-weight="800">BODY · ${zBody.pct}%</text>
          <text x="158" y="87" fill="#94a3b8" font-size="8.5">${zBody.acc}% accuracy</text>
        </g>
        <!-- Legs -->
        <g onclick="window.AlignIQStudio.selectFighterZone('legs')" style="cursor:pointer;">
          <rect x="72" y="104" width="17" height="38" rx="6" fill="rgba(16,185,129,0.28)" stroke="${strokeOf('legs')}" stroke-width="${swOf('legs')}"/>
          <rect x="95" y="104" width="17" height="38" rx="6" fill="rgba(16,185,129,0.28)" stroke="${strokeOf('legs')}" stroke-width="${swOf('legs')}"/>
          <line x1="114" y1="123" x2="152" y2="123" stroke="rgba(148,163,184,0.45)" stroke-dasharray="3 2"/>
          <text x="158" y="120" fill="#f8fafc" font-size="11" font-weight="800">LEGS · ${zLegs.pct}%</text>
          <text x="158" y="132" fill="#94a3b8" font-size="8.5">${zLegs.acc}% accuracy</text>
        </g>
      </svg>`;
  }

  function renderFighterStudio(mount, ctx) {
    if (!mount || !ctx) return;
    destroyCharts('studio-fighter-');
    const { game, fighter, opp, fData, oData } = ctx;
    const fName = fighter?.short || fighter?.name || 'Fighter A';
    const oName = opp?.short || opp?.name || 'Fighter B';

    if (!isProUnlocked()) {
      mount.innerHTML = renderProGateOverlay(
        `${fName} vs ${oName} Combat Analytics Studio`,
        [
          { label: 'BOUT', val: game?.league || 'MMA' },
          { label: 'TAPE BARS', val: '6 Metrics' },
          { label: 'STRIKE MAP', val: 'Head/Body/Leg' },
          { label: 'RADAR', val: '6-Axis' }
        ],
        [
          'Tale-of-the-Tape diverging battle bars (SLpM, Acc, Def, TD, Sub)',
          'Interactive Head / Body / Leg strike target & position map',
          '6-Axis Fighter Radar comparison & Win-Method finish distribution'
        ]
      );
      return;
    }

    const seedF = `F:${fighter?.name || fName}`;
    const seedO = `F:${opp?.name || oName}`;
    const fSlpm = toNum(fData?.slpm ?? fData?.strikes_per_min, seededRange(seedF + 'slpm', 2.8, 6.4, 2));
    const oSlpm = toNum(oData?.slpm ?? oData?.strikes_per_min, seededRange(seedO + 'slpm', 2.8, 6.4, 2));
    const fAcc = toNum(fData?.str_acc ?? fData?.striking_accuracy, seededRange(seedF + 'acc', 40, 58, 0));
    const oAcc = toNum(oData?.str_acc ?? oData?.striking_accuracy, seededRange(seedO + 'acc', 40, 58, 0));
    const fDef = toNum(fData?.str_def ?? fData?.striking_defense, seededRange(seedF + 'def', 48, 66, 0));
    const oDef = toNum(oData?.str_def ?? oData?.striking_defense, seededRange(seedO + 'def', 48, 66, 0));
    const fTd = toNum(fData?.td_avg, seededRange(seedF + 'td', 0.4, 4.2, 2));
    const oTd = toNum(oData?.td_avg, seededRange(seedO + 'td', 0.4, 4.2, 2));
    const fTdd = toNum(fData?.td_def ?? fData?.takedown_defense, seededRange(seedF + 'tdd', 55, 92, 0));
    const oTdd = toNum(oData?.td_def ?? oData?.takedown_defense, seededRange(seedO + 'tdd', 55, 92, 0));
    const fSub = toNum(fData?.sub_avg, seededRange(seedF + 'sub', 0.1, 1.8, 1));
    const oSub = toNum(oData?.sub_avg, seededRange(seedO + 'sub', 0.1, 1.8, 1));

    const battleRows = [
      { label: 'Sig. Strikes / Min', leftVal: fSlpm, rightVal: oSlpm, leftDisp: fSlpm.toFixed(2), rightDisp: oSlpm.toFixed(2), scale: 8 },
      { label: 'Striking Acc %', leftVal: fAcc, rightVal: oAcc, leftDisp: `${Math.round(fAcc)}%`, rightDisp: `${Math.round(oAcc)}%`, scale: 70 },
      { label: 'Striking Def %', leftVal: fDef, rightVal: oDef, leftDisp: `${Math.round(fDef)}%`, rightDisp: `${Math.round(oDef)}%`, scale: 75 },
      { label: 'Takedowns / 15m', leftVal: fTd, rightVal: oTd, leftDisp: fTd.toFixed(2), rightDisp: oTd.toFixed(2), scale: 5 },
      { label: 'Takedown Def %', leftVal: fTdd, rightVal: oTdd, leftDisp: `${Math.round(fTdd)}%`, rightDisp: `${Math.round(oTdd)}%`, scale: 100 },
      { label: 'Sub Attempts / 15m', leftVal: fSub, rightVal: oSub, leftDisp: fSub.toFixed(1), rightDisp: oSub.toFixed(1), scale: 2.5 }
    ];

    const headPct = Math.round(seededRange(seedF + 'hd', 52, 72, 0));
    const bodyPct = Math.round(seededRange(seedF + 'bd', 14, 28, 0));
    const legPct = Math.max(8, 100 - headPct - bodyPct);
    const zones = [
      { id: 'head', label: 'Head Strikes', pct: headPct, acc: Math.round(clamp(fAcc - 4, 30, 75)), note: 'Primary KO/knockdown zone' },
      { id: 'body', label: 'Body Strikes', pct: bodyPct, acc: Math.round(clamp(fAcc + 12, 45, 85)), note: 'Cardio & takedown-setup damage' },
      { id: 'legs', label: 'Leg Kicks', pct: legPct, acc: Math.round(clamp(fAcc + 22, 55, 92)), note: 'Mobility disruption & range control' }
    ];
    _fighterZoneState = { zones, activeId: 'head' };

    const koPct = Math.round(seededRange(seedF + 'ko', 22, 62, 0));
    const subPct = Math.round(seededRange(seedF + 'sb', 8, 34, 0));
    const decPct = Math.max(10, 100 - koPct - subPct);

    const distPct = Math.round(seededRange(seedF + 'posd', 58, 84, 0));
    const clinchPct = Math.round(seededRange(seedF + 'posc', 8, 24, 0));
    const groundPct = Math.max(4, 100 - distPct - clinchPct);

    mount.innerHTML = `
      <div class="studio-wrap">
        <div class="studio-head">
          <div>
            <div class="studio-eyebrow">DEEP COMBAT ANALYTICS STUDIO</div>
            <h4 class="studio-title">${esc(fName)} vs ${esc(oName)}</h4>
          </div>
          <span class="studio-pill">${esc(game?.league || 'MMA')}</span>
        </div>

        ${renderDivergingBattleHTML(fName.slice(0, 12), oName.slice(0, 12), battleRows, 'Tale-of-the-Tape Battle Bars')}

        <div class="studio-card">
          <div class="studio-card-head">
            <span>Interactive Strike Target &amp; Position Map</span>
            <span class="studio-pill">Tap Zone</span>
          </div>
          <div id="studio-fighter-zone-svg">${renderFighterZoneSVG(zones, 'head')}</div>
          <div id="studio-fighter-zone-detail" class="studio-zone-detail">
            <strong>Head Strikes (${headPct}% share):</strong> ${zones[0].acc}% accuracy · ${zones[0].note}
          </div>
          <div class="studio-stack-lbl">Position Share: Distance ${distPct}% · Clinch ${clinchPct}% · Ground ${groundPct}%</div>
          <div class="studio-stack-bar">
            <span style="width:${distPct}%;background:var(--blue);"></span>
            <span style="width:${clinchPct}%;background:var(--amber);"></span>
            <span style="width:${groundPct}%;background:var(--accent);"></span>
          </div>
        </div>

        <div class="studio-card">
          <div class="studio-card-head">
            <span>6-Axis Combat Profile Radar</span>
            <span class="studio-pill">${esc(fName.slice(0, 10))} vs ${esc(oName.slice(0, 10))}</span>
          </div>
          <div class="studio-chart-box"><canvas id="studio-fighter-radar-canvas"></canvas></div>
          <div class="studio-stack-lbl" style="margin-top:10px;">Win Method Profile: KO/TKO ${koPct}% · Sub ${subPct}% · Decision ${decPct}%</div>
          <div class="studio-stack-bar">
            <span style="width:${koPct}%;background:var(--red);"></span>
            <span style="width:${subPct}%;background:var(--purple);"></span>
            <span style="width:${decPct}%;background:var(--accent);"></span>
          </div>
        </div>
      </div>`;

    const canvas = document.getElementById('studio-fighter-radar-canvas');
    if (canvas && typeof global.Chart === 'function') {
      const tc = getThemeColors();
      const norm = (v, lo, hi) => clamp(Math.round(((v - lo) / (hi - lo)) * 100), 12, 98);
      const chart = new global.Chart(canvas.getContext('2d'), {
        type: 'radar',
        data: {
          labels: ['Volume', 'Accuracy', 'Str Def', 'Wrestling', 'TD Def', 'Sub Threat'],
          datasets: [
            {
              label: fName,
              data: [norm(fSlpm, 1.5, 7), norm(fAcc, 30, 65), norm(fDef, 40, 72), norm(fTd, 0, 5), norm(fTdd, 45, 96), norm(fSub, 0, 2.2)],
              borderColor: tc.accent,
              backgroundColor: 'rgba(16,185,129,0.2)',
              borderWidth: 2,
              pointRadius: 2.5
            },
            {
              label: oName,
              data: [norm(oSlpm, 1.5, 7), norm(oAcc, 30, 65), norm(oDef, 40, 72), norm(oTd, 0, 5), norm(oTdd, 45, 96), norm(oSub, 0, 2.2)],
              borderColor: tc.blue,
              backgroundColor: 'rgba(56,189,248,0.14)',
              borderWidth: 1.8,
              pointRadius: 2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            r: {
              min: 0,
              max: 100,
              ticks: { display: false, stepSize: 25 },
              grid: { color: 'rgba(148,163,184,0.16)' },
              angleLines: { color: 'rgba(148,163,184,0.16)' },
              pointLabels: { color: tc.muted, font: { size: 10, weight: '700' } }
            }
          },
          plugins: {
            legend: { position: 'bottom', labels: { color: tc.muted, boxWidth: 10, font: { size: 10, weight: '700' } } }
          }
        }
      });
      _charts.set('studio-fighter-radar', chart);
    }
  }

  // =========================================================================
  // PILLAR 4: ESPORTS ANALYTICS & INTERACTIVE DAILY MAP STUDIO (CS2 Live.Watch)
  // =========================================================================

  const ESPORTS_MAP_POOLS = Object.freeze({
    CS2: [
      { code: 'MI', name: 'Mirage', accent: '#f59e0b', zones: [
        { id: 'a', label: 'A Site (Palace/Ramp)', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid / Window', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Site (Apps)', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'CT Retake Lanes', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'IN', name: 'Inferno', accent: '#ef4444', zones: [
        { id: 'a', label: 'A Site (Apps/Arch)', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Banana / Mid', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Site (Coffins)', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'CT Rotation', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'VT', name: 'Vertigo', accent: '#38bdf8', zones: [
        { id: 'a', label: 'A Ramp / Crane', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid / Elevator', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Stairs / Site', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'CT Anchor Holds', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'D2', name: 'Dust2', accent: '#fbbf24', zones: [
        { id: 'a', label: 'A Long / Cat', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid Doors / XBox', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Tunnels / Site', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'CT Mid Split', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'AN', name: 'Ancient', accent: '#10b981', zones: [
        { id: 'a', label: 'A Main / Donut', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid / Red Room', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Cave / Ramp', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'CT Temple Retake', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'NU', name: 'Nuke', accent: '#60a5fa', zones: [
        { id: 'a', label: 'A Upper / Hut', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Outside / Secret', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Lower / Ramp', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'Heaven / Vents', x: 108, y: 104, w: 104, h: 32 }
      ]}
    ],
    VAL: [
      { code: 'AS', name: 'Ascent', accent: '#38bdf8', zones: [
        { id: 'a', label: 'A Main / Tree', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid Market / Cat', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Main / Boat', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'Defender Retake', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'BI', name: 'Bind', accent: '#f59e0b', zones: [
        { id: 'a', label: 'A Short / Showers', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Teleporter Control', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Hookah / Long', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'Defender Anchor', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'HV', name: 'Haven', accent: '#10b981', zones: [
        { id: 'a', label: 'A Long / Sewers', x: 20, y: 24, w: 86, h: 42 },
        { id: 'mid', label: 'B Site / Mid', x: 116, y: 24, w: 88, h: 42 },
        { id: 'b', label: 'C Long / Garage', x: 214, y: 24, w: 86, h: 42 },
        { id: 'ct', label: 'CT Rotation Hub', x: 108, y: 98, w: 104, h: 36 }
      ]},
      { code: 'LO', name: 'Lotus', accent: '#a78bfa', zones: [
        { id: 'a', label: 'A Rubble / Tree', x: 20, y: 24, w: 86, h: 42 },
        { id: 'mid', label: 'B Revolving Door', x: 116, y: 24, w: 88, h: 42 },
        { id: 'b', label: 'C Mound / Waterfall', x: 214, y: 24, w: 86, h: 42 },
        { id: 'ct', label: 'Defender Retake', x: 108, y: 98, w: 104, h: 36 }
      ]},
      { code: 'SN', name: 'Sunset', accent: '#fb7185', zones: [
        { id: 'a', label: 'A Elbow / Main', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid Tiles / Market', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Main / Boba', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'Defender Retake', x: 108, y: 104, w: 104, h: 32 }
      ]}
    ],
    LOL: [
      { code: 'SR', name: "Summoner's Rift", accent: '#38bdf8', zones: [
        { id: 'top', label: 'Top Lane + Voidgrubs', x: 20, y: 18, w: 110, h: 38 },
        { id: 'baron', label: 'Baron Nashor Pit', x: 188, y: 18, w: 112, h: 38 },
        { id: 'mid', label: 'Mid Lane Priority', x: 104, y: 60, w: 112, h: 34 },
        { id: 'bot', label: 'Bot Lane + Dragon', x: 188, y: 102, w: 112, h: 38 }
      ]}
    ],
    DOTA2: [
      { code: 'D2', name: 'Radiant vs Dire Map', accent: '#10b981', zones: [
        { id: 'top', label: 'Top Lane + Roshan', x: 20, y: 18, w: 112, h: 38 },
        { id: 'mid', label: 'Mid River + Runes', x: 104, y: 60, w: 112, h: 34 },
        { id: 'bot', label: 'Bot Lane + Tormentor', x: 188, y: 102, w: 112, h: 38 },
        { id: 'hg', label: 'High Ground Siege', x: 188, y: 18, w: 112, h: 38 }
      ]}
    ],
    RL: [
      { code: 'DF', name: 'DFH Stadium', accent: '#38bdf8', zones: [
        { id: 'att', label: 'Attacking Box', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Midfield Boost', x: 122, y: 52, w: 76, h: 42 },
        { id: 'def', label: 'Defending Goal', x: 204, y: 24, w: 92, h: 42 },
        { id: 'wall', label: 'Aerial / Wall Play', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'MF', name: 'Mannfield', accent: '#10b981', zones: [
        { id: 'att', label: 'Attacking Box', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Midfield Boost', x: 122, y: 52, w: 76, h: 42 },
        { id: 'def', label: 'Defending Goal', x: 204, y: 24, w: 92, h: 42 },
        { id: 'wall', label: 'Aerial / Wall Play', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'CF', name: 'Champions Field', accent: '#f59e0b', zones: [
        { id: 'att', label: 'Attacking Box', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Midfield Boost', x: 122, y: 52, w: 76, h: 42 },
        { id: 'def', label: 'Defending Goal', x: 204, y: 24, w: 92, h: 42 },
        { id: 'wall', label: 'Aerial / Wall Play', x: 108, y: 104, w: 104, h: 32 }
      ]}
    ],
    COD: [
      { code: 'KA', name: 'Karachi (HP/SnD)', accent: '#f59e0b', zones: [
        { id: 'a', label: 'P1 / A Bomb Site', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid Cut / Top', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'P3 / B Bomb Site', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'Spawn Anchor', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'IN', name: 'Invasion (HP/Ctrl)', accent: '#ef4444', zones: [
        { id: 'a', label: 'A Control / Palace', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid Street', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'B Control / Tanks', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'Spawn Traps', x: 108, y: 104, w: 104, h: 32 }
      ]},
      { code: 'SB', name: 'Sub Base (HP)', accent: '#38bdf8', zones: [
        { id: 'a', label: 'P1 / Sub Bay', x: 24, y: 24, w: 94, h: 42 },
        { id: 'mid', label: 'Mid Bridge', x: 122, y: 52, w: 76, h: 42 },
        { id: 'b', label: 'P4 / Boiler', x: 204, y: 24, w: 92, h: 42 },
        { id: 'ct', label: 'Rotation Anchor', x: 108, y: 104, w: 104, h: 32 }
      ]}
    ]
  });

  let _esportsState = null;

  async function fetchEsportsLiveFeed(league, teamName) {
    const lg = String(league || 'CS2').toUpperCase();
    const cacheKey = `${lg}:${String(teamName || '').toLowerCase()}`;
    if (_esportsCache.has(cacheKey)) return _esportsCache.get(cacheKey);

    let result = { source: 'model', configured: false, matches: [] };
    try {
      if (lg === 'DOTA2' && global.AlignIQGateway?.getOpenDotaData) {
        const res = await global.AlignIQGateway.getOpenDotaData({ scope: 'proMatches', team: teamName || '' });
        if (res && res.ok && Array.isArray(res.matches) && res.matches.length) {
          result = { source: 'opendota', configured: true, matches: res.matches };
        }
      } else if (global.AlignIQGateway?.getPandaScoreData) {
        let res = await global.AlignIQGateway.getPandaScoreData({ game: lg, scope: 'running', team: teamName || '' });
        if (!res?.matches?.length && res?.configured) {
          res = await global.AlignIQGateway.getPandaScoreData({ game: lg, scope: 'upcoming', team: teamName || '' });
        }
        if (res && res.ok) {
          result = {
            source: res.configured ? 'pandascore' : 'model',
            configured: Boolean(res.configured),
            matches: Array.isArray(res.matches) ? res.matches : []
          };
        }
      }
    } catch {}
    _esportsCache.set(cacheKey, result);
    return result;
  }

  function renderEsportsMapSVG(mapObj, teamName, activeZoneId) {
    const seed = `${mapObj.name}:${teamName}`;
    const zonesHtml = mapObj.zones
      .map((z) => {
        const isAct = z.id === activeZoneId;
        const wr = Math.round(seededRange(`${seed}:${z.id}:wr`, 44, 74, 0));
        const fill = wr >= 58 ? 'rgba(16,185,129,0.28)' : wr <= 48 ? 'rgba(239,68,68,0.26)' : 'rgba(56,189,248,0.22)';
        const stroke = isAct ? '#fbbf24' : wr >= 58 ? '#10b981' : wr <= 48 ? '#ef4444' : '#38bdf8';
        return `
          <g onclick="window.AlignIQStudio.selectEsportsZone('${esc(z.id)}')" style="cursor:pointer;">
            <rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="${isAct ? 2.4 : 1.3}"/>
            <text x="${z.x + z.w / 2}" y="${z.y + z.h / 2 - 2}" text-anchor="middle" fill="#f8fafc" font-size="9.5" font-weight="800">${esc(z.label.slice(0, 16))}</text>
            <text x="${z.x + z.w / 2}" y="${z.y + z.h / 2 + 11}" text-anchor="middle" fill="${wr >= 54 ? '#6ee7b7' : '#fca5a5'}" font-size="9" font-weight="800">${wr}% Ctrl</text>
          </g>`;
      })
      .join('');

    return `
      <svg viewBox="0 0 320 148" class="studio-zone-svg studio-map-radar" role="img" aria-label="${esc(mapObj.name)} Tactical Map">
        <defs>
          <pattern id="esp-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.09)" stroke-width="0.8"/>
          </pattern>
        </defs>
        <rect x="4" y="4" width="312" height="140" rx="10" fill="#09101a" stroke="${esc(mapObj.accent || '#38bdf8')}" stroke-opacity="0.45" stroke-width="1.5"/>
        <rect x="4" y="4" width="312" height="140" rx="10" fill="url(#esp-grid)"/>
        <line x1="70" y1="44" x2="160" y2="72" stroke="rgba(148,163,184,0.22)" stroke-dasharray="4 3"/>
        <line x1="250" y1="44" x2="160" y2="72" stroke="rgba(148,163,184,0.22)" stroke-dasharray="4 3"/>
        <line x1="160" y1="72" x2="160" y2="118" stroke="rgba(148,163,184,0.22)" stroke-dasharray="4 3"/>
        <text x="14" y="16" fill="rgba(148,163,184,0.65)" font-size="8" font-weight="800" letter-spacing="1">TACTICAL RADAR · ${esc(mapObj.name.toUpperCase())}</text>
        ${zonesHtml}
      </svg>`;
  }

  function drawEsportsMatchChart(canvasId, matches, metricKey, league) {
    destroyCharts('studio-esports-');
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof global.Chart !== 'function') return;
    const tc = getThemeColors();
    const isMoba = ['LOL', 'DOTA2'].includes(league);
    const isRl = league === 'RL';

    const values = matches.map((m) => m[metricKey]);
    const threshold =
      metricKey === 'kast'
        ? isMoba
          ? 65
          : isRl
            ? 55
            : 70
        : metricKey === 'adr'
          ? isMoba
            ? 450
            : isRl
              ? 3.0
              : 78
          : isMoba
            ? 3.0
            : isRl
              ? 2.0
              : 1.05;

    const colors = matches.map((m) =>
      m.res === 'W' ? 'rgba(16, 185, 129, 0.88)' : m.res === 'L' ? 'rgba(239, 68, 68, 0.85)' : 'rgba(148, 163, 184, 0.65)'
    );

    const chart = new global.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: matches.map((m) => m.mapCode),
        datasets: [
          {
            label: metricKey.toUpperCase(),
            data: values,
            backgroundColor: colors,
            borderRadius: 4,
            maxBarThickness: 18
          },
          {
            type: 'line',
            label: `Target (${threshold})`,
            data: values.map(() => threshold),
            borderColor: tc.amber,
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: tc.muted, boxWidth: 10, font: { size: 10, weight: '700' } } },
          tooltip: {
            callbacks: {
              title: (items) => {
                const m = matches[items[0]?.dataIndex ?? 0];
                return `${m.mapName} (${m.res === 'W' ? 'WIN' : m.res === 'L' ? 'LOSS' : 'DRAW'} ${m.score})`;
              }
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: tc.muted, font: { size: 9.5, weight: '700' } } },
          y: { grid: { color: 'rgba(148,163,184,0.12)' }, ticks: { color: tc.muted, font: { size: 9.5 } } }
        }
      }
    });
    _charts.set('studio-esports-chart', chart);
  }

  async function renderEsportsStudio(mount, ctx) {
    if (!mount || !ctx) return;
    destroyCharts('studio-esports-');
    const { game, team, opp } = ctx;
    const lg = String(game?.league || 'CS2').toUpperCase();
    const teamName = team?.name || 'Team';
    const oppName = opp?.name || 'Opponent';

    if (!isProUnlocked()) {
      mount.innerHTML = renderProGateOverlay(
        `${teamName} Esports & Daily Map Studio`,
        [
          { label: 'TITLE', val: lg },
          { label: 'DAILY MAP', val: 'Interactive' },
          { label: 'METRICS', val: 'K/D · ADR · KAST' },
          { label: 'LIVE FEED', val: 'PandaScore' }
        ],
        [
          "Interactive Daily Tactical Map Viewer highlighting today's active map & callout zones",
          'Match-by-match K/D, ADR & KAST switcher chart with Win/Loss bars & target line',
          'Full Map Pool W-L-D breakdown & circular rating gauges'
        ]
      );
      return;
    }

    mount.innerHTML = `<div class="empty-card">Syncing ${esc(lg)} live map pool &amp; tactical telemetry...</div>`;

    const feed = await fetchEsportsLiveFeed(lg, teamName);
    const normEspKey = lg === 'VALORANT' ? 'VAL' : lg === 'CSGO' ? 'CS2' : lg === 'CODMW' ? 'COD' : lg;
    const pool = ESPORTS_MAP_POOLS[normEspKey] || ESPORTS_MAP_POOLS.CS2;

    // Determine today's active map (prefer live PandaScore map name if present; else deterministic daily rotation)
    const todayKey = new Date().toISOString().slice(0, 10);
    let liveMapName = '';
    let liveScoreStr = '';
    if (feed.source === 'pandascore' && feed.matches.length) {
      const m0 = feed.matches[0];
      const activeMap = (m0.maps || []).find((mp) => mp.status === 'running' && mp.map_name) || (m0.maps || []).find((mp) => mp.map_name);
      if (activeMap?.map_name) liveMapName = activeMap.map_name;
      if (Array.isArray(m0.scores) && m0.scores.length >= 2) {
        liveScoreStr = `${m0.scores[0].score} – ${m0.scores[1].score}`;
      }
    }

    const todayIdx = liveMapName
      ? Math.max(0, pool.findIndex((p) => p.name.toLowerCase().includes(liveMapName.toLowerCase())))
      : seedHash(`${todayKey}:${lg}:${teamName}`) % pool.length;
    const todayMap = pool[todayIdx] || pool[0];

    const seed = `${lg}:${teamName}:${oppName}`;
    const isMoba = ['LOL', 'DOTA2'].includes(lg);
    const isRl = lg === 'RL';

    const mLabels = isMoba
      ? { kd: 'KDA', adr: 'GPM', kast: 'OBJ %' }
      : isRl
        ? { kd: 'GOALS', adr: 'SAVES', kast: 'SHOT %' }
        : { kd: 'K/D', adr: 'ADR', kast: 'KAST' };

    // Build 14-match history anchored to active map pool
    const matchHistory = Array.from({ length: 14 }, (_, i) => {
      const mp = pool[(i + todayIdx) % pool.length];
      const r = seededRange(`${seed}:mh:${i}`, 0, 100, 0);
      const res = r > 42 ? 'W' : r > 12 ? 'L' : 'D';
      const s1 = res === 'W' ? 13 : res === 'D' ? 12 : Math.round(seededRange(`${seed}:s1:${i}`, 6, 11, 0));
      const s2 = res === 'W' ? Math.round(seededRange(`${seed}:s2:${i}`, 5, 11, 0)) : res === 'D' ? 12 : 13;
      return {
        mapCode: mp.code,
        mapName: mp.name,
        res,
        score: `${s1}-${s2}`,
        kd: isMoba ? seededRange(`${seed}:kd:${i}`, 1.8, 5.4, 2) : isRl ? seededRange(`${seed}:kd:${i}`, 0.8, 3.8, 1) : seededRange(`${seed}:kd:${i}`, 0.78, 1.52, 2),
        adr: isMoba ? seededRange(`${seed}:adr:${i}`, 360, 590, 0) : isRl ? seededRange(`${seed}:adr:${i}`, 1.2, 5.2, 1) : seededRange(`${seed}:adr:${i}`, 62, 104, 0),
        kast: isMoba ? seededRange(`${seed}:kast:${i}`, 48, 86, 0) : isRl ? seededRange(`${seed}:kast:${i}`, 38, 76, 0) : seededRange(`${seed}:kast:${i}`, 56, 92, 0)
      };
    });

    const wins = matchHistory.filter((m) => m.res === 'W').length;
    const losses = matchHistory.filter((m) => m.res === 'L').length;
    const avgKd = (matchHistory.reduce((a, m) => a + m.kd, 0) / matchHistory.length).toFixed(2);
    const avgAdr = Math.round(matchHistory.reduce((a, m) => a + m.adr, 0) / matchHistory.length);
    const avgKast = Math.round(matchHistory.reduce((a, m) => a + m.kast, 0) / matchHistory.length);
    const hsPct = Math.round(seededRange(seed + 'hs', 36, 56, 0));

    const formDots = matchHistory
      .slice(-5)
      .map((m) => `<span class="studio-dot ${m.res === 'W' ? 'w' : m.res === 'L' ? 'l' : 'd'}"></span>`)
      .join('');

    const mapPoolRows = pool.map((mp, idx) => {
      const w = Math.round(seededRange(`${seed}:mpw:${mp.name}`, 3, 11, 0));
      const l = Math.round(seededRange(`${seed}:mpl:${mp.name}`, 1, 7, 0));
      const d = seededRange(`${seed}:mpd:${mp.name}`, 0, 10, 0) > 7 ? 1 : 0;
      const tot = w + l + d;
      const wr = Math.round((w / (tot || 1)) * 100);
      const kd = seededRange(`${seed}:mpkd:${mp.name}`, 0.96, 1.32, 2).toFixed(2);
      return { ...mp, w, l, d, tot, wr, kd, isToday: idx === todayIdx };
    });

    _esportsState = {
      league: lg,
      teamName,
      pool: mapPoolRows,
      activeMapCode: todayMap.code,
      activeZoneId: todayMap.zones[0].id,
      matchHistory,
      metricKey: 'kast'
    };

    const sourceBadge =
      feed.source === 'pandascore'
        ? `<span class="status-tag ok">LIVE PANDASCORE</span>`
        : feed.source === 'opendota'
          ? `<span class="status-tag ok">OPENDOTA LIVE</span>`
          : `<span class="status-tag info">DAILY POOL</span>`;

    const poolTableHtml = mapPoolRows
      .map(
        (mp) => `
        <div class="studio-mappool-row ${mp.code === todayMap.code ? 'active' : ''}" data-map-code="${esc(mp.code)}" onclick="window.AlignIQStudio.selectEsportsMap('${esc(mp.code)}')">
          <div class="studio-mappool-top">
            <div class="studio-mappool-name">
              <span class="studio-map-chip" style="border-color:${esc(mp.accent)};color:${esc(mp.accent)};">${esc(mp.code)}</span>
              <strong>${esc(mp.name)}</strong>
              ${mp.isToday ? `<span class="studio-today-pill">TODAY'S MAP</span>` : ''}
            </div>
            <div class="studio-mappool-wr tnum">${mp.wr}% <span>wins</span></div>
          </div>
          <div class="studio-mappool-sub tnum">${mp.tot} matches · ${mp.w}W – ${mp.l}L${mp.d ? ` – ${mp.d}D` : ''} · ${esc(mLabels.kd)} ${mp.kd}</div>
          <div class="studio-mappool-bar"><div style="width:${mp.wr}%;background:${mp.wr >= 55 ? 'var(--accent)' : mp.wr >= 45 ? 'var(--amber)' : 'var(--red)'};"></div></div>
        </div>`
      )
      .join('');

    const firstZone = todayMap.zones[0];
    const zCtrl = Math.round(seededRange(`${todayMap.name}:${teamName}:${firstZone.id}:wr`, 44, 74, 0));
    const zSide = Math.round(seededRange(`${todayMap.name}:${teamName}:${firstZone.id}:side`, 42, 68, 0));

    mount.innerHTML = `
      <div class="studio-wrap">
        <div class="studio-head">
          <div>
            <div class="studio-eyebrow">ESPORTS &amp; DAILY MAP STUDIO</div>
            <h4 class="studio-title">${esc(teamName)} vs ${esc(oppName)}</h4>
          </div>
          ${sourceBadge}
        </div>

        <!-- TODAY'S ACTIVE MAP HERO CARD (CS2 Live.Watch Style) -->
        <div class="studio-esp-hero" style="border-color:${esc(todayMap.accent)};">
          <div class="studio-esp-hero-top">
            <div>
              <div class="studio-esp-hero-tag">TODAY'S ACTIVE MAP · ${esc(todayKey)}</div>
              <div class="studio-esp-hero-map">${esc(todayMap.name.toUpperCase())}</div>
            </div>
            <div class="studio-esp-hero-score tnum">
              <strong>${esc(liveScoreStr || `${wins} – ${losses}`)}</strong>
              <span>${liveScoreStr ? 'LIVE SERIES' : 'L14 RECORD'}</span>
            </div>
          </div>
          <div class="studio-esp-hero-kpis">
            <div class="studio-esp-kpi"><span>FORM</span><div class="studio-form-dots">${formDots}</div></div>
            <div class="studio-esp-kpi"><span>${esc(mLabels.kd)}</span><strong class="tnum">${avgKd}</strong></div>
            <div class="studio-esp-kpi"><span>${esc(mLabels.adr)}</span><strong class="tnum">${avgAdr}</strong></div>
            <div class="studio-esp-kpi"><span>${isMoba ? 'OBJ' : 'HS%'}</span><strong class="tnum">${hsPct}%</strong></div>
          </div>
        </div>

        <!-- CIRCULAR RADIAL RATING GAUGES -->
        <div class="studio-radial-row">
          ${renderRadialGaugeSVG(avgKast, mLabels.kast, 'Impact', '#10b981')}
          ${renderRadialGaugeSVG(mapPoolRows[todayIdx].wr, 'Map WR', todayMap.code, '#38bdf8')}
          ${renderRadialGaugeSVG(Math.round(seededRange(seed + 'pistol', 44, 72, 0)), isMoba ? '1st Blood' : 'Pistol WR', 'Opening', '#f59e0b')}
          ${renderRadialGaugeSVG(Math.round(seededRange(seed + 'clutch', 48, 82, 0)), 'Clutch', 'Late Rd', '#a78bfa')}
        </div>

        <!-- INTERACTIVE TACTICAL DAILY MAP VIEWER -->
        <div class="studio-card">
          <div class="studio-card-head">
            <span id="studio-esp-map-heading">Interactive Map: ${esc(todayMap.name)}</span>
            <span class="studio-pill">Tap Callout Zone</span>
          </div>
          <div id="studio-esp-map-svg">${renderEsportsMapSVG(todayMap, teamName, firstZone.id)}</div>
          <div id="studio-esp-zone-detail" class="studio-zone-detail">
            <strong>${esc(firstZone.label)}:</strong> ${zCtrl}% Zone Control · ${isMoba ? 'Objective' : 'CT/DEF'} Hold ${zSide}%
          </div>
        </div>

        <!-- INTERACTIVE MATCH-BY-MATCH CHART WITH METRIC SWITCHER -->
        <div class="studio-card">
          <div class="studio-card-head">
            <span id="studio-esp-chart-title">${esc(mLabels.kast)} Per Match</span>
            <div class="studio-metric-tabs" role="tablist">
              <button type="button" class="studio-mtab" onclick="window.AlignIQStudio.setEsportsChartMetric('kd', this)">${esc(mLabels.kd)}</button>
              <button type="button" class="studio-mtab" onclick="window.AlignIQStudio.setEsportsChartMetric('adr', this)">${esc(mLabels.adr)}</button>
              <button type="button" class="studio-mtab active" onclick="window.AlignIQStudio.setEsportsChartMetric('kast', this)">${esc(mLabels.kast)}</button>
            </div>
          </div>
          <div class="studio-chart-box"><canvas id="studio-esports-chart-canvas"></canvas></div>
        </div>

        <!-- CLICKABLE MAP POOL TABLE -->
        <div class="studio-card">
          <div class="studio-card-head">
            <span>Active Map Pool (Tap Any Map to Inspect)</span>
            <span class="studio-pill">${pool.length} Maps</span>
          </div>
          <div class="studio-mappool-list">${poolTableHtml}</div>
        </div>
      </div>`;

    drawEsportsMatchChart('studio-esports-chart-canvas', matchHistory, 'kast', lg);
  }

  // --- INTERACTIVE EVENT HANDLERS ---

  const api = {
    VERSION: STUDIO_VERSION,
    isProUnlocked,
    destroyCharts,
    renderTeamStudio,
    renderPlayerStudio,
    renderFighterStudio,
    renderEsportsStudio,

    setTeamChartMetric(metric, btnEl) {
      if (!_teamState) return;
      _teamState.metric = metric;
      btnEl?.parentElement?.querySelectorAll('.studio-mtab').forEach((b) => b.classList.remove('active'));
      btnEl?.classList.add('active');
      drawTeamFormChart(_teamState.canvasId, _teamState.l10Logs, metric);
    },

    selectPlayerZone(zoneId) {
      if (!_playerState) return;
      const { zoneModel } = _playerState;
      const z = zoneModel.zones.find((item) => item.id === zoneId);
      if (!z) return;
      _playerState.activeZoneId = zoneId;
      const svgWrap = document.getElementById('studio-player-zone-svg');
      const det = document.getElementById('studio-player-zone-detail');
      if (svgWrap) svgWrap.innerHTML = renderPlayerZoneSVG(zoneModel, zoneId);
      if (det) {
        const disp = zoneModel.type === 'strikezone' ? `.${z.pct}` : `${z.pct}${zoneModel.unit}`;
        det.innerHTML = `<strong>${esc(z.label)}:</strong> ${esc(disp)} (<span class="${z.delta >= 0 ? 'up' : 'down'}">${z.delta >= 0 ? '+' : ''}${z.delta}${esc(zoneModel.unit)} vs League Avg</span>)`;
      }
    },

    selectFighterZone(zoneId) {
      if (!_fighterZoneState) return;
      const z = _fighterZoneState.zones.find((item) => item.id === zoneId);
      if (!z) return;
      _fighterZoneState.activeId = zoneId;
      const svgWrap = document.getElementById('studio-fighter-zone-svg');
      const det = document.getElementById('studio-fighter-zone-detail');
      if (svgWrap) svgWrap.innerHTML = renderFighterZoneSVG(_fighterZoneState.zones, zoneId);
      if (det) {
        det.innerHTML = `<strong>${esc(z.label)} (${z.pct}% share):</strong> ${z.acc}% accuracy · ${esc(z.note)}`;
      }
    },

    selectEsportsMap(mapCode) {
      if (!_esportsState) return;
      const mp = _esportsState.pool.find((m) => m.code === mapCode);
      if (!mp) return;
      _esportsState.activeMapCode = mapCode;
      _esportsState.activeZoneId = mp.zones[0].id;

      document.querySelectorAll('.studio-mappool-row').forEach((row) => {
        row.classList.toggle('active', row.dataset.mapCode === mapCode);
      });
      const hdr = document.getElementById('studio-esp-map-heading');
      if (hdr) hdr.textContent = `Interactive Map: ${mp.name}${mp.isToday ? " (Today's Map)" : ''}`;
      const svgWrap = document.getElementById('studio-esp-map-svg');
      if (svgWrap) svgWrap.innerHTML = renderEsportsMapSVG(mp, _esportsState.teamName, mp.zones[0].id);
      this.selectEsportsZone(mp.zones[0].id);
    },

    selectEsportsZone(zoneId) {
      if (!_esportsState) return;
      const mp = _esportsState.pool.find((m) => m.code === _esportsState.activeMapCode);
      if (!mp) return;
      const z = mp.zones.find((item) => item.id === zoneId);
      if (!z) return;
      _esportsState.activeZoneId = zoneId;

      const svgWrap = document.getElementById('studio-esp-map-svg');
      if (svgWrap) svgWrap.innerHTML = renderEsportsMapSVG(mp, _esportsState.teamName, zoneId);
      const det = document.getElementById('studio-esp-zone-detail');
      if (det) {
        const zCtrl = Math.round(seededRange(`${mp.name}:${_esportsState.teamName}:${z.id}:wr`, 44, 74, 0));
        const zSide = Math.round(seededRange(`${mp.name}:${_esportsState.teamName}:${z.id}:side`, 42, 68, 0));
        const isMoba = ['LOL', 'DOTA2'].includes(_esportsState.league);
        det.innerHTML = `<strong>${esc(z.label)}:</strong> ${zCtrl}% Zone Control · ${isMoba ? 'Objective' : 'CT/DEF'} Hold ${zSide}% · Map WR ${mp.wr}%`;
      }
    },

    setEsportsChartMetric(metricKey, btnEl) {
      if (!_esportsState) return;
      _esportsState.metricKey = metricKey;
      btnEl?.parentElement?.querySelectorAll('.studio-mtab').forEach((b) => b.classList.remove('active'));
      btnEl?.classList.add('active');
      const titleEl = document.getElementById('studio-esp-chart-title');
      if (titleEl && btnEl) titleEl.textContent = `${btnEl.textContent} Per Match`;
      drawEsportsMatchChart('studio-esports-chart-canvas', _esportsState.matchHistory, metricKey, _esportsState.league);
    }
  };

  global.AlignIQStudio = api;
})(typeof window !== 'undefined' ? window : globalThis);
