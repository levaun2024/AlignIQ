// audit_analytics.js — AlignIQ 12-Agent Council, FinOps, Backtest, Daily Brief & Boardroom Dossiers (v5.0)
(function (global) {
  'use strict';

  const ROSTER_FALLBACK = [
    {
      id: 'ceo_gate',
      name: 'You',
      badge: 'CEO · GATE',
      layer: 'Human-in-the-Loop',
      tier_order: 1,
      responsibilities: 'Final executive approval gate for algorithm weight shifts, schema upgrades, backtest thresholds, and manual production deployments.',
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
      responsibilities: 'Signs off on QA-cleared daily boardroom reports, computes overall platform health and ROI scorecards, and routes proposals to the CEO gate.',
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
      responsibilities: 'Monitors 60-day calibration (Brier score), pillar attribution, +EV% & ROI performance, 500+ game historical backtests, and walk-forward weight proposals.',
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
      responsibilities: 'Executes scheduled pre-game slate locking, team-name and logo mapping, ESPN boxscore and performer ingestion, signal scoring, and game grading.',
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
    ownerTab: 'council', // 'council' | 'backtest' | 'ceo' | 'daily'
    auditFilter: 'ALL',  // 'ALL' | 'WIN' | 'LOSS' | 'LOCKED'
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
    if (['FAIL', 'BLOCKED', 'CRITICAL', 'LOSS', 'ERROR'].includes(u)) return 'out';
    if (['WARN', 'ACTION_REQUIRED', 'DEGRADED', 'WATCH', 'PENDING', 'DEFERRED'].includes(u)) return 'q';
    return 'ok';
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
    const [ag, an, bt, cs, di] = await Promise.all([
      fetchJsonQuiet('./agent_report.json'),
      fetchJsonQuiet('./analysis_report.json'),
      fetchJsonQuiet('./backtest_report.json'),
      fetchJsonQuiet('./council_state.json'),
      fetchJsonQuiet('./daily_reports/index.json')
    ]);
    if (ag) state.agentReport = ag;
    if (an) state.analysisReport = an;
    if (bt) state.backtestReport = bt;
    if (cs) state.councilState = cs;
    if (di) state.dailyIndex = di;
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

  // --- OWNER COMMAND CENTER MODAL (#owner-analytics-modal) ---
  window.openOwnerAnalyticsModal = async function (preferredTab) {
    if (!window.ALIGNIQ_IS_OWNER) return;
    if (preferredTab) state.ownerTab = preferredTab;

    const modal = document.getElementById('owner-analytics-modal');
    const body = document.getElementById('owner-analytics-body');
    if (!modal || !body) return;

    destroyAllCharts();
    modal.classList.add('open');
    body.innerHTML = '<div class="empty-card">Loading 12-Agent Council, FinOps, Daily Brief &amp; 500+ backtest intelligence...</div>';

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
    const ceoGate = an.ceo_gate || { pending_count: 0, all_proposals: [] };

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
          <button type="button" class="tab-btn ${state.ownerTab === 'ceo' ? 'active' : ''}" data-otab="ceo">CEO Gate (${ceoGate.pending_count || 0})</button>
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

  // --- UPGRADED BOARDROOM EXECUTIVE DAILY BRIEF ---
  async function renderDailyBriefView(container) {
    container.innerHTML = '<div class="empty-card">Loading Elena Rostova\'s executive daily brief...</div>';

    const idx = state.dailyIndex || (await fetchJsonQuiet('./daily_reports/index.json'));
    state.dailyIndex = idx;
    const reports = Array.isArray(idx?.reports) ? idx.reports : [];

    if (!reports.length) {
      container.innerHTML = `<div class="dossier-card" style="color:var(--text-muted);">No daily snapshots published yet. Click <strong>Run Council Now</strong> above to generate today's executive brief in <code>daily_reports/</code>.</div>`;
      return;
    }

    const activeEntry =
      reports.find((r) => r.date === state.selectedBriefDate) || reports[0];
    state.selectedBriefDate = activeEntry.date;

    let snap = state.dailyCache[activeEntry.date];
    if (!snap) {
      snap = await fetchJsonQuiet(`./${activeEntry.file}`);
      if (snap) state.dailyCache[activeEntry.date] = snap;
    }
    snap = snap || {};

    const health = snap.platform_health || state.analysisReport?.executive_summary?.platform_health || { score: 100, grade: 'A+', status: 'OPTIMAL', deductions: [] };
    const live = snap.live_60d || {};
    const bt = snap.backtest_500plus || {};
    const liveKellyRoi = live.quarter_kelly_roi_pct ?? state.analysisReport?.departments?.lead_quant?.live_60d?.quarter_kelly?.roi_pct ?? 0;
    const btKellyRoi = bt.quarter_kelly_roi_pct ?? state.backtestReport?.summary?.quarter_kelly?.roi_pct ?? 0;
    const leagueRows = Array.isArray(bt.by_league) && bt.by_league.length
      ? bt.by_league
      : (state.backtestReport?.summary?.by_league || []).slice(0, 6);

    const highlights = Array.isArray(snap.highlights) ? snap.highlights : [];
    const deductions = Array.isArray(health.deductions) ? health.deductions : [];
    const councilStatuses = Array.isArray(snap.council_statuses) ? snap.council_statuses : [];
    const gradedToday = Array.isArray(snap.graded_today) ? snap.graded_today : [];
    const recentFallback = !gradedToday.length
      ? (state.analysisReport?.recent_graded_dossiers || []).slice(0, 8)
      : gradedToday;

    const generatedTime = snap.generated_at
      ? new Date(snap.generated_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      : activeEntry.date;

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;">
        <!-- EXECUTIVE HEADER + HISTORICAL DATE SELECTOR -->
        <div class="dossier-card" style="border-left:3px solid var(--accent);">
          <div class="dossier-card-title" style="flex-wrap:wrap;">
            <div>
              <div style="font-size:13px;font-weight:900;">Elena Rostova · Executive Daily Brief</div>
              <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">
                VP ANALYTICS Sign-Off · ${esc(generatedTime)} · QA Gate: <strong style="color:var(--accent);">${esc(snap.qa_status || 'PASS')}</strong>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <select id="brief-date-sel" class="form-input" style="width:auto;height:28px;padding:0 8px;font-size:11px;">
                ${reports
                  .map(
                    (r) => `<option value="${esc(r.date)}" ${r.date === activeEntry.date ? 'selected' : ''}>${esc(r.date)} (${esc(r.health_grade || 'A')})</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="metric-grid-4">
            <div class="metric-tile">
              <div class="metric-tile-lbl">Platform Health</div>
              <div class="metric-tile-val" style="color:var(--accent);">${esc(health.score ?? 100)}/100</div>
              <div class="metric-tile-sub">Grade ${esc(health.grade || 'A+')} · ${esc(health.status || 'OPTIMAL')}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">Live 60d Locked</div>
              <div class="metric-tile-val">${esc(live.record || '0-0')}</div>
              <div class="metric-tile-sub">${esc(live.win_rate_pct ?? 0)}% WR · 1u ${esc(fmtSigned(live.flat_roi_pct ?? 0, '%'))}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">Backtest (${esc(bt.sample_size || 0)})</div>
              <div class="metric-tile-val" style="color:var(--blue);">${esc(bt.win_rate_pct ?? 0)}%</div>
              <div class="metric-tile-sub">1u ${esc(fmtSigned(bt.flat_roi_pct ?? 0, '%'))} · 1/4K ${esc(fmtSigned(btKellyRoi, '%'))}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">CEO Gate Queue</div>
              <div class="metric-tile-val" style="color:${(snap.pending_ceo_approvals || 0) > 0 ? 'var(--amber)' : 'var(--accent)'};">${esc(snap.pending_ceo_approvals ?? 0)}</div>
              <div class="metric-tile-sub">${(snap.pending_ceo_approvals || 0) > 0 ? 'Proposals Pending' : 'All Clear'}</div>
            </div>
          </div>
        </div>

        <!-- BOARDROOM EXECUTIVE BRIEFING NOTES -->
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Executive Intelligence Summary</span>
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

        <!-- VISUAL BENCHMARK CHARTS -->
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

        <!-- GRADED PICK TAKEAWAYS (WITH ONE-TAP DOSSIER JUMP) -->
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>${gradedToday.length ? `Graded on ${esc(activeEntry.date)} (${gradedToday.length})` : `Latest Certified Dossiers (${recentFallback.length})`}</span>
            <button type="button" class="mini-btn" id="brief-open-all-dossiers" style="height:24px;font-size:10px;">All Dossiers →</button>
          </div>
          ${
            recentFallback.length
              ? `<div style="display:flex;flex-direction:column;gap:6px;">
                  ${recentFallback
                    .slice(0, 8)
                    .map((d) => {
                      const res = String(d.result || d.status || 'LOCKED').toUpperCase();
                      const vh = d.verdict_header || {};
                      return `
                        <div class="injury-row">
                          <div style="min-width:0;">
                            <div style="font-weight:800;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                              <span style="color:var(--blue);">${esc(d.league)}</span> · ${esc(d.matchup)}
                            </div>
                            <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">
                              Pick: <strong>${esc(vh.picked_team_name || '')}</strong> (${esc(vh.confidence_pct ?? '')}%)
                              ${d.final_score?.display ? ` · Final ${esc(d.final_score.display)}` : ''}
                            </div>
                          </div>
                          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                            <span class="status-tag ${statusTagClass(res)}">${esc(res)}</span>
                            <button type="button" class="mini-btn brief-jump-dossier" data-eid="${esc(d.event_id)}" style="height:25px;font-size:10px;">Dossier →</button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
              : '<div style="font-size:11.5px;color:var(--text-muted);">No graded matchups settled on this snapshot date yet.</div>'
          }
        </div>

        <!-- 12-AGENT SIGN-OFF MATRIX -->
        ${
          councilStatuses.length
            ? `<div class="dossier-card">
                <div class="dossier-card-title">Department Sign-Off Matrix (${councilStatuses.length} Roles)</div>
                <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(215px,1fr));gap:6px;">
                  ${councilStatuses
                    .map(
                      (c) => `<div style="background:var(--bg);border:1px solid var(--border);border-radius:9px;padding:7px 9px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
                        <div style="min-width:0;">
                          <div style="font-weight:800;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.name)}</div>
                          <div style="font-size:9.5px;color:var(--text-muted);">${esc(c.badge)}</div>
                        </div>
                        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
                          <span class="status-tag ${statusTagClass(c.status)}">${esc(c.status)}</span>
                          <button type="button" class="brief-agent-info" data-aid="${esc(c.id)}" style="width:19px;height:19px;border-radius:50%;border:1px solid var(--border);background:var(--surface-2);color:var(--text);font-size:10px;font-weight:800;cursor:pointer;">ⓘ</button>
                        </div>
                      </div>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <!-- ARCHIVE INDEX -->
        <div class="dossier-card">
          <div class="dossier-card-title">Executive Snapshot History (${reports.length} Days)</div>
          <div style="display:flex;flex-direction:column;gap:5px;font-size:11px;">
            ${reports
              .slice(0, 10)
              .map(
                (r) => `<button type="button" class="injury-row brief-hist-pick" data-bdate="${esc(r.date)}" style="width:100%;text-align:left;cursor:pointer;border-color:${r.date === activeEntry.date ? 'var(--accent-border)' : 'var(--border)'};">
                  <strong>${esc(r.date)}</strong>
                  <span style="color:var(--text-muted);">Health ${esc(r.health_score ?? 'N/A')} (${esc(r.health_grade || 'A')}) · Live ${esc(r.live_record || '0-0')} · QA ${esc(r.qa_status || 'PASS')}</span>
                </button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    // Bind Daily Brief controls
    const dateSel = container.querySelector('#brief-date-sel');
    if (dateSel) {
      dateSel.addEventListener('change', () => {
        state.selectedBriefDate = dateSel.value;
        renderDailyBriefView(container);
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

  // --- CEO APPROVAL GATE VIEW ---
  function renderCeoGateView(container) {
    const ceoGate = state.analysisReport?.ceo_gate || { all_proposals: [] };
    const proposals = Array.isArray(ceoGate.all_proposals) ? ceoGate.all_proposals : [];

    if (!proposals.length) {
      container.innerHTML = `<div class="dossier-card" style="color:var(--text-muted);">No pending Quant weight proposals or Engineering/UX tickets right now. All council guardrails are clear.</div>`;
      return;
    }

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:9px;">
        ${proposals
          .map((p) => {
            const dec = String(p.ceo_decision || 'PENDING').toUpperCase();
            const pw = p.proposed_weights
              ? `Proposed Weights: <strong>${esc(p.proposed_weights.gem)}% Sig / ${esc(p.proposed_weights.h2h)}% Odds / ${esc(p.proposed_weights.ros)}% Form</strong>`
              : '';
            return `
              <div class="dossier-card">
                <div class="dossier-card-title">
                  <span>${esc(p.title)}</span>
                  <span class="status-tag ${statusTagClass(dec)}">${esc(dec)}</span>
                </div>
                <div style="font-size:11px;color:var(--blue);font-weight:700;">${esc(p.owner_agent || '')} · ${esc(p.execution_type || '')}</div>
                <div style="font-size:11.5px;color:var(--text-muted);line-height:1.45;">${esc(p.rationale || '')}</div>
                ${pw ? `<div style="font-size:11.5px;color:var(--accent);">${pw}</div>` : ''}
                <div style="display:flex;gap:6px;margin-top:2px;flex-wrap:wrap;">
                  <button type="button" class="icon-btn accent ceo-decide-btn" data-pid="${esc(p.proposal_id)}" data-cat="${esc(p.category || '')}" data-lg="${esc(p.league || '')}" data-weights="${esc(p.proposed_weights ? JSON.stringify(p.proposed_weights) : '')}" data-decision="APPROVED" style="height:29px;font-size:11px;">Approve</button>
                  <button type="button" class="icon-btn ceo-decide-btn" data-pid="${esc(p.proposal_id)}" data-decision="DEFERRED" style="height:29px;font-size:11px;">Defer</button>
                  <button type="button" class="icon-btn ceo-decide-btn" data-pid="${esc(p.proposal_id)}" data-decision="REJECTED" style="height:29px;font-size:11px;border-color:#ef4444;color:#fca5a5;">Reject</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    container.querySelectorAll('.ceo-decide-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.AlignIQGateway?.submitApproval) return;
        btn.disabled = true;
        let parsedWeights = null;
        if (btn.dataset.weights) {
          try {
            parsedWeights = JSON.parse(btn.dataset.weights);
          } catch {}
        }
        const res = await window.AlignIQGateway.submitApproval({
          proposal_id: btn.dataset.pid,
          decision: btn.dataset.decision,
          category: btn.dataset.cat || null,
          league: btn.dataset.lg || null,
          proposed_weights: parsedWeights
        });
        if (res.ok) {
          await loadIntelligenceData(true);
          renderOwnerSubtab();
        } else {
          btn.disabled = false;
        }
      });
    });
  }

  // --- BOARDROOM-LEVEL GRADED PICKS & GAME AUDIT DOSSIER MODAL (#graded-audit-modal) ---
  window.openGradedAuditModal = async function (focusEventId = null) {
    const modal = document.getElementById('graded-audit-modal');
    const body = document.getElementById('graded-audit-body');
    if (!modal || !body) return;

    destroyAllCharts();
    modal.classList.add('open');
    body.innerHTML = '<div class="empty-card">Loading boardroom game dossiers, boxscores &amp; model attribution...</div>';

    await loadIntelligenceData(true);
    const dossiers = Array.isArray(state.agentReport?.dossiers) ? state.agentReport.dossiers : [];
    if (focusEventId) {
      state.selectedDossierId = focusEventId;
    } else if (!state.selectedDossierId && dossiers.length) {
      const firstGraded = dossiers.find((d) => d.status === 'GRADED');
      state.selectedDossierId = (firstGraded || dossiers[0]).event_id;
    }

    renderBoardroomAuditModal();
  };

  function getFilteredDossiers() {
    const all = Array.isArray(state.agentReport?.dossiers) ? state.agentReport.dossiers : [];
    return all.filter((d) => {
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
    const filtered = getFilteredDossiers();
    const activeDossier =
      allDossiers.find((d) => d.event_id === state.selectedDossierId) || filtered[0] || allDossiers[0] || null;
    if (activeDossier) state.selectedDossierId = activeDossier.event_id;

    const leagues = ['ALL', ...new Set(allDossiers.map((d) => String(d.league || '').toUpperCase()).filter(Boolean))];

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;font-size:12px;">
        <!-- SUMMARY & FILTERS -->
        <div class="dossier-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <strong>60-Day Locked Record: ${esc(ag.record || '0-0')} (${esc(ag.win_rate ?? 0)}%)</strong>
              <span style="color:var(--text-muted);font-size:11px;margin-left:6px;">· ${allDossiers.length} certified boardroom dossiers</span>
            </div>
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
              : '<span style="color:var(--text-muted);">No dossiers match this filter.</span>'
          }
        </div>

        <!-- SELECTED BOARDROOM DOSSIER DETAIL -->
        <div id="boardroom-dossier-detail">
          ${activeDossier ? renderDossierDetailHtml(activeDossier) : ''}
        </div>
      </div>
    `;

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
              backgroundColor: ['#00d285', '#38bdf8', '#f59e0b'],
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
