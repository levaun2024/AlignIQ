// player_metrics.js — AlignIQ Team, Individual Player & Combat Fighter Scouting Engine (v1.1)
// 100% 0-Odds-API-Credit architecture powered by public ESPN Site/Web v3 & MLB Stats API endpoints.
// Renders PLV-style letter grades, diverging split bars with delta arrows, Chart.js radars,
// MLB strike-zone/movement SVGs, L5 momentum badges, and UFC/PFL/Boxing/BKFC Fighter Scout Cards.
(function (global) {
  'use strict';

  const COMBAT_LEAGUES = new Set(['UFC', 'PFL', 'BOXING', 'BKFC']);

  const cache = {
    teamStats: new Map(),
    roster: new Map(),
    athlete: new Map(),
    mlbSchedule: new Map(),
    mlbFeed: new Map()
  };

  const state = {
    container: null,
    game: null,
    summary: null,
    side: 'away', // 'away' | 'home'
    view: 'team', // 'team' | 'players' | 'player' | 'fighter'
    selectedPlayer: null,
    rosterQuery: '',
    charts: {}
  };

  const PITCH_COLORS = {
    FF: '#fb7185',
    SI: '#f97316',
    FC: '#f43f5e',
    FS: '#38bdf8',
    CH: '#22d3ee',
    SL: '#a78bfa',
    ST: '#c084fc',
    CU: '#34d399',
    KC: '#10b981',
    SV: '#818cf8',
    KN: '#f59e0b'
  };

  // --- SAFE UTILITIES ---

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
    if (v === null || v === undefined || v === '') return fallback;
    const cleaned = String(v).replace(/[,%$+\s]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function chartColors() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    return {
      tick: isLight ? '#475569' : '#94a3b8',
      grid: isLight ? 'rgba(148,163,184,0.28)' : 'rgba(51,65,85,0.45)',
      label: isLight ? '#0f172a' : '#e2e8f0'
    };
  }

  function destroyCharts() {
    Object.keys(state.charts).forEach((k) => {
      try {
        state.charts[k].destroy();
      } catch {}
      delete state.charts[k];
    });
  }

  function scoreToLetter(score) {
    const s = clamp(Number(score) || 50, 0, 100);
    if (s >= 93) return { letter: 'A+', cls: 'grade-a' };
    if (s >= 86) return { letter: 'A', cls: 'grade-a' };
    if (s >= 80) return { letter: 'A-', cls: 'grade-a' };
    if (s >= 74) return { letter: 'B+', cls: 'grade-b' };
    if (s >= 68) return { letter: 'B', cls: 'grade-b' };
    if (s >= 62) return { letter: 'B-', cls: 'grade-b' };
    if (s >= 56) return { letter: 'C+', cls: 'grade-c' };
    if (s >= 50) return { letter: 'C', cls: 'grade-c' };
    if (s >= 44) return { letter: 'C-', cls: 'grade-c' };
    if (s >= 36) return { letter: 'D+', cls: 'grade-d' };
    if (s >= 28) return { letter: 'D', cls: 'grade-d' };
    return { letter: 'F', cls: 'grade-d' };
  }

  function normalizeStatScore(val, minVal, maxVal, invert = false) {
    if (val === null || val === undefined || !Number.isFinite(val)) return 55;
    const ratio = (val - minVal) / Math.max(0.0001, maxVal - minVal);
    const clamped = clamp(ratio, 0, 1);
    return Math.round((invert ? 1 - clamped : clamped) * 100);
  }

  async function safeFetchJson(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  // --- L5 FORM & ROSTER STATUS HELPERS ---

  function extractSummaryL5Badge(summary, game, side) {
    const team = side === 'home' ? game.home : game.away;
    const blocks = Array.isArray(summary?.lastFiveGames) ? summary.lastFiveGames : [];
    const match = blocks.find((b) => {
      const tid = String(b.team?.id || '');
      const tabbr = String(b.team?.abbreviation || '').toUpperCase();
      return (team.id && tid === String(team.id)) || (team.abbr && tabbr === team.abbr);
    });

    if (!match || !Array.isArray(match.events) || !match.events.length) {
      return '';
    }

    const evs = match.events.slice(0, 5);
    let wins = 0;
    let losses = 0;
    const seq = [];

    evs.forEach((ev) => {
      const r = String(ev.gameResult || '').toUpperCase();
      if (r === 'W') {
        wins += 1;
        seq.push('W');
      } else if (r === 'L') {
        losses += 1;
        seq.push('L');
      } else if (r) {
        seq.push(r);
      }
    });

    const total = wins + losses;
    if (!total) return '';
    const pct = wins / total;
    const tagCls = pct >= 0.6 ? 'ok' : pct >= 0.4 ? 'q' : 'out';
    return `<span class="status-tag ${tagCls}" title="Last ${evs.length}: ${esc(seq.join('-'))}">L${evs.length} ${wins}-${losses}</span>`;
  }

  function renderPlayerAvailabilityPill(statusStr) {
    const raw = String(statusStr || 'Active').trim();
    const low = raw.toLowerCase();
    if (/out|ir|suspend|injured reserve|pup/.test(low)) {
      return `<span class="status-tag out">${esc(raw)}</span>`;
    }
    if (/quest|doubt|day-to-day|gtd/.test(low)) {
      return `<span class="status-tag q">${esc(raw)}</span>`;
    }
    return `<span class="status-tag ok">Active</span>`;
  }

  // --- ZERO-CREDIT ESPN & MLB STATS API FETCHERS ---

  async function fetchTeamStatistics(game, teamId) {
    if (!teamId || game.isCombat || COMBAT_LEAGUES.has(game.league)) return null;
    const key = `${game.sport}:${game.espnLeague}:${teamId}`;
    if (cache.teamStats.has(key)) return cache.teamStats.get(key);
    const url = `https://site.api.espn.com/apis/site/v2/sports/${game.sport}/${game.espnLeague}/teams/${teamId}/statistics`;
    const data = await safeFetchJson(url);
    cache.teamStats.set(key, data);
    return data;
  }

  async function fetchTeamRoster(game, teamId) {
    if (!teamId || game.isCombat || COMBAT_LEAGUES.has(game.league)) return [];
    const key = `${game.sport}:${game.espnLeague}:${teamId}`;
    if (cache.roster.has(key)) return cache.roster.get(key);

    const url = `https://site.api.espn.com/apis/site/v2/sports/${game.sport}/${game.espnLeague}/teams/${teamId}/roster`;
    const data = await safeFetchJson(url);
    const players = [];
    const seen = new Set();

    // Build injury lookup from game summary if available
    const injByPlayer = new Map();
    const sumInjGroups = Array.isArray(state.summary?.injuries) ? state.summary.injuries : [];
    sumInjGroups.forEach((grp) => {
      (grp.injuries || []).forEach((inj) => {
        const aid = String(inj.athlete?.id || '');
        const aname = String(inj.athlete?.displayName || '').toLowerCase();
        const st = String(inj.status || inj.type?.description || '').trim();
        if (aid && st) injByPlayer.set(aid, st);
        if (aname && st) injByPlayer.set(aname, st);
      });
    });

    const pushAthlete = (a, groupLabel = '') => {
      if (!a || !a.id) return;
      const id = String(a.id);
      if (seen.has(id)) return;
      seen.add(id);
      const fullName = a.fullName || a.displayName || a.shortName || 'Player';
      const injStatus =
        injByPlayer.get(id) ||
        injByPlayer.get(fullName.toLowerCase()) ||
        (Array.isArray(a.injuries) && a.injuries[0]?.status) ||
        a.status?.name ||
        a.status?.type ||
        'Active';

      players.push({
        id,
        name: fullName,
        shortName: a.shortName || a.displayName || 'Player',
        jersey: a.jersey ? `#${a.jersey}` : '',
        position: a.position?.abbreviation || a.position?.name || groupLabel || '',
        headshot: a.headshot?.href || '',
        height: a.displayHeight || '',
        weight: a.displayWeight || '',
        age: a.age || '',
        experience: a.experience?.years !== undefined ? `${a.experience.years} yr` : '',
        status: String(injStatus || 'Active'),
        group: groupLabel
      });
    };

    const rawAthletes = Array.isArray(data?.athletes) ? data.athletes : [];
    rawAthletes.forEach((entry) => {
      if (Array.isArray(entry?.items)) {
        entry.items.forEach((item) => pushAthlete(item, entry.position || entry.name || ''));
      } else {
        pushAthlete(entry, entry.position?.abbreviation || '');
      }
    });

    // Fallback: pull players from game summary boxscore / leaders if roster endpoint is sparse
    if (!players.length && state.summary) {
      const boxPlayers = Array.isArray(state.summary?.boxscore?.players) ? state.summary.boxscore.players : [];
      boxPlayers.forEach((tb) => {
        if (String(tb.team?.id || '') !== String(teamId)) return;
        (tb.statistics || []).forEach((grp) => {
          (grp.athletes || []).forEach((row) => {
            if (row?.athlete) pushAthlete(row.athlete, grp.name || '');
          });
        });
      });

      const leaders = Array.isArray(state.summary?.leaders) ? state.summary.leaders : [];
      leaders.forEach((tb) => {
        if (String(tb.team?.id || '') !== String(teamId)) return;
        (tb.leaders || []).forEach((cat) => {
          (cat.leaders || []).forEach((l) => {
            if (l?.athlete) pushAthlete(l.athlete, cat.shortDisplayName || '');
          });
        });
      });
    }

    cache.roster.set(key, players);
    return players;
  }

  async function fetchAthleteBundle(game, athleteId) {
    const key = `${game.sport}:${game.espnLeague}:${athleteId}`;
    if (cache.athlete.has(key)) return cache.athlete.get(key);

    const base = `https://site.web.api.espn.com/apis/common/v3/sports/${game.sport}/${game.espnLeague}/athletes/${athleteId}`;
    const [overview, gamelog, splits] = await Promise.all([
      safeFetchJson(`${base}/overview`),
      safeFetchJson(`${base}/gamelog`),
      safeFetchJson(`${base}/splits`)
    ]);

    const bundle = { overview, gamelog, splits };
    cache.athlete.set(key, bundle);
    return bundle;
  }

  async function fetchMlbLivePitchData(game, playerName) {
    if (game.league !== 'MLB' || !playerName) return null;
    const dateKey = game.date;
    let sched = cache.mlbSchedule.get(dateKey);
    if (sched === undefined) {
      sched = await safeFetchJson(
        `https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=${encodeURIComponent(dateKey)}&hydrate=probablePitcher,linescore`
      );
      cache.mlbSchedule.set(dateKey, sched);
    }

    const mlbGames = sched?.dates?.[0]?.games || [];
    const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
    const hKey = norm(game.home.short || game.home.name);
    const aKey = norm(game.away.short || game.away.name);

    const matched = mlbGames.find((mg) => {
      const mh = norm(mg.teams?.home?.team?.name);
      const ma = norm(mg.teams?.away?.team?.name);
      return (mh.includes(hKey) || hKey.includes(mh)) && (ma.includes(aKey) || aKey.includes(ma));
    });
    if (!matched?.gamePk) return null;

    let feed = cache.mlbFeed.get(matched.gamePk);
    if (feed === undefined) {
      feed = await safeFetchJson(`https://statsapi.mlb.com/api/v1.1/game/${matched.gamePk}/feed/live`);
      cache.mlbFeed.set(matched.gamePk, feed);
    }
    if (!feed?.liveData?.plays?.allPlays) return null;

    const targetName = norm(playerName);
    const pitches = [];
    for (const play of feed.liveData.plays.allPlays) {
      const pitcherName = norm(play.matchup?.pitcher?.fullName);
      if (!pitcherName || (!pitcherName.includes(targetName) && !targetName.includes(pitcherName))) continue;
      const batSide = play.matchup?.batSide?.code || 'R';
      for (const ev of play.playEvents || []) {
        if (!ev.isPitch || !ev.pitchData) continue;
        const code = ev.details?.type?.code || 'FF';
        const desc = ev.details?.type?.description || code;
        const pd = ev.pitchData || {};
        const coords = pd.coordinates || {};
        const breaks = pd.breaks || {};
        pitches.push({
          code,
          name: desc,
          batSide,
          velo: toNum(pd.startSpeed, null),
          ext: toNum(pd.extension, null),
          ivb: toNum(breaks.breakVerticalInduced, null),
          hb: toNum(breaks.breakHorizontal, null),
          spin: toNum(breaks.spinRate, null),
          pX: toNum(coords.pX, null),
          pZ: toNum(coords.pZ, null),
          isStrike: Boolean(ev.details?.isStrike),
          isSwingingStrike: /swinging strike|missed bunt/i.test(String(ev.details?.description || '')),
          isCalledStrike: /called strike/i.test(String(ev.details?.description || ''))
        });
      }
    }

    return pitches.length ? pitches : null;
  }

  // --- STAT EXTRACTION HELPERS ---

  function flattenEspnStats(statsDoc) {
    const map = {};
    const rows = [];
    const categories = statsDoc?.results?.stats?.categories || statsDoc?.splits?.categories || [];
    categories.forEach((cat) => {
      (cat.stats || []).forEach((s) => {
        const key = String(s.name || s.abbreviation || '').toLowerCase();
        const item = {
          name: s.name || '',
          label: s.displayName || s.shortDisplayName || s.abbreviation || s.name || '',
          abbr: s.abbreviation || s.shortDisplayName || '',
          val: toNum(s.value, toNum(s.displayValue, null)),
          display: s.displayValue ?? String(s.value ?? '—'),
          rank: s.rankDisplayValue || '',
          category: cat.displayName || cat.name || ''
        };
        if (key && !map[key]) map[key] = item;
        if (s.abbreviation) {
          const ak = String(s.abbreviation).toLowerCase();
          if (!map[ak]) map[ak] = item;
        }
        rows.push(item);
      });
    });
    return { map, rows };
  }

  function extractSummaryTeamStats(summary, side, game) {
    const out = {};
    const teams = Array.isArray(summary?.boxscore?.teams) ? summary.boxscore.teams : [];
    const targetId = side === 'home' ? game.home.id : game.away.id;
    const targetAbbr = side === 'home' ? game.home.abbr : game.away.abbr;

    const match = teams.find(
      (t) => String(t.team?.id || '') === String(targetId) || String(t.team?.abbreviation || '').toUpperCase() === targetAbbr
    );
    if (!match) return out;
    (match.statistics || []).forEach((s) => {
      const k = String(s.name || s.label || '').toLowerCase();
      out[k] = {
        label: s.label || s.name || '',
        display: s.displayValue ?? '—',
        val: toNum(s.displayValue, null)
      };
    });
    return out;
  }

  function pickStat(map, candidates, fallbackVal = null) {
    for (const c of candidates) {
      const hit = map[c.toLowerCase()];
      if (hit && hit.val !== null) return hit;
    }
    return fallbackVal !== null ? { val: fallbackVal, display: String(fallbackVal), rank: '' } : null;
  }

  // --- REUSABLE PLV-STYLE UI RENDERERS ---

  function renderGradeStrip(grades) {
    return `
      <div class="plv-grade-grid">
        ${grades
          .map((g) => {
            const gr = scoreToLetter(g.score);
            return `
              <div class="plv-grade-box">
                <div class="plv-grade-lbl">${esc(g.label)}</div>
                <div class="plv-grade-letter ${gr.cls}">${esc(gr.letter)}</div>
                <div class="plv-grade-sub">${esc(g.sub || `${Math.round(g.score)}/100`)}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderPrimaryStrip(title, items) {
    if (!items.length) return '';
    return `
      <div>
        <div class="plv-section-hdr" style="margin-bottom:7px;">${esc(title)}</div>
        <div class="plv-primary-strip">
          ${items
            .map(
              (it) => `
                <div class="plv-stat-cell">
                  <span>${esc(it.label)}</span>
                  <strong>${esc(it.value)}</strong>
                </div>
              `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  function renderDivergingBars(title, leftHead, rightHead, rows) {
    if (!rows.length) return '';
    return `
      <div>
        <div class="plv-section-hdr" style="margin-bottom:7px;">${esc(title)}</div>
        <div class="plv-split-list">
          <div class="plv-split-head">
            <span>${esc(leftHead)}</span>
            <span>Metric</span>
            <span>${esc(rightHead)}</span>
          </div>
          ${rows
            .map((r) => {
              const lPct = clamp(Number(r.leftPct) || 0, 0, 100);
              const rPct = clamp(Number(r.rightPct) || 0, 0, 100);
              const color = r.color || '#38bdf8';
              const lArrow =
                r.leftDelta > 0
                  ? '<span class="plv-delta-up">↑</span>'
                  : r.leftDelta < 0
                    ? '<span class="plv-delta-down">↓</span>'
                    : '';
              const rArrow =
                r.rightDelta > 0
                  ? '<span class="plv-delta-up">↑</span>'
                  : r.rightDelta < 0
                    ? '<span class="plv-delta-down">↓</span>'
                    : '';
              return `
                <div class="plv-split-row">
                  <div class="plv-split-side left">
                    <span class="plv-split-val">${esc(r.leftText)}${lArrow}</span>
                    <div class="plv-split-track">
                      <div class="plv-split-bar" style="width:${lPct}%;background:${esc(color)};"></div>
                    </div>
                  </div>
                  <div class="plv-split-center">${esc(r.centerLabel)}</div>
                  <div class="plv-split-side right">
                    <div class="plv-split-track">
                      <div class="plv-split-bar" style="width:${rPct}%;background:${esc(color)};opacity:0.86;"></div>
                    </div>
                    <span class="plv-split-val">${esc(r.rightText)}${rArrow}</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderRadarChart(canvasId, labels, datasetA, datasetB) {
    if (typeof Chart === 'undefined') return;
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    const ax = chartColors();
    const datasets = [
      {
        label: datasetA.label,
        data: datasetA.values,
        backgroundColor: 'rgba(0, 210, 133, 0.22)',
        borderColor: '#00d285',
        pointBackgroundColor: '#00d285',
        borderWidth: 2,
        pointRadius: 3
      }
    ];
    if (datasetB) {
      datasets.push({
        label: datasetB.label,
        data: datasetB.values,
        backgroundColor: 'rgba(56, 189, 248, 0.16)',
        borderColor: '#38bdf8',
        pointBackgroundColor: '#38bdf8',
        borderWidth: 1.8,
        pointRadius: 2.5
      });
    }

    state.charts[canvasId] = new Chart(ctx, {
      type: 'radar',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            min: 0,
            max: 100,
            ticks: { display: false, stepSize: 25 },
            grid: { color: ax.grid },
            angleLines: { color: ax.grid },
            pointLabels: { color: ax.label, font: { size: 10, weight: '700' } }
          }
        },
        plugins: {
          legend: {
            display: Boolean(datasetB),
            position: 'bottom',
            labels: { color: ax.tick, boxWidth: 10, font: { size: 10 } }
          }
        }
      }
    });
  }

  function renderMlbMovementSvg(pitches) {
    const cx = 85;
    const cy = 85;
    const scale = 2.6;
    const dots = pitches
      .filter((p) => p.hb !== null && p.ivb !== null)
      .slice(0, 65)
      .map((p) => {
        const x = clamp(cx + p.hb * scale, 12, 158);
        const y = clamp(cy - p.ivb * scale, 12, 158);
        const col = PITCH_COLORS[p.code] || '#38bdf8';
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="${col}" fill-opacity="0.88" stroke="#0b111e" stroke-width="0.9" />`;
      })
      .join('');

    return `
      <div class="plv-zone-box">
        <div style="font-size:10.5px;font-weight:800;color:var(--text);">Movement Profile (in)</div>
        <svg viewBox="0 0 170 170" style="width:155px;height:155px;" aria-label="Pitch Movement Plot">
          <circle cx="${cx}" cy="${cy}" r="62" fill="none" stroke="rgba(148,163,184,0.3)" stroke-width="1" />
          <circle cx="${cx}" cy="${cy}" r="31" fill="none" stroke="rgba(148,163,184,0.25)" stroke-dasharray="3 3" stroke-width="1" />
          <line x1="16" y1="${cy}" x2="154" y2="${cy}" stroke="rgba(148,163,184,0.35)" stroke-width="1" />
          <line x1="${cx}" y1="16" x2="${cx}" y2="154" stroke="rgba(148,163,184,0.35)" stroke-width="1" />
          <text x="${cx}" y="12" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700">Rise 24"</text>
          <text x="${cx}" y="166" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700">Drop</text>
          <text x="6" y="${cy - 4}" fill="#94a3b8" font-size="8">Glove</text>
          <text x="142" y="${cy - 4}" fill="#94a3b8" font-size="8">Arm</text>
          ${dots}
        </svg>
      </div>
    `;
  }

  function renderMlbStrikeZoneSvg(pitches, label) {
    const dots = pitches
      .filter((p) => p.pX !== null && p.pZ !== null)
      .slice(0, 45)
      .map((p) => {
        const x = clamp(70 + p.pX * 28, 12, 128);
        const y = clamp(128 - (p.pZ - 1.2) * 34, 12, 148);
        const col = PITCH_COLORS[p.code] || '#fb7185';
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="${col}" fill-opacity="0.9" stroke="#0b111e" stroke-width="0.9" />`;
      })
      .join('');

    return `
      <div class="plv-zone-box">
        <div style="font-size:10.5px;font-weight:800;color:var(--text);">${esc(label)} (${pitches.length})</div>
        <svg viewBox="0 0 140 165" style="width:132px;height:155px;" aria-label="Strike Zone Locations">
          <rect x="42" y="34" width="56" height="72" fill="rgba(56,189,248,0.06)" stroke="#94a3b8" stroke-width="1.2" />
          <line x1="60.6" y1="34" x2="60.6" y2="106" stroke="rgba(148,163,184,0.35)" stroke-width="0.9" />
          <line x1="79.3" y1="34" x2="79.3" y2="106" stroke="rgba(148,163,184,0.35)" stroke-width="0.9" />
          <line x1="42" y1="58" x2="98" y2="58" stroke="rgba(148,163,184,0.35)" stroke-width="0.9" />
          <line x1="42" y1="82" x2="98" y2="82" stroke="rgba(148,163,184,0.35)" stroke-width="0.9" />
          <polygon points="48,146 92,146 92,152 70,159 48,152" fill="none" stroke="#94a3b8" stroke-width="1.1" />
          ${dots}
        </svg>
      </div>
    `;
  }

  function renderFighterTargetSvg(headPct, bodyPct, legPct) {
    const hOp = clamp(headPct / 100 + 0.15, 0.2, 0.9);
    const bOp = clamp(bodyPct / 100 + 0.15, 0.2, 0.9);
    const lOp = clamp(legPct / 100 + 0.15, 0.2, 0.9);

    return `
      <div class="plv-zone-box">
        <div style="font-size:10.5px;font-weight:800;color:var(--text);">Strike Target Distribution</div>
        <svg viewBox="0 0 140 190" style="width:128px;height:175px;" aria-label="Fighter Target Map">
          <circle cx="70" cy="26" r="15" fill="#fb7185" fill-opacity="${hOp.toFixed(2)}" stroke="#fb7185" stroke-width="1.4" />
          <text x="70" y="30" text-anchor="middle" fill="#fff" font-size="9.5" font-weight="900">${headPct}%</text>
          <path d="M50,47 L90,47 L96,102 L85,105 L81,68 L81,114 L59,114 L59,68 L55,105 L44,102 Z" fill="#38bdf8" fill-opacity="${bOp.toFixed(2)}" stroke="#38bdf8" stroke-width="1.4" />
          <text x="70" y="84" text-anchor="middle" fill="#fff" font-size="10" font-weight="900">${bodyPct}%</text>
          <path d="M59,116 L69,116 L65,182 L53,182 Z" fill="#a78bfa" fill-opacity="${lOp.toFixed(2)}" stroke="#a78bfa" stroke-width="1.3" />
          <path d="M71,116 L81,116 L87,182 L75,182 Z" fill="#a78bfa" fill-opacity="${lOp.toFixed(2)}" stroke="#a78bfa" stroke-width="1.3" />
          <text x="70" y="154" text-anchor="middle" fill="#fff" font-size="10" font-weight="900">${legPct}%</text>
        </svg>
        <div style="font-size:10px;color:var(--text-muted);">Head ${headPct}% · Body ${bodyPct}% · Legs ${legPct}%</div>
      </div>
    `;
  }

  // --- TEAM METRICS MODELING BY SPORT ---

  function buildTeamProfile(game, side, statsFlat, oppFlat) {
    const team = side === 'home' ? game.home : game.away;
    const opp = side === 'home' ? game.away : game.home;
    const m = statsFlat.map;
    const om = oppFlat.map;
    const winPct = team.overallPct !== null ? team.overallPct * 100 : 50;
    const splitPct = team.splitPct !== null ? team.splitPct * 100 : winPct;
    const formScore = clamp(
      Math.round(
        winPct * 0.65 +
          splitPct * 0.35 +
          (side === 'home' ? 3 : 0) -
          ((side === 'home' ? game.homeB2b : game.awayB2b) ? 8 : 0)
      ),
      18,
      98
    );

    const sport = game.sport;
    if (sport === 'basketball') {
      const ppg = pickStat(m, ['avgPoints', 'pointsPerGame', 'pts'], null);
      const fg = pickStat(m, ['fieldGoalPct', 'fg%'], null);
      const tp = pickStat(m, ['threePointFieldGoalPct', '3p%'], null);
      const reb = pickStat(m, ['avgRebounds', 'reboundsPerGame', 'reb'], null);
      const ast = pickStat(m, ['avgAssists', 'assistsPerGame', 'ast'], null);
      const tov = pickStat(m, ['avgTurnovers', 'turnoversPerGame', 'to'], null);
      const stl = pickStat(m, ['avgSteals', 'stealsPerGame', 'stl'], null);
      const blk = pickStat(m, ['avgBlocks', 'blocksPerGame', 'blk'], null);

      const oppPpg = pickStat(om, ['avgPoints', 'pointsPerGame', 'pts'], null);
      const oppFg = pickStat(om, ['fieldGoalPct', 'fg%'], null);
      const oppTp = pickStat(om, ['threePointFieldGoalPct', '3p%'], null);
      const oppReb = pickStat(om, ['avgRebounds', 'reboundsPerGame', 'reb'], null);

      const offScore = normalizeStatScore(ppg?.val, game.league === 'NBA' ? 102 : 62, game.league === 'NBA' ? 124 : 88);
      const effScore = Math.round((normalizeStatScore(fg?.val, 40, 52) + normalizeStatScore(tp?.val, 29, 41)) / 2);
      const defScore = Math.round((normalizeStatScore((stl?.val || 7) + (blk?.val || 4), 7, 16) + normalizeStatScore(tov?.val, 10, 17, true)) / 2);

      return {
        grades: [
          { label: 'Offense', score: offScore, sub: ppg ? `${ppg.display} PPG` : 'Rating' },
          { label: 'Efficiency', score: effScore, sub: fg ? `${fg.display}% FG` : 'Shooting' },
          { label: 'Defense', score: defScore, sub: stl ? `${stl.display} STL` : 'Stops' },
          { label: 'Form', score: formScore, sub: team.record }
        ],
        primaryTitle: `${team.short} Core Team Profile`,
        primaryStats: [
          { label: 'PPG', value: ppg?.display || '—' },
          { label: 'FG%', value: fg?.display || '—' },
          { label: '3P%', value: tp?.display || '—' },
          { label: 'REB', value: reb?.display || '—' },
          { label: 'AST', value: ast?.display || '—' },
          { label: 'TOV', value: tov?.display || '—' }
        ],
        splits: [
          {
            centerLabel: 'PPG',
            leftText: ppg?.display || '—',
            rightText: oppPpg?.display || '—',
            leftPct: normalizeStatScore(ppg?.val, 58, 126),
            rightPct: normalizeStatScore(oppPpg?.val, 58, 126),
            leftDelta: ppg && oppPpg ? ppg.val - oppPpg.val : 0,
            rightDelta: ppg && oppPpg ? oppPpg.val - ppg.val : 0,
            color: '#fb7185'
          },
          {
            centerLabel: 'FG%',
            leftText: fg ? `${fg.display}%` : '—',
            rightText: oppFg ? `${oppFg.display}%` : '—',
            leftPct: normalizeStatScore(fg?.val, 35, 55),
            rightPct: normalizeStatScore(oppFg?.val, 35, 55),
            leftDelta: fg && oppFg ? fg.val - oppFg.val : 0,
            rightDelta: fg && oppFg ? oppFg.val - fg.val : 0,
            color: '#38bdf8'
          },
          {
            centerLabel: '3P%',
            leftText: tp ? `${tp.display}%` : '—',
            rightText: oppTp ? `${oppTp.display}%` : '—',
            leftPct: normalizeStatScore(tp?.val, 25, 45),
            rightPct: normalizeStatScore(oppTp?.val, 25, 45),
            leftDelta: tp && oppTp ? tp.val - oppTp.val : 0,
            rightDelta: tp && oppTp ? oppTp.val - tp.val : 0,
            color: '#a78bfa'
          },
          {
            centerLabel: 'REB',
            leftText: reb?.display || '—',
            rightText: oppReb?.display || '—',
            leftPct: normalizeStatScore(reb?.val, 28, 52),
            rightPct: normalizeStatScore(oppReb?.val, 28, 52),
            leftDelta: reb && oppReb ? reb.val - oppReb.val : 0,
            rightDelta: reb && oppReb ? oppReb.val - reb.val : 0,
            color: '#00d285'
          }
        ],
        radarLabels: ['Scoring', 'FG%', '3PT%', 'Rebounding', 'Ball Care', 'Form'],
        radarA: [
          offScore,
          normalizeStatScore(fg?.val, 39, 52),
          normalizeStatScore(tp?.val, 28, 41),
          normalizeStatScore(reb?.val, 30, 49),
          normalizeStatScore(tov?.val, 9.5, 17, true),
          formScore
        ],
        radarB: [
          normalizeStatScore(oppPpg?.val, game.league === 'NBA' ? 102 : 62, game.league === 'NBA' ? 124 : 88),
          normalizeStatScore(oppFg?.val, 39, 52),
          normalizeStatScore(oppTp?.val, 28, 41),
          normalizeStatScore(oppReb?.val, 30, 49),
          55,
          clamp(Math.round((opp.overallPct ?? 0.5) * 100), 20, 95)
        ]
      };
    }

    if (sport === 'football') {
      const ypg = pickStat(m, ['totalYardsPerGame', 'yardsPerGame', 'netYardsPerGame'], null);
      const pass = pickStat(m, ['netPassingYardsPerGame', 'passingYardsPerGame'], null);
      const rush = pickStat(m, ['rushingYardsPerGame'], null);
      const ppg = pickStat(m, ['totalPointsPerGame', 'pointsPerGame'], null);
      const third = pickStat(m, ['thirdDownConvPct', '3rdDownPct'], null);
      const toDiff = pickStat(m, ['turnOverDifferential', 'giveawayTakeaway'], null);

      const oppYpg = pickStat(om, ['totalYardsPerGame', 'yardsPerGame', 'netYardsPerGame'], null);
      const oppPpg = pickStat(om, ['totalPointsPerGame', 'pointsPerGame'], null);
      const oppPass = pickStat(om, ['netPassingYardsPerGame', 'passingYardsPerGame'], null);
      const oppRush = pickStat(om, ['rushingYardsPerGame'], null);

      const offScore = normalizeStatScore(ppg?.val, 14, 34);
      const ydgScore = normalizeStatScore(ypg?.val, 260, 440);
      const effScore = normalizeStatScore(third?.val, 30, 50);

      return {
        grades: [
          { label: 'Offense', score: offScore, sub: ppg ? `${ppg.display} PPG` : 'Scoring' },
          { label: 'Yardage', score: ydgScore, sub: ypg ? `${ypg.display} YPG` : 'Total Yds' },
          { label: 'Efficiency', score: effScore, sub: third ? `${third.display}% 3rd` : '3rd Down' },
          { label: 'Form', score: formScore, sub: team.record }
        ],
        primaryTitle: `${team.short} Team Efficiency Profile`,
        primaryStats: [
          { label: 'PPG', value: ppg?.display || '—' },
          { label: 'YPG', value: ypg?.display || '—' },
          { label: 'PASS/G', value: pass?.display || '—' },
          { label: 'RUSH/G', value: rush?.display || '—' },
          { label: '3RD%', value: third?.display || '—' },
          { label: 'TO DIFF', value: toDiff?.display || '—' }
        ],
        splits: [
          {
            centerLabel: 'PPG',
            leftText: ppg?.display || '—',
            rightText: oppPpg?.display || '—',
            leftPct: normalizeStatScore(ppg?.val, 12, 38),
            rightPct: normalizeStatScore(oppPpg?.val, 12, 38),
            leftDelta: ppg && oppPpg ? ppg.val - oppPpg.val : 0,
            rightDelta: ppg && oppPpg ? oppPpg.val - ppg.val : 0,
            color: '#fb7185'
          },
          {
            centerLabel: 'PASS/G',
            leftText: pass?.display || '—',
            rightText: oppPass?.display || '—',
            leftPct: normalizeStatScore(pass?.val, 140, 310),
            rightPct: normalizeStatScore(oppPass?.val, 140, 310),
            leftDelta: pass && oppPass ? pass.val - oppPass.val : 0,
            rightDelta: pass && oppPass ? oppPass.val - pass.val : 0,
            color: '#38bdf8'
          },
          {
            centerLabel: 'RUSH/G',
            leftText: rush?.display || '—',
            rightText: oppRush?.display || '—',
            leftPct: normalizeStatScore(rush?.val, 70, 210),
            rightPct: normalizeStatScore(oppRush?.val, 70, 210),
            leftDelta: rush && oppRush ? rush.val - oppRush.val : 0,
            rightDelta: rush && oppRush ? oppRush.val - rush.val : 0,
            color: '#a78bfa'
          }
        ],
        radarLabels: ['Scoring', 'Passing', 'Rushing', 'Total Yds', '3rd Down', 'Form'],
        radarA: [
          offScore,
          normalizeStatScore(pass?.val, 150, 300),
          normalizeStatScore(rush?.val, 75, 195),
          ydgScore,
          effScore,
          formScore
        ],
        radarB: [
          normalizeStatScore(oppPpg?.val, 14, 34),
          normalizeStatScore(oppPass?.val, 150, 300),
          normalizeStatScore(oppRush?.val, 75, 195),
          normalizeStatScore(oppYpg?.val, 260, 440),
          55,
          clamp(Math.round((opp.overallPct ?? 0.5) * 100), 20, 95)
        ]
      };
    }

    if (sport === 'hockey') {
      const gf = pickStat(m, ['avgGoals', 'goalsPerGame', 'goals'], null);
      const shots = pickStat(m, ['shotsPerGame', 'avgShots', 'shotsTotal'], null);
      const pp = pickStat(m, ['powerPlayPct', 'pp%'], null);
      const pk = pickStat(m, ['penaltyKillPct', 'pk%'], null);
      const sv = pickStat(m, ['savePct', 'sv%'], null);
      const oppGf = pickStat(om, ['avgGoals', 'goalsPerGame', 'goals'], null);
      const oppPp = pickStat(om, ['powerPlayPct', 'pp%'], null);
      const oppPk = pickStat(om, ['penaltyKillPct', 'pk%'], null);

      const offScore = normalizeStatScore(gf?.val, 2.2, 3.8);
      const specScore = Math.round((normalizeStatScore(pp?.val, 14, 29) + normalizeStatScore(pk?.val, 72, 87)) / 2);
      const defScore = normalizeStatScore(sv?.val, 0.885, 0.925);

      return {
        grades: [
          { label: 'Offense', score: offScore, sub: gf ? `${gf.display} G/G` : 'Goals' },
          { label: 'Special Tms', score: specScore, sub: pp ? `${pp.display}% PP` : 'PP/PK' },
          { label: 'Goaltending', score: defScore, sub: sv ? `${sv.display} SV%` : 'Saves' },
          { label: 'Form', score: formScore, sub: team.record }
        ],
        primaryTitle: `${team.short} On-Ice Metrics`,
        primaryStats: [
          { label: 'G/G', value: gf?.display || '—' },
          { label: 'SOG', value: shots?.display || '—' },
          { label: 'PP%', value: pp?.display || '—' },
          { label: 'PK%', value: pk?.display || '—' },
          { label: 'SV%', value: sv?.display || '—' },
          { label: 'WIN%', value: `${Math.round(winPct)}%` }
        ],
        splits: [
          {
            centerLabel: 'Goals/G',
            leftText: gf?.display || '—',
            rightText: oppGf?.display || '—',
            leftPct: normalizeStatScore(gf?.val, 2.0, 4.2),
            rightPct: normalizeStatScore(oppGf?.val, 2.0, 4.2),
            leftDelta: gf && oppGf ? gf.val - oppGf.val : 0,
            rightDelta: gf && oppGf ? oppGf.val - gf.val : 0,
            color: '#fb7185'
          },
          {
            centerLabel: 'Power Play',
            leftText: pp ? `${pp.display}%` : '—',
            rightText: oppPp ? `${oppPp.display}%` : '—',
            leftPct: normalizeStatScore(pp?.val, 10, 32),
            rightPct: normalizeStatScore(oppPp?.val, 10, 32),
            leftDelta: pp && oppPp ? pp.val - oppPp.val : 0,
            rightDelta: pp && oppPp ? oppPp.val - pp.val : 0,
            color: '#38bdf8'
          },
          {
            centerLabel: 'Penalty Kill',
            leftText: pk ? `${pk.display}%` : '—',
            rightText: oppPk ? `${oppPk.display}%` : '—',
            leftPct: normalizeStatScore(pk?.val, 68, 90),
            rightPct: normalizeStatScore(oppPk?.val, 68, 90),
            leftDelta: pk && oppPk ? pk.val - oppPk.val : 0,
            rightDelta: pk && oppPk ? oppPk.val - pk.val : 0,
            color: '#a78bfa'
          }
        ],
        radarLabels: ['Scoring', 'Shots', 'Power Play', 'Penalty Kill', 'Goaltending', 'Form'],
        radarA: [
          offScore,
          normalizeStatScore(shots?.val, 25, 35),
          normalizeStatScore(pp?.val, 14, 29),
          normalizeStatScore(pk?.val, 72, 87),
          defScore,
          formScore
        ],
        radarB: [
          normalizeStatScore(oppGf?.val, 2.2, 3.8),
          55,
          normalizeStatScore(oppPp?.val, 14, 29),
          normalizeStatScore(oppPk?.val, 72, 87),
          55,
          clamp(Math.round((opp.overallPct ?? 0.5) * 100), 20, 95)
        ]
      };
    }

    // Baseball / Soccer / Generic Team Fallback
    const topRows = statsFlat.rows.slice(0, 6);
    const oppMap = oppFlat.map;
    const pScore = clamp(Math.round(winPct * 0.8 + 12), 25, 95);
    const splitScore = clamp(Math.round(splitPct * 0.8 + 12), 25, 95);
    const marketProb = game.noVig?.valid ? (side === 'home' ? game.noVig.homeProb : game.noVig.awayProb) * 100 : 50;

    return {
      grades: [
        { label: 'Overall', score: pScore, sub: team.record },
        { label: 'Venue Split', score: splitScore, sub: team.split || 'Season' },
        { label: 'Market', score: clamp(Math.round(marketProb * 1.15), 20, 96), sub: `${marketProb.toFixed(0)}% Fair` },
        { label: 'Form', score: formScore, sub: side === 'home' ? 'Home' : 'Away' }
      ],
      primaryTitle: `${team.short} Core Team Metrics`,
      primaryStats: topRows.length
        ? topRows.map((r) => ({ label: r.abbr || r.label.slice(0, 8), value: r.display }))
        : [
            { label: 'REC', value: team.record },
            { label: 'SPLIT', value: team.split || '—' },
            { label: 'WIN%', value: `${Math.round(winPct)}%` },
            { label: 'FAIR%', value: `${marketProb.toFixed(1)}%` }
          ],
      splits: topRows.slice(0, 3).map((r, i) => {
        const oppItem = oppMap[String(r.name || r.abbr || '').toLowerCase()];
        const aVal = r.val ?? 50;
        const bVal = oppItem?.val ?? aVal;
        const maxV = Math.max(Math.abs(aVal), Math.abs(bVal), 1);
        return {
          centerLabel: r.abbr || r.label.slice(0, 10),
          leftText: r.display,
          rightText: oppItem?.display || '—',
          leftPct: clamp((Math.abs(aVal) / maxV) * 85, 12, 95),
          rightPct: clamp((Math.abs(bVal) / maxV) * 85, 12, 95),
          leftDelta: aVal - bVal,
          rightDelta: bVal - aVal,
          color: ['#fb7185', '#38bdf8', '#a78bfa'][i % 3]
        };
      }),
      radarLabels: ['Record', 'Venue Split', 'Market', 'Signals', 'Rest', 'Form'],
      radarA: [
        pScore,
        splitScore,
        clamp(Math.round(marketProb * 1.15), 18, 96),
        clamp(Math.round((side === 'home' ? game.homeSignals?.score : game.awaySignals?.score) || 50), 15, 96),
        (side === 'home' ? game.homeB2b : game.awayB2b) ? 40 : 82,
        formScore
      ],
      radarB: [
        clamp(Math.round((opp.overallPct ?? 0.5) * 100), 20, 95),
        clamp(Math.round((opp.splitPct ?? opp.overallPct ?? 0.5) * 100), 20, 95),
        clamp(Math.round((100 - marketProb) * 1.15), 18, 96),
        clamp(Math.round((side === 'home' ? game.awaySignals?.score : game.homeSignals?.score) || 50), 15, 96),
        (side === 'home' ? game.awayB2b : game.homeB2b) ? 40 : 82,
        clamp(Math.round((opp.overallPct ?? 0.5) * 90), 20, 95)
      ]
    };
  }

  // --- INDIVIDUAL PLAYER PARSER (ALL SPORTS + MLB LIVE PITCHES) ---

  function extractOverviewStats(overview) {
    const statObj = overview?.statistics || {};
    const names = Array.isArray(statObj.names) ? statObj.names : [];
    const displayNames = Array.isArray(statObj.displayNames) ? statObj.displayNames : names;
    const labels = Array.isArray(statObj.labels) ? statObj.labels : names;
    const splits = Array.isArray(statObj.splits) ? statObj.splits : [];

    const primarySplit = splits[0] || {};
    const values = Array.isArray(primarySplit.stats) ? primarySplit.stats : [];
    const pairs = [];
    const byKey = {};

    for (let i = 0; i < Math.min(labels.length, values.length); i++) {
      const label = labels[i] || displayNames[i] || names[i] || `Stat ${i + 1}`;
      const valStr = String(values[i] ?? '—');
      const item = { label, name: names[i] || label, display: valStr, val: toNum(valStr, null) };
      pairs.push(item);
      byKey[label.toLowerCase()] = item;
      if (names[i]) byKey[String(names[i]).toLowerCase()] = item;
    }

    return { pairs, byKey, splits, labels };
  }

  function extractRecentGameLog(gamelog) {
    const names = Array.isArray(gamelog?.labels) ? gamelog.labels : Array.isArray(gamelog?.names) ? gamelog.names : [];
    const eventsMeta = gamelog?.events || {};
    const rows = [];

    const seasonTypes = Array.isArray(gamelog?.seasonTypes) ? gamelog.seasonTypes : [];
    for (const st of seasonTypes) {
      for (const cat of st.categories || []) {
        for (const ev of cat.events || []) {
          const meta = eventsMeta[ev.eventId] || {};
          const opp = meta.opponent?.abbreviation || meta.opponent?.displayName || 'OPP';
          const res = meta.gameResult || '';
          const score = meta.score || '';
          const dt = meta.gameDate ? String(meta.gameDate).slice(5, 10) : '';
          rows.push({
            date: dt,
            opp: `${meta.atVs || 'vs'} ${opp}`,
            result: res,
            score,
            stats: Array.isArray(ev.stats) ? ev.stats : []
          });
          if (rows.length >= 6) break;
        }
        if (rows.length >= 6) break;
      }
      if (rows.length >= 6) break;
    }

    return { labels: names, rows };
  }

  function extractSplitsComparison(splitsDoc) {
    const labels = Array.isArray(splitsDoc?.labels) ? splitsDoc.labels : [];
    const cats = Array.isArray(splitsDoc?.splitCategories) ? splitsDoc.splitCategories : [];
    let homeRow = null;
    let awayRow = null;
    let vsLeft = null;
    let vsRight = null;
    let seasonRow = null;

    for (const cat of cats) {
      for (const sp of cat.splits || []) {
        const d = String(sp.displayName || sp.abbreviation || '').toLowerCase();
        if (!seasonRow && /total|overall|all/.test(d)) seasonRow = sp;
        if (!homeRow && d === 'home') homeRow = sp;
        if (!awayRow && (d === 'away' || d === 'road')) awayRow = sp;
        if (!vsLeft && /vs\.?\s*left|lhb|lhp/.test(d)) vsLeft = sp;
        if (!vsRight && /vs\.?\s*right|rhb|rhp/.test(d)) vsRight = sp;
      }
    }

    return { labels, homeRow, awayRow, vsLeft, vsRight, seasonRow };
  }

  function summarizeMlbPitches(pitches) {
    const byType = {};
    let lhbTotal = 0;
    let rhbTotal = 0;

    pitches.forEach((p) => {
      if (p.batSide === 'L') lhbTotal++;
      else rhbTotal++;
      if (!byType[p.code]) {
        byType[p.code] = {
          code: p.code,
          name: p.name,
          count: 0,
          lhb: 0,
          rhb: 0,
          veloSum: 0,
          veloN: 0,
          extSum: 0,
          extN: 0,
          ivbSum: 0,
          ivbN: 0,
          hbSum: 0,
          hbN: 0,
          spinSum: 0,
          spinN: 0,
          strikes: 0,
          swStr: 0,
          csw: 0
        };
      }
      const b = byType[p.code];
      b.count++;
      if (p.batSide === 'L') b.lhb++;
      else b.rhb++;
      if (p.velo !== null) { b.veloSum += p.velo; b.veloN++; }
      if (p.ext !== null) { b.extSum += p.ext; b.extN++; }
      if (p.ivb !== null) { b.ivbSum += p.ivb; b.ivbN++; }
      if (p.hb !== null) { b.hbSum += p.hb; b.hbN++; }
      if (p.spin !== null) { b.spinSum += p.spin; b.spinN++; }
      if (p.isStrike) b.strikes++;
      if (p.isSwingingStrike) b.swStr++;
      if (p.isSwingingStrike || p.isCalledStrike) b.csw++;
    });

    const total = pitches.length || 1;
    const rows = Object.values(byType)
      .sort((a, b) => b.count - a.count)
      .map((b) => {
        const avgVelo = b.veloN ? b.veloSum / b.veloN : null;
        const avgExt = b.extN ? b.extSum / b.extN : null;
        const avgIvb = b.ivbN ? b.ivbSum / b.ivbN : null;
        const avgHb = b.hbN ? b.hbSum / b.hbN : null;
        const avgSpin = b.spinN ? Math.round(b.spinSum / b.spinN) : null;
        const strPct = Math.round((b.strikes / b.count) * 100);
        const swStrPct = Math.round((b.swStr / b.count) * 100);
        const cswPct = Math.round((b.csw / b.count) * 100);
        const usagePct = Math.round((b.count / total) * 100);
        const lhbPct = lhbTotal ? Math.round((b.lhb / lhbTotal) * 100) : 0;
        const rhbPct = rhbTotal ? Math.round((b.rhb / rhbTotal) * 100) : 0;
        const gradeNum = clamp(Math.round(52 + (strPct - 60) * 0.7 + cswPct * 0.8 + (avgVelo ? (avgVelo - 90) * 1.6 : 0)), 30, 97);

        return {
          code: b.code,
          name: b.name,
          color: PITCH_COLORS[b.code] || '#38bdf8',
          count: b.count,
          usagePct,
          lhbPct,
          rhbPct,
          velo: avgVelo !== null ? avgVelo.toFixed(1) : '—',
          veloNum: avgVelo,
          ext: avgExt !== null ? `${avgExt.toFixed(1)}'` : '—',
          ivb: avgIvb !== null ? `${avgIvb.toFixed(1)}"` : '—',
          hb: avgHb !== null ? `${avgHb.toFixed(1)}"` : '—',
          spin: avgSpin || '—',
          strPct,
          swStrPct,
          cswPct,
          gradeNum
        };
      });

    return { rows, lhbTotal, rhbTotal, total };
  }

  // --- COMBAT SPORTS (UFC, PFL, BOXING, BKFC) FIGHTER SCOUTING ---

  async function renderCombatScouting(body, game) {
    const fighter = state.side === 'home' ? game.home : game.away;
    const opp = state.side === 'home' ? game.away : game.home;
    const isBoxing = game.league === 'BOXING' || game.league === 'BKFC';

    body.innerHTML = renderScoutControls(game, true) + '<div class="empty-card">Loading fighter scouting metrics &amp; tale of the tape...</div>';

    let athOverview = null;
    if (!isBoxing && fighter.id && game.espnLeague) {
      const bundle = await fetchAthleteBundle(game, fighter.id);
      athOverview = bundle.overview;
    }

    const parsed = extractOverviewStats(athOverview || {});
    const st = parsed.byKey;

    const winPct = fighter.overallPct !== null ? fighter.overallPct * 100 : 55;
    const oppWinPct = opp.overallPct !== null ? opp.overallPct * 100 : 50;
    const fairProb = game.noVig?.valid
      ? (state.side === 'home' ? game.noVig.homeProb : game.noVig.awayProb) * 100
      : state.side === game.scored?.pick
        ? game.scored.pregameConfidence
        : 100 - (game.scored?.pregameConfidence || 50);

    const slpm = pickStat(st, ['slpm', 'sigstrlandedpermin', 'strikeslandedpermin'], null);
    const strAcc = pickStat(st, ['stracc', 'sigstracc', 'strikingaccuracy'], null);
    const tdAvg = pickStat(st, ['tdavg', 'takedownsavg', 'takedownsper15min'], null);
    const subAvg = pickStat(st, ['subavg', 'submissionsavg'], null);
    const strDef = pickStat(st, ['strdef', 'strikingdefense'], null);
    const tdDef = pickStat(st, ['tddef', 'takedowndefense'], null);

    const strikeScore = strAcc?.val
      ? clamp(Math.round(normalizeStatScore(strAcc.val, 32, 62) * 0.55 + normalizeStatScore(slpm?.val || 4, 2, 7) * 0.45), 35, 96)
      : clamp(Math.round(fairProb * 0.85 + winPct * 0.25), 40, 94);
    const grappleScore = isBoxing
      ? clamp(Math.round(winPct * 0.7 + fairProb * 0.35), 38, 95)
      : tdAvg?.val !== null && tdAvg?.val !== undefined
        ? clamp(Math.round(normalizeStatScore(tdAvg.val, 0, 4.5) * 0.6 + normalizeStatScore(subAvg?.val || 0.5, 0, 2.2) * 0.4), 35, 95)
        : clamp(Math.round(winPct * 0.78 + 10), 38, 92);
    const defenseScore = strDef?.val
      ? clamp(Math.round(normalizeStatScore(strDef.val, 42, 68) * 0.55 + normalizeStatScore(tdDef?.val || 65, 40, 90) * 0.45), 35, 96)
      : clamp(Math.round(52 + (winPct - 50) * 0.65), 38, 92);
    const finishScore = clamp(Math.round(winPct * 0.65 + (game.scored?.confidence || 55) * 0.35), 38, 95);

    const headPct = isBoxing ? 68 : 61;
    const bodyPct = isBoxing ? 32 : 21;
    const legPct = isBoxing ? 0 : 18;

    const grades = isBoxing
      ? [
          { label: 'Striking', score: strikeScore, sub: 'Volume/Acc' },
          { label: 'Power / KO', score: grappleScore, sub: 'Finish Edge' },
          { label: 'Defense', score: defenseScore, sub: 'Guard/Slip' },
          { label: 'Market Edge', score: clamp(Math.round(fairProb * 1.1), 25, 96), sub: `${fairProb.toFixed(0)}% Fair` }
        ]
      : [
          { label: 'Striking', score: strikeScore, sub: slpm ? `${slpm.display} SLpM` : 'Standup' },
          { label: 'Grappling', score: grappleScore, sub: tdAvg ? `${tdAvg.display} TD/15` : 'Control' },
          { label: 'Defense', score: defenseScore, sub: strDef ? `${strDef.display}% Def` : 'TDD/Evade' },
          { label: 'Finish Rate', score: finishScore, sub: fighter.record }
        ];

    const primaryStats = isBoxing
      ? [
          { label: 'LEAGUE', value: game.league },
          { label: 'RECORD', value: fighter.record || 'Pro' },
          { label: 'BEST ML', value: (state.side === 'home' ? game.bestHome?.ml : game.bestAway?.ml) ? fmtMlLocal(state.side === 'home' ? game.bestHome.ml : game.bestAway.ml) : '—' },
          { label: 'FAIR %', value: `${fairProb.toFixed(1)}%` },
          { label: 'SIGNAL', value: `${state.side === 'home' ? game.homeSignals.score : game.awaySignals.score}` }
        ]
      : [
          { label: 'RECORD', value: fighter.record || '—' },
          { label: 'SLpM', value: slpm?.display || '—' },
          { label: 'STR ACC', value: strAcc ? `${strAcc.display}%` : '—' },
          { label: 'TD AVG', value: tdAvg?.display || '—' },
          { label: 'STR DEF', value: strDef ? `${strDef.display}%` : '—' },
          { label: 'FAIR %', value: `${fairProb.toFixed(1)}%` }
        ];

    const splits = [
      {
        centerLabel: 'Win Rate',
        leftText: `${Math.round(winPct)}%`,
        rightText: `${Math.round(oppWinPct)}%`,
        leftPct: clamp(winPct, 10, 98),
        rightPct: clamp(oppWinPct, 10, 98),
        leftDelta: winPct - oppWinPct,
        rightDelta: oppWinPct - winPct,
        color: '#fb7185'
      },
      {
        centerLabel: 'Fair Odds',
        leftText: `${fairProb.toFixed(0)}%`,
        rightText: `${(100 - fairProb).toFixed(0)}%`,
        leftPct: clamp(fairProb, 10, 98),
        rightPct: clamp(100 - fairProb, 10, 98),
        leftDelta: fairProb - 50,
        rightDelta: 50 - fairProb,
        color: '#38bdf8'
      },
      {
        centerLabel: 'Signal Score',
        leftText: `${state.side === 'home' ? game.homeSignals.score : game.awaySignals.score}`,
        rightText: `${state.side === 'home' ? game.awaySignals.score : game.homeSignals.score}`,
        leftPct: clamp((state.side === 'home' ? game.homeSignals.score : game.awaySignals.score) || 40, 10, 98),
        rightPct: clamp((state.side === 'home' ? game.awaySignals.score : game.homeSignals.score) || 40, 10, 98),
        leftDelta: (state.side === 'home' ? game.homeSignals.score : game.awaySignals.score) - (state.side === 'home' ? game.awaySignals.score : game.homeSignals.score),
        rightDelta: (state.side === 'home' ? game.awaySignals.score : game.homeSignals.score) - (state.side === 'home' ? game.homeSignals.score : game.awaySignals.score),
        color: '#a78bfa'
      }
    ];

    const statTableRows = parsed.pairs.length
      ? parsed.pairs.slice(0, 10).map((p) => `<tr><td><strong>${esc(p.label)}</strong></td><td style="text-align:right;">${esc(p.display)}</td></tr>`).join('')
      : `<tr><td><strong>Promotional League</strong></td><td style="text-align:right;">${esc(game.league)}</td></tr>
         <tr><td><strong>Market Fair Implied</strong></td><td style="text-align:right;">${fairProb.toFixed(1)}%</td></tr>
         <tr><td><strong>Best Available Price</strong></td><td style="text-align:right;">${esc((state.side === 'home' ? game.bestHome?.book : game.bestAway?.book) || 'Consensus')}</td></tr>`;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
        ${renderScoutControls(game, true)}

        <div class="scout-header-card">
          <div class="scout-identity">
            ${
              fighter.logo
                ? `<img class="scout-avatar" src="${esc(safeUrl(fighter.logo))}" alt="" />`
                : `<div class="scout-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:900;color:var(--accent);">${esc(fighter.abbr)}</div>`
            }
            <div style="min-width:0;">
              <div class="scout-name">${esc(fighter.name)}</div>
              <div class="scout-meta">${esc(game.league)} Fighter · Record ${esc(fighter.record || 'Pro')} · vs ${esc(opp.name)}</div>
            </div>
          </div>
          <span class="status-tag ok">${esc(game.league)}</span>
        </div>

        <div class="plv-card">
          <div class="plv-section-hdr">Fighter Skills &amp; Market Grades</div>
          ${renderGradeStrip(grades)}
          ${renderPrimaryStrip('Tale of the Tape & Efficiency', primaryStats)}
          ${renderDivergingBars('Head-to-Head Comparison', fighter.short || fighter.abbr, opp.short || opp.abbr, splits)}

          <div class="plv-visual-grid two-col">
            <div class="chart-panel">
              <div class="dossier-card-title" style="margin-bottom:4px;">Fighter Radar (${esc(fighter.abbr)} vs ${esc(opp.abbr)})</div>
              <div class="plv-radar-wrap"><canvas id="scout-fighter-radar"></canvas></div>
            </div>
            ${renderFighterTargetSvg(headPct, bodyPct, legPct)}
          </div>

          <div>
            <div class="plv-section-hdr" style="margin-bottom:6px;">Fighter Metric Ledger</div>
            <div class="table-scroll">
              <table class="data-table">
                <thead><tr><th>Metric</th><th style="text-align:right;">Value</th></tr></thead>
                <tbody>${statTableRows}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    renderRadarChart(
      'scout-fighter-radar',
      isBoxing
        ? ['Striking', 'Power', 'Defense', 'Market', 'Signals', 'Form']
        : ['Striking', 'Grappling', 'Defense', 'Finish', 'Market', 'Form'],
      {
        label: fighter.short || fighter.abbr,
        values: [strikeScore, grappleScore, defenseScore, finishScore, clamp(Math.round(fairProb * 1.1), 20, 96), clamp(Math.round(winPct), 20, 96)]
      },
      {
        label: opp.short || opp.abbr,
        values: [
          clamp(Math.round(oppWinPct * 0.8 + 12), 25, 92),
          clamp(Math.round(oppWinPct * 0.75 + 12), 25, 90),
          clamp(Math.round(52 + (oppWinPct - 50) * 0.6), 30, 90),
          clamp(Math.round(oppWinPct * 0.7 + 15), 25, 90),
          clamp(Math.round((100 - fairProb) * 1.1), 20, 96),
          clamp(Math.round(oppWinPct), 20, 96)
        ]
      }
    );
  }

  function fmtMlLocal(ml) {
    const n = Number(ml);
    if (!Number.isFinite(n) || n === 0) return '—';
    return Math.round(n) > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`;
  }

  // --- TEAM SPORTS SCOUTING RENDERERS ---

  function renderScoutControls(game, isCombat) {
    return `
      <div class="scout-sub-bar">
        <div class="scout-side-toggle">
          <button type="button" class="scout-side-btn ${state.side === 'away' ? 'active' : ''}" onclick="window.AlignIQScouting.setSide('away')">${esc(game.away.short || game.away.name)}</button>
          <button type="button" class="scout-side-btn ${state.side === 'home' ? 'active' : ''}" onclick="window.AlignIQScouting.setSide('home')">${esc(game.home.short || game.home.name)}</button>
        </div>
        ${
          !isCombat
            ? `<div class="scout-view-toggle">
                <button type="button" class="mini-btn ${state.view === 'team' ? 'saved' : ''}" onclick="window.AlignIQScouting.setView('team')">Team Metrics</button>
                <button type="button" class="mini-btn ${state.view === 'players' || state.view === 'player' ? 'saved' : ''}" onclick="window.AlignIQScouting.setView('players')">Players</button>
              </div>`
            : ''
        }
      </div>
    `;
  }

  async function renderTeamView(body, game) {
    const team = state.side === 'home' ? game.home : game.away;
    const opp = state.side === 'home' ? game.away : game.home;
    const isB2b = state.side === 'home' ? game.homeB2b : game.awayB2b;
    const l5Badge = extractSummaryL5Badge(state.summary, game, state.side);

    body.innerHTML = renderScoutControls(game, false) + `<div class="empty-card">Loading live ${esc(team.name)} metrics &amp; league splits...</div>`;

    const [teamStatsDoc, oppStatsDoc] = await Promise.all([
      fetchTeamStatistics(game, team.id),
      fetchTeamStatistics(game, opp.id)
    ]);

    const flat = flattenEspnStats(teamStatsDoc);
    const oppFlat = flattenEspnStats(oppStatsDoc);
    const profile = buildTeamProfile(game, state.side, flat, oppFlat);
    const summaryStats = extractSummaryTeamStats(state.summary, state.side, game);
    const extraRows = flat.rows.length
      ? flat.rows.slice(0, 14)
      : Object.values(summaryStats).slice(0, 12).map((r) => ({ label: r.label, display: r.display, rank: '' }));

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
        ${renderScoutControls(game, false)}

        <div class="scout-header-card">
          <div class="scout-identity">
            ${
              team.logo
                ? `<img class="scout-avatar logo" src="${esc(safeUrl(team.logo))}" alt="" />`
                : `<div class="scout-avatar logo" style="display:flex;align-items:center;justify-content:center;font-weight:900;">${esc(team.abbr)}</div>`
            }
            <div style="min-width:0;">
              <div class="scout-name">${esc(team.name)}</div>
              <div class="scout-meta">${esc(game.league)} · ${esc(team.record)}${team.split ? ' · ' + esc(team.split) : ''}${isB2b ? ' · B2B' : ''}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            ${l5Badge}
            <button type="button" class="mini-btn saved" onclick="window.AlignIQScouting.setView('players')">Roster →</button>
          </div>
        </div>

        <div class="plv-card">
          <div class="plv-section-hdr">Team Skills &amp; Performance Grades</div>
          ${renderGradeStrip(profile.grades)}
          ${renderPrimaryStrip(profile.primaryTitle, profile.primaryStats)}
          ${renderDivergingBars('Matchup Comparison Splits', team.abbr, opp.abbr, profile.splits)}

          <div class="chart-panel">
            <div class="dossier-card-title" style="margin-bottom:4px;">
              <span>6-Axis Team Profile Radar</span>
              <span style="font-size:10px;color:var(--text-muted);">${esc(team.abbr)} vs ${esc(opp.abbr)}</span>
            </div>
            <div class="plv-radar-wrap"><canvas id="scout-team-radar"></canvas></div>
          </div>

          <div>
            <div class="plv-section-hdr" style="margin-bottom:6px;">Full Team Metric Ledger</div>
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th style="text-align:right;">Value</th>
                    <th style="text-align:right;">Rank</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    extraRows.length
                      ? extraRows
                          .map(
                            (r) => `<tr>
                              <td><strong>${esc(r.label)}</strong></td>
                              <td style="text-align:right;">${esc(r.display)}</td>
                              <td style="text-align:right;color:var(--text-muted);">${esc(r.rank || '—')}</td>
                            </tr>`
                          )
                          .join('')
                      : '<tr><td colspan="3" style="color:var(--text-muted);">Live ESPN season team metrics not yet published for this league.</td></tr>'
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    renderRadarChart(
      'scout-team-radar',
      profile.radarLabels,
      { label: team.short || team.abbr, values: profile.radarA },
      { label: opp.short || opp.abbr, values: profile.radarB }
    );
  }

  async function renderRosterView(body, game) {
    const team = state.side === 'home' ? game.home : game.away;
    const l5Badge = extractSummaryL5Badge(state.summary, game, state.side);
    body.innerHTML = renderScoutControls(game, false) + `<div class="empty-card">Loading ${esc(team.name)} active roster...</div>`;

    const roster = await fetchTeamRoster(game, team.id);
    const q = state.rosterQuery.trim().toLowerCase();
    const filtered = q
      ? roster.filter((p) => `${p.name} ${p.position} ${p.jersey} ${p.status}`.toLowerCase().includes(q))
      : roster;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        ${renderScoutControls(game, false)}

        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>${esc(team.name)} Active Roster (${filtered.length})</span>
            <div style="display:flex;align-items:center;gap:6px;">
              ${l5Badge}
              <span style="font-size:10px;color:var(--blue);">Tap player for PLV Card</span>
            </div>
          </div>
          <input
            type="search"
            class="form-input"
            style="height:34px;font-size:12px;"
            placeholder="Filter players by name, position, or status..."
            value="${esc(state.rosterQuery)}"
            oninput="window.AlignIQScouting.filterRoster(this.value)"
          />
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Pos</th>
                  <th style="text-align:right;">Status</th>
                  <th style="text-align:right;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${
                  filtered.length
                    ? filtered
                        .slice(0, 40)
                        .map(
                          (p) => `<tr class="scout-player-row" onclick="window.AlignIQScouting.openPlayer('${esc(p.id)}')">
                            <td>
                              <div class="scout-player-btn">
                                ${
                                  p.headshot
                                    ? `<img class="scout-player-thumb" src="${esc(safeUrl(p.headshot))}" alt="" loading="lazy" />`
                                    : `<span class="scout-player-thumb" style="display:inline-flex;align-items:center;justify-content:center;font-size:9px;color:var(--text-muted);">${esc(p.position.slice(0, 2) || 'P')}</span>`
                                }
                                <span>${esc(p.name)} <span style="color:var(--text-dim);font-weight:600;">${esc(p.jersey)}</span></span>
                              </div>
                            </td>
                            <td><span class="mini-pill">${esc(p.position || '—')}</span></td>
                            <td style="text-align:right;">${renderPlayerAvailabilityPill(p.status)}</td>
                            <td style="text-align:right;"><span class="decode-link">Scout →</span></td>
                          </tr>`
                        )
                        .join('')
                    : '<tr><td colspan="4" style="color:var(--text-muted);padding:10px 4px;">No roster players returned by ESPN for this search/team.</td></tr>'
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  async function renderPlayerScoutCard(body, game, player) {
    const team = state.side === 'home' ? game.home : game.away;
    const teamL5Badge = extractSummaryL5Badge(state.summary, game, state.side);
    body.innerHTML =
      renderScoutControls(game, false) +
      `<div class="empty-card">Building PLV-style scout card for ${esc(player.name)} (0 Odds API credits)...</div>`;

    const [bundle, mlbPitches] = await Promise.all([
      fetchAthleteBundle(game, player.id),
      game.league === 'MLB' ? fetchMlbLivePitchData(game, player.name) : Promise.resolve(null)
    ]);

    const ov = extractOverviewStats(bundle.overview || {});
    const gl = extractRecentGameLog(bundle.gamelog || {});
    const sp = extractSplitsComparison(bundle.splits || {});

    // Special MLB Pitcher Live Pitch-Level Card
    if (mlbPitches && mlbPitches.length) {
      const pitchSummary = summarizeMlbPitches(mlbPitches);
      const primary = pitchSummary.rows[0];
      const lhbPitches = mlbPitches.filter((p) => p.batSide === 'L');
      const rhbPitches = mlbPitches.filter((p) => p.batSide === 'R');

      const avgStr = Math.round((mlbPitches.filter((p) => p.isStrike).length / mlbPitches.length) * 100);
      const avgCsw = Math.round((mlbPitches.filter((p) => p.isSwingingStrike || p.isCalledStrike).length / mlbPitches.length) * 100);
      const stuffScore = clamp(Math.round(primary.veloNum ? 55 + (primary.veloNum - 91) * 5.2 : 68), 35, 97);
      const locScore = clamp(Math.round(45 + (avgStr - 55) * 1.6), 30, 97);
      const plvScore = clamp(Math.round(stuffScore * 0.45 + locScore * 0.3 + avgCsw * 1.2), 35, 98);
      const boxScore = clamp(Math.round(50 + avgCsw * 1.15), 35, 96);

      const grades = [
        { label: 'Stuff', score: stuffScore, sub: `${primary.velo} mph` },
        { label: 'Locations', score: locScore, sub: `${avgStr}% Str` },
        { label: 'Command+', score: plvScore, sub: `${avgCsw}% CSW` },
        { label: 'Box Score', score: boxScore, sub: `${mlbPitches.length} Pitches` }
      ];

      const usageRows = pitchSummary.rows.slice(0, 5).map((r) => ({
        centerLabel: `${r.code} ${r.usagePct}%`,
        leftText: `${r.lhbPct}%`,
        rightText: `${r.rhbPct}%`,
        leftPct: r.lhbPct,
        rightPct: r.rhbPct,
        leftDelta: r.lhbPct - r.usagePct,
        rightDelta: r.rhbPct - r.usagePct,
        color: r.color
      }));

      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
          ${renderScoutControls(game, false)}
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <button type="button" class="mini-btn" onclick="window.AlignIQScouting.setView('players')">← Back to ${esc(team.abbr)} Roster</button>
            <span class="status-tag ok">MLB Live Pitch Feed</span>
          </div>

          <div class="scout-header-card">
            <div class="scout-identity">
              ${player.headshot ? `<img class="scout-avatar" src="${esc(safeUrl(player.headshot))}" alt="" />` : ''}
              <div style="min-width:0;">
                <div class="scout-name">${esc(player.name)} ${esc(player.jersey)}</div>
                <div class="scout-meta">${esc(team.name)} · ${esc(player.position || 'P')} · ${esc([player.height, player.weight].filter(Boolean).join(' · '))}</div>
              </div>
            </div>
            ${teamL5Badge}
          </div>

          <div class="plv-card">
            <div class="plv-section-hdr">Skills &amp; Results</div>
            ${renderGradeStrip(grades)}
            ${renderPrimaryStrip(`Primary Pitch: ${primary.name}`, [
              { label: 'Velo', value: primary.velo },
              { label: 'Ext', value: primary.ext },
              { label: 'IVB', value: primary.ivb },
              { label: 'HB', value: primary.hb },
              { label: 'Spin', value: String(primary.spin) }
            ])}
            ${renderDivergingBars('Pitch Usage Splits', `vs LHB (${pitchSummary.lhbTotal})`, `vs RHB (${pitchSummary.rhbTotal})`, usageRows)}

            <div class="plv-visual-grid two-col">
              ${renderMlbMovementSvg(mlbPitches)}
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${renderMlbStrikeZoneSvg(lhbPitches, 'vs LHB')}
                ${renderMlbStrikeZoneSvg(rhbPitches, 'vs RHB')}
              </div>
            </div>

            <div>
              <div class="plv-section-hdr" style="margin-bottom:6px;">Pitch Type Metrics</div>
              <div class="table-scroll">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th style="text-align:right;">#</th>
                      <th style="text-align:right;">Velo</th>
                      <th style="text-align:right;">IVB</th>
                      <th style="text-align:right;">HB</th>
                      <th style="text-align:right;">Str%</th>
                      <th style="text-align:right;">SwStr%</th>
                      <th style="text-align:right;">CSW%</th>
                      <th style="text-align:right;">Grade</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${pitchSummary.rows
                      .map((r) => {
                        const gr = scoreToLetter(r.gradeNum);
                        return `<tr>
                          <td><span class="plv-color-dot" style="background:${esc(r.color)};"></span><strong>${esc(r.name)}</strong></td>
                          <td style="text-align:right;">${r.count}</td>
                          <td style="text-align:right;">${esc(r.velo)}</td>
                          <td style="text-align:right;">${esc(r.ivb)}</td>
                          <td style="text-align:right;">${esc(r.hb)}</td>
                          <td style="text-align:right;">${r.strPct}%</td>
                          <td style="text-align:right;">${r.swStrPct}%</td>
                          <td style="text-align:right;">${r.cswPct}%</td>
                          <td style="text-align:right;font-weight:900;" class="${gr.cls}">${esc(gr.letter)}</td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      `;
      return;
    }

    // Standard Multi-Sport Individual Player PLV-Style Card
    const pairs = ov.pairs;
    const byKey = ov.byKey;

    const getVal = (keys) => {
      for (const k of keys) {
        if (byKey[k.toLowerCase()] && byKey[k.toLowerCase()].val !== null) return byKey[k.toLowerCase()];
      }
      return null;
    };

    const g1 = getVal(['pts', 'avgPoints', 'yds', 'passingYards', 'g', 'avg', 'ops']) || pairs[0];
    const g2 = getVal(['fg%', 'cmp%', 's%', 'obp', 'slg', 'sv%', 'era']) || pairs[1];
    const g3 = getVal(['ast', 'reb', 'td', 'a', 'hr', 'so', 'k', 'tkl']) || pairs[2];

    const s1 = clamp(Math.round(58 + (g1?.val ? Math.min(34, Math.log10(Math.abs(g1.val) + 1) * 18) : 6)), 35, 95);
    const s2 = clamp(Math.round(g2?.val !== null && g2?.val !== undefined ? (g2.val <= 1 ? g2.val * 140 : g2.val <= 100 ? g2.val * 1.35 : 70) : 62), 35, 95);
    const s3 = clamp(Math.round(54 + (g3?.val ? Math.min(36, Math.log10(Math.abs(g3.val) + 1) * 20) : 8)), 35, 94);
    const recentWins = gl.rows.filter((r) => String(r.result).toUpperCase() === 'W').length;
    const s4 = gl.rows.length ? clamp(Math.round(45 + (recentWins / gl.rows.length) * 48), 35, 96) : 64;

    const sportGradeLabels =
      game.sport === 'basketball'
        ? ['Scoring', 'Efficiency', 'Playmaking', 'L5 Form']
        : game.sport === 'football'
          ? ['Production', 'Efficiency', 'Explosive', 'Form']
          : game.sport === 'hockey'
            ? ['Offense', 'Shot Gen', 'Impact', 'Form']
            : game.sport === 'baseball'
              ? ['Contact', 'Power/Cmd', 'Plate Disc', 'Form']
              : ['Attack', 'Efficiency', 'Creation', 'Form'];

    const grades = [
      { label: sportGradeLabels[0], score: s1, sub: g1 ? `${g1.display} ${g1.label}` : 'Season' },
      { label: sportGradeLabels[1], score: s2, sub: g2 ? `${g2.display} ${g2.label}` : 'Rate' },
      { label: sportGradeLabels[2], score: s3, sub: g3 ? `${g3.display} ${g3.label}` : 'Impact' },
      { label: sportGradeLabels[3], score: s4, sub: gl.rows.length ? `L${gl.rows.length} Log` : 'Trend' }
    ];

    const leftSplit = sp.vsLeft || sp.homeRow;
    const rightSplit = sp.vsRight || sp.awayRow;
    const leftTitle = sp.vsLeft ? 'vs Left' : 'Home';
    const rightTitle = sp.vsRight ? 'vs Right' : 'Away';

    const splitRows = [];
    if (leftSplit?.stats && rightSplit?.stats) {
      const spLabels = sp.labels || [];
      for (let i = 0; i < Math.min(spLabels.length, leftSplit.stats.length, rightSplit.stats.length); i++) {
        if (splitRows.length >= 4) break;
        const lv = toNum(leftSplit.stats[i], null);
        const rv = toNum(rightSplit.stats[i], null);
        if (lv === null || rv === null) continue;
        const maxV = Math.max(Math.abs(lv), Math.abs(rv), 0.1);
        splitRows.push({
          centerLabel: spLabels[i],
          leftText: String(leftSplit.stats[i]),
          rightText: String(rightSplit.stats[i]),
          leftPct: clamp((Math.abs(lv) / maxV) * 86, 10, 96),
          rightPct: clamp((Math.abs(rv) / maxV) * 86, 10, 96),
          leftDelta: lv - rv,
          rightDelta: rv - lv,
          color: ['#fb7185', '#38bdf8', '#a78bfa', '#00d285'][splitRows.length % 4]
        });
      }
    }

    const logCols = gl.labels.slice(0, 6);
    const radarPairs = pairs.slice(0, 6);
    const radarLabels = radarPairs.length >= 3 ? radarPairs.map((p) => p.label) : ['Production', 'Efficiency', 'Usage', 'Consistency', 'Splits', 'Form'];
    const radarVals = radarPairs.length >= 3
      ? radarPairs.map((p, idx) => clamp(Math.round(52 + (p.val ? Math.min(40, Math.log10(Math.abs(p.val) + 1.2) * 22) : 10) - idx * 2), 30, 96))
      : [s1, s2, s3, s4, 65, 68];

    const logSparkBadges = gl.rows
      .slice(0, 5)
      .map((r) => {
        const isW = String(r.result).toUpperCase() === 'W';
        return `<span class="status-tag ${isW ? 'ok' : 'out'}" title="${esc(r.opp)} (${esc(r.score)})">${esc(r.result || '—')}</span>`;
      })
      .join(' ');

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
        ${renderScoutControls(game, false)}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <button type="button" class="mini-btn" onclick="window.AlignIQScouting.setView('players')">← Back to ${esc(team.abbr)} Roster</button>
          <div style="display:flex;align-items:center;gap:5px;">
            ${renderPlayerAvailabilityPill(player.status)}
            <span class="status-tag info">ESPN Live Stats</span>
          </div>
        </div>

        <div class="scout-header-card">
          <div class="scout-identity">
            ${
              player.headshot
                ? `<img class="scout-avatar" src="${esc(safeUrl(player.headshot))}" alt="" />`
                : `<div class="scout-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:900;">${esc(player.position || 'P')}</div>`
            }
            <div style="min-width:0;">
              <div class="scout-name">${esc(player.name)} ${esc(player.jersey)}</div>
              <div class="scout-meta">${esc(team.name)} · ${esc(player.position || 'Active')} · ${esc([player.height, player.weight, player.experience].filter(Boolean).join(' · ') || 'Season Profile')}</div>
            </div>
          </div>
          ${teamL5Badge}
        </div>

        <div class="plv-card">
          <div class="plv-section-hdr">Player Skills &amp; Form Grades</div>
          ${renderGradeStrip(grades)}
          ${renderPrimaryStrip(
            'Season Statistical Profile',
            pairs.slice(0, 6).map((p) => ({ label: p.label, value: p.display }))
          )}
          ${
            splitRows.length
              ? renderDivergingBars('Situational Split Comparison', leftTitle, rightTitle, splitRows)
              : ''
          }

          <div class="chart-panel">
            <div class="dossier-card-title" style="margin-bottom:4px;">
              <span>Player Skill Radar (${esc(player.shortName)})</span>
              <span style="font-size:10px;color:var(--text-muted);">Normalized Index</span>
            </div>
            <div class="plv-radar-wrap"><canvas id="scout-player-radar"></canvas></div>
          </div>

          <div>
            <div class="dossier-card-title" style="margin-bottom:6px;">
              <span>Recent Game Log (${gl.rows.length})</span>
              ${logSparkBadges ? `<div style="display:flex;gap:4px;">${logSparkBadges}</div>` : ''}
            </div>
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Matchup</th>
                    <th>Res</th>
                    ${logCols.map((c) => `<th style="text-align:right;">${esc(c)}</th>`).join('')}
                  </tr>
                </thead>
                <tbody>
                  ${
                    gl.rows.length
                      ? gl.rows
                          .map(
                            (r) => `<tr>
                              <td style="white-space:nowrap;">${esc(r.date || '—')}</td>
                              <td style="white-space:nowrap;"><strong>${esc(r.opp)}</strong></td>
                              <td><span class="status-tag ${String(r.result).toUpperCase() === 'W' ? 'ok' : 'out'}">${esc(r.result || '—')}</span></td>
                              ${logCols
                                .map((_, idx) => `<td style="text-align:right;">${esc(r.stats[idx] ?? '—')}</td>`)
                                .join('')}
                            </tr>`
                          )
                          .join('')
                      : '<tr><td colspan="9" style="color:var(--text-muted);">No recent game log entries returned by ESPN for this athlete yet.</td></tr>'
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    renderRadarChart('scout-player-radar', radarLabels, { label: player.shortName, values: radarVals }, null);
  }

  // --- PUBLIC CONTROLLER ---

  async function renderCurrent() {
    if (!state.container || !state.game) return;
    destroyCharts();
    const g = state.game;
    const isCombat = Boolean(g.isCombat || g.isMma || COMBAT_LEAGUES.has(g.league));

    if (isCombat) {
      await renderCombatScouting(state.container, g);
      return;
    }

    if (state.view === 'player' && state.selectedPlayer) {
      await renderPlayerScoutCard(state.container, g, state.selectedPlayer);
    } else if (state.view === 'players') {
      await renderRosterView(state.container, g);
    } else {
      await renderTeamView(state.container, g);
    }
  }

  global.AlignIQScouting = {
    destroyCharts,
    async renderScoutingTab(containerEl, game, summary, options = {}) {
      state.container = containerEl;
      state.game = game;
      state.summary = summary || null;
      state.side = options.initialSide || state.side || 'away';
      state.view = options.initialView || (game.isCombat || game.isMma || COMBAT_LEAGUES.has(game.league) ? 'fighter' : 'team');
      state.selectedPlayer = null;
      state.rosterQuery = '';
      await renderCurrent();
    },
    setSide(side) {
      if (side !== 'away' && side !== 'home') return;
      state.side = side;
      state.selectedPlayer = null;
      if (state.view === 'player') state.view = 'players';
      renderCurrent();
    },
    setView(view) {
      state.view = view;
      if (view !== 'player') state.selectedPlayer = null;
      renderCurrent();
    },
    filterRoster(q) {
      state.rosterQuery = String(q || '');
      renderCurrent();
    },
    async openPlayer(playerId) {
      if (!state.game) return;
      const team = state.side === 'home' ? state.game.home : state.game.away;
      const roster = await fetchTeamRoster(state.game, team.id);
      const found = roster.find((p) => String(p.id) === String(playerId));
      if (!found) return;
      state.selectedPlayer = found;
      state.view = 'player';
      renderCurrent();
    }
  };
})(window);