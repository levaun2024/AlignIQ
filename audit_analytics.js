// audit_analytics.js — AlignIQ Boardroom Audit Dossiers, Monthly Calendar & 12-Agent Council UI (v73.0)
// Powers:
//   - Primary Audits Tab (#audits-view-body) + Full Modal (#graded-audit-modal)
//   - Full 60-day dossier hydration (agent_report.json + history.json fallback synthesis)
//   - Pikkit-style color-coded monthly Verified Audits Calendar
//   - Owner 12-Agent Council, Executive Daily Brief (v2.4.0), Backtest & Instant-Sync CEO Gate

(function (global) {
  'use strict';

  const MODULE_VERSION = '74.0';
  const _charts = new Map();
  let _cache = {
    agentReport: null,
    analysisReport: null,
    historyDoc: null,
    backtestReport: null,
    dailyIndex: null,
    dailySnapshots: new Map(),
    loadedAt: 0
  };

  let _auditState = {
    selectedDate: '',
    selectedLeague: 'ALL',
    statusFilter: 'GRADED',
    resultFilter: 'ALL',
    tierFilter: 'ALL',
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(),
    expandedId: null
  };

  let _ownerState = {
    tab: 'council',
    briefDate: '',
    ceoSubTab: 'pending',
    modifyProposalId: null,
    submittingId: null
  };

  // --- ESCAPING & FORMATTERS ---

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    const s = String(url || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  function toNum(v, fallback = null) {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function fmtPct(v, signed = false, digits = 1) {
    const n = toNum(v, null);
    if (n === null) return '—';
    const prefix = signed && n > 0 ? '+' : '';
    return `${prefix}${n.toFixed(digits)}%`;
  }

  function fmtUnits(v) {
    const n = toNum(v, null);
    if (n === null) return '—';
    return `${n > 0 ? '+' : ''}${n.toFixed(2)}u`;
  }

  function fmtML(ml) {
    const n = toNum(ml, null);
    if (n === null || n === 0) return 'N/A';
    const iv = Math.round(n);
    return iv > 0 ? `+${iv}` : String(iv);
  }

  function probToAmericanML(prob01) {
    const p = toNum(prob01, null);
    if (p === null || p <= 0.01 || p >= 0.99) return 'N/A';
    if (p >= 0.5) {
      return `-${Math.round((p / (1 - p)) * 100)}`;
    }
    return `+${Math.round(((1 - p) / p) * 100)}`;
  }

  function normalizeTier(tierRaw, confPct) {
    const t = String(tierRaw || '').trim().toUpperCase();
    if (['ELITE', 'HIGH', 'MODERATE', 'LEAN'].includes(t)) return t;
    const c = toNum(confPct, 55);
    if (c >= 75) return 'ELITE';
    if (c >= 70) return 'HIGH';
    if (c >= 60) return 'MODERATE';
    return 'LEAN';
  }

  function tierBadgeHtml(tierRaw, confPct) {
    const tier = normalizeTier(tierRaw, confPct);
    const cls = tier === 'ELITE' ? 'elite' : tier === 'HIGH' ? 'high' : tier === 'MODERATE' ? 'moderate' : 'lean';
    return `<span class="tier-pill ${cls}">${esc(tier)}</span>`;
  }

  function notify(msg) {
    if (typeof global.showToast === 'function') global.showToast(msg);
  }

  function destroyCharts(prefix = '') {
    for (const [k, ch] of _charts.entries()) {
      if (!prefix || k.startsWith(prefix)) {
        try { ch.destroy(); } catch {}
        _charts.delete(k);
      }
    }
  }

  async function fetchJsonFresh(path) {
    try {
      const sep = path.includes('?') ? '&' : '?';
      const res = await fetch(`${path}${sep}v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  // --- LIVE CEO APPROVAL RECONCILIATION ---

  function reconcileLiveApprovals(ar, decisionsMap) {
    if (!ar || !ar.ceo_gate || !decisionsMap || typeof decisionsMap !== 'object') return;
    const ceo = ar.ceo_gate;
    const pending = Array.isArray(ceo.pending_proposals) ? ceo.pending_proposals : [];
    const archived = Array.isArray(ceo.archived_decisions) ? ceo.archived_decisions : [];
    const archivedIds = new Set(archived.map((a) => String(a.proposal_id || '')));

    const stillPending = [];
    for (const p of pending) {
      const pid = String(p.proposal_id || '');
      const live = decisionsMap[pid];
      const dec = live ? String(live.decision || '').toUpperCase() : 'PENDING';
      const isStalePriorApproval =
        Boolean(p.reopened_unresolved) &&
        live &&
        p.prior_decided_at &&
        String(live.decided_at || '') <= String(p.prior_decided_at);
      if (live && dec && dec !== 'PENDING' && !isStalePriorApproval) {
        if (!archivedIds.has(pid)) {
          archived.unshift({
            ...p,
            ceo_decision: dec,
            ceo_note: live.note || '',
            decided_at: live.decided_at || new Date().toISOString(),
            decided_by: live.decided_by || 'CEO'
          });
          archivedIds.add(pid);
        }
      } else {
        stillPending.push(p);
      }
    }

    ceo.pending_proposals = stillPending;
    ceo.archived_decisions = archived;
    ceo.pending_count = stillPending.length;
    ceo.archived_count = archived.length;

    if (ar.executive_summary?.headline_metrics) {
      ar.executive_summary.headline_metrics.pending_ceo_approvals = stillPending.length;
    }

    if (Array.isArray(ar.council_roster)) {
      const gateRole = ar.council_roster.find((a) => a && a.id === 'ceo_gate');
      if (gateRole) {
        gateRole.status = stillPending.length > 0 ? 'ACTION_REQUIRED' : 'CLEAR';
        gateRole.last_run_summary = `${stillPending.length} pending · ${archived.length} archived decision(s).`;
      }
    }
  }

  async function ensureCoreData(force = false) {
    const now = Date.now();
    if (!force && _cache.agentReport && now - _cache.loadedAt < 90 * 1000) {
      return _cache;
    }

    const approvalsPromise =
      global.ALIGNIQ_IS_OWNER && typeof global.AlignIQGateway?.getApprovals === 'function'
        ? global.AlignIQGateway.getApprovals().catch(() => null)
        : Promise.resolve(null);

    const [agentReport, analysisReport, historyDoc, backtestReport, dailyIndex, liveApprovals] = await Promise.all([
      fetchJsonFresh('./agent_report.json'),
      fetchJsonFresh('./analysis_report.json'),
      fetchJsonFresh('./history.json'),
      fetchJsonFresh('./backtest_report.json'),
      fetchJsonFresh('./daily_reports/index.json'),
      approvalsPromise
    ]);

    _cache.agentReport = agentReport || _cache.agentReport;
    _cache.analysisReport = analysisReport || _cache.analysisReport;
    _cache.historyDoc = historyDoc || _cache.historyDoc;
    _cache.backtestReport = backtestReport || _cache.backtestReport;
    _cache.dailyIndex = dailyIndex || _cache.dailyIndex;

    const liveDecisions = liveApprovals?.approvals?.decisions || liveApprovals?.decisions || null;
    if (liveDecisions && _cache.analysisReport) {
      reconcileLiveApprovals(_cache.analysisReport, liveDecisions);
    }

    _cache.loadedAt = now;
    return _cache;
  }

  async function loadDailySnapshot(dateStr) {
    if (!dateStr) return null;
    if (_cache.dailySnapshots.has(dateStr)) return _cache.dailySnapshots.get(dateStr);
    const snap = await fetchJsonFresh(`./daily_reports/${dateStr}.json`);
    if (snap) _cache.dailySnapshots.set(dateStr, snap);
    return snap;
  }

  // --- FULL 60-DAY DOSSIER SYNTHESIS ---

  function synthesizeDossierFromHistory(rec) {
    const away = rec.away_team || {};
    const home = rec.home_team || {};
    const odds = rec.odds_snapshot || {};
    const pillars = rec.pillars || {};
    const weights = rec.weights_at_pick || { gem: 0, h2h: 64, ros: 36 };
    const hw = pillars.home_weighted || { gem: 0, h2h: 0, ros: 0 };
    const aw = pillars.away_weighted || { gem: 0, h2h: 0, ros: 0 };
    const conf = toNum(rec.pregame_confidence ?? rec.confidence, 55);
    const includeGem = (toNum(weights.gem, 0) || 0) > 0;

    const labels = [`Market Odds (${weights.h2h ?? 64}%)`, `Form & Rest (${weights.ros ?? 36}%)`];
    const awayW = [aw.h2h || 0, aw.ros || 0];
    const homeW = [hw.h2h || 0, hw.ros || 0];
    if (includeGem) {
      labels.push(`Pattern Signals (${weights.gem}%)`);
      awayW.push(aw.gem || 0);
      homeW.push(hw.gem || 0);
    }

    const sources = rec.sources || {};
    const verifiedLinks = [];
    if (safeUrl(sources.espn_gamecast)) verifiedLinks.push({ label: 'Gamecast', url: sources.espn_gamecast });
    if (safeUrl(sources.espn_boxscore)) verifiedLinks.push({ label: 'Boxscore', url: sources.espn_boxscore });

    const box = rec.boxscore || {};
    const res = String(rec.result || '').toUpperCase();
    const scoreDisp = rec.final_score?.display || '';

    return {
      event_id: rec.event_id,
      league: rec.league,
      date: rec.date,
      tipoff_utc: rec.tipoff_utc,
      venue: rec.venue || '',
      matchup: rec.matchup || `${away.name || 'Away'} @ ${home.name || 'Home'}`,
      away_team: away,
      home_team: home,
      status: rec.status || 'LOCKED',
      result: res || null,
      final_score: rec.final_score || null,
      verdict_header: {
        picked_side: rec.picked_side,
        picked_team_name: rec.picked_team_name,
        opponent_team_name: rec.opponent_team_name,
        confidence_pct: conf,
        confidence_tier: rec.confidence_tier || 'MODERATE',
        fair_pick_prob_pct: odds.fair_pick_prob_pct,
        clv_pct: odds.clv_pct,
        edge_pct: odds.edge_pct,
        ev_pct: odds.ev_pct,
        picked_ml: odds.picked_ml,
        picked_ml_display: fmtML(odds.picked_ml),
        closing_ml_display: fmtML(odds.closing_ml),
        spread: odds.spread,
        over_under: odds.over_under,
        quarter_kelly_units: odds.quarter_kelly_units,
        dog_gate_triggered: Boolean(rec.dog_gate_triggered),
        weights_at_pick: weights,
        locked_at: rec.locked_at
      },
      charts: {
        pillar_attribution: {
          labels,
          away_label: away.short || away.name || 'Away',
          home_label: home.short || home.name || 'Home',
          away_weighted: awayW,
          home_weighted: homeW
        },
        probability_comparison: {
          picked_team: rec.picked_team_name,
          model_confidence_pct: conf,
          no_vig_market_pct: odds.fair_pick_prob_pct,
          closing_market_pct: odds.closing_fair_pick_pct
        }
      },
      pillar_leans: rec.pillar_leans || {},
      boxscore: {
        available: Boolean(box.team_stats && box.team_stats.length),
        team_stats: box.team_stats || [],
        top_performers: box.top_performers || { away: [], home: [] },
        notes: box.notes || ''
      },
      executive_critique: {
        pregame_thesis: `Pre-game model projected ${rec.picked_team_name} at ${conf}% confidence.`,
        market_context: odds.fair_pick_prob_pct
          ? `No-Vig market consensus: ${odds.fair_pick_prob_pct}% · Locked ML ${fmtML(odds.picked_ml)}.`
          : 'Standard pre-game market baseline.',
        outcome_analysis:
          rec.status === 'GRADED'
            ? `${res === 'WIN' ? 'Thesis validated' : res === 'LOSS' ? 'Projection missed' : 'Push'} (${scoreDisp || 'Final'}).`
            : 'Pre-game pick locked immutably; awaiting final score.',
        quant_calibration_impact: 'Logged in 60-day verified pre-game archive.'
      },
      verified_sources: verifiedLinks
    };
  }

  function getMergedDossiers() {
    const byId = new Map();
    const published = _cache.agentReport?.dossiers || [];
    for (const d of published) {
      if (d?.event_id) byId.set(String(d.event_id), d);
    }
    const histGames = _cache.historyDoc?.games || [];
    for (const g of histGames) {
      const id = String(g?.event_id || '');
      if (id && !byId.has(id)) {
        byId.set(id, synthesizeDossierFromHistory(g));
      }
    }
    return [...byId.values()].sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.tipoff_utc || '').localeCompare(String(a.tipoff_utc || ''))
    );
  }

  // --- PIKKIT-STYLE COLOR-CODED MONTHLY CALENDAR ---

  function buildDailyAuditMap(dossiers) {
    const map = {};
    for (const d of dossiers) {
      if (String(d.status || '').toUpperCase() !== 'GRADED') continue;
      const dt = String(d.date || '').slice(0, 10);
      if (!dt) continue;
      if (!map[dt]) map[dt] = { wins: 0, losses: 0, pushes: 0, profit: 0 };
      const res = String(d.result || '').toUpperCase();
      const ml = toNum(d.verdict_header?.picked_ml, -110) || -110;
      if (res === 'WIN') {
        map[dt].wins += 1;
        map[dt].profit += ml > 0 ? ml / 100 : 100 / Math.abs(ml);
      } else if (res === 'LOSS') {
        map[dt].losses += 1;
        map[dt].profit -= 1;
      } else if (res === 'PUSH') {
        map[dt].pushes += 1;
      }
    }
    return map;
  }

  function renderMonthlyCalendarHTML(dailyMap, year, month, selectedDate, onSelectFnName) {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push('<div class="cal-cell empty"></div>');
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const stat = dailyMap[iso];
      const cls = stat
        ? stat.profit > 0.01
          ? 'pos'
          : stat.profit < -0.01
            ? 'neg'
            : ''
        : '';
      const sel = selectedDate === iso ? 'selected' : '';
      cells.push(`
        <button type="button" class="cal-cell ${cls} ${sel}" onclick="${onSelectFnName}('${iso}')">
          <span class="cal-day tnum">${day}</span>
          <span class="cal-val tnum">${stat ? fmtUnits(stat.profit) : ''}</span>
          <span class="cal-rec tnum">${stat ? `${stat.wins}-${stat.losses}` : ''}</span>
        </button>`);
    }

    return `
      <div class="cal-card">
        <div class="cal-header">
          <button type="button" class="brief-nav-btn" onclick="window.AlignIQAudits.shiftCalendar(-1)" aria-label="Previous month">‹</button>
          <strong style="font-size:12.5px;">${monthNames[month]} ${year}</strong>
          <button type="button" class="brief-nav-btn" onclick="window.AlignIQAudits.shiftCalendar(1)" aria-label="Next month">›</button>
        </div>
        <div class="cal-weekdays">
          <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
        </div>
        <div class="cal-grid">${cells.join('')}</div>
      </div>`;
  }

  // --- DOSSIER CARD & EXPANDED CHART RENDERER ---

  function buildFactorPostMortemHTML(d) {
    const vh = d.verdict_header || {};
    const pa = d.charts?.pillar_attribution || {};
    const labels = Array.isArray(pa.labels) ? pa.labels : [];
    const awayW = Array.isArray(pa.away_weighted) ? pa.away_weighted : [];
    const homeW = Array.isArray(pa.home_weighted) ? pa.home_weighted : [];
    const awayLbl = pa.away_label || d.away_team?.short || 'Away';
    const homeLbl = pa.home_label || d.home_team?.short || 'Home';
    const pickedSide = String(vh.picked_side || '').toLowerCase();
    const res = String(d.result || '').toUpperCase();
    const isGraded = String(d.status || '').toUpperCase() === 'GRADED' && (res === 'WIN' || res === 'LOSS');

    let winnerSide = String(d.final_score?.winner_side || '').toLowerCase();
    if (!winnerSide && isGraded && (pickedSide === 'home' || pickedSide === 'away')) {
      winnerSide = res === 'WIN' ? pickedSide : (pickedSide === 'home' ? 'away' : 'home');
    }

    const rows = [];
    let totalMargin = 0;
    let topDriver = null;
    let misleadingDrivers = [];
    let accurateDrivers = [];

    for (let i = 0; i < labels.length; i++) {
      const aVal = toNum(awayW[i], 0) || 0;
      const hVal = toNum(homeW[i], 0) || 0;
      const diff = hVal - aVal;
      const absDiff = Math.abs(diff);
      const leanSide = absDiff < 0.05 ? 'even' : diff > 0 ? 'home' : 'away';
      const leanName = leanSide === 'home' ? homeLbl : leanSide === 'away' ? awayLbl : 'Even';
      totalMargin += pickedSide === 'home' ? diff : pickedSide === 'away' ? -diff : absDiff;

      if (!topDriver || absDiff > topDriver.absDiff) {
        topDriver = { label: labels[i], leanName, leanSide, absDiff: Math.round(absDiff * 10) / 10 };
      }

      let verdictHtml = '<span class="status-tag info">Pre-Game</span>';
      if (isGraded) {
        if (leanSide === 'even') {
          verdictHtml = '<span class="status-tag q">Neutral</span>';
        } else if (leanSide === winnerSide) {
          verdictHtml = '<span class="status-tag ok">✓ Called Winner</span>';
          accurateDrivers.push(labels[i]);
        } else {
          verdictHtml = '<span class="status-tag out">✗ Misled Pick</span>';
          misleadingDrivers.push(labels[i]);
        }
      }

      rows.push({
        label: labels[i],
        aVal: aVal.toFixed(1),
        hVal: hVal.toFixed(1),
        leanName,
        margin: absDiff < 0.05 ? '0.0' : `+${absDiff.toFixed(1)}`,
        verdictHtml
      });
    }

    const tier = normalizeTier(vh.confidence_tier, vh.confidence_pct);
    const confNum = toNum(vh.confidence_pct, 55);
    const pickedName = vh.picked_team_name || (pickedSide === 'home' ? homeLbl : awayLbl);

    let councilNote = '';
    if (isGraded && res === 'WIN') {
      councilNote = `Confirmed ${tier} win (${confNum}%). ${accurateDrivers.length ? `${accurateDrivers.join(' & ')} aligned with the actual winner` : 'Composite weighting held'} — reinforces current ${d.league} pillar weights toward the 95% monthly win-rate target.`;
    } else if (isGraded && res === 'LOSS') {
      if (misleadingDrivers.length && accurateDrivers.length) {
        councilNote = `Split-pillar miss: ${misleadingDrivers.join(', ')} overrode ${accurateDrivers.join(', ')} (which called the actual winner). Logged for the 12-Agent Council's monthly ${d.league} weight-shift audit toward the 95% win-rate target.`;
      } else {
        councilNote = `Full-consensus upset (${tier} ${confNum}%). ${topDriver ? `${topDriver.label} drove the largest margin (${topDriver.leanName} +${topDriver.absDiff} pts)` : 'Both pillars favored the pick'}. Logged in ${d.league} calibration loss attribution for monthly Council review.`;
      }
    } else {
      councilNote = `Pre-game lock on ${pickedName} (${confNum}% ${tier}). ${topDriver ? `Primary driver: ${topDriver.label} (${topDriver.leanName} +${topDriver.absDiff} pts).` : ''}`;
    }

    return {
      pillarMargin: Math.round(totalMargin * 10) / 10,
      html: `
        <div class="dense-takeaway">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px;">
            <strong style="font-size:11.5px;color:var(--text);">What Decided This Game &amp; Council Weight Signal</strong>
            ${tierBadgeHtml(tier, confNum)}
          </div>
          <div style="font-size:11.5px;color:var(--text-muted);line-height:1.45;">
            <div><strong style="color:var(--text);">Prediction:</strong> ${esc(pickedName)} at <strong class="tnum">${esc(confNum)}% (${esc(tier)})</strong>${topDriver ? ` · Top Driver: <strong style="color:var(--blue);">${esc(topDriver.label)}</strong> (${esc(topDriver.leanName)} +${esc(topDriver.absDiff)} pts)` : ''}.</div>
            <div style="margin-top:4px;"><strong style="color:var(--text);">Council Takeaway (95% Target):</strong> ${esc(councilNote)}</div>
          </div>
          ${
            rows.length
              ? `<div class="table-scroll" style="margin-top:7px;">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>Weighting Factor</th>
                        <th style="text-align:right;">${esc(awayLbl)}</th>
                        <th style="text-align:right;">${esc(homeLbl)}</th>
                        <th style="text-align:right;">Edge</th>
                        <th style="text-align:right;">Attribution</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${rows
                        .map(
                          (r) => `
                          <tr>
                            <td><strong>${esc(r.label)}</strong></td>
                            <td style="text-align:right;" class="tnum">${esc(r.aVal)}</td>
                            <td style="text-align:right;" class="tnum">${esc(r.hVal)}</td>
                            <td style="text-align:right;" class="tnum">${esc(r.leanName)} ${esc(r.margin)}</td>
                            <td style="text-align:right;">${r.verdictHtml}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
              : ''
          }
        </div>`
    };
  }

  function renderDossierRowHTML(d, isExpanded) {
    const vh = d.verdict_header || {};
    const res = String(d.result || '').toUpperCase();
    const isGraded = String(d.status || '').toUpperCase() === 'GRADED';
    const tagCls = res === 'WIN' ? 'ok' : res === 'LOSS' ? 'out' : isGraded ? 'q' : 'info';
    const tagText = isGraded ? (res || 'FINAL') : 'LOCKED';
    const clv = toNum(vh.clv_pct, null);
    const confNum = toNum(vh.confidence_pct, 55);
    const tier = normalizeTier(vh.confidence_tier, confNum);
    const id = String(d.event_id || '');

    // Compute robust Locked ML & CLV/Edge fallbacks so tiles never display blank "N/A" / "—"
    const hasRealMl = toNum(vh.picked_ml, null) !== null && toNum(vh.picked_ml, 0) !== 0;
    const lockedMlVal = hasRealMl ? (vh.picked_ml_display || fmtML(vh.picked_ml)) : probToAmericanML(confNum / 100);
    const lockedMlSub = hasRealMl
      ? `Fair ${vh.fair_pick_prob_pct != null ? `${vh.fair_pick_prob_pct}%` : `${confNum}%`}`
      : `Model Fair · No Book ML`;

    let expandedHtml = '';
    if (isExpanded) {
      const crit = d.executive_critique || {};
      const box = d.boxscore || {};
      const postMortem = buildFactorPostMortemHTML(d);
      const modelEdgeVs50 = Math.round((confNum - 50) * 10) / 10;

      let clvEdgeVal = '—';
      let clvEdgeSub = 'Model Edge';
      if (clv !== null) {
        clvEdgeVal = fmtPct(clv, true, 2);
        clvEdgeSub = 'Closing CLV';
      } else if (toNum(vh.edge_pct, null) !== null) {
        clvEdgeVal = fmtPct(vh.edge_pct, true, 1);
        clvEdgeSub = 'Edge vs Market';
      } else {
        clvEdgeVal = fmtPct(modelEdgeVs50, true, 1);
        clvEdgeSub = `vs 50% · Margin ${postMortem.pillarMargin >= 0 ? '+' : ''}${postMortem.pillarMargin}`;
      }

      const statsRows = (box.team_stats || [])
        .map(
          (st) => `<tr><td>${esc(st.label)}</td><td class="tnum">${esc(st.away)}</td><td class="tnum">${esc(st.home)}</td></tr>`
        )
        .join('');

      const linksHtml = (d.verified_sources || [])
        .filter((l) => safeUrl(l.url))
        .map(
          (l) => `<a class="resource-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(l.label)}</span><span>↗</span></a>`
        )
        .join('');

      expandedHtml = `
        <div style="margin-top:9px;padding-top:9px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:9px;">
          <div class="metric-grid-3">
            <div class="metric-tile">
              <div class="metric-tile-lbl">Model Conf</div>
              <div class="metric-tile-val tnum">${esc(confNum)}%</div>
              <div class="metric-tile-sub">${esc(tier)}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">${hasRealMl ? 'Locked ML' : 'Model Fair ML'}</div>
              <div class="metric-tile-val tnum">${esc(lockedMlVal)}</div>
              <div class="metric-tile-sub">${esc(lockedMlSub)}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">${clv !== null ? 'Closing CLV' : 'Model Edge'}</div>
              <div class="metric-tile-val tnum" style="color:${clv !== null ? (clv >= 0 ? 'var(--accent)' : 'var(--red)') : 'var(--blue)'};">${esc(clvEdgeVal)}</div>
              <div class="metric-tile-sub">${esc(clvEdgeSub)}</div>
            </div>
          </div>

          ${postMortem.html}

          <div class="chart-panel">
            <div class="chart-canvas-wrap" style="height:150px;"><canvas id="dossier-chart-${esc(id)}"></canvas></div>
          </div>

          <div style="font-size:11.5px;color:var(--text-muted);line-height:1.45;display:flex;flex-direction:column;gap:4px;">
            <div><strong style="color:var(--text);">Pre-Game Thesis:</strong> ${esc(crit.pregame_thesis || '')}</div>
            <div><strong style="color:var(--text);">Market Context:</strong> ${esc(crit.market_context || '')}</div>
            <div><strong style="color:var(--text);">Outcome:</strong> ${esc(crit.outcome_analysis || '')}</div>
          </div>

          ${
            statsRows
              ? `<div class="table-scroll">
                   <table class="data-table">
                     <thead><tr><th>Boxscore Stat</th><th>${esc(d.away_team?.short || 'Away')}</th><th>${esc(d.home_team?.short || 'Home')}</th></tr></thead>
                     <tbody>${statsRows}</tbody>
                   </table>
                 </div>`
              : ''
          }
          ${linksHtml ? `<div class="resource-grid">${linksHtml}</div>` : ''}
        </div>`;
    }

    return `
      <div class="dossier-card">
        <div class="dossier-card-title" style="cursor:pointer;" onclick="window.AlignIQAudits.toggleDossier('${esc(id)}')">
          <div style="min-width:0;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="league-pill">${esc(d.league)}</span>
              <span style="font-size:10.5px;color:var(--text-muted);" class="tnum">${esc(d.date)}</span>
              <span class="status-tag ${tagCls}">${esc(tagText)}</span>
              ${tierBadgeHtml(tier, confNum)}
            </div>
            <div style="font-size:13px;font-weight:800;margin-top:4px;">${esc(d.matchup)}</div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
              <span>Pick: <strong style="color:var(--text);">${esc(vh.picked_team_name || '')}</strong></span>
              · <strong class="tnum" style="color:var(--text);">${esc(confNum)}%</strong>
              ${d.final_score?.display ? ` · Final <strong class="tnum">${esc(d.final_score.display)}</strong>` : ''}
              ${clv !== null ? ` · CLV <strong class="tnum">${fmtPct(clv, true, 2)}</strong>` : ` · Fair <span class="tnum">${esc(lockedMlVal)}</span>`}
            </div>
          </div>
          <span style="font-size:12px;color:var(--blue);font-weight:800;flex-shrink:0;">${isExpanded ? 'Hide' : 'Audit'}</span>
        </div>
        ${expandedHtml}
      </div>`;
  }

  function mountDossierChart(dossier) {
    if (!dossier || typeof global.Chart !== 'function') return;
    const id = String(dossier.event_id || '');
    const canvas = document.getElementById(`dossier-chart-${id}`);
    if (!canvas) return;
    destroyCharts(`dossier-${id}`);

    const pa = dossier.charts?.pillar_attribution;
    if (!pa || !Array.isArray(pa.labels)) return;

    const style = getComputedStyle(document.documentElement);
    const accent = style.getPropertyValue('--accent').trim() || '#10b981';
    const blue = style.getPropertyValue('--blue').trim() || '#38bdf8';
    const muted = style.getPropertyValue('--text-muted').trim() || '#94a3b8';

    const ch = new global.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: pa.labels,
        datasets: [
          { label: pa.away_label || 'Away', data: pa.away_weighted || [], backgroundColor: blue, borderRadius: 4 },
          { label: pa.home_label || 'Home', data: pa.home_weighted || [], backgroundColor: accent, borderRadius: 4 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { ticks: { color: muted, font: { size: 10, weight: '700' } }, grid: { display: false } },
          y: { ticks: { color: muted, font: { size: 10 } }, grid: { color: 'rgba(148,163,184,0.14)' } }
        },
        plugins: {
          legend: { position: 'bottom', labels: { color: muted, boxWidth: 10, font: { size: 10.5 } } }
        }
      }
    });
    _charts.set(`dossier-${id}`, ch);
  }

  // --- PRIMARY AUDITS VIEW & MODAL RENDERER ---

  async function renderAuditsInto(container, opts = {}) {
    if (!container) return;
    destroyCharts('dossier-');
    container.innerHTML = '<div class="empty-card">Loading verified pre-game audit archive...</div>';

    await ensureCoreData(Boolean(opts.force));
    if (opts.date) _auditState.selectedDate = opts.date;
    if (opts.eventId) _auditState.expandedId = String(opts.eventId);

    const allDossiers = getMergedDossiers();
    const live = _cache.agentReport?.live_60d || {};
    const dailyMap = buildDailyAuditMap(allDossiers);
    const leagues = ['ALL', ...new Set(allDossiers.map((d) => d.league).filter(Boolean))].sort();

    const scopedBase = allDossiers.filter((d) => {
      if (_auditState.selectedLeague !== 'ALL' && d.league !== _auditState.selectedLeague) return false;
      if (_auditState.selectedDate && String(d.date || '').slice(0, 10) !== _auditState.selectedDate) return false;
      return true;
    });
    const scopedWins = scopedBase.filter((d) => String(d.result || '').toUpperCase() === 'WIN').length;
    const scopedLosses = scopedBase.filter((d) => String(d.result || '').toUpperCase() === 'LOSS').length;

    const filtered = scopedBase.filter((d) => {
      if (_auditState.statusFilter !== 'ALL' && String(d.status || '').toUpperCase() !== _auditState.statusFilter) {
        return false;
      }
      if (_auditState.resultFilter !== 'ALL' && String(d.result || '').toUpperCase() !== _auditState.resultFilter) {
        return false;
      }
      if (_auditState.tierFilter === 'ELITE_HIGH') {
        const t = normalizeTier(d.verdict_header?.confidence_tier, d.verdict_header?.confidence_pct);
        if (t !== 'ELITE' && t !== 'HIGH') return false;
      }
      return true;
    });

    const visibleSlice = filtered.slice(0, 45);
    const avgClv = live.clv_summary?.avg_clv_pct;

    container.innerHTML = `
      <div class="metric-grid-4">
        <div class="metric-tile">
          <div class="metric-tile-lbl">60-Day Record</div>
          <div class="metric-tile-val tnum">${esc(live.record || '0-0')}</div>
          <div class="metric-tile-sub">${esc(live.sample_size || 0)} graded</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Win Rate</div>
          <div class="metric-tile-val tnum" style="color:var(--accent);">${fmtPct(live.win_rate_pct, false, 1)}</div>
          <div class="metric-tile-sub">Brier ${live.brier_score ?? '—'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Verified Priced ROI</div>
          <div class="metric-tile-val tnum" style="color:${(live.priced_ml_only?.roi_pct ?? 0) >= 0 ? 'var(--accent)' : 'var(--red)'};">${fmtPct(live.priced_ml_only?.roi_pct, true, 2)}</div>
          <div class="metric-tile-sub">${esc(live.priced_ml_only?.record || '0-0')} (${esc(live.priced_ml_only?.coverage_pct ?? 0)}% priced)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Avg CLV</div>
          <div class="metric-tile-val tnum">${avgClv != null ? fmtPct(avgClv, true, 2) : '—'}</div>
          <div class="metric-tile-sub">Closing Beat</div>
        </div>
      </div>

      ${renderMonthlyCalendarHTML(dailyMap, _auditState.calYear, _auditState.calMonth, _auditState.selectedDate, 'window.AlignIQAudits.selectDate')}

      <div class="dossier-scope-bar">
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="mini-btn ${_auditState.statusFilter === 'GRADED' && _auditState.resultFilter === 'ALL' ? 'saved' : ''}" onclick="window.AlignIQAudits.setStatus('GRADED')">Graded</button>
          <button type="button" class="mini-btn ${_auditState.resultFilter === 'WIN' ? 'saved' : ''}" style="${_auditState.resultFilter === 'WIN' ? 'border-color:var(--accent-border);color:var(--accent);' : ''}" onclick="window.AlignIQAudits.setResultFilter('WIN')">Wins (${scopedWins})</button>
          <button type="button" class="mini-btn ${_auditState.resultFilter === 'LOSS' ? 'saved' : ''}" style="${_auditState.resultFilter === 'LOSS' ? 'border-color:var(--red-border,rgba(239,68,68,.45));color:var(--red);' : ''}" onclick="window.AlignIQAudits.setResultFilter('LOSS')">Losses (${scopedLosses})</button>
          <button type="button" class="mini-btn ${_auditState.tierFilter === 'ELITE_HIGH' ? 'saved' : ''}" onclick="window.AlignIQAudits.setTierFilter('${_auditState.tierFilter === 'ELITE_HIGH' ? 'ALL' : 'ELITE_HIGH'}')">Elite / High</button>
          <button type="button" class="mini-btn ${_auditState.statusFilter === 'LOCKED' ? 'saved' : ''}" onclick="window.AlignIQAudits.setStatus('LOCKED')">Locked</button>
          <button type="button" class="mini-btn ${_auditState.statusFilter === 'ALL' && _auditState.resultFilter === 'ALL' ? 'saved' : ''}" onclick="window.AlignIQAudits.setStatus('ALL')">All</button>
          ${_auditState.selectedDate ? `<button type="button" class="mini-btn" onclick="window.AlignIQAudits.selectDate('')">Clear ${esc(_auditState.selectedDate)} ×</button>` : ''}
        </div>
        <select class="sort-select" aria-label="Filter league" onchange="window.AlignIQAudits.setLeague(this.value)">
          ${leagues.map((lg) => `<option value="${esc(lg)}" ${_auditState.selectedLeague === lg ? 'selected' : ''}>${esc(lg === 'ALL' ? 'All Leagues' : lg)}</option>`).join('')}
        </select>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        ${
          visibleSlice.length
            ? visibleSlice.map((d) => renderDossierRowHTML(d, String(d.event_id) === _auditState.expandedId)).join('')
            : '<div class="empty-card">No verified dossiers match the selected date and filters.</div>'
        }
      </div>`;

    if (_auditState.expandedId) {
      const target = visibleSlice.find((d) => String(d.event_id) === _auditState.expandedId);
      if (target) mountDossierChart(target);
    }
  }

  function refreshActiveAuditContainers() {
    const viewEl = document.getElementById('audits-view-body');
    const modal = document.getElementById('graded-audit-modal');
    const modalBody = document.getElementById('graded-audit-body');
    if (modal?.classList.contains('open') && modalBody) {
      renderAuditsInto(modalBody);
    } else if (viewEl && document.getElementById('view-audits')?.classList.contains('active')) {
      renderAuditsInto(viewEl);
    }
  }

  // --- OWNER 12-AGENT COUNCIL, EXECUTIVE DAILY BRIEF & INSTANT-SYNC CEO GATE ---

  function showAgentInfo(agentId) {
    const roster = _cache.analysisReport?.council_roster || [];
    const agent = roster.find((a) => a.id === agentId);
    if (!agent) return;
    const pop = document.getElementById('agent-info-popover');
    const title = document.getElementById('agent-info-title');
    const body = document.getElementById('agent-info-body');
    if (!pop || !title || !body) return;
    title.textContent = `${agent.name} · ${agent.badge}`;
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px;">
        <div><strong>Department:</strong> ${esc(agent.layer || '')}</div>
        <div><strong>Responsibilities:</strong> ${esc(agent.responsibilities || '')}</div>
        <div><strong>Last Run:</strong> ${esc(agent.work_done || agent.last_run_summary || '')}</div>
        <div><strong>Receives From:</strong> ${esc((agent.receives_from || []).join(', ') || '—')}</div>
        <div><strong>Hands Off To:</strong> ${esc((agent.hands_off_to || []).join(', ') || '—')}</div>
        <div><strong>Owned Artifacts:</strong> ${esc((agent.owned_artifacts || []).join(', ') || '—')}</div>
      </div>`;
    pop.style.display = 'flex';
  }

  async function renderOwnerModal(initialTab) {
    if (initialTab) _ownerState.tab = initialTab;
    const modal = document.getElementById('owner-analytics-modal');
    const body = document.getElementById('owner-analytics-body');
    if (!modal || !body) return;
    modal.classList.add('open');
    body.innerHTML = '<div class="empty-card">Loading 12-Agent Council intelligence...</div>';

    await ensureCoreData(true);
    renderOwnerBody(body);
  }

  async function renderOwnerBody(body) {
    destroyCharts('owner-');
    const ar = _cache.analysisReport || {};
    const exec = ar.executive_summary || {};
    const health = exec.platform_health || { score: 0, grade: '—', status: 'SYNCING' };
    const ceo = ar.ceo_gate || { pending_count: 0, archived_count: 0, pending_proposals: [], archived_decisions: [] };

    const navHtml = `
      <div class="tabs-row" style="padding-top:0;">
        <button type="button" class="tab-btn ${_ownerState.tab === 'council' ? 'active' : ''}" onclick="window.AlignIQAudits.switchOwnerTab('council')">Council (${health.score}/100)</button>
        <button type="button" class="tab-btn ${_ownerState.tab === 'brief' ? 'active' : ''}" onclick="window.AlignIQAudits.switchOwnerTab('brief')">Daily Brief</button>
        <button type="button" class="tab-btn ${_ownerState.tab === 'ceo' ? 'active' : ''}" onclick="window.AlignIQAudits.switchOwnerTab('ceo')">CEO Gate (${ceo.pending_count || 0})</button>
        <button type="button" class="tab-btn ${_ownerState.tab === 'backtest' ? 'active' : ''}" onclick="window.AlignIQAudits.switchOwnerTab('backtest')">Backtest 500+</button>
      </div>`;

    let contentHtml = '';
    if (_ownerState.tab === 'council') {
      contentHtml = renderCouncilTabHTML(ar, health);
    } else if (_ownerState.tab === 'brief') {
      contentHtml = await renderDailyBriefTabHTML();
    } else if (_ownerState.tab === 'ceo') {
      contentHtml = renderCeoGateTabHTML(ceo);
    } else if (_ownerState.tab === 'backtest') {
      contentHtml = renderBacktestTabHTML(_cache.backtestReport || {});
    }

    body.innerHTML = navHtml + contentHtml;

    if (_ownerState.tab === 'backtest') {
      mountBacktestEquityChart(_cache.backtestReport?.summary?.daily_trend || []);
    }
  }

  function renderCouncilTabHTML(ar, health) {
    const roster = ar.council_roster || [];
    const hm = ar.executive_summary?.headline_metrics || {};
    const deductions = health.deductions || [];

    return `
      <div class="metric-grid-4">
        <div class="metric-tile">
          <div class="metric-tile-lbl">Health</div>
          <div class="metric-tile-val tnum" style="color:var(--accent);">${esc(health.score)}/100</div>
          <div class="metric-tile-sub">Grade ${esc(health.grade)}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Live 60d</div>
          <div class="metric-tile-val tnum">${esc(hm.live_60d_record || '0-0')}</div>
          <div class="metric-tile-sub">${fmtPct(hm.live_60d_win_rate_pct, false, 1)}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Backtest</div>
          <div class="metric-tile-val tnum">${esc(hm.backtest_sample_size || 0)}</div>
          <div class="metric-tile-sub">${fmtPct(hm.backtest_win_rate_pct, false, 1)} WR</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">CEO Queue</div>
          <div class="metric-tile-val tnum">${esc(hm.pending_ceo_approvals ?? 0)}</div>
          <div class="metric-tile-sub">Pending</div>
        </div>
      </div>

      ${
        deductions.length
          ? `<div class="dossier-card">
               <div class="dossier-card-title"><span>Active Health Deductions</span></div>
               ${deductions.map((d) => `<div style="font-size:11.5px;color:var(--amber);">${esc(d)}</div>`).join('')}
             </div>`
          : ''
      }

      <div class="dossier-card">
        <div class="dossier-card-title">
          <span>12-Agent Council Status</span>
          <button type="button" class="mini-btn" onclick="window.AlignIQAudits.runPipeline()">Run Pipeline</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${roster
            .map((a) => {
              const st = String(a.status || 'PASS').toUpperCase();
              const cls = st === 'PASS' || st === 'CLEAR' ? 'ok' : st === 'WARN' || st === 'ACTION_REQUIRED' ? 'q' : 'out';
              return `
                <div class="council-log-row">
                  <div style="min-width:0;">
                    <div style="display:flex;align-items:center;gap:6px;">
                      <strong>${esc(a.name)}</strong>
                      <span style="font-size:10px;color:var(--text-dim);">${esc(a.badge)}</span>
                      <button type="button" class="mini-pill" onclick="window.AlignIQAudits.showAgentInfo('${esc(a.id)}')" aria-label="Role details">i</button>
                    </div>
                    <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">${esc(a.last_run_summary || '')}</div>
                  </div>
                  <span class="status-tag ${cls}">${esc(st)}</span>
                </div>`;
            })
            .join('')}
        </div>
      </div>`;
  }

  async function renderDailyBriefTabHTML() {
    const reports = _cache.dailyIndex?.reports || [];
    if (!reports.length) {
      return '<div class="empty-card">No daily executive briefs archived yet.</div>';
    }
    if (!_ownerState.briefDate || !reports.some((r) => r.date === _ownerState.briefDate)) {
      _ownerState.briefDate = reports[0].date;
    }
    const idx = reports.findIndex((r) => r.date === _ownerState.briefDate);
    const snap = await loadDailySnapshot(_ownerState.briefDate);
    if (!snap) return '<div class="empty-card">Unable to load snapshot for selected date.</div>';

    const dr = snap.day_recap || {};
    const watchlist = snap.algorithm_shift_watchlist || [];
    const altWatchlist = snap.alt_algorithm_shift_watchlist || [];
    const suggestions = snap.council_suggestions || [];

    return `
      <div class="brief-date-bar">
        <button type="button" class="brief-nav-btn" ${idx >= reports.length - 1 ? 'disabled' : ''} onclick="window.AlignIQAudits.stepBrief(1)" aria-label="Older brief">‹</button>
        <select class="brief-select" aria-label="Select brief date" onchange="window.AlignIQAudits.selectBriefDate(this.value)">
          ${reports
            .map(
              (r) => `<option value="${esc(r.date)}" ${r.date === _ownerState.briefDate ? 'selected' : ''}>${esc(r.date)} · ${esc(r.day_record || '—')} (${esc(r.health_score ?? '—')})</option>`
            )
            .join('')}
        </select>
        <button type="button" class="brief-nav-btn" ${idx <= 0 ? 'disabled' : ''} onclick="window.AlignIQAudits.stepBrief(-1)" aria-label="Newer brief">›</button>
      </div>

      <div class="metric-grid-4">
        <div class="metric-tile">
          <div class="metric-tile-lbl">Day Record</div>
          <div class="metric-tile-val tnum">${esc(dr.record || '0-0')}</div>
          <div class="metric-tile-sub">${fmtPct(dr.win_rate_pct, false, 1)}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Flat 1u ROI</div>
          <div class="metric-tile-val tnum">${fmtPct(dr.flat_roi_pct, true, 2)}</div>
          <div class="metric-tile-sub">${esc(dr.pending_locked || 0)} locked</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">1/4K ROI</div>
          <div class="metric-tile-val tnum">${fmtPct(dr.quarter_kelly_roi_pct, true, 2)}</div>
          <div class="metric-tile-sub">Kelly sized</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Avg CLV</div>
          <div class="metric-tile-val tnum">${dr.avg_clv_pct != null ? fmtPct(dr.avg_clv_pct, true, 2) : '—'}</div>
          <div class="metric-tile-sub">Health ${esc(snap.platform_health?.score ?? '—')}</div>
        </div>
      </div>

      ${
        watchlist.length
          ? `<div class="dossier-card">
               <div class="dossier-card-title"><span>Walk-Forward Watchlist (Core 2-Pillar)</span></div>
               <div class="table-scroll">
                 <table class="data-table">
                   <thead><tr><th>League</th><th>Current</th><th>Cand.</th><th>Brier Δ</th><th>Status</th></tr></thead>
                   <tbody>
                     ${watchlist
                       .map((w) => {
                         const cw = w.current_weights || {};
                         const nw = w.candidate_weights || {};
                         const st = w.triggered_proposal ? 'PROPOSED' : 'HOLD';
                         return `
                           <tr>
                             <td><strong>${esc(w.league)}</strong></td>
                             <td class="tnum">${cw.h2h ?? 64}/${cw.ros ?? 36}</td>
                             <td class="tnum">${nw.h2h ?? 64}/${nw.ros ?? 36}</td>
                             <td class="tnum">${w.brier_improvement != null ? (w.brier_improvement >= 0 ? '+' : '') + Number(w.brier_improvement).toFixed(4) : '—'}</td>
                             <td><span class="status-tag ${w.triggered_proposal ? 'ok' : 'info'}">${st}</span></td>
                           </tr>`;
                       })
                       .join('')}
                   </tbody>
                 </table>
               </div>
             </div>`
          : ''
      }

      ${
        altWatchlist.length
          ? `<div class="dossier-card">
               <div class="dossier-card-title"><span>Alt-Signals 3-Pillar Watchlist (Gematria ON)</span></div>
               <div class="table-scroll">
                 <table class="data-table">
                   <thead><tr><th>League</th><th>Current</th><th>Cand.</th><th>Brier Δ</th><th>Status</th></tr></thead>
                   <tbody>
                     ${altWatchlist
                       .map((w) => {
                         const cw = w.current_weights || {};
                         const nw = w.candidate_weights || {};
                         const st = w.triggered_proposal ? 'PROPOSED' : 'HOLD';
                         return `
                           <tr>
                             <td><strong>${esc(w.league)}</strong></td>
                             <td class="tnum">${cw.gem ?? 6}/${cw.h2h ?? 60}/${cw.ros ?? 34}</td>
                             <td class="tnum">${nw.gem ?? 6}/${nw.h2h ?? 60}/${nw.ros ?? 34}</td>
                             <td class="tnum">${w.brier_improvement != null ? (w.brier_improvement >= 0 ? '+' : '') + Number(w.brier_improvement).toFixed(4) : '—'}</td>
                             <td><span class="status-tag ${w.triggered_proposal ? 'ok' : 'info'}">${st}</span></td>
                           </tr>`;
                       })
                       .join('')}
                   </tbody>
                 </table>
               </div>
             </div>`
          : ''
      }

      ${
        suggestions.length
          ? `<div class="dossier-card">
               <div class="dossier-card-title"><span>Council Brief Highlights</span></div>
               ${suggestions
                 .map(
                   (s) => `
                   <div class="suggestion-card">
                     <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                       <strong style="font-size:12px;">${esc(s.title)}</strong>
                       <span class="status-tag info">${esc(s.lane || 'Council')}</span>
                     </div>
                     <div style="font-size:11px;color:var(--text-muted);line-height:1.4;">${esc(s.detail || s.rationale || '')}</div>
                   </div>`
                 )
                 .join('')}
             </div>`
          : ''
      }

      <button type="button" class="secondary-btn" onclick="closeModal('owner-analytics-modal'); window.openGradedAuditModal({ date: '${esc(_ownerState.briefDate)}' });">
        Inspect ${esc(_ownerState.briefDate)} Boardroom Dossiers →
      </button>`;
  }

  function renderCeoGateTabHTML(ceo) {
    const pending = ceo.pending_proposals || [];
    const archived = ceo.archived_decisions || [];

    const toolbar = `
      <div class="ceo-gate-toolbar">
        <div style="display:flex;gap:6px;">
          <button type="button" class="mini-btn ${_ownerState.ceoSubTab === 'pending' ? 'saved' : ''}" onclick="window.AlignIQAudits.setCeoSubTab('pending')">Pending (${pending.length})</button>
          <button type="button" class="mini-btn ${_ownerState.ceoSubTab === 'archive' ? 'saved' : ''}" onclick="window.AlignIQAudits.setCeoSubTab('archive')">Archive (${archived.length})</button>
        </div>
        <span style="font-size:10.5px;color:var(--text-muted);">Commits to owner_approvals.json</span>
      </div>`;

    if (_ownerState.ceoSubTab === 'archive') {
      return (
        toolbar +
        (archived.length
          ? archived
              .slice(0, 40)
              .map(
                (a) => `
                <div class="ceo-archive-card">
                  <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                    <strong style="font-size:12px;">${esc(a.title || a.proposal_id)}</strong>
                    <span class="status-tag ${a.ceo_decision === 'APPROVED' ? 'ok' : a.ceo_decision === 'MODIFIED' ? 'mod' : 'out'}">${esc(a.ceo_decision)}</span>
                  </div>
                  <div style="font-size:10.5px;color:var(--text-muted);">${esc(a.owner_agent || '')} · ${esc(String(a.decided_at || '').slice(0, 10))}</div>
                  ${a.ceo_note ? `<div style="font-size:11px;color:var(--text-muted);">${esc(a.ceo_note)}</div>` : ''}
                </div>`
              )
              .join('')
          : '<div class="empty-card">No archived CEO decisions yet.</div>')
      );
    }

    const activeDeductions = _cache.analysisReport?.platform_health?.deductions || [];
    if (!pending.length) {
      const dedHtml = activeDeductions.length
        ? `<div class="dossier-card" style="border-color:rgba(245,158,11,.35);margin-top:8px;">
            <div class="dossier-card-title"><span>Active Council Health Deductions (${activeDeductions.length})</span><span class="status-tag q">Action Needed</span></div>
            <div style="font-size:11.5px;color:var(--text-muted);line-height:1.45;">
              ${activeDeductions.map((d) => `<div style="color:var(--amber);">• ${esc(d)}</div>`).join('')}
              <div style="margin-top:6px;">Run the 12-Agent Council pipeline to re-queue unresolved engineering &amp; SRE items here.</div>
            </div>
          </div>`
        : '';
      return toolbar + '<div class="empty-card">CEO Gate is clear. No pending proposals require action.</div>' + dedHtml;
    }

    return (
      toolbar +
      pending
        .map((p) => {
          const pid = String(p.proposal_id || '');
          const isMod = _ownerState.modifyProposalId === pid;
          const isBusy = _ownerState.submittingId === pid;
          const pw = p.proposed_weights || p.parameter_patch?.weights || null;
          const isAltMode = p.weight_mode === 'alt_signals_3pillar' || (pw && pw.gem > 0);

          let modStudioHtml = '';
          if (isMod && pw) {
            modStudioHtml = `
              <div class="ceo-modify-studio">
                <div style="font-size:11px;font-weight:800;color:var(--purple);">Custom Weight Override (${isAltMode ? 'Alt 3-Pillar' : 'Core 2-Pillar'})</div>
                <div class="ceo-param-grid">
                  <div class="ceo-slider-row">
                    <div class="ceo-slider-top"><span>Market Odds (H2H)</span><strong id="mod-h2h-val-${esc(pid)}" class="tnum">${pw.h2h}%</strong></div>
                    <input id="mod-h2h-${esc(pid)}" type="range" min="45" max="78" step="2" value="${pw.h2h}" oninput="window.AlignIQAudits.syncModSliders('${esc(pid)}', ${isAltMode ? pw.gem : 0})" />
                  </div>
                  <div class="ceo-slider-row">
                    <div class="ceo-slider-top"><span>Form &amp; Rest (ROS)</span><strong id="mod-ros-val-${esc(pid)}" class="tnum">${pw.ros}%</strong></div>
                  </div>
                  ${
                    isAltMode
                      ? `<div class="ceo-slider-row"><div class="ceo-slider-top"><span>Pattern Signals (Alt)</span><strong class="tnum">${pw.gem}%</strong></div></div>`
                      : ''
                  }
                </div>
                <input id="mod-note-${esc(pid)}" class="form-input" placeholder="Optional CEO note..." />
                <button type="button" class="primary-btn" ${isBusy ? 'disabled' : ''} onclick="window.AlignIQAudits.submitCeoDecision('${esc(pid)}','MODIFIED')">${isBusy ? 'Committing...' : 'Commit Modified Weights'}</button>
              </div>`;
          } else if (isMod) {
            modStudioHtml = `
              <div class="ceo-modify-studio">
                <div style="font-size:11px;font-weight:800;color:var(--purple);">CEO Modification Directive</div>
                <div style="font-size:11px;color:var(--text-muted);line-height:1.4;">Record custom scope or follow-up instructions for this ticket before committing.</div>
                <input id="mod-note-${esc(pid)}" class="form-input" placeholder="e.g. Defer until Phase 2 or adjust scope..." />
                <button type="button" class="primary-btn" ${isBusy ? 'disabled' : ''} onclick="window.AlignIQAudits.submitCeoDecision('${esc(pid)}','MODIFIED')">${isBusy ? 'Committing...' : 'Commit Modified Directive'}</button>
              </div>`;
          }

          const catTag = String(p.category || p.lane || 'PROPOSAL').toUpperCase();
          const isWeightShift = catTag === 'WEIGHT_TUNING' || Boolean(pw);
          const fp = p.factor_postmortem || null;
          const t95 = p.monthly_target_95 || null;
          const hasPreview = Boolean(p.preview_before && p.preview_after);
          const previewHtml = hasPreview
            ? `<div style="margin-top:8px;padding:8px;background:var(--bg);border:1px solid var(--border);border-radius:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <span style="font-size:10px;font-weight:800;letter-spacing:.04em;color:var(--accent);">BEFORE vs. AFTER MOBILE PREVIEW</span>
                  <span style="font-size:10px;color:var(--text-muted);">Tap image to zoom</span>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                  <div style="cursor:pointer;" onclick="window.AlignIQAudits.openPreviewZoom('${esc(p.preview_before)}','BEFORE · ${esc(p.title || pid)}')">
                    <div style="font-size:9.5px;font-weight:700;color:var(--text-muted);margin-bottom:3px;text-align:center;">BEFORE (Live)</div>
                    <img src="${esc(p.preview_before)}" alt="Before preview" loading="lazy" style="width:100%;aspect-ratio:9/16;object-fit:cover;object-position:top;border-radius:8px;border:1px solid var(--border);display:block;" onerror="this.parentElement.parentElement.parentElement.style.display='none';" />
                  </div>
                  <div style="cursor:pointer;" onclick="window.AlignIQAudits.openPreviewZoom('${esc(p.preview_after)}','AFTER · ${esc(p.title || pid)}')">
                    <div style="font-size:9.5px;font-weight:700;color:var(--accent);margin-bottom:3px;text-align:center;">AFTER (Proposed)</div>
                    <img src="${esc(p.preview_after)}" alt="After preview" loading="lazy" style="width:100%;aspect-ratio:9/16;object-fit:cover;object-position:top;border-radius:8px;border:1px solid rgba(16,185,129,.45);display:block;" onerror="this.parentElement.parentElement.parentElement.style.display='none';" />
                  </div>
                </div>
              </div>`
            : '';
          return `
            <div class="dossier-card" ${p.reopened_unresolved ? 'style="border-color:rgba(245,158,11,.4);"' : ''}>
              <div class="dossier-card-title">
                <span>${esc(p.title || pid)}</span>
                <div style="display:flex;gap:4px;flex-wrap:wrap;">
                  ${p.reopened_unresolved ? '<span class="status-tag q">REOPENED · UNRESOLVED</span>' : ''}
                  <span class="status-tag ${isWeightShift ? 'ok' : 'info'}">${isWeightShift ? 'WEIGHT SHIFT · AUTO' : 'ADVISORY · NO AUTO-CODE'}</span>
                  <span class="status-tag ${catTag === 'SRE' || catTag === 'ENGINEERING' ? 'out' : 'info'}">${esc(catTag)}</span>
                  <span class="status-tag info">${esc(p.league || 'GLOBAL')}</span>
                </div>
              </div>
              <div style="font-size:10.5px;color:var(--blue);font-weight:700;">${esc(p.owner_agent || p.owner || 'AlignIQ Council')}</div>
              <div style="font-size:11.5px;color:var(--text-muted);line-height:1.45;">${esc(p.rationale || p.detail || '')}</div>
              ${previewHtml}
              ${
                fp || t95
                  ? `<div style="font-size:10.5px;background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:6px 8px;color:var(--text-muted);">
                      ${t95 ? `<div><strong style="color:var(--accent);">95% Monthly Target:</strong> Current ${esc(t95.current_win_rate_pct)}% → Holdout Projected <strong>${esc(t95.holdout_projected_win_rate_pct)}%</strong> (Gap ${esc(t95.gap_to_target_pct)}%)</div>` : ''}
                      ${fp ? `<div><strong>Loss Attribution:</strong> Market misled ${esc(fp.market_misled_on_losses_pct)}% · Form &amp; Rest misled ${esc(fp.form_misled_on_losses_pct)}% · Dominant miss: <strong>${esc(fp.dominant_loss_driver)}</strong></div>` : ''}
                    </div>`
                  : ''
              }
              <div class="ceo-action-row">
                <button type="button" class="ceo-btn-approve" ${isBusy ? 'disabled' : ''} onclick="window.AlignIQAudits.submitCeoDecision('${esc(pid)}','APPROVED')">${isBusy ? '...' : 'Approve'}</button>
                <button type="button" class="ceo-btn-modify" ${isBusy ? 'disabled' : ''} onclick="window.AlignIQAudits.toggleModify('${esc(pid)}')">${isMod ? 'Close' : 'Modify'}</button>
                <button type="button" class="ceo-btn-decline" ${isBusy ? 'disabled' : ''} onclick="window.AlignIQAudits.submitCeoDecision('${esc(pid)}','DECLINED')">${isBusy ? '...' : 'Decline'}</button>
              </div>
              ${modStudioHtml}
            </div>`;
        })
        .join('')
    );
  }

  function renderBacktestTabHTML(bt) {
    const s = bt.summary || {};
    const m = bt.methodology || {};
    const leagues = s.by_league || [];

    return `
      <div class="dense-takeaway" style="margin-bottom:8px;">
        <div style="font-size:11px;color:var(--text-muted);line-height:1.4;">
          <strong style="color:var(--text);">Isolated Historical Backtest (Not Live Picks):</strong> Leakage-free out-of-sample simulation across past ESPN slates. Historical backtests do not guarantee future performance—use the <strong>Audits</strong> tab for verified live pre-game locks.
        </div>
      </div>
      <div class="metric-grid-4">
        <div class="metric-tile">
          <div class="metric-tile-lbl">Sample</div>
          <div class="metric-tile-val tnum">${esc(s.sample_size || 0)}</div>
          <div class="metric-tile-sub">${esc(s.record || '0-0')}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Win Rate</div>
          <div class="metric-tile-val tnum" style="color:var(--accent);">${fmtPct(s.win_rate_pct, false, 1)}</div>
          <div class="metric-tile-sub">Brier ${s.brier_score ?? '—'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Flat 1u ROI</div>
          <div class="metric-tile-val tnum">${fmtPct(s.flat_1u?.roi_pct, true, 2)}</div>
          <div class="metric-tile-sub">${fmtUnits(s.flat_1u?.profit_units)}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">1/4 Kelly</div>
          <div class="metric-tile-val tnum">${fmtPct(s.quarter_kelly?.roi_pct, true, 2)}</div>
          <div class="metric-tile-sub">${fmtUnits(s.quarter_kelly?.profit_units)}</div>
        </div>
      </div>

      <div class="chart-panel">
        <div class="dossier-card-title" style="margin-bottom:6px;"><span>Cumulative Flat 1u Equity Curve</span></div>
        <div class="chart-canvas-wrap"><canvas id="owner-bt-equity"></canvas></div>
      </div>

      <div class="dossier-card">
        <div class="dossier-card-title"><span>Performance by League</span></div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>League</th><th>Record</th><th>Win %</th><th>Brier</th><th>ROI</th></tr></thead>
            <tbody>
              ${leagues
                .map(
                  (lg) => `
                  <tr>
                    <td><strong>${esc(lg.league)}</strong></td>
                    <td class="tnum">${esc(lg.wins)}-${esc(lg.losses)}</td>
                    <td class="tnum">${fmtPct(lg.win_rate_pct, false, 1)}</td>
                    <td class="tnum">${lg.brier_score ?? '—'}</td>
                    <td class="tnum" style="color:${(lg.roi_pct || 0) >= 0 ? 'var(--accent)' : 'var(--danger-ink)'};">${fmtPct(lg.roi_pct, true, 2)}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <div style="font-size:10.5px;color:var(--text-dim);">${esc(m.source || '')}</div>
      </div>`;
  }

  function mountBacktestEquityChart(trend) {
    const canvas = document.getElementById('owner-bt-equity');
    if (!canvas || !Array.isArray(trend) || !trend.length || typeof global.Chart !== 'function') return;
    const style = getComputedStyle(document.documentElement);
    const accent = style.getPropertyValue('--accent').trim() || '#10b981';
    const muted = style.getPropertyValue('--text-muted').trim() || '#94a3b8';

    const ch = new global.Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: trend.map((r) => String(r.date || '').slice(5)),
        datasets: [
          {
            label: 'Cumulative Units',
            data: trend.map((r) => r.cumulative_profit_units),
            borderColor: accent,
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            fill: true,
            tension: 0.25,
            pointRadius: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { ticks: { color: muted, font: { size: 9.5 } }, grid: { display: false } },
          y: { ticks: { color: muted, font: { size: 10 } }, grid: { color: 'rgba(148,163,184,0.14)' } }
        },
        plugins: { legend: { display: false } }
      }
    });
    _charts.set('owner-bt-equity', ch);
  }

  // --- GLOBAL EXPORTS ---

  const api = {
    VERSION: MODULE_VERSION,
    renderAuditsView(container, opts) {
      return renderAuditsInto(container || document.getElementById('audits-view-body'), opts);
    },
    selectDate(iso) {
      _auditState.selectedDate = _auditState.selectedDate === iso ? '' : iso;
      refreshActiveAuditContainers();
    },
    shiftCalendar(delta) {
      const d = new Date(_auditState.calYear, _auditState.calMonth + delta, 1);
      _auditState.calYear = d.getFullYear();
      _auditState.calMonth = d.getMonth();
      refreshActiveAuditContainers();
    },
    setStatus(st) {
      _auditState.statusFilter = st;
      if (st === 'LOCKED' || st === 'ALL') _auditState.resultFilter = 'ALL';
      refreshActiveAuditContainers();
    },
    setResultFilter(rf) {
      _auditState.resultFilter = _auditState.resultFilter === rf ? 'ALL' : rf;
      if (_auditState.resultFilter !== 'ALL') _auditState.statusFilter = 'GRADED';
      refreshActiveAuditContainers();
    },
    setTierFilter(tf) {
      _auditState.tierFilter = tf || 'ALL';
      refreshActiveAuditContainers();
    },
    setLeague(lg) {
      _auditState.selectedLeague = lg;
      refreshActiveAuditContainers();
    },
    toggleDossier(id) {
      _auditState.expandedId = _auditState.expandedId === id ? null : id;
      refreshActiveAuditContainers();
    },
    showAgentInfo,
    switchOwnerTab(tab) {
      _ownerState.tab = tab;
      const body = document.getElementById('owner-analytics-body');
      if (body) renderOwnerBody(body);
    },
    selectBriefDate(dt) {
      _ownerState.briefDate = dt;
      const body = document.getElementById('owner-analytics-body');
      if (body) renderOwnerBody(body);
    },
    stepBrief(delta) {
      const reports = _cache.dailyIndex?.reports || [];
      const idx = reports.findIndex((r) => r.date === _ownerState.briefDate);
      const next = reports[idx + delta];
      if (next) api.selectBriefDate(next.date);
    },
    setCeoSubTab(sub) {
      _ownerState.ceoSubTab = sub;
      const body = document.getElementById('owner-analytics-body');
      if (body) renderOwnerBody(body);
    },
    toggleModify(pid) {
      _ownerState.modifyProposalId = _ownerState.modifyProposalId === pid ? null : pid;
      const body = document.getElementById('owner-analytics-body');
      if (body) renderOwnerBody(body);
    },
    syncModSliders(pid, gemFixed) {
      const h2hEl = document.getElementById(`mod-h2h-${pid}`);
      const h2hVal = document.getElementById(`mod-h2h-val-${pid}`);
      const rosVal = document.getElementById(`mod-ros-val-${pid}`);
      if (!h2hEl || !h2hVal || !rosVal) return;
      const h2h = Number(h2hEl.value);
      const ros = Math.max(10, 100 - gemFixed - h2h);
      h2hVal.textContent = `${h2h}%`;
      rosVal.textContent = `${ros}%`;
    },
    async runPipeline() {
      if (typeof global.AlignIQGateway?.dispatchWorkflow !== 'function') {
        notify('Gateway unavailable — sign in as owner and reload.');
        return;
      }
      notify('Dispatching 12-Agent Council pipeline...');
      const res = await global.AlignIQGateway.dispatchWorkflow({ dry_run: false, force_backtest: false });
      if (res?.ok) {
        notify('Pipeline dispatched to GitHub Actions.');
      } else {
        notify(res?.error || 'Unable to dispatch pipeline.');
      }
    },
    async submitCeoDecision(pid, decision) {
      if (typeof global.AlignIQGateway?.submitApproval !== 'function') {
        notify('Gateway unavailable — sign in as owner and reload.');
        return;
      }
      const pending = _cache.analysisReport?.ceo_gate?.pending_proposals || [];
      const prop = pending.find((p) => String(p.proposal_id) === String(pid));
      if (!prop) {
        notify('Proposal not found in current queue — reload and retry.');
        return;
      }

      let patch = prop.parameter_patch ? { ...prop.parameter_patch } : {};
      let proposedWeights = prop.proposed_weights || null;
      let note = decision === 'APPROVED' ? 'Approved as proposed by CEO.' : 'Declined by CEO.';

      if (decision === 'MODIFIED') {
        const h2hEl = document.getElementById(`mod-h2h-${pid}`);
        const noteEl = document.getElementById(`mod-note-${pid}`);
        const customNote = (noteEl?.value || '').trim();
        if (proposedWeights || h2hEl) {
          const gemFixed = prop.weight_mode === 'alt_signals_3pillar' ? (proposedWeights?.gem || 6) : 0;
          const h2h = h2hEl ? Number(h2hEl.value) : (proposedWeights?.h2h || 64);
          const ros = 100 - gemFixed - h2h;
          proposedWeights = { gem: gemFixed, h2h, ros };
          patch = {
            ...patch,
            league: prop.league || 'GLOBAL',
            weight_mode: gemFixed > 0 ? 'alt_signals_3pillar' : 'core_2pillar',
            weights: proposedWeights
          };
          note = customNote || `Modified weights to ${gemFixed}/${h2h}/${ros} by CEO.`;
        } else {
          note = customNote || 'Modified directive logged by CEO.';
        }
      }

      _ownerState.submittingId = pid;
      const body = document.getElementById('owner-analytics-body');
      if (body) renderOwnerBody(body);

      const res = await global.AlignIQGateway.submitApproval({
        proposal_id: pid,
        title: prop.title || pid,
        decision,
        note,
        category: prop.category,
        lane: prop.lane,
        owner_agent: prop.owner_agent,
        league: prop.league,
        proposed_weights: proposedWeights,
        parameter_patch: Object.keys(patch).length ? patch : null,
        original_proposal: prop
      });

      _ownerState.submittingId = null;

      if (res?.ok) {
        _ownerState.modifyProposalId = null;
        reconcileLiveApprovals(_cache.analysisReport, {
          [pid]: {
            proposal_id: pid,
            decision,
            note,
            decided_at: new Date().toISOString(),
            decided_by: 'CEO'
          }
        });
        notify(`CEO Gate: ${decision} committed`);
        if (body) renderOwnerBody(body);
      } else {
        if (body) renderOwnerBody(body);
        notify(res?.error || 'Unable to commit CEO decision');
      }
    }
  };

  api.openPreviewZoom = function (src, caption) {
    let lb = document.getElementById('ceo-preview-lightbox');
    if (!lb) {
      lb = document.createElement('div');
      lb.id = 'ceo-preview-lightbox';
      lb.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(4,7,12,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';
      lb.onclick = () => lb.remove();
      document.body.appendChild(lb);
    }
    lb.innerHTML = `
      <div style="width:100%;max-width:420px;display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;color:#fff;font-size:12px;font-weight:700;">
        <span>${esc(caption || 'Visual Preview')}</span>
        <span style="padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.12);font-size:11px;">Tap to Close ×</span>
      </div>
      <img src="${esc(src)}" alt="Zoomed preview" style="max-width:100%;max-height:82dvh;border-radius:14px;border:1px solid rgba(255,255,255,.18);box-shadow:0 20px 50px rgba(0,0,0,.6);" />
    `;
  };

  global.AlignIQAudits = api;
  global.openGradedAuditModal = function (opts = {}) {
    const modal = document.getElementById('graded-audit-modal');
    const body = document.getElementById('graded-audit-body');
    if (!modal || !body) return;
    modal.classList.add('open');
    renderAuditsInto(body, opts);
  };
  global.openOwnerAnalyticsModal = function (tab = 'council') {
    return renderOwnerModal(tab);
  };
})(typeof window !== 'undefined' ? window : globalThis);
