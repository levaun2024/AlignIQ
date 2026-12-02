// audit_analytics.js — AlignIQ 12-Agent Council, FinOps, Backtest, v2.3 Daily Brief,
// Interactive CEO Gate (Approve / Modify w/ Real-Time Q&A / Decline + Research Archive) & Boardroom Dossiers (v7.0)
(function (global) {
  'use strict';

  const ROSTER_FALLBACK = [
    {
      id: 'ceo_gate',
      name: 'You',
      badge: 'CEO · GATE',
      layer: 'Human-in-the-Loop',
      tier_order: 1,
      responsibilities: 'Final executive approval gate to approve, interactively modify, or decline Council suggestions, algorithm weight shifts, runtime tunables, and manual deployments.',
      receives_from: ['VP Analytics (Elena Rostova)'],
      hands_off_to: ['Chief of Staff (Marcus Vance)', 'Staff Engineer (Devon Brooks)'],
      owned_artifacts: ['owner_approvals.json']
    },
    {
      id: 'chief_of_staff',
      name: 'Marcus Vance',
      badge: 'CHIEF OF STAFF',
      layer: 'Orchestration',
      tier_order: 2,
      responsibilities: 'Runs the council pipeline in deterministic DAG order, enforces retry caps, validates typed handoffs, and writes durable council state.',
      receives_from: ['GitHub Actions Schedule', 'CEO Gate (You)'],
      hands_off_to: ['All Council Departments'],
      owned_artifacts: ['council_state.json', 'audit_trail.json']
    },
    {
      id: 'vp_analytics',
      name: 'Elena Rostova',
      badge: 'VP ANALYTICS',
      layer: 'Executive',
      tier_order: 3,
      responsibilities: 'Signs off on QA-cleared daily boardroom reports, computes overall platform health and ROI/CLV scorecards, and routes proposals to the CEO gate.',
      receives_from: ['QA Critic (Claire Mercer)', 'DevOps / SRE (Tomas Lind)', 'FinOps Lead (Nadia Okafor)'],
      hands_off_to: ['CEO Gate (You)'],
      owned_artifacts: ['daily_reports/', 'agent_report.json', 'analysis_report.json']
    },
    {
      id: 'data_supervisor',
      name: 'Derrick Cole',
      badge: 'DATA SUPERVISOR',
      layer: 'Validation',
      tier_order: 4,
      responsibilities: 'Audits slates for missing odds, duplicate IDs, post-tip contamination, and schema breaks; quarantines invalid rows and escalates incidents.',
      receives_from: ['Data Worker (Sam Reyes)'],
      hands_off_to: ['Lead Quant (Dr. Priya Nair)', 'DevOps / SRE (Tomas Lind)'],
      owned_artifacts: ['history.json (validated)']
    },
    {
      id: 'lead_quant',
      name: 'Dr. Priya Nair',
      badge: 'LEAD QUANT',
      layer: 'Data Science',
      tier_order: 5,
      responsibilities: 'Monitors 60-day calibration (Brier score), Closing Line Value (CLV%), pillar attribution, +EV% & ROI performance, 500+ game historical backtests, and walk-forward weight proposals.',
      receives_from: ['Data Supervisor (Derrick Cole)'],
      hands_off_to: ['QA Critic (Claire Mercer)', 'Product & UX (Sora Takahashi)'],
      owned_artifacts: ['backtest_report.json', 'algo_config.json (proposals)']
    },
    {
      id: 'staff_engineer',
      name: 'Devon Brooks',
      badge: 'STAFF ENGINEER',
      layer: 'Maintenance',
      tier_order: 6,
      responsibilities: 'Detects frontend/backend scoring math drift, monitors schema and version contracts, and prepares engineering tickets for the CEO dev queue.',
      receives_from: ['DevOps / SRE (Tomas Lind)', 'Product & UX (Sora Takahashi)'],
      hands_off_to: ['QA Critic (Claire Mercer)', 'CEO Gate (You)'],
      owned_artifacts: ['analysis_report.json (engineering_queue)']
    },
    {
      id: 'devops_sre',
      name: 'Tomas Lind',
      badge: 'DEVOPS / SRE',
      layer: 'Reliability',
      tier_order: 7,
      responsibilities: 'Monitors workflow cadence, JSON archive size and integrity, ESPN/Worker endpoint health, service worker freshness, and pipeline failures.',
      receives_from: ['Chief of Staff (Marcus Vance)', 'Data Supervisor (Derrick Cole)'],
      hands_off_to: ['Staff Engineer (Devon Brooks)', 'VP Analytics (Elena Rostova)'],
      owned_artifacts: ['council_state.json (sre_telemetry)']
    },
    {
      id: 'product_ux',
      name: 'Sora Takahashi',
      badge: 'PRODUCT & UX',
      layer: 'Design',
      tier_order: 8,
      responsibilities: 'Enforces 2026 commercial UX standards, bans clutter badges, rejects raw IDs or generic Home/Away labels, and verifies dossier completeness.',
      receives_from: ['Lead Quant (Dr. Priya Nair)', 'Data Worker (Sam Reyes)'],
      hands_off_to: ['QA Critic (Claire Mercer)', 'Staff Engineer (Devon Brooks)'],
      owned_artifacts: ['analysis_report.json (ux_audit)']
    },
    {
      id: 'qa_critic',
      name: 'Claire Mercer',
      badge: 'QA CRITIC',
      layer: 'Critic-Refiner',
      tier_order: 9,
      responsibilities: 'Hard publish gate before production release: rejects raw Game IDs, undefined fields, missing team names, or incomplete dossiers.',
      receives_from: ['Lead Quant (Dr. Priya Nair)', 'Product & UX (Sora Takahashi)', 'Staff Engineer (Devon Brooks)'],
      hands_off_to: ['VP Analytics (Elena Rostova)', 'Data Worker (Sam Reyes) on bounce'],
      owned_artifacts: ['audit_trail.json (qa_verdicts)']
    },
    {
      id: 'security_gov',
      name: 'Julian Hayes',
      badge: 'SECURITY & GOV',
      layer: 'Governance',
      tier_order: 10,
      responsibilities: 'Scans outgoing JSON artifacts for secret leaks and enforces immutability so no agent overwrites locked pre-game historical picks.',
      receives_from: ['All Council Departments'],
      hands_off_to: ['Chief of Staff (Marcus Vance)'],
      owned_artifacts: ['audit_trail.json (governance_checks)']
    },
    {
      id: 'finops_lead',
      name: 'Nadia Okafor',
      badge: 'FINOPS LEAD',
      layer: 'Finance / FinOps',
      tier_order: 11,
      responsibilities: 'Tracks Odds API credit burn against the 20,000-credit monthly quota, forecasts burn, verifies 0-credit ESPN backtests, and tracks KV cache savings.',
      receives_from: ['Cloudflare KV Telemetry', 'Data Worker (Sam Reyes)'],
      hands_off_to: ['VP Analytics (Elena Rostova)'],
      owned_artifacts: ['analysis_report.json (finops)']
    },
    {
      id: 'data_worker',
      name: 'Sam Reyes',
      badge: 'DATA WORKER',
      layer: 'Ingestion',
      tier_order: 12,
      responsibilities: 'Executes scheduled pre-game slate locking (including PFL), L5 form & injury hydration, closing line capture for CLV%, ESPN boxscores, and grading.',
      receives_from: ['Chief of Staff (Marcus Vance)'],
      hands_off_to: ['Data Supervisor (Derrick Cole)', 'Product & UX (Sora Takahashi)'],
      owned_artifacts: ['history.json (raw_ingest)']
    }
  ];

  const state = {
    agentReport: null,
    analysisReport: null,
    backtestReport: null,
    councilState: null,
    dailyIndex: null,
    dailyCache: {},
    selectedBriefDate: null,
    finopsLive: null,
    approvalsDoc: null,
    ownerTab: 'council',        // 'council' | 'daily' | 'backtest' | 'ceo'
    ceoSubView: 'pending',      // 'pending' | 'archive'
    archiveFilter: 'ALL',       // 'ALL' | 'APPROVED' | 'MODIFIED' | 'DECLINED'
    activeModifyId: null,
    modifyDrafts: {},           // pid -> { weights, tunables, ui, note, qaThread: [] }
    auditScope: 'DAY',          // 'DAY' | 'ALL'
    auditDate: null,
    auditFilter: 'ALL',         // 'ALL' | 'WIN' | 'LOSS' | 'LOCKED'
    auditLeague: 'ALL',
    selectedDossierId: null,
    charts: {}
  };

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

  function fmtSigned(n, suffix = '') {
    const num = Number(n);
    if (!Number.isFinite(num)) return 'N/A';
    const sign = num > 0 ? '+' : '';
    return `${sign}${num}${suffix}`;
  }

  function statusTagClass(st) {
    const u = String(st || '').toUpperCase();
    if (['FAIL', 'BLOCKED', 'CRITICAL', 'LOSS', 'ERROR', 'DECLINED', 'REJECTED'].includes(u)) return 'out';
    if (['MODIFIED'].includes(u)) return 'mod';
    if (['WARN', 'ACTION_REQUIRED', 'DEGRADED', 'WATCH', 'PENDING', 'DEFERRED'].includes(u)) return 'q';
    return 'ok';
  }

  function suggestionCardClass(lane) {
    const l = String(lane || '').toLowerCase();
    if (l.includes('algo') || l.includes('quant') || l.includes('weight')) return 'algo';
    if (l.includes('ui') || l.includes('visual') || l.includes('ux')) return 'ui';
    if (l.includes('finops') || l.includes('sre') || l.includes('reliab')) return 'finops';
    return 'analytics';
  }

  function chartAxisColors() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    return {
      tick: isLight ? '#475569' : '#94a3b8',
      grid: isLight ? 'rgba(148,163,184,0.22)' : 'rgba(51,65,85,0.38)'
    };
  }

  function destroyChart(key) {
    if (state.charts[key]) {
      try {
        state.charts[key].destroy();
      } catch {}
      delete state.charts[key];
    }
  }

  function destroyAllCharts() {
    Object.keys(state.charts).forEach(destroyChart);
  }

  async function fetchJsonQuiet(path) {
    try {
      const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function loadIntelligenceData(force = false) {
    if (!force && state.agentReport && state.analysisReport) return;
    const [ag, an, bt, cs, di, oa] = await Promise.all([
      fetchJsonQuiet('./agent_report.json'),
      fetchJsonQuiet('./analysis_report.json'),
      fetchJsonQuiet('./backtest_report.json'),
      fetchJsonQuiet('./council_state.json'),
      fetchJsonQuiet('./daily_reports/index.json'),
      fetchJsonQuiet('./owner_approvals.json')
    ]);
    if (ag) state.agentReport = ag;
    if (an) state.analysisReport = an;
    if (bt) state.backtestReport = bt;
    if (cs) state.councilState = cs;
    if (di) state.dailyIndex = di;
    if (oa) state.approvalsDoc = oa;

    if (window.AlignIQGateway?.getApprovals && window.ALIGNIQ_IS_OWNER) {
      const liveApp = await window.AlignIQGateway.getApprovals().catch(() => null);
      if (liveApp && liveApp.ok && liveApp.decisions) {
        state.approvalsDoc = liveApp;
      }
    }
  }

  function getCouncilRoster() {
    const fromReport = state.analysisReport?.council_roster;
    if (Array.isArray(fromReport) && fromReport.length) {
      return fromReport;
    }
    const deptStatuses = state.councilState?.department_statuses || {};
    return ROSTER_FALLBACK.map((a) => ({
      ...a,
      status: deptStatuses[a.id] || 'READY',
      last_run_summary: 'Ready for next scheduled council pipeline run.'
    }));
  }

  // --- CLICKABLE (i) AGENT ROLE & HANDOFF POPOVER ---
  window.openAgentInfoPopover = function (agentId) {
    const pop = document.getElementById('agent-info-popover');
    const titleEl = document.getElementById('agent-info-title');
    const bodyEl = document.getElementById('agent-info-body');
    if (!pop || !titleEl || !bodyEl) return;

    const roster = getCouncilRoster();
    const agent = roster.find((a) => a.id === agentId) || ROSTER_FALLBACK.find((a) => a.id === agentId);
    if (!agent) return;

    titleEl.textContent = `${agent.name} · ${agent.badge}`;
    const recv = Array.isArray(agent.receives_from) ? agent.receives_from.join(', ') : 'Council Pipeline';
    const next = Array.isArray(agent.hands_off_to) ? agent.hands_off_to.join(', ') : 'Council Pipeline';
    const arts = Array.isArray(agent.owned_artifacts) ? agent.owned_artifacts.join(', ') : '';

    bodyEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span style="font-size:11px;font-weight:700;color:var(--text-muted);">Layer: ${esc(agent.layer || 'Council')}</span>
          <span class="status-tag ${statusTagClass(agent.status)}">${esc(agent.status || 'ACTIVE')}</span>
        </div>
        <div>
          <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:var(--text-muted);margin-bottom:3px;">Role &amp; Responsibilities</div>
          <div>${esc(agent.responsibilities)}</div>
        </div>
        <div class="dossier-card" style="padding:9px;gap:5px;font-size:11.5px;">
          <div><strong style="color:var(--blue);">Receives From:</strong> ${esc(recv)}</div>
          <div><strong style="color:var(--accent);">Hands Off To:</strong> ${esc(next)}</div>
          ${arts ? `<div><strong style="color:var(--text-muted);">Owned Artifacts:</strong> ${esc(arts)}</div>` : ''}
        </div>
        ${
          agent.last_run_summary
            ? `<div style="font-size:11px;color:var(--text-muted);"><strong>Latest Status:</strong> ${esc(agent.last_run_summary)}</div>`
            : ''
        }
      </div>
    `;
    pop.style.display = 'flex';
  };

  // --- CEO GATE PROPOSAL RECONCILIATION (WORKS BOTH LIVE & PRE-CRON) ---
  function getMergedCeoQueue() {
    const anGate = state.analysisReport?.ceo_gate || {};
    const decisionsMap = state.approvalsDoc?.decisions && typeof state.approvalsDoc.decisions === 'object'
      ? state.approvalsDoc.decisions
      : {};
    const historyArr = Array.isArray(state.approvalsDoc?.history) ? state.approvalsDoc.history : [];

    // Also pull local immediate overrides so UI reflects decisions before GitHub Pages rebuilds
    let localOverrides = {};
    try {
      localOverrides = JSON.parse(localStorage.getItem('aligniq_ceo_overrides') || '{}') || {};
    } catch {}
    const localDecisions = localOverrides.decisions || {};

    const candidates = [];
    const seen = new Set();

    const addCandidate = (raw) => {
      if (!raw || typeof raw !== 'object') return;
      const pid = String(raw.proposal_id || '').trim();
      if (!pid || seen.has(pid)) return;
      seen.add(pid);

      const remoteDec = decisionsMap[pid];
      const localDec = localDecisions[pid];
      const effectiveDec = localDec || remoteDec || null;
      const status = String(effectiveDec?.decision || raw.ceo_decision || 'PENDING').toUpperCase();

      candidates.push({
        ...raw,
        proposal_id: pid,
        ceo_decision: status,
        ceo_note: effectiveDec?.note ?? raw.ceo_note ?? '',
        decided_at: effectiveDec?.decided_at ?? raw.decided_at ?? null,
        decided_by: effectiveDec?.decided_by ?? raw.decided_by ?? null,
        applied_patch: effectiveDec?.parameter_patch || raw.applied_patch || null,
        qa_transcript: effectiveDec?.qa_transcript || raw.qa_transcript || []
      });
    };

    (anGate.all_proposals || []).forEach(addCandidate);

    // Fallback: synthesize structured suggestions from latest cached Daily Brief if analysis_report predates v2.3.0
    const latestSnap = state.selectedBriefDate ? state.dailyCache[state.selectedBriefDate] : Object.values(state.dailyCache)[0];
    if (latestSnap && Array.isArray(latestSnap.council_suggestions)) {
      latestSnap.council_suggestions.forEach((s, idx) => {
        const pid = s.proposal_id || `sug-brief-${latestSnap.date || 'today'}-${idx + 1}`;
        addCandidate({
          proposal_id: pid,
          category: s.category || 'SUGGESTION',
          lane: s.lane || 'Council Insight',
          owner_agent: s.owner_agent || s.owner || 'AlignIQ Council',
          league: s.league || 'GLOBAL',
          title: s.title,
          rationale: s.detail || s.rationale || '',
          parameter_patch: s.parameter_patch || inferPatchFromSuggestion(s)
        });
      });
    }

    const pending = candidates.filter((c) => c.ceo_decision === 'PENDING');
    const archived = candidates.filter((c) => c.ceo_decision !== 'PENDING');

    // Merge historical decisions from owner_approvals.json & local archive
    const mergeArchiveEntry = (h) => {
      if (!h || typeof h !== 'object') return;
      const hid = String(h.proposal_id || '').trim();
      const dec = String(h.decision || '').toUpperCase();
      if (!hid || dec === 'PENDING' || seen.has(hid)) return;
      seen.add(hid);
      archived.push({
        proposal_id: hid,
        title: h.title || hid,
        category: h.category || 'ARCHIVED',
        lane: h.lane || 'Research Archive',
        owner_agent: h.owner_agent || 'AlignIQ Council',
        league: h.league || 'GLOBAL',
        ceo_decision: dec,
        ceo_note: h.note || '',
        decided_at: h.decided_at || null,
        decided_by: h.decided_by || null,
        proposed_weights: h.proposed_weights || null,
        applied_patch: h.parameter_patch || null,
        original_proposal: h.original_proposal || null,
        qa_transcript: Array.isArray(h.qa_transcript) ? h.qa_transcript : [],
        rationale: (h.original_proposal || {}).rationale || h.note || ''
      });
    };

    Object.values(localDecisions).forEach(mergeArchiveEntry);
    historyArr.forEach(mergeArchiveEntry);
    (anGate.archived_decisions || []).forEach(mergeArchiveEntry);

    archived.sort((a, b) => String(b.decided_at || '').localeCompare(String(a.decided_at || '')));

    return {
      pending,
      archived,
      pending_count: pending.length,
      archived_count: archived.length
    };
  }

  function inferPatchFromSuggestion(s) {
    const title = String(s.title || '');
    const mWeights = title.match(/\((\w+)\).*?(\d+)\/(\d+)\/(\d+)\s*->\s*(\d+)\/(\d+)\/(\d+)/);
    if (mWeights) {
      return {
        league: mWeights[1].toUpperCase(),
        weights: { gem: Number(mWeights[5]), h2h: Number(mWeights[6]), ros: Number(mWeights[7]) }
      };
    }
    if (/apex/i.test(title)) {
      return { runtime_tunables: { apex_threshold: 85 }, ui_overrides: { default_filter: 'apex' } };
    }
    if (/clv|l5/i.test(title)) {
      return { runtime_tunables: { l5_weight: 0.25 } };
    }
    if (/kv cache|finops/i.test(title)) {
      return { ui_overrides: { owner_auto_bypass_cache: false } };
    }
    return { runtime_tunables: { injury_out_penalty: 3.0, injury_cap: 12.0 } };
  }

  // --- OWNER COMMAND CENTER MODAL (#owner-analytics-modal) ---
  window.openOwnerAnalyticsModal = async function (preferredTab) {
    if (!window.ALIGNIQ_IS_OWNER) return;
    if (preferredTab) state.ownerTab = preferredTab;

    const modal = document.getElementById('owner-analytics-modal');
    const body = document.getElementById('owner-analytics-body');
    if (!modal || !body) return;

    destroyAllCharts();
    modal.classList.add('open');
    body.innerHTML = '<div class="empty-card">Loading 12-Agent Council, FinOps, Daily Brief, CEO Gate &amp; 500+ backtest intelligence...</div>';

    await loadIntelligenceData(true);
    if (window.AlignIQGateway?.getFinOps) {
      const fRes = await window.AlignIQGateway.getFinOps();
      if (fRes && fRes.ok) state.finopsLive = fRes;
    }

    renderOwnerAnalyticsModal();
  };

  function getMergedFinOps() {
    const live = state.finopsLive;
    const repFin = state.analysisReport?.departments?.finops_lead || {};
    const plan = repFin.plan || {};
    const cost = repFin.backend_pipeline_cost || {};

    if (live) {
      return {
        remaining: live.requests_remaining ?? plan.monthly_quota ?? 20000,
        used: live.requests_used ?? 0,
        quota: live.quota_limit ?? plan.monthly_quota ?? 20000,
        usedPct: live.used_pct ?? 0,
        hitRatioPct: live.cache?.hit_ratio_pct ?? 0,
        creditsSaved: live.cache?.estimated_credits_saved ?? 0,
        hits: live.cache?.hits ?? 0,
        misses: live.cache?.misses ?? 0,
        bypasses: live.cache?.bypasses ?? 0,
        avgDailyBurn: live.forecast?.avg_daily_burn ?? 0,
        projectedMonthEnd: live.forecast?.projected_month_end_used ?? 0,
        forecastStatus: live.forecast?.status || 'HEALTHY',
        daysRemaining: live.forecast?.days_remaining ?? plan.days_remaining ?? 0,
        backendRunCredits: cost.total_run_credits ?? 0,
        isLiveKv: true
      };
    }

    const quota = plan.monthly_quota || 20000;
    return {
      remaining: quota,
      used: 0,
      quota,
      usedPct: 0,
      hitRatioPct: 0,
      creditsSaved: 0,
      hits: 0,
      misses: 0,
      bypasses: 0,
      avgDailyBurn: 0,
      projectedMonthEnd: 0,
      forecastStatus: 'READY',
      daysRemaining: plan.days_remaining ?? 0,
      backendRunCredits: cost.total_run_credits ?? 0,
      isLiveKv: false
    };
  }

  function renderOwnerAnalyticsModal() {
    const body = document.getElementById('owner-analytics-body');
    if (!body) return;
    destroyAllCharts();

    const an = state.analysisReport || {};
    const execSum = an.executive_summary || {};
    const health = execSum.platform_health || { score: 100, grade: 'A+', status: 'OPTIMAL' };
    const head = execSum.headline_metrics || {};
    const fin = getMergedFinOps();
    const roster = getCouncilRoster();
    const ceoQueue = getMergedCeoQueue();

    const btSummary =
      state.backtestReport?.summary ||
      an.departments?.lead_quant?.backtest_500plus?.summary ||
      {};

    const finTone =
      fin.forecastStatus === 'CRITICAL' ? '#ef4444' : fin.forecastStatus === 'WATCH' ? '#f59e0b' : 'var(--accent)';

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;font-size:12px;">
        <!-- TOP EXECUTIVE STRIP -->
        <div class="metric-grid-4">
          <div class="metric-tile">
            <div class="metric-tile-lbl">Council Health</div>
            <div class="metric-tile-val" style="color:var(--accent);">${esc(health.score)}/100 <span style="font-size:11px;">(${esc(health.grade)})</span></div>
            <div class="metric-tile-sub">QA: ${esc(execSum.qa_status || 'PASS')}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Live 60d Archive</div>
            <div class="metric-tile-val">${esc(head.live_60d_record || '0-0')}</div>
            <div class="metric-tile-sub">${esc(head.live_60d_win_rate_pct ?? 0)}% WR · ${esc(fmtSigned(head.live_60d_roi_pct ?? 0, '%'))}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">500+ Backtest</div>
            <div class="metric-tile-val" style="color:var(--blue);">${esc(btSummary.sample_size || head.backtest_sample_size || 0)}</div>
            <div class="metric-tile-sub">${esc(btSummary.win_rate_pct ?? 0)}% WR · Brier ${esc(btSummary.brier_score ?? 'N/A')}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Quota Left</div>
            <div class="metric-tile-val" style="color:${finTone};">${Number(fin.remaining).toLocaleString()}</div>
            <div class="metric-tile-sub">of ${Number(fin.quota).toLocaleString()} · ${fin.daysRemaining}d left</div>
          </div>
        </div>

        <!-- NADIA OKAFOR FINOPS & QUICK ACTION BAR -->
        <div class="dossier-card" style="border-left:3px solid var(--blue);">
          <div class="dossier-card-title">
            <span>Nadia Okafor · FINOPS LEAD</span>
            <span class="status-tag ${statusTagClass(fin.forecastStatus)}">${esc(fin.forecastStatus)}</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);line-height:1.45;">
            Cache Hit Ratio <strong style="color:var(--text);">${fin.hitRatioPct}%</strong> (${fin.hits} hits / ${fin.misses} misses · ~${fin.creditsSaved} credits saved) ·
            Proj. Month-End: <strong style="color:var(--text);">${Number(fin.projectedMonthEnd).toLocaleString()}</strong> ·
            Backend Run Cost: <strong style="color:var(--accent);">${fin.backendRunCredits} credits</strong>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;">
            <button type="button" class="icon-btn" id="owner-btn-backtest-run" style="height:29px;font-size:11px;">Run 500+ Backtest</button>
            <button type="button" class="icon-btn accent" id="owner-btn-council-run" style="height:29px;font-size:11px;">Run Council Now</button>
          </div>
        </div>
        <div id="owner-dispatch-status" style="font-size:11px;color:var(--blue);display:none;"></div>

        <!-- SUB-NAVIGATION TABS -->
        <div class="tabs-row" id="owner-subtabs">
          <button type="button" class="tab-btn ${state.ownerTab === 'council' ? 'active' : ''}" data-otab="council">12-Agent Council (${roster.length})</button>
          <button type="button" class="tab-btn ${state.ownerTab === 'daily' ? 'active' : ''}" data-otab="daily">Daily Brief</button>
          <button type="button" class="tab-btn ${state.ownerTab === 'backtest' ? 'active' : ''}" data-otab="backtest">500+ Backtest &amp; ROI</button>
          <button type="button" class="tab-btn ${state.ownerTab === 'ceo' ? 'active' : ''}" data-otab="ceo">CEO Gate (${ceoQueue.pending_count})</button>
        </div>

        <div id="owner-subtab-content"></div>
      </div>
    `;

    bindOwnerTopActions(body);
    renderOwnerSubtab();
  }

  function bindOwnerTopActions(body) {
    body.querySelectorAll('#owner-subtabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ownerTab = btn.dataset.otab || 'council';
        renderOwnerAnalyticsModal();
      });
    });

    const runCouncilBtn = body.querySelector('#owner-btn-council-run');
    if (runCouncilBtn) {
      runCouncilBtn.addEventListener('click', async () => {
        await triggerWorkflowFromOwner(
          { force_backtest: 'false', dry_run: 'false' },
          runCouncilBtn,
          'Council pipeline dispatched.'
        );
      });
    }

    const runBtBtn = body.querySelector('#owner-btn-backtest-run');
    if (runBtBtn) {
      runBtBtn.addEventListener('click', async () => {
        await triggerWorkflowFromOwner(
          { force_backtest: 'true', dry_run: 'false' },
          runBtBtn,
          '500+ game backtest & council run dispatched.'
        );
      });
    }
  }

  async function triggerWorkflowFromOwner(inputs, btn, successMsg) {
    const statusEl = document.getElementById('owner-dispatch-status');
    if (!window.AlignIQGateway?.dispatchWorkflow) {
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.textContent = 'Gateway helper unavailable.';
      }
      return;
    }
    btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = 'Dispatching...';
    const res = await window.AlignIQGateway.dispatchWorkflow(inputs, 'daily_agents.yml');
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.color = res.ok ? 'var(--accent)' : '#ef4444';
      statusEl.textContent = res.ok
        ? `${successMsg} GitHub Actions will commit updated JSON reports shortly.`
        : `Dispatch failed: ${res.error || 'Check GITHUB_TOKEN secret in Cloudflare Worker.'}`;
    }
    btn.disabled = false;
    btn.textContent = orig;
  }

  function renderOwnerSubtab() {
    const container = document.getElementById('owner-subtab-content');
    if (!container) return;
    destroyAllCharts();

    if (state.ownerTab === 'council') {
      renderCouncilRosterView(container);
    } else if (state.ownerTab === 'backtest') {
      renderBacktestAnalyticsView(container);
    } else if (state.ownerTab === 'ceo') {
      renderCeoGateView(container);
    } else {
      renderDailyBriefView(container);
    }
  }

  function renderCouncilRosterView(container) {
    const roster = getCouncilRoster();
    container.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(225px,1fr));gap:8px;">
        ${roster
          .map((ag) => {
            const st = String(ag.status || 'PASS').toUpperCase();
            return `
              <div class="dossier-card" style="padding:10px;gap:6px;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
                  <div>
                    <div style="font-weight:800;font-size:12.5px;">${esc(ag.name)}</div>
                    <div style="font-size:10px;font-weight:800;letter-spacing:0.4px;color:var(--blue);">${esc(ag.badge)}</div>
                  </div>
                  <div style="display:flex;align-items:center;gap:5px;">
                    <span class="status-tag ${statusTagClass(st)}">${esc(st)}</span>
                    <button
                      type="button"
                      class="agent-info-trigger"
                      data-agent-id="${esc(ag.id)}"
                      title="Role responsibilities &amp; handoffs"
                      aria-label="Info for ${esc(ag.name)}"
                      style="width:21px;height:21px;border-radius:50%;border:1px solid var(--border-strong);background:var(--bg);color:var(--text);font-size:11px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;">ⓘ</button>
                  </div>
                </div>
                <div style="font-size:11px;color:var(--text-muted);line-height:1.4;">${esc(ag.last_run_summary || '')}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    container.querySelectorAll('.agent-info-trigger').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.openAgentInfoPopover(btn.dataset.agentId);
      });
    });
  }

  // --- HELPER: FALLBACK DAY RECAP FOR OLDER DAILY SNAPSHOTS ---
  function resolveDayRecap(snap, dateStr) {
    if (snap.day_recap && typeof snap.day_recap === 'object') {
      return snap.day_recap;
    }

    const gradedList = Array.isArray(snap.graded_today) && snap.graded_today.length
      ? snap.graded_today
      : (state.agentReport?.dossiers || []).filter((d) => String(d.date || '').slice(0, 10) === dateStr && d.status === 'GRADED');

    let wins = 0;
    let losses = 0;
    let pushes = 0;
    const pStats = {
      h2h: { label: 'Market Odds (H2H)', wins: 0, losses: 0 },
      ros: { label: 'Form & Rest (ROS)', wins: 0, losses: 0 },
      gem: { label: 'Pattern Signals (GEM)', wins: 0, losses: 0 }
    };
    const consensusAll = { wins: 0, losses: 0 };
    const consensusSplit = { wins: 0, losses: 0 };
    const gate = { triggered: 0, saved_losses: 0, missed_upsets: 0 };

    const gamesAndFights = gradedList.map((d) => {
      const res = String(d.result || '').toUpperCase();
      if (res === 'WIN') wins += 1;
      else if (res === 'LOSS') losses += 1;
      else if (res === 'PUSH') pushes += 1;

      const vh = d.verdict_header || {};
      const leans = d.pillar_leans || {};
      const pickedSide = String(vh.picked_side || 'home').toLowerCase();
      const winnerSide = String(d.final_score?.winner_side || (res === 'WIN' ? pickedSide : pickedSide === 'home' ? 'away' : 'home')).toLowerCase();

      const supporting = [];
      const dirSides = new Set();
      ['h2h', 'ros', 'gem'].forEach((k) => {
        const ln = String(leans[k] || 'even').toLowerCase();
        if (ln === 'home' || ln === 'away') {
          dirSides.add(ln);
          if (ln === winnerSide) pStats[k].wins += 1;
          else pStats[k].losses += 1;
          if (ln === pickedSide) {
            supporting.push(k === 'h2h' ? 'Market Odds' : k === 'ros' ? 'Form & Rest' : 'Signals');
          }
        }
      });

      if (res === 'WIN' || res === 'LOSS') {
        if (dirSides.size === 1 && Object.values(leans).every((v) => v === 'home' || v === 'away')) {
          consensusAll[res === 'WIN' ? 'wins' : 'losses'] += 1;
        } else {
          consensusSplit[res === 'WIN' ? 'wins' : 'losses'] += 1;
        }
        if (vh.dog_gate_triggered) {
          gate.triggered += 1;
          if (res === 'WIN') gate.saved_losses += 1;
          else gate.missed_upsets += 1;
        }
      }

      return {
        event_id: d.event_id,
        league: d.league,
        matchup: d.matchup,
        picked_team_name: vh.picked_team_name || '',
        confidence_pct: vh.confidence_pct ?? null,
        confidence_tier: vh.confidence_tier || '',
        clv_pct: vh.clv_pct ?? null,
        result: res,
        final_score: d.final_score?.display || '',
        determining_factors: supporting,
        boxscore_drivers: d.executive_critique?.decisive_boxscore_drivers || [],
        outcome_note: d.executive_critique?.outcome_analysis || ''
      };
    });

    const decided = wins + losses;
    const factorAttr = {};
    Object.entries(pStats).forEach(([k, v]) => {
      const n = v.wins + v.losses;
      factorAttr[k] = {
        label: v.label,
        wins: v.wins,
        losses: v.losses,
        games: n,
        accuracy_pct: n > 0 ? Math.round((v.wins / n) * 1000) / 10 : 0
      };
    });

    return {
      date: dateStr,
      record: pushes ? `${wins}-${losses}-${pushes}` : `${wins}-${losses}`,
      wins,
      losses,
      pushes,
      pending_locked: 0,
      win_rate_pct: decided > 0 ? Math.round((wins / decided) * 1000) / 10 : null,
      flat_roi_pct: null,
      quarter_kelly_roi_pct: null,
      avg_clv_pct: null,
      factor_attribution: factorAttr,
      pillar_consensus: { all_three_agree: consensusAll, split_pillars: consensusSplit },
      underdog_gate_audit: gate,
      games_and_fights: gamesAndFights
    };
  }

  function resolveCouncilSuggestions(snap) {
    if (Array.isArray(snap.council_suggestions) && snap.council_suggestions.length) {
      return snap.council_suggestions;
    }
    const btLeagues = Array.isArray(snap.backtest_500plus?.by_league) ? snap.backtest_500plus.by_league : [];
    const weakLeague = btLeagues.slice().sort((a, b) => Number(a.win_rate_pct || 0) - Number(b.win_rate_pct || 0))[0];
    const items = [];
    if (weakLeague) {
      items.push({
        proposal_id: `sug-calib-${weakLeague.league}-live`,
        lane: 'Algorithm Shift',
        owner: 'Dr. Priya Nair (LEAD QUANT)',
        league: weakLeague.league,
        title: `Tighten ${weakLeague.league} Calibration (${weakLeague.win_rate_pct}% WR across ${weakLeague.games} games)`,
        detail: `Review ${weakLeague.league} weights, L5 momentum blend, and injury deduction caps in CEO Gate.`
      });
    }
    items.push({
      proposal_id: 'sug-ui-apex-filter-live',
      lane: 'UI & Visuals',
      owner: 'Sora Takahashi (PRODUCT & UX)',
      league: 'GLOBAL',
      title: 'Apex 85%+ Conviction Spotlight & Roster L5 Badges',
      detail: 'Approve or modify the Apex 85%+ filter threshold (75–95%) in CEO Gate.'
    });
    return items;
  }

  // --- EXECUTIVE DAILY BRIEF (v2.3.0) ---
  async function renderDailyBriefView(container) {
    container.innerHTML = '<div class="empty-card">Loading Elena Rostova\'s executive daily brief...</div>';

    const idx = state.dailyIndex || (await fetchJsonQuiet('./daily_reports/index.json'));
    state.dailyIndex = idx;
    const reports = Array.isArray(idx?.reports) ? idx.reports : [];

    if (!reports.length) {
      container.innerHTML = `<div class="dossier-card" style="color:var(--text-muted);">No daily snapshots published yet. Click <strong>Run Council Now</strong> above to generate today's executive brief in <code>daily_reports/</code>.</div>`;
      return;
    }

    let activeIndex = reports.findIndex((r) => r.date === state.selectedBriefDate);
    if (activeIndex === -1) activeIndex = 0;
    const activeEntry = reports[activeIndex];
    state.selectedBriefDate = activeEntry.date;

    const olderEntry = reports[activeIndex + 1] || null;
    const newerEntry = activeIndex > 0 ? reports[activeIndex - 1] : null;

    let snap = state.dailyCache[activeEntry.date];
    if (!snap) {
      snap = await fetchJsonQuiet(`./${activeEntry.file}`);
      if (snap) state.dailyCache[activeEntry.date] = snap;
    }
    snap = snap || {};

    const health = snap.platform_health || state.analysisReport?.executive_summary?.platform_health || { score: 100, grade: 'A+', status: 'OPTIMAL', deductions: [] };
    const live = snap.live_60d || {};
    const bt = snap.backtest_500plus || {};
    const dayRecap = resolveDayRecap(snap, activeEntry.date);
    const factorAttr = dayRecap.factor_attribution || {};
    const dayGames = Array.isArray(dayRecap.games_and_fights) ? dayRecap.games_and_fights : [];
    const apex = snap.apex_cohort || null;
    const suggestions = resolveCouncilSuggestions(snap);
    const algoWatchlist = Array.isArray(snap.algorithm_shift_watchlist) ? snap.algorithm_shift_watchlist : [];

    const liveKellyRoi = live.quarter_kelly_roi_pct ?? state.analysisReport?.departments?.lead_quant?.live_60d?.quarter_kelly?.roi_pct ?? 0;
    const btKellyRoi = bt.quarter_kelly_roi_pct ?? state.backtestReport?.summary?.quarter_kelly?.roi_pct ?? 0;
    const leagueRows = Array.isArray(bt.by_league) && bt.by_league.length
      ? bt.by_league
      : (state.backtestReport?.summary?.by_league || []).slice(0, 6);

    const highlights = Array.isArray(snap.highlights) ? snap.highlights : [];
    const deductions = Array.isArray(health.deductions) ? health.deductions : [];
    const councilLog = Array.isArray(snap.daily_work_log) && snap.daily_work_log.length
      ? snap.daily_work_log
      : Array.isArray(snap.council_statuses)
        ? snap.council_statuses
        : [];

    const generatedTime = snap.generated_at
      ? new Date(snap.generated_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      : activeEntry.date;

    const all3 = dayRecap.pillar_consensus?.all_three_agree || { wins: 0, losses: 0 };
    const splitP = dayRecap.pillar_consensus?.split_pillars || { wins: 0, losses: 0 };
    const all3N = (all3.wins || 0) + (all3.losses || 0);
    const splitN = (splitP.wins || 0) + (splitP.losses || 0);
    const dayGate = dayRecap.underdog_gate_audit || { triggered: 0, saved_losses: 0, missed_upsets: 0 };

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;">
        <!-- EXECUTIVE HEADER + < PREV | DATE | NEXT > ARCHIVE BAR -->
        <div class="dossier-card" style="border-left:3px solid var(--accent);">
          <div class="dossier-card-title">
            <div>
              <div style="font-size:13px;font-weight:900;">Elena Rostova · Executive Daily Brief</div>
              <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">
                VP ANALYTICS Sign-Off · ${esc(generatedTime)} · QA Gate: <strong style="color:var(--accent);">${esc(snap.qa_status || 'PASS')}</strong>
              </div>
            </div>
            <span class="status-tag ok">v${esc(snap.schema_version || '2.3.0')}</span>
          </div>

          <div class="brief-date-bar">
            <button type="button" class="brief-nav-btn" id="brief-prev-btn" title="Older archived day" ${olderEntry ? '' : 'disabled'}>‹</button>
            <select id="brief-date-sel" class="brief-select" aria-label="Archived Daily Brief Date">
              ${reports
                .map(
                  (r) => `<option value="${esc(r.date)}" ${r.date === activeEntry.date ? 'selected' : ''}>${esc(r.date)} · Day ${esc(r.day_record || '—')} · Health ${esc(r.health_grade || 'A')}</option>`
                )
                .join('')}
            </select>
            <button type="button" class="brief-nav-btn" id="brief-next-btn" title="Newer archived day" ${newerEntry ? '' : 'disabled'}>›</button>
            ${
              activeIndex > 0
                ? '<button type="button" class="today-chip" id="brief-latest-btn" style="height:30px;">Latest</button>'
                : ''
            }
          </div>

          <!-- DAY-SPECIFIC SCORECARD -->
          <div class="metric-grid-4">
            <div class="metric-tile">
              <div class="metric-tile-lbl">Day Record (${esc(activeEntry.date.slice(5))})</div>
              <div class="metric-tile-val" style="color:var(--accent);">${esc(dayRecap.record || '0-0')}</div>
              <div class="metric-tile-sub">${dayRecap.win_rate_pct !== null && dayRecap.win_rate_pct !== undefined ? `${esc(dayRecap.win_rate_pct)}% WR` : 'Pending'}${dayRecap.pending_locked ? ` · ${dayRecap.pending_locked} open` : ''}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">Day ROI / CLV</div>
              <div class="metric-tile-val" style="color:var(--blue);">${dayRecap.flat_roi_pct !== null && dayRecap.flat_roi_pct !== undefined ? esc(fmtSigned(dayRecap.flat_roi_pct, '%')) : '—'}</div>
              <div class="metric-tile-sub">${dayRecap.avg_clv_pct !== null && dayRecap.avg_clv_pct !== undefined ? `CLV ${esc(fmtSigned(dayRecap.avg_clv_pct, '%'))}` : `1/4K ${dayRecap.quarter_kelly_roi_pct !== null && dayRecap.quarter_kelly_roi_pct !== undefined ? esc(fmtSigned(dayRecap.quarter_kelly_roi_pct, '%')) : '—'}`}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">Live 60d / Backtest</div>
              <div class="metric-tile-val">${esc(live.win_rate_pct ?? 0)}%</div>
              <div class="metric-tile-sub">BT ${esc(bt.sample_size || 0)}: ${esc(bt.win_rate_pct ?? 0)}% · Brier ${esc(bt.brier_score ?? 'N/A')}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">Health / CEO Gate</div>
              <div class="metric-tile-val" style="color:${(snap.pending_ceo_approvals || 0) > 0 ? 'var(--amber)' : 'var(--accent)'};">${esc(health.score ?? 100)}/100</div>
              <div class="metric-tile-sub">Grade ${esc(health.grade || 'A+')} · ${esc(snap.pending_ceo_approvals ?? 0)} Gate</div>
            </div>
          </div>
        </div>

        <!-- DETERMINING WEIGHTING FACTORS (THAT DAY) -->
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Determining Weighting Factors (${esc(activeEntry.date)})</span>
            ${
              apex && apex.games
                ? `<span class="edge-chip pos">Apex 85%+: ${esc(apex.wins)}-${esc(apex.losses)} (${esc(apex.win_rate_pct)}%)</span>`
                : `<span class="edge-chip">Unanimous ${all3N ? `${all3.wins}-${all3.losses}` : '—'} · Split ${splitN ? `${splitP.wins}-${splitP.losses}` : '—'}</span>`
            }
          </div>
          ${
            ['h2h', 'ros', 'gem']
              .map((k) => {
                const p = factorAttr[k] || { label: k.toUpperCase(), wins: 0, losses: 0, accuracy_pct: 0 };
                const acc = Number(p.accuracy_pct || 0);
                const col = acc >= 65 ? 'var(--accent)' : acc >= 50 ? 'var(--blue)' : 'var(--rose)';
                return `
                  <div class="brief-factor-row">
                    <div class="brief-factor-top">
                      <strong>${esc(p.label || k.toUpperCase())}</strong>
                      <span style="color:var(--text-muted);">${esc(p.wins || 0)}W–${esc(p.losses || 0)}L · <strong style="color:${col};">${esc(acc)}%</strong></span>
                    </div>
                    <div class="brief-factor-track">
                      <div class="brief-factor-fill" style="width:${Math.max(4, Math.min(100, acc))}%;background:${col};"></div>
                    </div>
                  </div>
                `;
              })
              .join('')
          }
          <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
            Unanimous 3-Pillar Agreement: <strong>${all3.wins || 0}–${all3.losses || 0}</strong> ·
            Split Pillars: <strong>${splitP.wins || 0}–${splitP.losses || 0}</strong> ·
            Underdog Gate Triggered: <strong>${dayGate.triggered || 0}</strong> (Saved ${dayGate.saved_losses || 0} / Missed ${dayGate.missed_upsets || 0})
          </div>
        </div>

        <!-- EVERY GAME & FIGHT BREAKDOWN (THAT DAY) -->
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Games &amp; Fights Graded on ${esc(activeEntry.date)} (${dayGames.length})</span>
            <button type="button" class="mini-btn" id="brief-open-all-dossiers" style="height:24px;font-size:10px;">Open Dossiers →</button>
          </div>
          ${
            dayGames.length
              ? `<div style="display:flex;flex-direction:column;gap:7px;">
                  ${dayGames
                    .slice(0, 25)
                    .map((g) => {
                      const res = String(g.result || 'LOCKED').toUpperCase();
                      const factors = Array.isArray(g.determining_factors) && g.determining_factors.length
                        ? g.determining_factors.join(' + ')
                        : 'Composite model edge';
                      const drivers = Array.isArray(g.boxscore_drivers) && g.boxscore_drivers.length
                        ? g.boxscore_drivers.slice(0, 2).join(' · ')
                        : g.outcome_note || '';
                      const clvTag = g.clv_pct !== null && g.clv_pct !== undefined ? ` · CLV ${fmtSigned(g.clv_pct, '%')}` : '';
                      return `
                        <div class="brief-game-row">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                            <div style="min-width:0;">
                              <span style="color:var(--blue);font-weight:800;font-size:10.5px;">${esc(g.league)}</span>
                              <strong style="font-size:12px;margin-left:4px;">${esc(g.matchup)}</strong>
                            </div>
                            <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                              <span class="status-tag ${statusTagClass(res)}">${esc(res)}${g.final_score ? ' · ' + esc(g.final_score) : ''}</span>
                              <button type="button" class="mini-btn brief-jump-dossier" data-eid="${esc(g.event_id)}" style="height:24px;font-size:10px;">Dossier →</button>
                            </div>
                          </div>
                          <div style="font-size:11px;color:var(--text-muted);">
                            Pick: <strong style="color:var(--text);">${esc(g.picked_team_name)}</strong> (${esc(g.confidence_pct ?? '—')}% ${esc(g.confidence_tier || '')}${esc(clvTag)}) ·
                            Drivers: <strong style="color:var(--accent);">${esc(factors)}</strong>
                          </div>
                          ${drivers ? `<div style="font-size:10.5px;color:var(--text-dim);line-height:1.35;">${esc(drivers)}</div>` : ''}
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
              : `<div style="font-size:11.5px;color:var(--text-muted);">No games or fights finished grading on ${esc(activeEntry.date)} when this snapshot ran. Late West Coast results auto-update on the next Council run.</div>`
          }
        </div>

        <!-- PROACTIVE DAILY IMPROVEMENT SUGGESTIONS HUB (ROUTED TO CEO GATE) -->
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Proactive Council Suggestions (${suggestions.length} Routed to CEO Gate)</span>
            <button type="button" class="mini-btn saved" id="brief-open-ceo-gate" style="height:25px;font-size:10.5px;">Approve / Modify / Decline →</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:7px;">
            ${suggestions
              .map(
                (s) => `
                  <div class="suggestion-card ${suggestionCardClass(s.lane)}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                      <strong style="font-size:11.5px;color:var(--text);">${esc(s.title)}</strong>
                      <span class="mini-pill">${esc(s.lane || 'Council')}</span>
                    </div>
                    <div style="font-size:11px;color:var(--text-muted);line-height:1.4;">${esc(s.detail || s.rationale || '')}</div>
                    <div style="font-size:10px;color:var(--text-dim);font-weight:700;">— ${esc(s.owner || s.owner_agent || 'AlignIQ Council')}</div>
                  </div>
                `
              )
              .join('')}
          </div>

          ${
            algoWatchlist.length
              ? `<div style="margin-top:4px;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:9px;">
                  <div style="font-size:11px;font-weight:800;color:var(--accent);margin-bottom:5px;">Dr. Priya Nair · Walk-Forward Algorithm Watchlist (Auto-Scheduled Every Run)</div>
                  <div class="table-scroll">
                    <table class="data-table">
                      <thead>
                        <tr>
                          <th>League</th>
                          <th>Current</th>
                          <th>Closest Shift</th>
                          <th style="text-align:right;">Holdout Brier Δ</th>
                          <th style="text-align:right;">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${algoWatchlist
                          .slice(0, 6)
                          .map(
                            (w) => `<tr>
                              <td><strong>${esc(w.league)}</strong> <span style="color:var(--text-dim);">(${esc(w.sample_games)})</span></td>
                              <td>${esc(w.current_weights?.gem)}/${esc(w.current_weights?.h2h)}/${esc(w.current_weights?.ros)}</td>
                              <td>${esc(w.candidate_weights?.gem)}/${esc(w.candidate_weights?.h2h)}/${esc(w.candidate_weights?.ros)}</td>
                              <td style="text-align:right;color:${Number(w.brier_improvement) > 0 ? 'var(--accent)' : 'var(--text-muted)'};">${esc(fmtSigned(w.brier_improvement, ''))}</td>
                              <td style="text-align:right;"><span class="status-tag ${w.triggered_proposal ? 'q' : 'info'}">${w.triggered_proposal ? 'CEO GATE' : 'WATCH'}</span></td>
                            </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </div>`
              : ''
          }
        </div>

        <!-- WHAT EACH COUNCIL MEMBER DID TODAY (12-AGENT WORK LOG) -->
        ${
          councilLog.length
            ? `<div class="dossier-card">
                <div class="dossier-card-title">What Each Council Member Did on ${esc(activeEntry.date)} (${councilLog.length} Roles)</div>
                <div style="display:flex;flex-direction:column;gap:6px;">
                  ${councilLog
                    .map(
                      (c) => `<div class="council-log-row">
                        <div style="min-width:0;flex:1;">
                          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <strong style="font-size:11.5px;">${esc(c.name)}</strong>
                            <span style="font-size:9.5px;font-weight:800;color:var(--blue);">${esc(c.badge)}</span>
                          </div>
                          <div style="font-size:11px;color:var(--text-muted);margin-top:2px;line-height:1.38;">${esc(c.work_done || c.summary || 'Completed scheduled verification.')}</div>
                        </div>
                        <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                          <span class="status-tag ${statusTagClass(c.status)}">${esc(c.status)}</span>
                          <button type="button" class="brief-agent-info" data-aid="${esc(c.id)}" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--border);background:var(--surface-2);color:var(--text);font-size:10px;font-weight:800;cursor:pointer;">ⓘ</button>
                        </div>
                      </div>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <!-- EXECUTIVE SUMMARY & BENCHMARK CHARTS -->
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Executive Intelligence Highlights</span>
            <span class="edge-chip pos">Brier ${esc(bt.brier_score ?? live.brier_score ?? 'N/A')}</span>
          </div>
          ${
            highlights.length
              ? `<ul style="margin:0;padding-left:16px;display:flex;flex-direction:column;gap:5px;font-size:11.5px;line-height:1.45;">
                  ${highlights.map((h) => `<li>${esc(h)}</li>`).join('')}
                </ul>`
              : '<div style="font-size:11.5px;color:var(--text-muted);">All automated pipelines operated within normal thresholds.</div>'
          }
          ${
            deductions.length
              ? `<div style="margin-top:4px;padding:8px 10px;border-radius:9px;background:var(--amber-soft);border:1px solid var(--amber-border);font-size:11px;color:var(--amber);">
                  <strong>Health Watch Items:</strong> ${deductions.map((d) => esc(d)).join(' · ')}
                </div>`
              : `<div style="font-size:11px;color:var(--accent);font-weight:700;">✓ Zero platform health deductions logged on ${esc(activeEntry.date)}.</div>`
          }
        </div>

        ${
          leagueRows.length
            ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;">
                <div class="chart-panel">
                  <div class="dossier-card-title" style="margin-bottom:6px;">Top Leagues · Win Rate (%)</div>
                  <div class="chart-canvas-wrap" style="height:165px;"><canvas id="brief-league-chart"></canvas></div>
                </div>
                <div class="chart-panel">
                  <div class="dossier-card-title" style="margin-bottom:6px;">ROI Comparison (Flat 1u vs 1/4 Kelly)</div>
                  <div class="chart-canvas-wrap" style="height:165px;"><canvas id="brief-roi-chart"></canvas></div>
                </div>
              </div>`
            : ''
        }

        <!-- ARCHIVE INDEX -->
        <div class="dossier-card">
          <div class="dossier-card-title">Archived Daily Briefs (${reports.length} Days)</div>
          <div style="display:flex;flex-direction:column;gap:5px;font-size:11px;">
            ${reports
              .slice(0, 14)
              .map(
                (r) => `<button type="button" class="injury-row brief-hist-pick" data-bdate="${esc(r.date)}" style="width:100%;text-align:left;cursor:pointer;border-color:${r.date === activeEntry.date ? 'var(--accent-border)' : 'var(--border)'};">
                  <strong>${esc(r.date)}</strong>
                  <span style="color:var(--text-muted);">Day ${esc(r.day_record || '—')} · 60d ${esc(r.live_record || '0-0')} · Health ${esc(r.health_score ?? 'N/A')} (${esc(r.health_grade || 'A')})</span>
                </button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    // Bind Daily Brief controls
    const prevBtn = container.querySelector('#brief-prev-btn');
    if (prevBtn && olderEntry) {
      prevBtn.addEventListener('click', () => {
        state.selectedBriefDate = olderEntry.date;
        renderDailyBriefView(container);
      });
    }

    const nextBtn = container.querySelector('#brief-next-btn');
    if (nextBtn && newerEntry) {
      nextBtn.addEventListener('click', () => {
        state.selectedBriefDate = newerEntry.date;
        renderDailyBriefView(container);
      });
    }

    const latestBtn = container.querySelector('#brief-latest-btn');
    if (latestBtn) {
      latestBtn.addEventListener('click', () => {
        state.selectedBriefDate = reports[0].date;
        renderDailyBriefView(container);
      });
    }

    const dateSel = container.querySelector('#brief-date-sel');
    if (dateSel) {
      dateSel.addEventListener('change', () => {
        state.selectedBriefDate = dateSel.value;
        renderDailyBriefView(container);
      });
    }

    const openCeoBtn = container.querySelector('#brief-open-ceo-gate');
    if (openCeoBtn) {
      openCeoBtn.addEventListener('click', () => {
        state.ownerTab = 'ceo';
        state.ceoSubView = 'pending';
        renderOwnerAnalyticsModal();
      });
    }

    container.querySelectorAll('.brief-hist-pick').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedBriefDate = btn.dataset.bdate;
        renderDailyBriefView(container);
      });
    });

    container.querySelectorAll('.brief-agent-info').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.openAgentInfoPopover(btn.dataset.aid);
      });
    });

    const openAllBtn = container.querySelector('#brief-open-all-dossiers');
    if (openAllBtn) {
      openAllBtn.addEventListener('click', () => {
        if (typeof window.closeModal === 'function') window.closeModal('owner-analytics-modal');
        state.auditScope = 'DAY';
        state.auditDate = activeEntry.date;
        window.openGradedAuditModal();
      });
    }

    container.querySelectorAll('.brief-jump-dossier').forEach((btn) => {
      btn.addEventListener('click', () => {
        const eid = btn.dataset.eid;
        if (typeof window.closeModal === 'function') window.closeModal('owner-analytics-modal');
        window.openGradedAuditModal(eid);
      });
    });

    // Render Daily Brief Charts
    if (typeof Chart !== 'undefined' && leagueRows.length) {
      const colors = chartAxisColors();
      const lgCtx = document.getElementById('brief-league-chart');
      if (lgCtx) {
        state.charts.briefLeagues = new Chart(lgCtx, {
          type: 'bar',
          data: {
            labels: leagueRows.map((r) => `${r.league} (${r.games})`),
            datasets: [
              {
                label: 'Win %',
                data: leagueRows.map((r) => r.win_rate_pct),
                backgroundColor: '#00d285',
                borderRadius: 5
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { min: 0, max: 100, ticks: { color: colors.tick }, grid: { color: colors.grid } },
              x: { ticks: { color: colors.tick, font: { size: 10 } }, grid: { display: false } }
            },
            plugins: { legend: { display: false } }
          }
        });
      }

      const roiCtx = document.getElementById('brief-roi-chart');
      if (roiCtx) {
        state.charts.briefRoi = new Chart(roiCtx, {
          type: 'bar',
          data: {
            labels: ['Live 60d', '500+ Backtest'],
            datasets: [
              {
                label: 'Flat 1u ROI %',
                data: [Number(live.flat_roi_pct ?? 0), Number(bt.flat_roi_pct ?? 0)],
                backgroundColor: '#38bdf8',
                borderRadius: 5
              },
              {
                label: '1/4 Kelly ROI %',
                data: [Number(liveKellyRoi ?? 0), Number(btKellyRoi ?? 0)],
                backgroundColor: '#00d285',
                borderRadius: 5
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { ticks: { color: colors.tick }, grid: { color: colors.grid } },
              x: { ticks: { color: colors.tick }, grid: { display: false } }
            },
            plugins: { legend: { labels: { color: colors.tick, boxWidth: 10, font: { size: 10 } } } }
          }
        });
      }
    }
  }

  // --- 500+ GAME BACKTEST & ROI ANALYTICS VIEW ---
  function renderBacktestAnalyticsView(container) {
    const bt = state.backtestReport || {};
    const sum = bt.summary || state.analysisReport?.departments?.lead_quant?.backtest_500plus?.summary || {};
    const live60d = state.analysisReport?.departments?.lead_quant?.live_60d || {};
    const liveClv = live60d.clv_summary || {};
    const meth = bt.methodology || state.analysisReport?.departments?.lead_quant?.backtest_500plus?.methodology || {};
    const tiers = Array.isArray(sum.calibration_tiers) ? sum.calibration_tiers : [];
    const pillars = sum.factor_attribution || {};
    const leagues = Array.isArray(sum.by_league) ? sum.by_league : [];
    const trend = Array.isArray(sum.daily_trend) ? sum.daily_trend : [];
    const flat1u = sum.flat_1u || {};
    const qKelly = sum.quarter_kelly || {};
    const gate = sum.underdog_gate_audit || {};

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="dossier-card" style="border-left:3px solid var(--blue);">
          <div class="dossier-card-title" style="flex-wrap:wrap;">
            <strong>Dr. Priya Nair · 500+ Game Historical Backtest (0 Odds API Credits)</strong>
            <span class="edge-chip pos">${esc(meth.date_range?.start || '')} → ${esc(meth.date_range?.end || '')} (${esc(sum.sample_size || 0)} games)</span>
          </div>
          <div class="metric-grid-4">
            <div class="metric-tile">
              <div class="metric-tile-lbl">Record</div>
              <div class="metric-tile-val">${esc(sum.record || '0-0')}</div>
              <div class="metric-tile-sub">${esc(sum.win_rate_pct ?? 0)}% Win Rate</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">Brier Score</div>
              <div class="metric-tile-val">${esc(sum.brier_score ?? 'N/A')}</div>
              <div class="metric-tile-sub">Log Loss ${esc(sum.log_loss ?? 'N/A')}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">Flat 1u ROI</div>
              <div class="metric-tile-val" style="color:var(--accent);">${esc(fmtSigned(flat1u.roi_pct ?? 0, '%'))}</div>
              <div class="metric-tile-sub">${esc(fmtSigned(flat1u.profit_units ?? 0, 'u'))} profit</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">1/4 Kelly ROI</div>
              <div class="metric-tile-val" style="color:var(--blue);">${esc(fmtSigned(qKelly.roi_pct ?? 0, '%'))}</div>
              <div class="metric-tile-sub">${esc(fmtSigned(qKelly.profit_units ?? 0, 'u'))} (${esc(qKelly.staked_units ?? 0)}u staked)</div>
            </div>
          </div>
        </div>

        ${
          liveClv.tracked_games
            ? `<div class="dossier-card">
                <div class="dossier-card-title">
                  <span>Live 60d Closing Line Value (CLV%) Telemetry</span>
                  <span class="edge-chip pos">Avg CLV ${esc(fmtSigned(liveClv.avg_clv_pct, '%'))}</span>
                </div>
                <div style="font-size:11px;color:var(--text-muted);">
                  Tracked across <strong>${esc(liveClv.tracked_games)}</strong> live games ·
                  Beat Closing Line: <strong>${esc(liveClv.positive_clv_rate_pct ?? 0)}%</strong> (${esc(liveClv.positive_clv_games ?? 0)} games)
                </div>
              </div>`
            : ''
        }

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(235px,1fr));gap:10px;">
          <div class="chart-panel">
            <div class="dossier-card-title" style="margin-bottom:6px;">Confidence Tier Calibration vs Actual Win %</div>
            <div class="chart-canvas-wrap"><canvas id="bt-tier-chart"></canvas></div>
          </div>
          <div class="chart-panel">
            <div class="dossier-card-title" style="margin-bottom:6px;">Cumulative Backtest Profit (Units)</div>
            <div class="chart-canvas-wrap"><canvas id="bt-equity-chart"></canvas></div>
          </div>
        </div>

        <!-- PILLAR ATTRIBUTION BREAKDOWN -->
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Pillar Attribution Accuracy</span>
            <span style="font-size:10.5px;color:var(--text-muted);">Dog Gate Saves: ${esc(gate.saved_losses ?? 0)}/${esc(gate.triggered ?? 0)} (${esc(gate.save_rate_pct ?? 0)}%)</span>
          </div>
          <div class="metric-grid-3">
            ${['h2h', 'ros', 'gem']
              .map((k) => {
                const p = pillars[k] || {};
                return `<div class="metric-tile">
                  <div class="metric-tile-lbl">${esc(p.label || k.toUpperCase())}</div>
                  <div class="metric-tile-val">${esc(p.accuracy_pct ?? 0)}%</div>
                  <div class="metric-tile-sub">${esc(p.wins ?? 0)}W–${esc(p.losses ?? 0)}L (${esc(p.directional_games ?? 0)} dir.)</div>
                </div>`;
              })
              .join('')}
          </div>
        </div>

        <!-- LEAGUE PERFORMANCE TABLE -->
        ${
          leagues.length
            ? `<div class="dossier-card" style="overflow-x:auto;">
                <div class="dossier-card-title">League Breakdown</div>
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>League</th>
                      <th>Record</th>
                      <th>Win %</th>
                      <th>Brier</th>
                      <th style="text-align:right;">1u ROI</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${leagues
                      .map(
                        (r) => `<tr>
                          <td><strong>${esc(r.league)}</strong></td>
                          <td>${esc(r.wins)}–${esc(r.losses)}</td>
                          <td>${esc(r.win_rate_pct)}%</td>
                          <td>${esc(r.brier_score ?? 'N/A')}</td>
                          <td style="text-align:right;font-weight:800;color:${Number(r.roi_pct) >= 0 ? 'var(--accent)' : '#fca5a5'};">${esc(fmtSigned(r.roi_pct ?? 0, '%'))}</td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : ''
        }
      </div>
    `;

    if (typeof Chart !== 'undefined') {
      const colors = chartAxisColors();
      const tierCtx = document.getElementById('bt-tier-chart');
      if (tierCtx && tiers.length) {
        state.charts.btTier = new Chart(tierCtx, {
          type: 'bar',
          data: {
            labels: tiers.map((t) => `${t.tier} (${t.games})`),
            datasets: [
              {
                label: 'Actual Win %',
                data: tiers.map((t) => t.win_rate_pct),
                backgroundColor: '#00d285',
                borderRadius: 5
              },
              {
                label: 'Model Conf %',
                data: tiers.map((t) => t.avg_predicted_conf_pct),
                backgroundColor: '#38bdf8',
                borderRadius: 5
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { min: 0, max: 100, ticks: { color: colors.tick }, grid: { color: colors.grid } },
              x: { ticks: { color: colors.tick, font: { size: 10 } }, grid: { display: false } }
            },
            plugins: { legend: { labels: { color: colors.tick, boxWidth: 10, font: { size: 10 } } } }
          }
        });
      }

      const eqCtx = document.getElementById('bt-equity-chart');
      if (eqCtx && trend.length) {
        state.charts.btEquity = new Chart(eqCtx, {
          type: 'line',
          data: {
            labels: trend.map((d) => d.date.slice(5)),
            datasets: [
              {
                label: 'Cumulative Units',
                data: trend.map((d) => d.cumulative_profit_units),
                borderColor: '#00d285',
                backgroundColor: 'rgba(0, 210, 133, 0.14)',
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
              y: { ticks: { color: colors.tick }, grid: { color: colors.grid } },
              x: { ticks: { color: colors.tick }, grid: { display: false } }
            },
            plugins: { legend: { labels: { color: colors.tick, boxWidth: 10, font: { size: 10 } } } }
          }
        });
      }
    }
  }

  // --- CEO APPROVAL GATE: APPROVE / MODIFY (REAL-TIME Q&A + ALIGNED EDITOR) / DECLINE + RESEARCH ARCHIVE ---

  function ensureModifyDraft(proposal) {
    const pid = proposal.proposal_id;
    if (state.modifyDrafts[pid]) return state.modifyDrafts[pid];

    const patch = proposal.parameter_patch || {};
    const league = String(patch.league || proposal.league || 'GLOBAL').toUpperCase();
    const baseLeagueW =
      (state.agentReport?.league_weights && state.agentReport.league_weights[league]) ||
      state.agentReport?.weights ||
      { gem: 10, h2h: 60, ros: 30 };

    const initWeights = patch.weights
      ? { gem: Number(patch.weights.gem), h2h: Number(patch.weights.h2h), ros: Number(patch.weights.ros) }
      : proposal.proposed_weights
        ? { gem: Number(proposal.proposed_weights.gem), h2h: Number(proposal.proposed_weights.h2h), ros: Number(proposal.proposed_weights.ros) }
        : { gem: Number(baseLeagueW.gem ?? 10), h2h: Number(baseLeagueW.h2h ?? 60), ros: Number(baseLeagueW.ros ?? 30) };

    const baseTunables = {
      l5_weight: 0.2,
      injury_out_penalty: 2.5,
      injury_cap: 10.0,
      b2b_penalty: 6.5,
      apex_threshold: 85,
      ...(state.agentReport?.runtime_tunables || {}),
      ...(patch.runtime_tunables || {})
    };

    const baseUi = {
      default_filter: 'all',
      owner_auto_bypass_cache: false,
      ...(state.agentReport?.ui_overrides || {}),
      ...(patch.ui_overrides || {})
    };

    const hasWeights = Boolean(patch.weights || proposal.proposed_weights || proposal.category === 'WEIGHT_TUNING');
    const hasTunables = Boolean(patch.runtime_tunables || proposal.category === 'RUNTIME_TUNABLE');
    const hasUi = Boolean(patch.ui_overrides || proposal.category === 'UI_CONFIG' || proposal.category === 'FINOPS_POLICY');

    state.modifyDrafts[pid] = {
      league,
      hasWeights,
      hasTunables,
      hasUi,
      weights: initWeights,
      tunables: baseTunables,
      ui: baseUi,
      note: '',
      qaThread: [
        {
          role: 'advisor',
          text: `Ready to simulate adjustments for "${proposal.title}". Ask a question about Brier score, win rate, ROI, injury penalties, or Apex thresholds—or tune the aligned sliders below.`,
          at: new Date().toISOString()
        }
      ]
    };
    return state.modifyDrafts[pid];
  }

  function simulateWeightsOnArchive(league, candidateWeights) {
    const Scoring = global.AlignIQScoring;
    const btPool = Array.isArray(state.backtestReport?.scored_games_archive) && state.backtestReport.scored_games_archive.length
      ? state.backtestReport.scored_games_archive
      : Array.isArray(state.backtestReport?.scored_games_sample)
        ? state.backtestReport.scored_games_sample
        : [];
    const livePool = Array.isArray(state.agentReport?.dossiers) ? state.agentReport.dossiers : [];

    const byId = new Map();
    btPool.forEach((g) => {
      if (g && g.event_id && g.status === 'GRADED' && g.pillars?.home && g.pillars?.away) {
        byId.set(String(g.event_id), g);
      }
    });
    livePool.forEach((d) => {
      if (d && d.event_id && d.status === 'GRADED' && d.pillars?.home && d.pillars?.away) {
        byId.set(String(d.event_id), d);
      }
    });

    const targetLg = String(league || 'GLOBAL').toUpperCase();
    const games = Array.from(byId.values()).filter((g) => targetLg === 'GLOBAL' || String(g.league || '').toUpperCase() === targetLg);

    if (!games.length || !Scoring) {
      return null;
    }

    const curW =
      (targetLg !== 'GLOBAL' && state.agentReport?.league_weights?.[targetLg]) ||
      state.agentReport?.weights ||
      { gem: 10, h2h: 60, ros: 30 };

    const evalVec = (wVec) => {
      let wins = 0;
      let losses = 0;
      let brierSum = 0;
      let profit = 0;

      games.forEach((g) => {
        const hp = g.pillars.home;
        const ap = g.pillars.away;
        const winnerSide = String(g.final_score?.winner_side || '').toLowerCase();
        if (winnerSide !== 'home' && winnerSide !== 'away') return;

        const scored = Scoring.scoreMatchup(
          { gem: hp.raw_gem ?? hp.rawGem ?? 0, h2h: hp.raw_h2h ?? hp.rawH2H ?? 50, ros: hp.raw_ros ?? hp.rawRos ?? 50, lineMove: hp.line_move ?? 0 },
          { gem: ap.raw_gem ?? ap.rawGem ?? 0, h2h: ap.raw_h2h ?? ap.rawH2H ?? 50, ros: ap.raw_ros ?? ap.rawRos ?? 50, lineMove: ap.line_move ?? 0 },
          { weights: wVec, league: g.league, fairHomeProb: g.odds_snapshot?.fair_home_prob ?? null }
        );

        const isWin = scored.pick === winnerSide;
        if (isWin) wins += 1;
        else losses += 1;

        const p = Math.max(0.01, Math.min(0.99, scored.pregameConfidence / 100));
        brierSum += Math.pow(p - (isWin ? 1 : 0), 2);

        const ml = scored.pick === 'home' ? g.odds_snapshot?.home_ml : g.odds_snapshot?.away_ml;
        if (isWin) {
          const m = Number(ml);
          profit += Number.isFinite(m) && m !== 0 ? (m > 0 ? m / 100 : 100 / Math.abs(m)) : 100 / 110;
        } else {
          profit -= 1;
        }
      });

      const n = wins + losses;
      return {
        n,
        wins,
        losses,
        wr: n ? ((wins / n) * 100).toFixed(1) : '0.0',
        brier: n ? (brierSum / n).toFixed(4) : 'N/A',
        roi: n ? ((profit / n) * 100).toFixed(2) : '0.00'
      };
    };

    return {
      league: targetLg,
      baseline: evalVec(curW),
      modified: evalVec(candidateWeights),
      curW,
      candW: candidateWeights
    };
  }

  function buildAdvisorAnswer(proposal, draft, questionText) {
    const q = String(questionText || '').trim();
    const low = q.toLowerCase();

    // Parse custom inline weight test like "8/52/40" if CEO asked about specific numbers
    const inlineW = q.match(/(\d{1,2})\s*\/\s*(\d{2})\s*\/\s*(\d{2})/);
    let testW = draft.weights;
    if (inlineW) {
      const g = Number(inlineW[1]);
      const h = Number(inlineW[2]);
      const r = Number(inlineW[3]);
      if (g + h + r === 100) {
        testW = { gem: g, h2h: h, ros: r };
        draft.weights = testW;
      }
    }

    // Parse inline Apex threshold like "82%" or "80"
    const inlinePct = q.match(/\b(7[5-9]|8[0-9]|9[0-5])\s*%?/);
    const testApex = inlinePct ? Number(inlinePct[1]) : Number(draft.tunables.apex_threshold || 85);

    if (/apex|threshold|tier|filter|how many games|locks/i.test(low)) {
      const slateInfo = typeof global.getAlignIQSlateSummary === 'function'
        ? global.getAlignIQSlateSummary(testApex)
        : null;
      const btTiers = state.backtestReport?.summary?.calibration_tiers || [];
      const elite = btTiers.find((t) => t.tier === 'ELITE') || {};
      const liveCountStr = slateInfo
        ? `On today's live slate (${slateInfo.total} games), ${slateInfo.apexCount} game(s) qualify at >=${testApex}% CONF and ${slateInfo.highCount} at >=70% CONF.`
        : `Setting Apex threshold to ${testApex}% filters the main feed to top-conviction locks.`;
      return `${liveCountStr} In the 500+ game backtest, ELITE (75%+) picks hit ${elite.win_rate_pct ?? 85}% (${elite.wins ?? 0}-${elite.losses ?? 0}, ${fmtSigned(elite.roi_pct ?? 0, '%')} ROI). Lowering Apex toward 80–82% increases daily volume while keeping elite selectivity.`;
    }

    if (/injur|out|doubt|l5|form|streak|nhl|nba|ros/i.test(low)) {
      const btLeagues = state.backtestReport?.summary?.by_league || [];
      const lgRow = btLeagues.find((r) => r.league === draft.league) || btLeagues[0] || {};
      return `Current draft sets L5 momentum blend to ${Math.round(Number(draft.tunables.l5_weight) * 100)}%, OUT injury deduction to -${draft.tunables.injury_out_penalty} pts/player, and max injury cap to -${draft.tunables.injury_cap} pts. For ${lgRow.league || draft.league}, historical accuracy is ${lgRow.win_rate_pct ?? 'N/A'}% (Brier ${lgRow.brier_score ?? 'N/A'}). Raising OUT penalty to 3.0–3.5 pts penalizes teams missing top scorers or starting goalies without letting multi-injury bench lists exceed the ${draft.tunables.injury_cap}-pt cap.`;
    }

    if (/kv|cache|credit|quota|burn|finops|cost/i.test(low)) {
      const fin = getMergedFinOps();
      return `You currently have ${Number(fin.remaining).toLocaleString()} of ${Number(fin.quota).toLocaleString()} Odds API credits remaining (${fin.daysRemaining} days left in cycle, cache hit ratio ${fin.hitRatioPct}%). Keeping Owner auto-bypass OFF routes date navigation through the shared 15-minute Cloudflare KV cache (0 credits per repeat view) while preserving the manual Refresh button.`;
    }

    // Default / Weight Simulation Answer (Dr. Priya Nair live backtest check)
    const sim = simulateWeightsOnArchive(draft.league, testW);
    if (sim && sim.baseline.n > 0) {
      const bDiff = (Number(sim.baseline.brier) - Number(sim.modified.brier)).toFixed(4);
      const rDiff = (Number(sim.modified.roi) - Number(sim.baseline.roi)).toFixed(2);
      return `Simulated ${sim.league} (${sim.baseline.n} graded games): shifting from ${sim.curW.gem}/${sim.curW.h2h}/${sim.curW.ros} to ${sim.candW.gem}/${sim.candW.h2h}/${sim.candW.ros} yields ${sim.modified.wr}% WR (${sim.modified.wins}-${sim.modified.losses}, vs ${sim.baseline.wr}% baseline), Brier ${sim.modified.brier} (${Number(bDiff) >= 0 ? '+' : ''}${bDiff} improvement), and ${sim.modified.roi}% Flat ROI (${Number(rDiff) >= 0 ? '+' : ''}${rDiff}% delta). All changes remain strictly scoped to "${proposal.title}".`;
    }

    return `This modification stays scoped to "${proposal.title}" (${draft.league}). Adjust the aligned sliders below and click "Apply Modified Suggestion" to update the live app immediately and archive your decision + Q&A notes.`;
  }

  function renderCeoGateView(container) {
    const queue = getMergedCeoQueue();
    let localActive = false;
    try {
      const raw = JSON.parse(localStorage.getItem('aligniq_ceo_overrides') || '{}');
      localActive = Boolean(raw && Object.keys(raw.decisions || {}).length);
    } catch {}

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <!-- SUB-VIEW SWITCHER: PENDING PROPOSALS VS RESEARCH ARCHIVE -->
        <div class="ceo-gate-toolbar">
          <div style="display:flex;gap:6px;">
            <button type="button" class="mini-btn ceo-subview-btn ${state.ceoSubView === 'pending' ? 'saved' : ''}" data-cview="pending" style="height:28px;">
              Pending (${queue.pending_count})
            </button>
            <button type="button" class="mini-btn ceo-subview-btn ${state.ceoSubView === 'archive' ? 'saved' : ''}" data-cview="archive" style="height:28px;">
              Research Archive (${queue.archived_count})
            </button>
          </div>
          <span style="font-size:10.5px;color:var(--text-muted);">Approve · Modify (Q&amp;A) · Decline</span>
        </div>

        ${
          localActive
            ? `<div class="ceo-live-banner">
                <span>⚡ Live CEO Gate overrides are active on this device's slate &amp; model.</span>
                <button type="button" class="mini-btn" id="ceo-reset-local-btn" style="height:25px;font-size:10px;">Reset Local Overrides</button>
              </div>`
            : ''
        }

        <div id="ceo-gate-list"></div>
      </div>
    `;

    container.querySelectorAll('.ceo-subview-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ceoSubView = btn.dataset.cview || 'pending';
        renderCeoGateView(container);
      });
    });

    const resetBtn = container.querySelector('#ceo-reset-local-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (typeof global.resetCeoRuntimeOverrides === 'function') {
          global.resetCeoRuntimeOverrides();
        } else {
          localStorage.removeItem('aligniq_ceo_overrides');
        }
        renderCeoGateView(container);
      });
    }

    const listEl = container.querySelector('#ceo-gate-list');
    if (state.ceoSubView === 'archive') {
      renderCeoResearchArchive(listEl, queue.archived);
    } else {
      renderCeoPendingList(listEl, queue.pending, container);
    }
  }

  function formatPatchSummary(patch) {
    if (!patch || typeof patch !== 'object') return '';
    const parts = [];
    if (patch.weights) {
      const lg = patch.league || 'GLOBAL';
      parts.push(`${lg} Weights: ${patch.weights.gem}% Sig / ${patch.weights.h2h}% Odds / ${patch.weights.ros}% Form`);
    }
    if (patch.runtime_tunables) {
      const t = patch.runtime_tunables;
      if (t.l5_weight !== undefined) parts.push(`L5 Weight ${Math.round(Number(t.l5_weight) * 100)}%`);
      if (t.injury_out_penalty !== undefined) parts.push(`OUT Penalty -${t.injury_out_penalty}`);
      if (t.injury_cap !== undefined) parts.push(`Injury Cap -${t.injury_cap}`);
      if (t.apex_threshold !== undefined) parts.push(`Apex >=${t.apex_threshold}%`);
    }
    if (patch.ui_overrides) {
      const u = patch.ui_overrides;
      if (u.default_filter) parts.push(`Default Filter: ${u.default_filter.toUpperCase()}`);
      if (u.owner_auto_bypass_cache === false) parts.push('15m KV Cache Enforced');
    }
    return parts.join(' · ');
  }

  function renderCeoPendingList(listEl, pendingProposals, rootContainer) {
    if (!pendingProposals.length) {
      listEl.innerHTML = `<div class="dossier-card" style="color:var(--text-muted);">All current Council proposals have been reviewed! Switch to <strong>Research Archive</strong> above to inspect your Approved, Modified, and Declined decisions.</div>`;
      return;
    }

    listEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${pendingProposals
          .map((p) => {
            const pid = p.proposal_id;
            const isModifying = state.activeModifyId === pid;
            const patchTxt = formatPatchSummary(p.parameter_patch || (p.proposed_weights ? { league: p.league, weights: p.proposed_weights } : null));
            const draft = isModifying ? ensureModifyDraft(p) : null;

            return `
              <div class="dossier-card" data-pid="${esc(pid)}">
                <div class="dossier-card-title">
                  <span>${esc(p.title)}</span>
                  <span class="mini-pill">${esc(p.lane || p.category || 'Council')}</span>
                </div>
                <div style="font-size:11px;color:var(--blue);font-weight:700;">${esc(p.owner_agent || p.owner || '')} · Scope: ${esc(p.league || 'GLOBAL')}</div>
                <div style="font-size:11.5px;color:var(--text-muted);line-height:1.45;">${esc(p.detail || p.rationale || '')}</div>
                ${patchTxt ? `<div style="font-size:11px;color:var(--accent);font-weight:700;">Proposed Update: ${esc(patchTxt)}</div>` : ''}

                <!-- 3-BUTTON CEO ACTION BAR: APPROVE | MODIFY | DECLINE -->
                <div class="ceo-action-row">
                  <button type="button" class="ceo-btn-approve ceo-act-approve" data-pid="${esc(pid)}">✓ Approve</button>
                  <button type="button" class="ceo-btn-modify ceo-act-modify" data-pid="${esc(pid)}">${isModifying ? '▲ Close Studio' : '✎ Modify'}</button>
                  <button type="button" class="ceo-btn-decline ceo-act-decline" data-pid="${esc(pid)}">✕ Decline</button>
                </div>

                ${isModifying && draft ? renderModifyStudioHtml(p, draft) : ''}
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    // Bind Approve
    listEl.querySelectorAll('.ceo-act-approve').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pid = btn.dataset.pid;
        const prop = pendingProposals.find((x) => x.proposal_id === pid);
        if (!prop) return;
        btn.disabled = true;
        btn.textContent = 'Applying...';
        const patch = prop.parameter_patch || (prop.proposed_weights ? { league: prop.league || 'GLOBAL', weights: prop.proposed_weights } : {});
        await commitCeoDecision(prop, 'APPROVED', patch, 'Approved as proposed by CEO.', [], rootContainer);
      });
    });

    // Bind Modify toggle
    listEl.querySelectorAll('.ceo-act-modify').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.pid;
        state.activeModifyId = state.activeModifyId === pid ? null : pid;
        renderCeoGateView(rootContainer);
      });
    });

    // Bind Decline
    listEl.querySelectorAll('.ceo-act-decline').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pid = btn.dataset.pid;
        const prop = pendingProposals.find((x) => x.proposal_id === pid);
        if (!prop) return;
        const draft = state.modifyDrafts[pid];
        const note = draft?.note || 'Declined by CEO — archived for research tracking.';
        btn.disabled = true;
        btn.textContent = 'Archiving...';
        await commitCeoDecision(prop, 'DECLINED', null, note, draft?.qaThread || [], rootContainer);
      });
    });

    // Bind Active Modify Studio controls
    if (state.activeModifyId) {
      const activeProp = pendingProposals.find((x) => x.proposal_id === state.activeModifyId);
      if (activeProp) {
        bindModifyStudioEvents(listEl, activeProp, rootContainer);
      }
    }
  }

  function renderModifyStudioHtml(proposal, draft) {
    const pid = proposal.proposal_id;
    const quickChips = draft.hasWeights
      ? [
          `Simulate ${draft.league} at ${draft.weights.gem}/${draft.weights.h2h}/${draft.weights.ros}`,
          `What if we shift +4% toward Form/Rest in ${draft.league}?`,
          `How does injury & L5 sensitivity impact ${draft.league}?`
        ]
      : draft.hasTunables
        ? [
            `How many games today qualify at Apex ${draft.tunables.apex_threshold}%?`,
            `What if we raise OUT injury penalty to 3.5 pts?`,
            `How does L5 weight at ${Math.round(draft.tunables.l5_weight * 100)}% affect recent accuracy?`
          ]
        : [
            `How many games today qualify at Apex 82% vs 85%?`,
            `How does KV cache discipline affect our 20K quota?`
          ];

    return `
      <div class="ceo-modify-studio">
        <div class="dossier-card-title" style="color:var(--purple);">
          <span>✎ CEO Modification &amp; Q&amp;A Studio (Aligned to ${esc(draft.league)})</span>
          <span class="status-tag mod">Live Simulator</span>
        </div>

        <!-- REAL-TIME Q&A THREAD -->
        <div class="ceo-qa-thread" id="ceo-qa-thread-${esc(pid)}">
          ${draft.qaThread
            .map(
              (m) => `<div class="ceo-qa-msg ${m.role === 'ceo' ? 'ceo' : 'advisor'}">
                <strong>${m.role === 'ceo' ? 'You (CEO):' : 'Council Quant Advisor:'}</strong> ${esc(m.text)}
              </div>`
            )
            .join('')}
        </div>

        <div class="ceo-qa-chips">
          ${quickChips
            .map(
              (q) => `<button type="button" class="ceo-qa-chip" data-q="${esc(q)}">${esc(q)}</button>`
            )
            .join('')}
        </div>

        <div class="ceo-qa-input-row">
          <input
            type="text"
            id="ceo-qa-in-${esc(pid)}"
            class="form-input"
            style="height:34px;font-size:11.5px;"
            placeholder="Ask a question before modifying (e.g. Test 8/52/40 or Apex 82%)..."
          />
          <button type="button" class="icon-btn accent" id="ceo-qa-ask-${esc(pid)}" style="height:34px;">Ask</button>
        </div>

        <!-- ALIGNED PARAMETER CONTROLS -->
        <div class="ceo-param-grid">
          ${
            draft.hasWeights
              ? `
                <div style="font-size:10.5px;font-weight:800;color:var(--text-muted);text-transform:uppercase;">
                  Aligned Pillar Weights for ${esc(draft.league)} (Auto-Balanced to 100%)
                </div>
                <div class="ceo-slider-row">
                  <div class="ceo-slider-top"><span>Market Odds (H2H)</span><strong id="lbl-h2h-${esc(pid)}">${draft.weights.h2h}%</strong></div>
                  <input type="range" id="sl-h2h-${esc(pid)}" min="45" max="75" step="1" value="${draft.weights.h2h}" />
                </div>
                <div class="ceo-slider-row">
                  <div class="ceo-slider-top"><span>Form, Rest &amp; Injuries (ROS)</span><strong id="lbl-ros-${esc(pid)}">${draft.weights.ros}%</strong></div>
                  <input type="range" id="sl-ros-${esc(pid)}" min="15" max="45" step="1" value="${draft.weights.ros}" />
                </div>
                <div class="ceo-slider-row">
                  <div class="ceo-slider-top"><span>Pattern Signals (4-Cipher)</span><strong id="lbl-gem-${esc(pid)}">${draft.weights.gem}%</strong></div>
                  <input type="range" id="sl-gem-${esc(pid)}" min="4" max="20" step="1" value="${draft.weights.gem}" />
                </div>
              `
              : ''
          }

          ${
            draft.hasTunables
              ? `
                <div style="font-size:10.5px;font-weight:800;color:var(--text-muted);text-transform:uppercase;">
                  Aligned Runtime Calibration Tunables
                </div>
                <div class="ceo-slider-row">
                  <div class="ceo-slider-top"><span>L5 Recent Form Weight</span><strong id="lbl-l5-${esc(pid)}">${Math.round(draft.tunables.l5_weight * 100)}%</strong></div>
                  <input type="range" id="sl-l5-${esc(pid)}" min="0" max="40" step="5" value="${Math.round(draft.tunables.l5_weight * 100)}" />
                </div>
                <div class="ceo-slider-row">
                  <div class="ceo-slider-top"><span>OUT Injury Deduction / Player</span><strong id="lbl-inj-${esc(pid)}">-${draft.tunables.injury_out_penalty} pts</strong></div>
                  <input type="range" id="sl-inj-${esc(pid)}" min="0" max="5" step="0.5" value="${draft.tunables.injury_out_penalty}" />
                </div>
                <div class="ceo-slider-row">
                  <div class="ceo-slider-top"><span>Max Injury Deduction Cap</span><strong id="lbl-cap-${esc(pid)}">-${draft.tunables.injury_cap} pts</strong></div>
                  <input type="range" id="sl-cap-${esc(pid)}" min="2" max="16" step="1" value="${draft.tunables.injury_cap}" />
                </div>
                <div class="ceo-slider-row">
                  <div class="ceo-slider-top"><span>Apex Conviction Threshold</span><strong id="lbl-apex-${esc(pid)}">${draft.tunables.apex_threshold}%</strong></div>
                  <input type="range" id="sl-apex-${esc(pid)}" min="75" max="95" step="1" value="${draft.tunables.apex_threshold}" />
                </div>
              `
              : ''
          }

          ${
            draft.hasUi && !draft.hasTunables && !draft.hasWeights
              ? `
                <div style="font-size:10.5px;font-weight:800;color:var(--text-muted);text-transform:uppercase;">
                  Aligned UI &amp; Gateway Parameters
                </div>
                <div class="form-grid">
                  <div class="form-group" style="margin:0;">
                    <label>Default Feed Filter</label>
                    <select id="sel-uiflt-${esc(pid)}" class="form-input" style="height:34px;font-size:11.5px;">
                      <option value="all" ${draft.ui.default_filter === 'all' ? 'selected' : ''}>All Matchups</option>
                      <option value="apex" ${draft.ui.default_filter === 'apex' ? 'selected' : ''}>Apex 85%+</option>
                      <option value="high" ${draft.ui.default_filter === 'high' ? 'selected' : ''}>Top Locks 70%+</option>
                      <option value="upcoming" ${draft.ui.default_filter === 'upcoming' ? 'selected' : ''}>Upcoming</option>
                    </select>
                  </div>
                  <div class="form-group" style="margin:0;">
                    <label>15m KV Cache Mode</label>
                    <select id="sel-uikv-${esc(pid)}" class="form-input" style="height:34px;font-size:11.5px;">
                      <option value="0" ${!draft.ui.owner_auto_bypass_cache ? 'selected' : ''}>Shared KV Cache (Save Credits)</option>
                      <option value="1" ${draft.ui.owner_auto_bypass_cache ? 'selected' : ''}>Force Live on Load</option>
                    </select>
                  </div>
                </div>
              `
              : ''
          }

          <div class="form-group" style="margin:2px 0 0;">
            <label>CEO Modification Note (Archived for Research)</label>
            <input
              type="text"
              id="ceo-mod-note-${esc(pid)}"
              class="form-input"
              style="height:34px;font-size:11.5px;"
              placeholder="Optional note explaining why you tuned these parameters..."
              value="${esc(draft.note)}"
            />
          </div>
        </div>

        <div class="ceo-apply-bar">
          <button type="button" class="primary-btn" id="ceo-apply-mod-${esc(pid)}" style="height:36px;font-size:12px;">
            ✓ Apply Modified Suggestion Live &amp; Archive
          </button>
          <button type="button" class="secondary-btn" id="ceo-cancel-mod-${esc(pid)}" style="height:36px;width:auto;padding:0 12px;font-size:11.5px;">
            Cancel
          </button>
        </div>
      </div>
    `;
  }

  function rebalanceWeights100(weights, changedKey, newVal) {
    const bounds = {
      gem: [4, 20],
      h2h: [45, 75],
      ros: [15, 45]
    };
    const w = { ...weights };
    const [minV, maxV] = bounds[changedKey];
    w[changedKey] = Math.max(minV, Math.min(maxV, Math.round(newVal)));

    const others = ['h2h', 'ros', 'gem'].filter((k) => k !== changedKey);
    let rem = 100 - w[changedKey];
    const [k1, k2] = others;
    const [min1, max1] = bounds[k1];
    const [min2, max2] = bounds[k2];

    let v1 = Math.max(min1, Math.min(max1, w[k1]));
    let v2 = rem - v1;
    if (v2 < min2) {
      v2 = min2;
      v1 = Math.max(min1, Math.min(max1, rem - v2));
    } else if (v2 > max2) {
      v2 = max2;
      v1 = Math.max(min1, Math.min(max1, rem - v2));
    }
    w[k1] = v1;
    w[k2] = 100 - w[changedKey] - v1;
    return w;
  }

  function bindModifyStudioEvents(listEl, proposal, rootContainer) {
    const pid = proposal.proposal_id;
    const draft = ensureModifyDraft(proposal);

    const askQuestion = (qText) => {
      const cleanQ = String(qText || '').trim();
      if (!cleanQ) return;
      draft.qaThread.push({ role: 'ceo', text: cleanQ, at: new Date().toISOString() });
      const answer = buildAdvisorAnswer(proposal, draft, cleanQ);
      draft.qaThread.push({ role: 'advisor', text: answer, at: new Date().toISOString() });
      renderCeoGateView(rootContainer);
    };

    listEl.querySelectorAll('.ceo-qa-chip').forEach((chip) => {
      chip.addEventListener('click', () => askQuestion(chip.dataset.q));
    });

    const askBtn = listEl.querySelector(`#ceo-qa-ask-${CSS.escape(pid)}`);
    const askIn = listEl.querySelector(`#ceo-qa-in-${CSS.escape(pid)}`);
    if (askBtn && askIn) {
      askBtn.addEventListener('click', () => askQuestion(askIn.value));
      askIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          askQuestion(askIn.value);
        }
      });
    }

    // Weight sliders with auto-100% balancing
    ['h2h', 'ros', 'gem'].forEach((k) => {
      const sl = listEl.querySelector(`#sl-${k}-${CSS.escape(pid)}`);
      if (!sl) return;
      sl.addEventListener('input', () => {
        draft.weights = rebalanceWeights100(draft.weights, k, Number(sl.value));
        ['h2h', 'ros', 'gem'].forEach((pk) => {
          const sEl = listEl.querySelector(`#sl-${pk}-${CSS.escape(pid)}`);
          const lEl = listEl.querySelector(`#lbl-${pk}-${CSS.escape(pid)}`);
          if (sEl) sEl.value = draft.weights[pk];
          if (lEl) lEl.textContent = `${draft.weights[pk]}%`;
        });
      });
    });

    // Tunable sliders
    const slL5 = listEl.querySelector(`#sl-l5-${CSS.escape(pid)}`);
    if (slL5) {
      slL5.addEventListener('input', () => {
        draft.tunables.l5_weight = Number(slL5.value) / 100;
        const lbl = listEl.querySelector(`#lbl-l5-${CSS.escape(pid)}`);
        if (lbl) lbl.textContent = `${slL5.value}%`;
      });
    }

    const slInj = listEl.querySelector(`#sl-inj-${CSS.escape(pid)}`);
    if (slInj) {
      slInj.addEventListener('input', () => {
        draft.tunables.injury_out_penalty = Number(slInj.value);
        const lbl = listEl.querySelector(`#lbl-inj-${CSS.escape(pid)}`);
        if (lbl) lbl.textContent = `-${slInj.value} pts`;
      });
    }

    const slCap = listEl.querySelector(`#sl-cap-${CSS.escape(pid)}`);
    if (slCap) {
      slCap.addEventListener('input', () => {
        draft.tunables.injury_cap = Number(slCap.value);
        const lbl = listEl.querySelector(`#lbl-cap-${CSS.escape(pid)}`);
        if (lbl) lbl.textContent = `-${slCap.value} pts`;
      });
    }

    const slApex = listEl.querySelector(`#sl-apex-${CSS.escape(pid)}`);
    if (slApex) {
      slApex.addEventListener('input', () => {
        draft.tunables.apex_threshold = Number(slApex.value);
        const lbl = listEl.querySelector(`#lbl-apex-${CSS.escape(pid)}`);
        if (lbl) lbl.textContent = `${slApex.value}%`;
      });
    }

    const selUiFlt = listEl.querySelector(`#sel-uiflt-${CSS.escape(pid)}`);
    if (selUiFlt) {
      selUiFlt.addEventListener('change', () => {
        draft.ui.default_filter = selUiFlt.value;
      });
    }

    const selUiKv = listEl.querySelector(`#sel-uikv-${CSS.escape(pid)}`);
    if (selUiKv) {
      selUiKv.addEventListener('change', () => {
        draft.ui.owner_auto_bypass_cache = selUiKv.value === '1';
      });
    }

    const noteIn = listEl.querySelector(`#ceo-mod-note-${CSS.escape(pid)}`);
    if (noteIn) {
      noteIn.addEventListener('input', () => {
        draft.note = noteIn.value;
      });
    }

    const cancelBtn = listEl.querySelector(`#ceo-cancel-mod-${CSS.escape(pid)}`);
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        state.activeModifyId = null;
        renderCeoGateView(rootContainer);
      });
    }

    const applyBtn = listEl.querySelector(`#ceo-apply-mod-${CSS.escape(pid)}`);
    if (applyBtn) {
      applyBtn.addEventListener('click', async () => {
        applyBtn.disabled = true;
        applyBtn.textContent = 'Applying Live...';
        const finalPatch = {};
        if (draft.hasWeights) {
          finalPatch.league = draft.league;
          finalPatch.weights = { ...draft.weights };
        }
        if (draft.hasTunables) {
          finalPatch.runtime_tunables = { ...draft.tunables };
        }
        if (draft.hasUi) {
          finalPatch.ui_overrides = { ...draft.ui };
        }
        const finalNote = draft.note.trim() || `Modified by CEO (${formatPatchSummary(finalPatch)}).`;
        await commitCeoDecision(proposal, 'MODIFIED', finalPatch, finalNote, draft.qaThread, rootContainer);
      });
    }
  }

  async function commitCeoDecision(proposal, decision, parameterPatch, note, qaTranscript, rootContainer) {
    const pid = proposal.proposal_id;
    const nowIso = new Date().toISOString();

    // 1. Apply immediately in real time on client (localStorage + app.js live re-score)
    if ((decision === 'APPROVED' || decision === 'MODIFIED') && parameterPatch) {
      if (typeof global.applyCeoRuntimePatch === 'function') {
        global.applyCeoRuntimePatch(parameterPatch, {
          proposal_id: pid,
          title: proposal.title,
          decision,
          note,
          decided_at: nowIso
        });
      }
    }

    // Record locally immediately so UI moves item to Research Archive without delay
    try {
      const store = JSON.parse(localStorage.getItem('aligniq_ceo_overrides') || '{}') || {};
      store.decisions = store.decisions || {};
      store.decisions[pid] = {
        proposal_id: pid,
        title: proposal.title,
        decision,
        note,
        category: proposal.category || null,
        lane: proposal.lane || null,
        owner_agent: proposal.owner_agent || proposal.owner || null,
        league: parameterPatch?.league || proposal.league || 'GLOBAL',
        proposed_weights: parameterPatch?.weights || proposal.proposed_weights || null,
        parameter_patch: parameterPatch || null,
        original_proposal: {
          title: proposal.title,
          rationale: proposal.detail || proposal.rationale || '',
          parameter_patch: proposal.parameter_patch || null
        },
        qa_transcript: qaTranscript || [],
        decided_by: 'CEO',
        decided_at: nowIso
      };
      localStorage.setItem('aligniq_ceo_overrides', JSON.stringify(store));
    } catch {}

    // 2. Persist durably to GitHub owner_approvals.json via Cloudflare Worker
    if (window.AlignIQGateway?.submitApproval) {
      await window.AlignIQGateway.submitApproval({
        proposal_id: pid,
        title: proposal.title,
        decision,
        note,
        category: proposal.category || null,
        lane: proposal.lane || null,
        owner_agent: proposal.owner_agent || proposal.owner || null,
        league: parameterPatch?.league || proposal.league || 'GLOBAL',
        proposed_weights: parameterPatch?.weights || proposal.proposed_weights || null,
        parameter_patch: parameterPatch || null,
        original_proposal: {
          title: proposal.title,
          rationale: proposal.detail || proposal.rationale || '',
          parameter_patch: proposal.parameter_patch || null
        },
        qa_transcript: qaTranscript || []
      }).catch(() => null);
    }

    state.activeModifyId = null;
    renderCeoGateView(rootContainer);
  }

  function renderCeoResearchArchive(listEl, archivedList) {
    const filtered = state.archiveFilter === 'ALL'
      ? archivedList
      : archivedList.filter((a) => String(a.ceo_decision || '').toUpperCase() === state.archiveFilter);

    listEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:9px;">
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${['ALL', 'APPROVED', 'MODIFIED', 'DECLINED']
            .map(
              (f) => `<button type="button" class="mini-btn ceo-arch-flt ${state.archiveFilter === f ? 'saved' : ''}" data-flt="${f}" style="height:26px;font-size:10.5px;">${f}</button>`
            )
            .join('')}
        </div>

        ${
          filtered.length
            ? filtered
                .map((item) => {
                  const dec = String(item.ceo_decision || '').toUpperCase();
                  const patchSummary = formatPatchSummary(item.applied_patch || (item.proposed_weights ? { league: item.league, weights: item.proposed_weights } : null));
                  const dt = item.decided_at ? new Date(item.decided_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
                  const qaCount = Array.isArray(item.qa_transcript) ? item.qa_transcript.filter((m) => m.role === 'ceo').length : 0;

                  return `
                    <div class="ceo-archive-card">
                      <div class="dossier-card-title">
                        <span>${esc(item.title)}</span>
                        <span class="status-tag ${statusTagClass(dec)}">${esc(dec)}</span>
                      </div>
                      <div style="font-size:10.5px;color:var(--text-muted);">
                        ${esc(item.owner_agent || 'Council')} · ${esc(item.league || 'GLOBAL')}${dt ? ` · Decided ${esc(dt)}` : ''}
                      </div>
                      ${patchSummary ? `<div><span class="ceo-diff-pill">${esc(patchSummary)}</span></div>` : ''}
                      ${item.ceo_note ? `<div style="font-size:11px;color:var(--text-muted);"><strong>CEO Note:</strong> ${esc(item.ceo_note)}</div>` : ''}
                      ${
                        qaCount > 0
                          ? `<details style="font-size:11px;color:var(--blue);margin-top:2px;">
                              <summary style="cursor:pointer;font-weight:700;">View Archived Q&amp;A Research Thread (${qaCount} question${qaCount === 1 ? '' : 's'})</summary>
                              <div style="display:flex;flex-direction:column;gap:5px;margin-top:6px;">
                                ${item.qa_transcript
                                  .map(
                                    (m) => `<div class="ceo-qa-msg ${m.role === 'ceo' ? 'ceo' : 'advisor'}">
                                      <strong>${m.role === 'ceo' ? 'CEO:' : 'Advisor:'}</strong> ${esc(m.text)}
                                    </div>`
                                  )
                                  .join('')}
                              </div>
                            </details>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')
            : `<div class="dossier-card" style="color:var(--text-muted);">No archived ${esc(state.archiveFilter === 'ALL' ? '' : state.archiveFilter + ' ')}decisions recorded yet. Every Approved, Modified, and Declined suggestion is permanently logged here for research.</div>`
        }
      </div>
    `;

    listEl.querySelectorAll('.ceo-arch-flt').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.archiveFilter = btn.dataset.flt || 'ALL';
        renderCeoResearchArchive(listEl, archivedList);
      });
    });
  }

  // --- BOARDROOM-LEVEL GRADED PICKS & GAME AUDIT DOSSIER MODAL (DATE-SCOPED + ALL 60D TOGGLE) ---
  window.openGradedAuditModal = async function (focusEventId = null) {
    const modal = document.getElementById('graded-audit-modal');
    const body = document.getElementById('graded-audit-body');
    if (!modal || !body) return;

    destroyAllCharts();
    modal.classList.add('open');
    body.innerHTML = '<div class="empty-card">Loading boardroom game dossiers, boxscores &amp; model attribution...</div>';

    const selectedDate =
      typeof global.getAlignIQSelectedDate === 'function' ? global.getAlignIQSelectedDate() : null;

    await loadIntelligenceData(true);
    const dossiers = Array.isArray(state.agentReport?.dossiers) ? state.agentReport.dossiers : [];

    if (focusEventId) {
      state.auditScope = 'ALL';
      state.selectedDossierId = focusEventId;
    } else {
      state.auditDate = selectedDate || state.auditDate;
      state.auditScope = state.auditDate ? 'DAY' : 'ALL';
      const scoped = getScopedDossiers(dossiers);
      const firstGraded = scoped.find((d) => d.status === 'GRADED') || scoped[0];
      state.selectedDossierId = firstGraded ? firstGraded.event_id : null;
    }

    renderBoardroomAuditModal();
  };

  function getScopedDossiers(allDossiers) {
    if (state.auditScope === 'DAY' && state.auditDate) {
      return allDossiers.filter((d) => String(d.date || '').slice(0, 10) === state.auditDate);
    }
    return allDossiers;
  }

  function getFilteredDossiers() {
    const all = Array.isArray(state.agentReport?.dossiers) ? state.agentReport.dossiers : [];
    const scoped = getScopedDossiers(all);
    return scoped.filter((d) => {
      if (state.auditLeague !== 'ALL' && String(d.league || '').toUpperCase() !== state.auditLeague) {
        return false;
      }
      if (state.auditFilter === 'WIN') return d.status === 'GRADED' && d.result === 'WIN';
      if (state.auditFilter === 'LOSS') return d.status === 'GRADED' && d.result === 'LOSS';
      if (state.auditFilter === 'LOCKED') return d.status === 'LOCKED';
      return true;
    });
  }

  function renderBoardroomAuditModal() {
    const body = document.getElementById('graded-audit-body');
    if (!body) return;
    destroyAllCharts();

    const ag = state.agentReport || {};
    const allDossiers = Array.isArray(ag.dossiers) ? ag.dossiers : [];
    const scopedDossiers = getScopedDossiers(allDossiers);
    const filtered = getFilteredDossiers();

    const activeDossier =
      filtered.find((d) => d.event_id === state.selectedDossierId) ||
      (state.auditScope === 'ALL' ? allDossiers.find((d) => d.event_id === state.selectedDossierId) : null) ||
      filtered[0] ||
      null;
    if (activeDossier) state.selectedDossierId = activeDossier.event_id;

    let scopeWins = 0;
    let scopeLosses = 0;
    let scopePushes = 0;
    scopedDossiers.forEach((d) => {
      if (d.status !== 'GRADED') return;
      if (d.result === 'WIN') scopeWins += 1;
      else if (d.result === 'LOSS') scopeLosses += 1;
      else if (d.result === 'PUSH') scopePushes += 1;
    });
    const scopeDecided = scopeWins + scopeLosses;
    const scopeWr = scopeDecided > 0 ? `${((scopeWins / scopeDecided) * 100).toFixed(1)}%` : '—';
    const scopeRecStr = scopePushes ? `${scopeWins}–${scopeLosses}–${scopePushes}` : `${scopeWins}–${scopeLosses}`;

    const leagues = ['ALL', ...new Set(scopedDossiers.map((d) => String(d.league || '').toUpperCase()).filter(Boolean))];
    if (!leagues.includes(state.auditLeague)) state.auditLeague = 'ALL';

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;font-size:12px;">
        <!-- DAY VS ALL-60D SCOPE BAR -->
        <div class="dossier-scope-bar">
          <div>
            <strong>${state.auditScope === 'DAY' && state.auditDate ? `Date: ${esc(state.auditDate)}` : '60-Day Locked Archive'}</strong>
            <span style="color:var(--accent);font-weight:800;margin-left:6px;">${state.auditScope === 'DAY' ? `${scopeRecStr} (${scopeWr})` : `${esc(ag.record || '0-0')} (${esc(ag.win_rate ?? 0)}%)`}</span>
          </div>
          <div style="display:flex;gap:5px;">
            ${
              state.auditDate
                ? `<button type="button" class="mini-btn audit-scope-btn ${state.auditScope === 'DAY' ? 'saved' : ''}" data-scope="DAY" style="height:26px;font-size:10.5px;">${esc(state.auditDate)}</button>`
                : ''
            }
            <button type="button" class="mini-btn audit-scope-btn ${state.auditScope === 'ALL' ? 'saved' : ''}" data-scope="ALL" style="height:26px;font-size:10.5px;">All 60 Days</button>
          </div>
        </div>

        <!-- FILTERS -->
        <div class="dossier-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="color:var(--text-muted);font-size:11px;">${filtered.length} dossier(s) matching filter</span>
            <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
              ${['ALL', 'WIN', 'LOSS', 'LOCKED']
                .map(
                  (f) => `<button type="button" class="mini-btn ${state.auditFilter === f ? 'saved' : ''} audit-flt-btn" data-flt="${f}" style="height:26px;font-size:10.5px;">${f}</button>`
                )
                .join('')}
              <select id="audit-league-sel" class="form-input" style="width:auto;height:26px;padding:0 8px;font-size:10.5px;">
                ${leagues.map((lg) => `<option value="${esc(lg)}" ${state.auditLeague === lg ? 'selected' : ''}>${esc(lg)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>

        <!-- GAME DOSSIER SELECTOR STRIP -->
        <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;">
          ${
            filtered.length
              ? filtered
                  .slice(0, 35)
                  .map((d) => {
                    const isSel = activeDossier && d.event_id === activeDossier.event_id;
                    const badgeTxt =
                      d.status === 'GRADED'
                        ? `${d.result} · ${d.final_score?.display || ''}`
                        : `LOCKED · ${d.verdict_header?.confidence_pct ?? ''}%`;
                    const badgeCol =
                      d.result === 'WIN'
                        ? 'var(--accent)'
                        : d.result === 'LOSS'
                          ? '#fca5a5'
                          : 'var(--blue)';
                    return `
                      <button
                        type="button"
                        class="dossier-pick-btn"
                        data-eid="${esc(d.event_id)}"
                        style="flex-shrink:0;text-align:left;background:${isSel ? 'var(--surface-2)' : 'var(--bg)'};border:1.5px solid ${isSel ? 'var(--accent)' : 'var(--border)'};border-radius:10px;padding:7px 10px;cursor:pointer;color:var(--text);min-width:160px;">
                        <div style="display:flex;justify-content:space-between;gap:6px;font-size:10px;font-weight:800;">
                          <span style="color:var(--text-muted);">${esc(d.league)} · ${esc(d.date)}</span>
                          <span style="color:${badgeCol};">${esc(badgeTxt)}</span>
                        </div>
                        <div style="font-weight:700;font-size:11.5px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:190px;">${esc(d.matchup)}</div>
                      </button>
                    `;
                  })
                  .join('')
              : `<div class="dossier-card" style="width:100%;color:var(--text-muted);">
                  <div>No boardroom dossiers graded for <strong>${esc(state.auditScope === 'DAY' ? state.auditDate : 'this filter')}</strong> yet.</div>
                  ${
                    state.auditScope === 'DAY'
                      ? '<button type="button" class="mini-btn saved audit-scope-btn" data-scope="ALL" style="width:fit-content;">View All 60 Days →</button>'
                      : ''
                  }
                </div>`
          }
        </div>

        <!-- SELECTED BOARDROOM DOSSIER DETAIL -->
        <div id="boardroom-dossier-detail">
          ${activeDossier ? renderDossierDetailHtml(activeDossier) : ''}
        </div>
      </div>
    `;

    body.querySelectorAll('.audit-scope-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.auditScope = btn.dataset.scope || 'ALL';
        state.auditFilter = 'ALL';
        state.auditLeague = 'ALL';
        state.selectedDossierId = null;
        renderBoardroomAuditModal();
      });
    });

    body.querySelectorAll('.audit-flt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.auditFilter = btn.dataset.flt || 'ALL';
        renderBoardroomAuditModal();
      });
    });

    const lgSel = body.querySelector('#audit-league-sel');
    if (lgSel) {
      lgSel.addEventListener('change', () => {
        state.auditLeague = lgSel.value || 'ALL';
        renderBoardroomAuditModal();
      });
    }

    body.querySelectorAll('.dossier-pick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedDossierId = btn.dataset.eid;
        renderBoardroomAuditModal();
      });
    });

    if (activeDossier) {
      renderDossierCharts(activeDossier);
    }
  }

  function renderDossierDetailHtml(d) {
    const vh = d.verdict_header || {};
    const crit = d.executive_critique || {};
    const box = d.boxscore || {};
    const stats = Array.isArray(box.team_stats) ? box.team_stats : [];
    const topPerf = box.top_performers || { away: [], home: [] };
    const sources = Array.isArray(d.verified_sources) ? d.verified_sources : [];
    const awayShort = d.away_team?.short || d.away_team?.name || 'Away';
    const homeShort = d.home_team?.short || d.home_team?.name || 'Home';

    const resultBadge =
      d.status === 'GRADED'
        ? `<span class="status-tag ${statusTagClass(d.result)}">${esc(d.result)} · ${esc(d.final_score?.display || '')}</span>`
        : `<span class="edge-chip">LOCKED PRE-GAME</span>`;

    return `
      <div class="dossier-card" style="gap:11px;">
        <!-- DOSSIER HEADER -->
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;border-bottom:1px solid var(--border);padding-bottom:10px;">
          <div>
            <div style="font-size:10.5px;color:var(--text-muted);font-weight:700;">${esc(d.league)} · ${esc(d.date)}${d.venue ? ' · ' + esc(d.venue) : ''}</div>
            <div style="font-size:15px;font-weight:900;margin-top:2px;">${esc(d.matchup)}</div>
            <div style="font-size:11.5px;margin-top:4px;">
              Locked Pick: <strong style="color:var(--accent);">${esc(vh.picked_team_name)}</strong>
              (${esc(vh.confidence_pct)}% · ${esc(vh.confidence_tier)})
              ${vh.picked_ml_display && vh.picked_ml_display !== 'N/A' ? ` · ML <strong>${esc(vh.picked_ml_display)}</strong>` : ''}
              ${vh.clv_pct !== null && vh.clv_pct !== undefined ? ` · CLV <strong>${esc(fmtSigned(vh.clv_pct, '%'))}</strong>` : ''}
              ${vh.spread ? ` · Line <strong>${esc(vh.spread)}</strong>` : ''}
              ${vh.edge_pct !== null && vh.edge_pct !== undefined ? ` · Edge <strong>${esc(fmtSigned(vh.edge_pct, '%'))}</strong>` : ''}
            </div>
          </div>
          ${resultBadge}
        </div>

        <!-- BOARDROOM CHARTS -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(225px,1fr));gap:10px;">
          <div class="chart-panel">
            <div class="dossier-card-title" style="margin-bottom:4px;">Weighted Pillar Attribution</div>
            <div class="chart-canvas-wrap" style="height:155px;"><canvas id="dossier-pillar-chart"></canvas></div>
          </div>
          <div class="chart-panel">
            <div class="dossier-card-title" style="margin-bottom:4px;">Model Confidence vs Market Pricing (%)</div>
            <div class="chart-canvas-wrap" style="height:155px;"><canvas id="dossier-prob-chart"></canvas></div>
          </div>
        </div>

        <!-- EXECUTIVE CRITIQUE -->
        <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:5px;font-size:11.5px;line-height:1.45;">
          <div><strong style="color:var(--blue);">Pre-Game Thesis:</strong> ${esc(crit.pregame_thesis || '')}</div>
          <div><strong style="color:var(--text-muted);">Market &amp; Context:</strong> ${esc(crit.market_context || '')}</div>
          <div><strong style="color:var(--accent);">Outcome &amp; Drivers:</strong> ${esc(crit.outcome_analysis || '')}</div>
          <div style="font-size:11px;color:var(--text-muted);"><strong>Quant Calibration Note:</strong> ${esc(crit.quant_calibration_impact || '')}</div>
        </div>

        <!-- FULL ESPN BOXSCORE -->
        ${
          stats.length
            ? `<div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px;overflow-x:auto;">
                <div class="dossier-card-title" style="margin-bottom:6px;">ESPN Team Boxscore</div>
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Stat</th>
                      <th style="text-align:right;">${esc(awayShort)}</th>
                      <th style="text-align:right;">${esc(homeShort)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${stats
                      .map(
                        (s) => `<tr>
                          <td style="color:var(--text-muted);">${esc(s.label)}</td>
                          <td style="text-align:right;font-weight:700;">${esc(s.away)}</td>
                          <td style="text-align:right;font-weight:700;">${esc(s.home)}</td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : ''
        }

        <!-- TOP PERFORMERS -->
        ${
          topPerf.away?.length || topPerf.home?.length
            ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;font-size:11px;">
                ${[
                  { side: 'away', label: awayShort, list: topPerf.away || [] },
                  { side: 'home', label: homeShort, list: topPerf.home || [] }
                ]
                  .map(
                    (grp) => `<div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:9px;">
                      <div style="font-weight:800;margin-bottom:4px;color:var(--blue);">${esc(grp.label)} Top Performers</div>
                      ${
                        grp.list.length
                          ? grp.list
                              .map(
                                (p) => `<div style="display:flex;justify-content:space-between;gap:6px;padding:2px 0;">
                                  <span>${esc(p.name)} ${p.position ? `<span style="color:var(--text-dim);">(${esc(p.position)})</span>` : ''}</span>
                                  <strong>${esc(p.line)} ${esc(p.category)}</strong>
                                </div>`
                              )
                              .join('')
                          : '<span style="color:var(--text-dim);">No leader lines available.</span>'
                      }
                    </div>`
                  )
                  .join('')}
              </div>`
            : ''
        }

        <!-- VERIFIED SOURCE LINKS -->
        ${
          sources.length
            ? `<div class="resource-grid">
                ${sources
                  .map((src) => {
                    const href = safeUrl(src.url);
                    if (!href) return '';
                    return `<a class="resource-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(src.label)} ↗</a>`;
                  })
                  .join('')}
              </div>`
            : ''
        }
      </div>
    `;
  }

  function renderDossierCharts(d) {
    if (typeof Chart === 'undefined') return;
    const colors = chartAxisColors();
    const pChart = d.charts?.pillar_attribution;
    const prChart = d.charts?.probability_comparison;

    const pCtx = document.getElementById('dossier-pillar-chart');
    if (pCtx && pChart) {
      state.charts.dossierPillars = new Chart(pCtx, {
        type: 'bar',
        data: {
          labels: pChart.labels || ['Signals', 'Market Odds', 'Form & Rest'],
          datasets: [
            {
              label: pChart.away_label || 'Away',
              data: pChart.away_weighted || [0, 0, 0],
              backgroundColor: '#38bdf8',
              borderRadius: 4
            },
            {
              label: pChart.home_label || 'Home',
              data: pChart.home_weighted || [0, 0, 0],
              backgroundColor: '#00d285',
              borderRadius: 4
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { ticks: { color: colors.tick }, grid: { color: colors.grid } },
            x: { ticks: { color: colors.tick, font: { size: 10 } }, grid: { display: false } }
          },
          plugins: { legend: { labels: { color: colors.tick, boxWidth: 10, font: { size: 10 } } } }
        }
      });
    }

    const prCtx = document.getElementById('dossier-prob-chart');
    if (prCtx && prChart) {
      const bars = ['Model Conf %'];
      const vals = [prChart.model_confidence_pct ?? 50];
      if (prChart.no_vig_market_pct !== null && prChart.no_vig_market_pct !== undefined) {
        bars.push('No-Vig Fair %');
        vals.push(prChart.no_vig_market_pct);
      }
      if (prChart.closing_market_pct !== null && prChart.closing_market_pct !== undefined) {
        bars.push('Closing Fair %');
        vals.push(prChart.closing_market_pct);
      }
      if (prChart.book_implied_pct !== null && prChart.book_implied_pct !== undefined) {
        bars.push('Book Implied %');
        vals.push(prChart.book_implied_pct);
      }

      state.charts.dossierProb = new Chart(prCtx, {
        type: 'bar',
        data: {
          labels: bars,
          datasets: [
            {
              label: prChart.picked_team || 'Pick',
              data: vals,
              backgroundColor: ['#00d285', '#38bdf8', '#a78bfa', '#f59e0b'],
              borderRadius: 4
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { min: 0, max: 100, ticks: { color: colors.tick }, grid: { color: colors.grid } },
            x: { ticks: { color: colors.tick, font: { size: 10 } }, grid: { display: false } }
          },
          plugins: { legend: { display: false } }
        }
      });
    }
  }

  // Keep modal charts clean when any modal closes
  document.addEventListener('click', (e) => {
    if (e.target.closest('.close-btn') || e.target.classList.contains('modal-backdrop')) {
      setTimeout(destroyAllCharts, 60);
    }
  });

  const publicApi = Object.freeze({
    refresh: () => loadIntelligenceData(true),
    openCouncil: window.openOwnerAnalyticsModal,
    openDossiers: window.openGradedAuditModal,
    openAgentInfo: window.openAgentInfoPopover
  });
  window.AlignIQAuditAnalytics = publicApi;
  window.AlignIQAditAnalytics = publicApi;
})(window);