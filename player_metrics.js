// player_metrics.js — AlignIQ Scouting, PLV Grading, H2H Opponent Averages, Fighters DB & Prop Hit-Rate Engine (v14.1)
// Powers Team/Player/Fighter/Esports Scout Cards, H2H vs-Opponent Averages, 6-axis Chart.js radars,
// diverging split bars, fighters.json enrichment, and Outlier-style L5/L10 player prop hit-rate bar charts.
// 100% free ESPN endpoints & local artifacts (zero Odds API credits).

(function (global) {
  'use strict';

  const MODULE_VERSION = '19.0';

  const ESPN_PATHS = {
    NBA:   'basketball/nba',
    WNBA:  'basketball/wnba',
    NCAAB: 'basketball/mens-college-basketball',
    NCAAW: 'basketball/womens-college-basketball',
    NFL:   'football/nfl',
    NCAAF: 'football/college-football',
    NHL:   'hockey/nhl',
    MLB:   'baseball/mlb',
    EPL:        'soccer/eng.1',
    MLS:        'soccer/usa.1',
    UCL:        'soccer/uefa.champions',
    SERIE_A:    'soccer/ita.1',
    LA_LIGA:    'soccer/esp.1',
    BUNDESLIGA: 'soccer/ger.1',
    LIGUE_1:    'soccer/fra.1',
    LIGA_MX:    'soccer/mex.1',
    UFC:        'mma/ufc',
    PFL:        'mma/pfl',
    NBA1Q:      'basketball/nba',
    NFL1H:      'football/nfl',
    NFL1Q:      'football/nfl'
  };

  const ESPORTS_LEAGUES = new Set(['ESPORTS', 'LOL', 'CS2', 'VALORANT', 'DOTA2', 'COD', 'RL']);
  const SPECIALTY_MARKET_LEAGUES = new Set(['TT', 'BAD', 'TENNIS', 'PGA', 'EUROGOLF', 'CRICKET']);

  // League-calibrated team scoring baselines so NCAAW/NCAAB teams aren't graded on NBA scales
  const TEAM_BASELINES = {
    NBA:   { ppg: [104, 122], fg: [43, 51], tp: [32, 40], rpg: [39, 49], apg: [22, 30], tov: [11, 17] },
    WNBA:  { ppg: [74, 90],   fg: [40, 48], tp: [30, 38], rpg: [31, 40], apg: [17, 24], tov: [11, 16] },
    NCAAB: { ppg: [64, 84],   fg: [40, 50], tp: [30, 39], rpg: [31, 42], apg: [11, 18], tov: [9, 15]  },
    NCAAW: { ppg: [56, 79],   fg: [37, 48], tp: [27, 37], rpg: [32, 44], apg: [11, 18], tov: [12, 19] },
    NFL:   { ppg: [16, 30],   ypg: [280, 410], pass: [180, 285], rush: [85, 160], tov: [0.6, 2.0] },
    NCAAF: { ppg: [18, 40],   ypg: [310, 490], pass: [180, 320], rush: [100, 220], tov: [0.8, 2.2] },
    NHL:   { gpg: [2.3, 3.8], sog: [25, 35], pp: [15, 28], pk: [74, 86], sv: [0.885, 0.922] },
    MLB:   { rpg: [3.6, 5.4], avg: [0.225, 0.270], ops: [0.660, 0.785], era: [3.20, 4.95], whip: [1.10, 1.42] },
    EPL:        { gpg: [0.9, 2.3], sog: [3.2, 6.8], poss: [42, 63], pass: [74, 89] },
    MLS:        { gpg: [1.0, 2.2], sog: [3.4, 6.6], poss: [43, 60], pass: [73, 86] },
    UCL:        { gpg: [1.0, 2.5], sog: [3.4, 7.0], poss: [42, 64], pass: [76, 90] },
    SERIE_A:    { gpg: [0.9, 2.2], sog: [3.1, 6.5], poss: [42, 62], pass: [75, 89] },
    LA_LIGA:    { gpg: [0.9, 2.2], sog: [3.1, 6.5], poss: [42, 63], pass: [75, 89] },
    BUNDESLIGA: { gpg: [1.1, 2.5], sog: [3.5, 7.0], poss: [42, 62], pass: [74, 88] },
    LIGUE_1:    { gpg: [0.9, 2.3], sog: [3.1, 6.6], poss: [42, 62], pass: [75, 89] },
    LIGA_MX:    { gpg: [1.0, 2.3], sog: [3.2, 6.6], poss: [43, 61], pass: [73, 86] }
  };

  // Zero-anchored player stat ceilings so low-usage bench lines grade accurately (D/F instead of B-)
  const PLAYER_BASELINES = {
    NBA:   { pts: [0, 28], reb: [0, 11], ast: [0, 8.5], fg: [36, 56], tp: [24, 43], stl: [0, 2.0], blk: [0, 2.2] },
    WNBA:  { pts: [0, 22], reb: [0, 10], ast: [0, 7.0], fg: [36, 54], tp: [24, 42], stl: [0, 2.0], blk: [0, 2.0] },
    NCAAB: { pts: [0, 20], reb: [0, 9.5], ast: [0, 6.0], fg: [36, 55], tp: [25, 42], stl: [0, 2.0], blk: [0, 2.2] },
    NCAAW: { pts: [0, 20], reb: [0, 10], ast: [0, 6.0], fg: [35, 54], tp: [24, 41], stl: [0, 2.2], blk: [0, 2.2] },
    NFL:   { passYds: [0, 285], rushYds: [0, 95], recYds: [0, 90], td: [0, 2.0] },
    NCAAF: { passYds: [0, 300], rushYds: [0, 105], recYds: [0, 95], td: [0, 2.2] },
    NHL:   { pts: [0, 1.2], goals: [0, 0.55], ast: [0, 0.75], sog: [0, 3.8] },
    MLB:   { avg: [0.190, 0.315], ops: [0.580, 0.940], hr: [0, 38], rbi: [0, 105], era: [2.40, 5.40], whip: [0.95, 1.50] }
  };

  const _cache = new Map();
  const _charts = new Map();
  let _fightersDbPromise = null;
  let _fightersIndex = null;

  // --- ESCAPING & NUMERIC UTILITIES ---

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
    const cleaned = typeof v === 'string' ? v.replace(/[,%]/g, '').trim() : v;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(v, lo = 0, hi = 100) {
    const n = toNum(v, lo);
    return Math.max(lo, Math.min(hi, n));
  }

  function normKey(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function oppMatches(candAbbr, candName, oppTeam) {
    if (!oppTeam) return false;
    const targetAbbr = String(oppTeam.abbr || '').toUpperCase().trim();
    const cAbbr = String(candAbbr || '').toUpperCase().trim();
    if (targetAbbr && cAbbr && targetAbbr === cAbbr) return true;

    const targetName = normKey(oppTeam.name || oppTeam.short || '');
    const cName = normKey(candName || '');
    if (targetName && cName && (targetName === cName || targetName.includes(cName) || cName.includes(targetName))) {
      return true;
    }
    return false;
  }

  function metricScore(val, min, max, invert = false) {
    const n = toNum(val, null);
    if (n === null || max <= min) return 45;
    let ratio = (n - min) / (max - min);
    if (invert) ratio = 1 - ratio;
    return Math.round(clamp(ratio * 100, 5, 99));
  }

  function scoreToGrade(score) {
    const s = toNum(score, 50);
    if (s >= 92) return { letter: 'A+', cls: 'grade-a' };
    if (s >= 84) return { letter: 'A',  cls: 'grade-a' };
    if (s >= 77) return { letter: 'A-', cls: 'grade-a' };
    if (s >= 70) return { letter: 'B+', cls: 'grade-b' };
    if (s >= 62) return { letter: 'B',  cls: 'grade-b' };
    if (s >= 54) return { letter: 'B-', cls: 'grade-b' };
    if (s >= 46) return { letter: 'C+', cls: 'grade-c' };
    if (s >= 38) return { letter: 'C',  cls: 'grade-c' };
    if (s >= 30) return { letter: 'C-', cls: 'grade-c' };
    if (s >= 20) return { letter: 'D',  cls: 'grade-d' };
    return { letter: 'F', cls: 'grade-d' };
  }

  function destroyCharts(prefix = '') {
    for (const [key, inst] of _charts.entries()) {
      if (!prefix || key.startsWith(prefix)) {
        try { inst.destroy(); } catch {}
        _charts.delete(key);
      }
    }
  }

  async function fetchJsonCached(url, ttlMs = 10 * 60 * 1000) {
    const now = Date.now();
    const hit = _cache.get(url);
    if (hit && now - hit.at < ttlMs) return hit.data;
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      _cache.set(url, { data, at: now });
      return data;
    } catch {
      return null;
    }
  }

  // --- FIGHTERS.JSON DATABASE (REAL REACH, STANCE, WEIGHT CUT & FIGHT IQ) ---

  async function loadFightersDb() {
    if (_fightersIndex) return _fightersIndex;
    if (!_fightersDbPromise) {
      _fightersDbPromise = fetch('./fighters.json?v=' + Date.now(), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
          const map = new Map();
          const list = Array.isArray(raw)
            ? raw
            : Array.isArray(raw?.fighters)
              ? raw.fighters
              : raw && typeof raw === 'object'
                ? Object.entries(raw).map(([k, v]) => (typeof v === 'object' && v ? { name: k, ...v } : null)).filter(Boolean)
                : [];
          for (const f of list) {
            const name = f?.name || f?.fullName || f?.fighter || '';
            const key = normKey(name);
            if (key) map.set(key, f);
          }
          _fightersIndex = map;
          return map;
        })
        .catch(() => {
          _fightersIndex = new Map();
          return _fightersIndex;
        });
    }
    return _fightersDbPromise;
  }

  async function lookupFighter(name) {
    const db = await loadFightersDb();
    const key = normKey(name);
    if (!key) return null;
    if (db.has(key)) return db.get(key);
    const parts = key.split(' ');
    const last = parts[parts.length - 1];
    if (last && last.length >= 3) {
      for (const [k, v] of db.entries()) {
        if (k.endsWith(' ' + last) && k[0] === key[0]) return v;
      }
    }
    return null;
  }

  // --- ESPN TEAM STATS, ROSTER & TEAM H2H VS-OPPONENT FETCHERS ---

  function extractStatMap(statsJson) {
    const map = {};
    const cats =
      statsJson?.results?.stats?.categories ||
      statsJson?.splits?.categories ||
      statsJson?.statistics?.splits?.categories ||
      statsJson?.categories ||
      [];

    for (const cat of cats) {
      for (const st of cat?.stats || []) {
        const name = String(st?.name || '').toLowerCase().trim();
        const abbr = String(st?.abbreviation || '').toLowerCase().trim();
        const val = toNum(st?.value, toNum(st?.displayValue, null));
        const disp = String(st?.displayValue ?? (val !== null ? val : '')).trim();
        if (name && val !== null) map[name] = { val, disp, label: st.displayName || st.shortDisplayName || st.name };
        if (abbr && val !== null && !map[abbr]) map[abbr] = { val, disp, label: st.displayName || st.shortDisplayName || st.abbreviation };
      }
    }
    return map;
  }

  function pickStat(map, keys, fallback = null) {
    for (const k of keys) {
      const hit = map[k.toLowerCase()];
      if (hit && hit.val !== null) return hit.val;
    }
    return fallback;
  }

  async function fetchTeamBundle(league, teamId) {
    const path = ESPN_PATHS[String(league || '').toUpperCase()];
    if (!path || !teamId) return { stats: {}, roster: [], leaders: [] };
    const ssKey = `aligniq_tb_v1:${path}:${teamId}`;
    try {
      const hit = JSON.parse(sessionStorage.getItem(ssKey) || 'null');
      if (hit && hit.ts && Date.now() - hit.ts < 900000 && hit.data) return hit.data;
    } catch {}

    const statsUrl = `https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${teamId}/statistics`;
    const rosterUrl = `https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${teamId}/roster`;
    const teamUrl = `https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${teamId}`;

    const [statsRaw, rosterRaw, teamRaw] = await Promise.all([
      fetchJsonCached(statsUrl),
      fetchJsonCached(rosterUrl),
      fetchJsonCached(teamUrl)
    ]);

    const stats = extractStatMap(statsRaw || {});
    const athletesRaw = rosterRaw?.athletes || [];
    const roster = [];
    for (const item of athletesRaw) {
      if (Array.isArray(item?.items)) {
        for (const a of item.items) roster.push(a);
      } else if (item && item.id) {
        roster.push(item);
      }
    }

    const leaders = [];
    const rawLeaders = teamRaw?.team?.leaders || teamRaw?.leaders || [];
    for (const cat of rawLeaders) {
      const top = cat?.leaders?.[0];
      if (!top) continue;
      const catShort = String(cat.shortDisplayName || cat.abbreviation || cat.displayName || '').trim();
      const rawVal = String(top.displayValue || '').trim();
      const unit = inferLeaderUnit(catShort, rawVal);
      leaders.push({
        id: top?.athlete?.id || '',
        name: top?.athlete?.displayName || top?.athlete?.shortName || '',
        headshot: top?.athlete?.headshot?.href || '',
        position: top?.athlete?.position?.abbreviation || '',
        category: catShort,
        displayValue: unit && !rawVal.toUpperCase().includes(unit) ? `${rawVal} ${unit}` : rawVal
      });
    }

    const bundle = {
      stats,
      roster: roster.slice(0, 28),
      leaders: leaders.slice(0, 6),
      record: teamRaw?.team?.record?.items?.[0]?.summary || ''
    };
    try {
      sessionStorage.setItem(ssKey, JSON.stringify({ ts: Date.now(), data: bundle }));
    } catch {}
    return bundle;
  }

  async function fetchTeamH2HVsOpponent(league, teamId, oppTeam) {
    const path = ESPN_PATHS[String(league || '').toUpperCase()];
    if (!path || !teamId || !oppTeam) {
      return { sampleSize: 0, wins: 0, losses: 0, ties: 0, avgFor: null, avgAgainst: null, avgMargin: null, meetings: [] };
    }

    const schedUrl = `https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${teamId}/schedule`;
    const raw = await fetchJsonCached(schedUrl, 15 * 60 * 1000);
    const events = Array.isArray(raw?.events) ? raw.events : [];

    const meetings = [];
    for (const ev of events) {
      const comp = ev?.competitions?.[0];
      if (!comp) continue;
      const completed = Boolean(comp.status?.type?.completed) || String(comp.status?.type?.state || '').toLowerCase() === 'post';
      if (!completed) continue;

      const competitors = comp.competitors || [];
      if (competitors.length < 2) continue;

      const selfC = competitors.find((c) => String(c.team?.id || c.id || '') === String(teamId));
      const oppC = competitors.find((c) => c !== selfC);
      if (!selfC || !oppC) continue;

      const oppIdMatch = oppTeam.id && String(oppC.team?.id || oppC.id || '') === String(oppTeam.id);
      const oppNameMatch = oppMatches(oppC.team?.abbreviation, oppC.team?.displayName || oppC.team?.shortDisplayName, oppTeam);
      if (!oppIdMatch && !oppNameMatch) continue;

      const ptsFor = toNum(selfC.score?.value ?? selfC.score, null);
      const ptsAgainst = toNum(oppC.score?.value ?? oppC.score, null);
      if (ptsFor === null || ptsAgainst === null) continue;

      const result = ptsFor > ptsAgainst ? 'W' : ptsFor < ptsAgainst ? 'L' : 'T';
      meetings.push({
        date: String(ev.date || comp.date || '').slice(0, 10),
        result,
        ptsFor,
        ptsAgainst,
        homeAway: String(selfC.homeAway || '').toLowerCase() === 'home' ? 'vs' : '@'
      });
    }

    meetings.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const n = meetings.length;
    if (!n) {
      return { sampleSize: 0, wins: 0, losses: 0, ties: 0, avgFor: null, avgAgainst: null, avgMargin: null, meetings: [] };
    }

    const wins = meetings.filter((m) => m.result === 'W').length;
    const losses = meetings.filter((m) => m.result === 'L').length;
    const ties = meetings.filter((m) => m.result === 'T').length;
    const avgFor = Math.round((meetings.reduce((a, m) => a + m.ptsFor, 0) / n) * 10) / 10;
    const avgAgainst = Math.round((meetings.reduce((a, m) => a + m.ptsAgainst, 0) / n) * 10) / 10;
    const avgMargin = Math.round((avgFor - avgAgainst) * 10) / 10;

    return {
      sampleSize: n,
      wins,
      losses,
      ties,
      avgFor,
      avgAgainst,
      avgMargin,
      meetings: meetings.slice(0, 5)
    };
  }

  function renderTeamH2HBoxHTML(teamLabel, oppLabel, h2h, league) {
    const lg = String(league || '').toUpperCase();
    const unit = lg === 'MLB' ? 'RPG' : (lg === 'NHL' || lg === 'EPL' || lg === 'MLS') ? 'GPG' : 'PPG';

    if (!h2h || h2h.sampleSize === 0) {
      return `
        <div class="h2h-opp-box">
          <div class="dossier-card-title">
            <span>${esc(teamLabel)} vs. ${esc(oppLabel)} Averages</span>
            <span class="status-tag info">n = 0</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);">
            No prior completed head-to-head meetings in this season's ESPN schedule window.
          </div>
        </div>`;
    }

    const recStr = `${h2h.wins}-${h2h.losses}${h2h.ties ? `-${h2h.ties}` : ''}`;
    const marginStr = `${h2h.avgMargin > 0 ? '+' : ''}${h2h.avgMargin.toFixed(1)}`;
    const marginClr = h2h.avgMargin > 0 ? 'var(--accent)' : h2h.avgMargin < 0 ? 'var(--rose)' : 'var(--text)';

    return `
      <div class="h2h-opp-box">
        <div class="dossier-card-title">
          <span>${esc(teamLabel)} vs. ${esc(oppLabel)} Averages</span>
          <span class="status-tag ok tnum">n = ${h2h.sampleSize} (${recStr})</span>
        </div>
        <div class="plv-primary-strip">
          <div class="plv-stat-cell"><span>H2H REC</span><strong class="tnum">${esc(recStr)}</strong></div>
          <div class="plv-stat-cell"><span>AVG ${unit}</span><strong class="tnum">${h2h.avgFor.toFixed(1)}</strong></div>
          <div class="plv-stat-cell"><span>ALLOWED</span><strong class="tnum">${h2h.avgAgainst.toFixed(1)}</strong></div>
          <div class="plv-stat-cell"><span>AVG MARGIN</span><strong class="tnum" style="color:${marginClr};">${marginStr}</strong></div>
        </div>
        <div class="h2h-meeting-list">
          ${h2h.meetings
            .map(
              (m) => `
              <div class="h2h-meeting-row tnum">
                <span>${esc(m.date)} · ${esc(m.homeAway)} ${esc(oppLabel)}</span>
                <strong style="color:${m.result === 'W' ? 'var(--accent)' : m.result === 'L' ? 'var(--rose)' : 'var(--text)'};">${m.result} ${m.ptsFor}-${m.ptsAgainst}</strong>
              </div>`
            )
            .join('')}
        </div>
      </div>`;
  }

  function inferLeaderUnit(category, displayVal) {
    if (!displayVal || /[a-zA-Z%]/.test(displayVal)) return '';
    const c = String(category || '').toLowerCase();
    if (c.includes('point') || c === 'pts' || c === 'ppg') return 'PPG';
    if (c.includes('rebound') || c === 'reb' || c === 'rpg') return 'RPG';
    if (c.includes('assist') || c === 'ast' || c === 'apg') return 'APG';
    if (c.includes('steal') || c === 'stl') return 'SPG';
    if (c.includes('block') || c === 'blk') return 'BPG';
    if (c.includes('yard') || c === 'yds') return 'YDS';
    if (c.includes('goal')) return 'G';
    return '';
  }

  // --- TEAM SCOUTING EVALUATION ---

  function buildBasketballProfile(league, stats, oppStats) {
    const base = TEAM_BASELINES[league] || TEAM_BASELINES.NBA;
    const ppg = pickStat(stats, ['avgpoints', 'pointspergame', 'ppg', 'pts'], null);
    const fg  = pickStat(stats, ['fieldgoalpct', 'fg%', 'fgpct'], null);
    const tp  = pickStat(stats, ['threepointfieldgoalpct', '3p%', '3ptpct'], null);
    const rpg = pickStat(stats, ['avgrebounds', 'reboundspergame', 'rpg', 'reb'], null);
    const apg = pickStat(stats, ['avgassists', 'assistspergame', 'apg', 'ast'], null);
    const tov = pickStat(stats, ['avgturnovers', 'turnoverspergame', 'tov', 'to'], null);

    const oppPpg = pickStat(oppStats, ['avgpoints', 'pointspergame', 'ppg', 'pts'], null);
    const oppFg  = pickStat(oppStats, ['fieldgoalpct', 'fg%', 'fgpct'], null);
    const oppTp  = pickStat(oppStats, ['threepointfieldgoalpct', '3p%', '3ptpct'], null);
    const oppRpg = pickStat(oppStats, ['avgrebounds', 'reboundspergame', 'rpg', 'reb'], null);
    const oppApg = pickStat(oppStats, ['avgassists', 'assistspergame', 'apg', 'ast'], null);
    const oppTov = pickStat(oppStats, ['avgturnovers', 'turnoverspergame', 'tov', 'to'], null);

    const teamAxes = [
      metricScore(ppg, base.ppg[0], base.ppg[1]),
      metricScore(fg,  base.fg[0],  base.fg[1]),
      metricScore(tp,  base.tp[0],  base.tp[1]),
      metricScore(rpg, base.rpg[0], base.rpg[1]),
      metricScore(apg, base.apg[0], base.apg[1]),
      metricScore(tov, base.tov[0], base.tov[1], true)
    ];

    const oppAxes = [
      metricScore(oppPpg, base.ppg[0], base.ppg[1]),
      metricScore(oppFg,  base.fg[0],  base.fg[1]),
      metricScore(oppTp,  base.tp[0],  base.tp[1]),
      metricScore(oppRpg, base.rpg[0], base.rpg[1]),
      metricScore(oppApg, base.apg[0], base.apg[1]),
      metricScore(oppTov, base.tov[0], base.tov[1], true)
    ];

    const offScore = Math.round(teamAxes[0] * 0.45 + teamAxes[1] * 0.35 + teamAxes[2] * 0.20);
    const effScore = Math.round(teamAxes[1] * 0.55 + teamAxes[2] * 0.45);
    const glassScore = teamAxes[3];
    const careScore = Math.round(teamAxes[4] * 0.5 + teamAxes[5] * 0.5);

    const splits = [
      { label: 'PPG',   left: ppg, right: oppPpg, fmt: (v) => v.toFixed(1), max: base.ppg[1] },
      { label: 'FG%',   left: fg,  right: oppFg,  fmt: (v) => v.toFixed(1) + '%', max: 60 },
      { label: '3P%',   left: tp,  right: oppTp,  fmt: (v) => v.toFixed(1) + '%', max: 48 },
      { label: 'Reb',   left: rpg, right: oppRpg, fmt: (v) => v.toFixed(1), max: base.rpg[1] + 4 },
      { label: 'Ast',   left: apg, right: oppApg, fmt: (v) => v.toFixed(1), max: base.apg[1] + 4 },
      { label: 'TOV',   left: tov, right: oppTov, fmt: (v) => v.toFixed(1), max: base.tov[1] + 4, invert: true }
    ].filter((r) => r.left !== null || r.right !== null);

    return {
      grades: [
        { label: 'Offense', score: offScore, sub: ppg !== null ? `${ppg.toFixed(1)} PPG` : '—' },
        { label: 'Shooting', score: effScore, sub: fg !== null ? `${fg.toFixed(1)}% FG` : '—' },
        { label: 'Glass', score: glassScore, sub: rpg !== null ? `${rpg.toFixed(1)} RPG` : '—' },
        { label: 'Ball Care', score: careScore, sub: tov !== null ? `${tov.toFixed(1)} TOV` : '—' }
      ],
      radarLabels: ['Scoring', 'FG%', '3P%', 'Rebounds', 'Playmaking', 'Ball Care'],
      teamAxes,
      oppAxes,
      splits,
      primaryStrip: [
        { label: 'PPG', val: ppg !== null ? ppg.toFixed(1) : '—' },
        { label: 'FG%', val: fg !== null ? `${fg.toFixed(1)}%` : '—' },
        { label: '3P%', val: tp !== null ? `${tp.toFixed(1)}%` : '—' },
        { label: 'RPG', val: rpg !== null ? rpg.toFixed(1) : '—' },
        { label: 'APG', val: apg !== null ? apg.toFixed(1) : '—' },
        { label: 'TOV', val: tov !== null ? tov.toFixed(1) : '—' }
      ]
    };
  }

  function buildGenericTeamProfile(league, stats, oppStats) {
    const lg = String(league || '').toUpperCase();
    if (['NBA', 'WNBA', 'NCAAB', 'NCAAW'].includes(lg)) {
      return buildBasketballProfile(lg, stats, oppStats);
    }

    const base = TEAM_BASELINES[lg] || TEAM_BASELINES.NFL;

    if (lg === 'NFL' || lg === 'NCAAF') {
      const ppg = pickStat(stats, ['totalpointspergame', 'pointspergame', 'ppg'], null);
      const ypg = pickStat(stats, ['totalyardspergame', 'yardspergame', 'nettotalyardspergame'], null);
      const pass = pickStat(stats, ['netpassingyardspergame', 'passingyardspergame'], null);
      const rush = pickStat(stats, ['rushingyardspergame'], null);
      const tov = pickStat(stats, ['turnoverspergame', 'totalgiveaways'], null);

      const oppPpg = pickStat(oppStats, ['totalpointspergame', 'pointspergame', 'ppg'], null);
      const oppYpg = pickStat(oppStats, ['totalyardspergame', 'yardspergame', 'nettotalyardspergame'], null);
      const oppPass = pickStat(oppStats, ['netpassingyardspergame', 'passingyardspergame'], null);
      const oppRush = pickStat(oppStats, ['rushingyardspergame'], null);
      const oppTov = pickStat(oppStats, ['turnoverspergame', 'totalgiveaways'], null);

      const teamAxes = [
        metricScore(ppg, base.ppg[0], base.ppg[1]),
        metricScore(ypg, base.ypg[0], base.ypg[1]),
        metricScore(pass, base.pass[0], base.pass[1]),
        metricScore(rush, base.rush[0], base.rush[1]),
        metricScore(tov, base.tov[0], base.tov[1], true)
      ];
      const oppAxes = [
        metricScore(oppPpg, base.ppg[0], base.ppg[1]),
        metricScore(oppYpg, base.ypg[0], base.ypg[1]),
        metricScore(oppPass, base.pass[0], base.pass[1]),
        metricScore(oppRush, base.rush[0], base.rush[1]),
        metricScore(oppTov, base.tov[0], base.tov[1], true)
      ];

      return {
        grades: [
          { label: 'Scoring', score: teamAxes[0], sub: ppg !== null ? `${ppg.toFixed(1)} PPG` : '—' },
          { label: 'Total Yds', score: teamAxes[1], sub: ypg !== null ? `${Math.round(ypg)} YPG` : '—' },
          { label: 'Passing', score: teamAxes[2], sub: pass !== null ? `${Math.round(pass)} YPG` : '—' },
          { label: 'Rushing', score: teamAxes[3], sub: rush !== null ? `${Math.round(rush)} YPG` : '—' }
        ],
        radarLabels: ['Scoring', 'Total Yds', 'Passing', 'Rushing', 'Ball Care'],
        teamAxes,
        oppAxes,
        splits: [
          { label: 'PPG', left: ppg, right: oppPpg, fmt: (v) => v.toFixed(1), max: base.ppg[1] + 5 },
          { label: 'YPG', left: ypg, right: oppYpg, fmt: (v) => String(Math.round(v)), max: base.ypg[1] + 40 },
          { label: 'Pass', left: pass, right: oppPass, fmt: (v) => String(Math.round(v)), max: base.pass[1] + 35 },
          { label: 'Rush', left: rush, right: oppRush, fmt: (v) => String(Math.round(v)), max: base.rush[1] + 30 }
        ].filter((r) => r.left !== null || r.right !== null),
        primaryStrip: [
          { label: 'PPG', val: ppg !== null ? ppg.toFixed(1) : '—' },
          { label: 'YPG', val: ypg !== null ? String(Math.round(ypg)) : '—' },
          { label: 'PASS', val: pass !== null ? String(Math.round(pass)) : '—' },
          { label: 'RUSH', val: rush !== null ? String(Math.round(rush)) : '—' }
        ]
      };
    }

    if (lg === 'NHL') {
      const gpg = pickStat(stats, ['avggoals', 'goalspergame'], null);
      const sog = pickStat(stats, ['avgshots', 'shotspergame'], null);
      const pp  = pickStat(stats, ['powerplaypct', 'pp%'], null);
      const pk  = pickStat(stats, ['penaltykillpct', 'pk%'], null);
      const sv  = pickStat(stats, ['savepct', 'sv%'], null);

      const oppGpg = pickStat(oppStats, ['avggoals', 'goalspergame'], null);
      const oppSog = pickStat(oppStats, ['avgshots', 'shotspergame'], null);
      const oppPp  = pickStat(oppStats, ['powerplaypct', 'pp%'], null);
      const oppPk  = pickStat(oppStats, ['penaltykillpct', 'pk%'], null);
      const oppSv  = pickStat(oppStats, ['savepct', 'sv%'], null);

      const teamAxes = [
        metricScore(gpg, base.gpg[0], base.gpg[1]),
        metricScore(sog, base.sog[0], base.sog[1]),
        metricScore(pp, base.pp[0], base.pp[1]),
        metricScore(pk, base.pk[0], base.pk[1]),
        metricScore(sv, base.sv[0], base.sv[1])
      ];
      const oppAxes = [
        metricScore(oppGpg, base.gpg[0], base.gpg[1]),
        metricScore(oppSog, base.sog[0], base.sog[1]),
        metricScore(oppPp, base.pp[0], base.pp[1]),
        metricScore(oppPk, base.pk[0], base.pk[1]),
        metricScore(oppSv, base.sv[0], base.sv[1])
      ];

      return {
        grades: [
          { label: 'Goals', score: teamAxes[0], sub: gpg !== null ? `${gpg.toFixed(2)} GPG` : '—' },
          { label: 'Shots', score: teamAxes[1], sub: sog !== null ? `${sog.toFixed(1)} SOG` : '—' },
          { label: 'Power Play', score: teamAxes[2], sub: pp !== null ? `${pp.toFixed(1)}%` : '—' },
          { label: 'Goaltending', score: teamAxes[4], sub: sv !== null ? sv.toFixed(3) : '—' }
        ],
        radarLabels: ['Goals', 'Shots', 'PP%', 'PK%', 'Save%'],
        teamAxes,
        oppAxes,
        splits: [
          { label: 'GPG', left: gpg, right: oppGpg, fmt: (v) => v.toFixed(2), max: 4.5 },
          { label: 'SOG', left: sog, right: oppSog, fmt: (v) => v.toFixed(1), max: 40 },
          { label: 'PP%', left: pp, right: oppPp, fmt: (v) => v.toFixed(1) + '%', max: 35 },
          { label: 'PK%', left: pk, right: oppPk, fmt: (v) => v.toFixed(1) + '%', max: 95 }
        ].filter((r) => r.left !== null || r.right !== null),
        primaryStrip: [
          { label: 'GPG', val: gpg !== null ? gpg.toFixed(2) : '—' },
          { label: 'SOG', val: sog !== null ? sog.toFixed(1) : '—' },
          { label: 'PP%', val: pp !== null ? `${pp.toFixed(1)}%` : '—' },
          { label: 'PK%', val: pk !== null ? `${pk.toFixed(1)}%` : '—' }
        ]
      };
    }

    const gpg = pickStat(stats, ['totalgoals', 'runspergame', 'avg'], null);
    const oppGpg = pickStat(oppStats, ['totalgoals', 'runspergame', 'avg'], null);
    return {
      grades: [
        { label: 'Attack', score: 62, sub: gpg !== null ? String(gpg) : 'Season' },
        { label: 'Control', score: 58, sub: 'League Avg' },
        { label: 'Defense', score: 60, sub: 'Baseline' },
        { label: 'Form', score: 64, sub: 'Active' }
      ],
      radarLabels: ['Attack', 'Control', 'Defense', 'Form'],
      teamAxes: [62, 58, 60, 64],
      oppAxes: [56, 55, 58, 57],
      splits: gpg !== null && oppGpg !== null
        ? [{ label: 'Output', left: gpg, right: oppGpg, fmt: (v) => v.toFixed(2), max: Math.max(gpg, oppGpg, 1) * 1.25 }]
        : [],
      primaryStrip: [
        { label: 'OUTPUT', val: gpg !== null ? gpg.toFixed(2) : '—' }
      ]
    };
  }

  // --- PLAYER SCOUTING, VS-OPPONENT AVERAGES & OUTLIER-STYLE L5/L10 GAME-LOG ENGINE ---

  async function fetchPlayerOverview(league, athleteId) {
    const path = ESPN_PATHS[String(league || '').toUpperCase()];
    if (!path || !athleteId) return null;
    const url = `https://site.web.api.espn.com/apis/common/v3/sports/${path}/athletes/${athleteId}/overview`;
    return fetchJsonCached(url, 15 * 60 * 1000);
  }

  async function fetchPlayerGameLog(league, athleteId, limit = 10) {
    const path = ESPN_PATHS[String(league || '').toUpperCase()];
    if (!path || !athleteId) return [];
    const url = `https://site.web.api.espn.com/apis/common/v3/sports/${path}/athletes/${athleteId}/gamelog`;
    const raw = await fetchJsonCached(url, 15 * 60 * 1000);
    if (!raw) return [];

    const labels = (raw.labels || raw.names || []).map((l) => String(l || '').toUpperCase());
    const eventsMeta = raw.events || {};
    const rows = [];

    const seasonTypes = raw.seasonTypes || [];
    for (const st of seasonTypes) {
      for (const cat of st?.categories || []) {
        for (const ev of cat?.events || []) {
          const evId = String(ev?.eventId || '');
          const statsArr = ev?.stats || [];
          const meta = eventsMeta[evId] || {};
          const statObj = {};
          labels.forEach((lbl, idx) => {
            if (lbl && statsArr[idx] !== undefined) {
              statObj[lbl] = statsArr[idx];
            }
          });
          rows.push({
            eventId: evId,
            date: String(meta.gameDate || '').slice(0, 10),
            opp: meta?.opponent?.abbreviation || meta?.atVs || 'OPP',
            oppName: meta?.opponent?.displayName || meta?.opponent?.shortDisplayName || '',
            result: meta?.gameResult || '',
            stats: statObj
          });
        }
      }
    }

    rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return limit > 0 ? rows.slice(0, limit) : rows;
  }

  function extractPropStatValue(gameRow, marketKey) {
    const s = gameRow?.stats || {};
    const mk = String(marketKey || '').toLowerCase();
    const parseLeading = (raw) => {
      if (raw === undefined || raw === null) return null;
      const str = String(raw).trim();
      if (str.includes('-')) return toNum(str.split('-')[0], null);
      return toNum(str, null);
    };

    if (mk.includes('points') || mk === 'pts') return parseLeading(s.PTS ?? s.P);
    if (mk.includes('rebound') || mk === 'reb') return parseLeading(s.REB ?? s.TRB);
    if (mk.includes('assist') || mk === 'ast') return parseLeading(s.AST ?? s.A);
    if (mk.includes('three') || mk === '3pm') return parseLeading(s['3PT'] ?? s['3PM'] ?? s.TPM);
    if (mk.includes('pass_yds')) return parseLeading(s.YDS ?? s.PASSYDS);
    if (mk.includes('rush_yds')) return parseLeading(s.YDS ?? s.RUSHYDS);
    if (mk.includes('reception_yds')) return parseLeading(s.YDS ?? s.RECYDS);
    if (mk.includes('shots_on_goal')) return parseLeading(s.SOG ?? s.S);
    if (mk.includes('hits')) return parseLeading(s.H);
    if (mk.includes('strikeout')) return parseLeading(s.SO ?? s.K);
    if (mk === 'goals') return parseLeading(s.G);
    if (mk === 'td') return parseLeading(s.TD);
    return parseLeading(s.PTS ?? s.YDS ?? s.SOG ?? s.H);
  }

  function computePlayerVsOpponentAverages(allLogs, league, oppTeam) {
    if (!Array.isArray(allLogs) || !allLogs.length || !oppTeam) {
      return { sampleSize: 0, stats: [], games: [] };
    }
    const vsGames = allLogs.filter((row) => oppMatches(row.opp, row.oppName, oppTeam));
    if (!vsGames.length) {
      return { sampleSize: 0, stats: [], games: [] };
    }

    const lg = String(league || '').toUpperCase();
    let metricDefs;
    if (['NBA', 'WNBA', 'NCAAB', 'NCAAW'].includes(lg)) {
      metricDefs = [
        { label: 'PPG', key: 'pts' },
        { label: 'RPG', key: 'reb' },
        { label: 'APG', key: 'ast' },
        { label: '3PM', key: '3pm' }
      ];
    } else if (lg === 'NHL') {
      metricDefs = [
        { label: 'G', key: 'goals' },
        { label: 'A', key: 'ast' },
        { label: 'PTS', key: 'pts' },
        { label: 'SOG', key: 'shots_on_goal' }
      ];
    } else if (lg === 'MLB') {
      metricDefs = [
        { label: 'H', key: 'hits' },
        { label: 'K', key: 'strikeout' }
      ];
    } else {
      metricDefs = [
        { label: 'YDS', key: 'pass_yds' },
        { label: 'TD', key: 'td' }
      ];
    }

    const stats = [];
    for (const def of metricDefs) {
      const vals = vsGames.map((g) => extractPropStatValue(g, def.key)).filter((v) => v !== null);
      if (vals.length) {
        const avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
        stats.push({ label: def.label, avg });
      }
    }

    return {
      sampleSize: vsGames.length,
      stats,
      games: vsGames.slice(0, 5)
    };
  }

  function renderPlayerVsOppHTML(playerName, oppTeam, vsData, primaryMarket, primaryUnit) {
    const oppLbl = oppTeam?.abbr || oppTeam?.short || oppTeam?.name || 'Opponent';
    if (!vsData || vsData.sampleSize === 0) {
      return `
        <div class="h2h-opp-box">
          <div class="dossier-card-title">
            <span>${esc(playerName)} vs. ${esc(oppLbl)}</span>
            <span class="status-tag info">n = 0</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);">
            No prior games against ${esc(oppTeam?.name || oppLbl)} in this season's ESPN game log.
          </div>
        </div>`;
    }

    return `
      <div class="h2h-opp-box">
        <div class="dossier-card-title">
          <span>${esc(playerName)} vs. ${esc(oppLbl)} Averages</span>
          <span class="status-tag ok tnum">n = ${vsData.sampleSize}</span>
        </div>
        ${
          vsData.stats.length
            ? `<div class="plv-primary-strip">
                 ${vsData.stats.map((s) => `<div class="plv-stat-cell"><span>${esc(s.label)}</span><strong class="tnum">${s.avg.toFixed(1)}</strong></div>`).join('')}
               </div>`
            : ''
        }
        <div class="h2h-meeting-list">
          ${vsData.games
            .map((row) => {
              const pVal = extractPropStatValue(row, primaryMarket);
              return `
                <div class="h2h-meeting-row tnum">
                  <span>${esc(row.date)} vs ${esc(row.opp)} ${row.result ? `(${esc(row.result)})` : ''}</span>
                  <strong style="color:var(--accent);">${pVal !== null ? `${pVal} ${esc(primaryUnit)}` : 'Logged'}</strong>
                </div>`;
            })
            .join('')}
        </div>
      </div>`;
  }

  function computePropHitRate(gameLogs, marketKey, line, side = 'over', windowSize = 10) {
    const slice = (gameLogs || []).slice(0, windowSize);
    const numLine = toNum(line, null);
    const points = [];
    let hits = 0;
    let total = 0;
    let sum = 0;

    for (const row of slice) {
      const val = extractPropStatValue(row, marketKey);
      if (val === null) continue;
      const isHit = numLine !== null
        ? (side === 'under' ? val < numLine : val > numLine)
        : false;
      if (isHit) hits += 1;
      total += 1;
      sum += val;
      points.push({
        date: row.date,
        opp: row.opp || 'OPP',
        val,
        hit: isHit
      });
    }

    points.reverse();
    const ratePct = total > 0 ? Math.round((hits / total) * 100) : null;
    const avg = total > 0 ? Math.round((sum / total) * 10) / 10 : null;
    return { hits, total, ratePct, avg, points, line: numLine };
  }

  function renderPropBarChartHTML(hitData, unitLabel = '') {
    if (!hitData || !hitData.points || !hitData.points.length) {
      return '<div class="empty-card" style="padding:12px;">Recent game logs unavailable for this player.</div>';
    }
    const maxVal = Math.max(
      hitData.line !== null ? hitData.line * 1.25 : 1,
      ...hitData.points.map((p) => p.val),
      1
    );
    const lineBottomPct = hitData.line !== null ? clamp((hitData.line / maxVal) * 100, 5, 92) : null;

    const barsHtml = hitData.points
      .map((p) => {
        const hPct = Math.max(8, Math.round((p.val / maxVal) * 100));
        return `
          <div class="prop-bar-col">
            <span class="prop-bar-val tnum">${esc(p.val)}</span>
            <div class="prop-bar-wrap">
              <div class="prop-bar-fill ${p.hit ? 'hit' : 'miss'}" style="height:${hPct}%;"></div>
            </div>
            <span class="prop-bar-opp">${esc(p.opp)}</span>
          </div>`;
      })
      .join('');

    const ruleHtml =
      lineBottomPct !== null
        ? `<div class="prop-line-rule" style="bottom:calc(${lineBottomPct}% * 0.72 + 18px);"><span class="prop-line-tag tnum">${esc(hitData.line)}${unitLabel ? ' ' + esc(unitLabel) : ''}</span></div>`
        : '';

    return `<div class="prop-bar-chart">${ruleHtml}${barsHtml}</div>`;
  }

  // --- PLAYER PLV CARD RENDERER (WITH VS-OPPONENT AVERAGES) ---

  async function renderPlayerCardInto(container, league, athlete, oppTeam) {
    if (!container || !athlete) return;
    const lg = String(league || '').toUpperCase();
    const aId = athlete.id || '';
    const name = athlete.displayName || athlete.fullName || athlete.name || 'Player';
    const pos = athlete.position?.abbreviation || athlete.position || '';
    const jersey = athlete.jersey ? `#${athlete.jersey}` : '';
    const headshot = safeUrl(athlete.headshot?.href || athlete.headshot);

    container.innerHTML = `<div class="empty-card">Loading scouting profile &amp; vs-opponent splits for ${esc(name)}...</div>`;

    const [overview, fullLogs] = await Promise.all([
      fetchPlayerOverview(lg, aId),
      fetchPlayerGameLog(lg, aId, 82)
    ]);

    const logs = fullLogs.slice(0, 10);
    const statNames = (overview?.statistics?.names || []).map((n) => String(n || '').toLowerCase());
    const statRow = overview?.statistics?.splits?.[0]?.stats || [];
    const smap = {};
    statNames.forEach((n, idx) => {
      if (n && statRow[idx] !== undefined) smap[n] = toNum(statRow[idx], null);
    });

    const pBase = PLAYER_BASELINES[lg] || PLAYER_BASELINES.NBA;
    let grades = [];
    let strip = [];
    let primaryMarket = 'player_points';
    let primaryUnit = 'PTS';

    if (['NBA', 'WNBA', 'NCAAB', 'NCAAW'].includes(lg)) {
      const pts = smap.avgpoints ?? smap.points ?? smap.pts ?? null;
      const reb = smap.avgrebounds ?? smap.rebounds ?? smap.reb ?? null;
      const ast = smap.avgassists ?? smap.assists ?? smap.ast ?? null;
      const fg  = smap.fieldgoalpct ?? smap['fg%'] ?? null;
      const tp  = smap.threepointfieldgoalpct ?? smap['3p%'] ?? null;
      const min = smap.avgminutes ?? smap.minutes ?? smap.min ?? null;

      const volMult = min !== null ? clamp(min / 24, 0.35, 1.0) : 1.0;

      const scScore = Math.round(metricScore(pts, pBase.pts[0], pBase.pts[1]) * volMult);
      const efScore = Math.round(metricScore(fg, pBase.fg[0], pBase.fg[1]) * volMult);
      const rbScore = Math.round(metricScore(reb, pBase.reb[0], pBase.reb[1]) * volMult);
      const plScore = Math.round(metricScore(ast, pBase.ast[0], pBase.ast[1]) * volMult);

      grades = [
        { label: 'Scoring', score: scScore, sub: pts !== null ? `${pts.toFixed(1)} PPG` : '—' },
        { label: 'Efficiency', score: efScore, sub: fg !== null ? `${fg.toFixed(1)}% FG` : '—' },
        { label: 'Rebounding', score: rbScore, sub: reb !== null ? `${reb.toFixed(1)} RPG` : '—' },
        { label: 'Playmaking', score: plScore, sub: ast !== null ? `${ast.toFixed(1)} APG` : '—' }
      ];
      strip = [
        { label: 'MIN', val: min !== null ? min.toFixed(1) : '—' },
        { label: 'PPG', val: pts !== null ? pts.toFixed(1) : '—' },
        { label: 'RPG', val: reb !== null ? reb.toFixed(1) : '—' },
        { label: 'APG', val: ast !== null ? ast.toFixed(1) : '—' },
        { label: 'FG%', val: fg !== null ? `${fg.toFixed(1)}%` : '—' },
        { label: '3P%', val: tp !== null ? `${tp.toFixed(1)}%` : '—' }
      ];
    } else if (lg === 'NHL') {
      primaryMarket = 'player_shots_on_goal';
      primaryUnit = 'SOG';
      const g = smap.goals ?? 0;
      const a = smap.assists ?? 0;
      const sog = smap.shots ?? smap.sog ?? 0;
      grades = [
        { label: 'Finishing', score: metricScore(g, 0, 35), sub: `${g} G` },
        { label: 'Playmaking', score: metricScore(a, 0, 48), sub: `${a} A` },
        { label: 'Volume', score: metricScore(sog, 0, 220), sub: `${sog} SOG` },
        { label: 'Impact', score: metricScore(g + a, 0, 75), sub: `${g + a} PTS` }
      ];
      strip = [
        { label: 'G', val: String(g) },
        { label: 'A', val: String(a) },
        { label: 'PTS', val: String(g + a) },
        { label: 'SOG', val: String(sog) }
      ];
    } else {
      primaryMarket = 'player_pass_yds';
      primaryUnit = 'YDS';
      const yds = smap.passingyards ?? smap.rushingyards ?? smap.receivingyards ?? 0;
      const td = smap.passingtouchdowns ?? smap.rushingtouchdowns ?? smap.receivingtouchdowns ?? 0;
      grades = [
        { label: 'Production', score: metricScore(yds, 0, 1200), sub: `${yds} YDS` },
        { label: 'Scoring', score: metricScore(td, 0, 12), sub: `${td} TD` },
        { label: 'Form', score: logs.length ? 64 : 45, sub: `${logs.length} Logs` },
        { label: 'Role', score: yds > 250 ? 74 : 42, sub: pos || 'Active' }
      ];
      strip = [
        { label: 'YDS', val: String(yds) },
        { label: 'TD', val: String(td) },
        { label: 'POS', val: pos || '—' }
      ];
    }

    const gradeHtml = grades
      .map((g) => {
        const gr = scoreToGrade(g.score);
        return `
          <div class="plv-grade-box">
            <span class="plv-grade-lbl">${esc(g.label)}</span>
            <span class="plv-grade-letter ${gr.cls}">${gr.letter}</span>
            <span class="plv-grade-sub tnum">${esc(g.sub)}</span>
          </div>`;
      })
      .join('');

    const stripHtml = strip
      .map((c) => `<div class="plv-stat-cell"><span>${esc(c.label)}</span><strong class="tnum">${esc(c.val)}</strong></div>`)
      .join('');

    const vsOppData = computePlayerVsOpponentAverages(fullLogs, lg, oppTeam);
    const vsOppHtml = renderPlayerVsOppHTML(name, oppTeam, vsOppData, primaryMarket, primaryUnit);

    const refAvg = logs.length
      ? computePropHitRate(logs, primaryMarket, null, 'over', 10).avg
      : null;
    const hitChartData = computePropHitRate(logs, primaryMarket, refAvg, 'over', 10);

    container.innerHTML = `
      <div class="plv-card">
        <div class="scout-header-card">
          <div class="scout-identity">
            ${headshot ? `<img src="${esc(headshot)}" alt="" class="scout-avatar" />` : `<div class="scout-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;">${esc(name.slice(0, 2).toUpperCase())}</div>`}
            <div style="min-width:0;">
              <div class="scout-name">${esc(name)}</div>
              <div class="scout-meta">${esc([lg, pos, jersey].filter(Boolean).join(' · '))}</div>
            </div>
          </div>
          <button type="button" class="mini-btn" onclick="window.AlignIQScouting.backToTeam()">← Team</button>
        </div>

        <div class="plv-section-hdr">Player Value Grades</div>
        <div class="plv-grade-grid">${gradeHtml}</div>

        <div class="plv-primary-strip">${stripHtml}</div>

        <div class="plv-section-hdr">Head-to-Head vs. ${esc(oppTeam?.abbr || oppTeam?.short || 'Opponent')}</div>
        ${vsOppHtml}

        <div class="plv-section-hdr">Last 10 Game Log (${esc(primaryUnit)} — Interactive Line Adjuster)</div>
        ${
          refAvg !== null
            ? `<div class="line-slider-bar">
                <span class="line-slider-lbl">Alt Line</span>
                <button type="button" class="line-step-btn" onclick="window.AlignIQScouting.adjustPropLine(-0.5)">−</button>
                <input id="scout-prop-slider" type="range" min="${Math.max(0.5, Math.round((refAvg * 0.4) * 2) / 2)}" max="${Math.max(2, Math.round((refAvg * 1.8) * 2) / 2)}" step="0.5" value="${(Math.round(refAvg * 2) / 2).toFixed(1)}" oninput="window.AlignIQScouting.setPropLine(this.value)" />
                <button type="button" class="line-step-btn" onclick="window.AlignIQScouting.adjustPropLine(0.5)">+</button>
                <strong id="scout-prop-line-val" class="tnum">${(Math.round(refAvg * 2) / 2).toFixed(1)} ${esc(primaryUnit)}</strong>
              </div>`
            : ''
        }
        <div id="scout-l10-chart-wrap">${renderPropBarChartHTML(hitChartData, primaryUnit)}</div>
        <div id="studio-player-mount"></div>
      </div>`;

    _ctx.activePlayerLogs = logs;
    _ctx.activePlayerMarket = primaryMarket;
    _ctx.activePlayerUnit = primaryUnit;
    _ctx.activePropLine = refAvg !== null ? Math.round(refAvg * 2) / 2 : null;

    const studioEl = container.querySelector('#studio-player-mount');
    if (studioEl && global.AlignIQStudio?.renderPlayerStudio) {
      global.AlignIQStudio.renderPlayerStudio(studioEl, { league: lg, athlete, smap, oppTeam, logs });
    }
  }

  // --- FIGHTER SCOUT CARD (WIRED TO FIGHTERS.JSON + DIRECT H2H / MATCHUP DIFFERENTIALS) ---

  async function renderFighterCardInto(container, game, side) {
    const isHome = side === 'home';
    const fighter = isHome ? game.home : game.away;
    const opp = isHome ? game.away : game.home;
    const name = fighter?.name || 'Fighter';

    container.innerHTML = `<div class="empty-card">Loading fighter scouting report for ${esc(name)}...</div>`;

    const [fData, oData] = await Promise.all([
      lookupFighter(name),
      lookupFighter(opp?.name || '')
    ]);

    const reach = fData?.reach || fData?.reach_in || '—';
    const stance = fData?.stance || '—';
    const height = fData?.height || '—';
    const weightCut = fData?.weight_cut || fData?.weightCut || fData?.weight_cut_risk || 'Standard';
    const fightIq = toNum(fData?.fight_iq ?? fData?.fightIQ, null);
    const strikeAcc = toNum(fData?.str_acc ?? fData?.striking_accuracy, null);
    const tdDef = toNum(fData?.td_def ?? fData?.takedown_defense, null);
    const slpm = toNum(fData?.slpm ?? fData?.strikes_per_min, null);

    const oSlpm = toNum(oData?.slpm ?? oData?.strikes_per_min, null);
    const oStrAcc = toNum(oData?.str_acc ?? oData?.striking_accuracy, null);
    const oTdDef = toNum(oData?.td_def ?? oData?.takedown_defense, null);

    const iqScore = fightIq !== null ? clamp(fightIq, 10, 99) : 66;
    const strScore = strikeAcc !== null ? metricScore(strikeAcc, 32, 62) : 60;
    const grpScore = tdDef !== null ? metricScore(tdDef, 45, 92) : 60;
    const cutRiskStr = String(weightCut);
    const cutScore = /high|severe|miss/i.test(cutRiskStr) ? 35 : /mod/i.test(cutRiskStr) ? 58 : 82;

    const grades = [
      { label: 'Fight IQ', score: iqScore, sub: fightIq !== null ? `${fightIq}/100` : 'Model Est.' },
      { label: 'Striking', score: strScore, sub: strikeAcc !== null ? `${strikeAcc}% Acc` : '—' },
      { label: 'Grappling', score: grpScore, sub: tdDef !== null ? `${tdDef}% TDD` : '—' },
      { label: 'Weight Cut', score: cutScore, sub: cutRiskStr.slice(0, 14) }
    ];

    const gradeHtml = grades
      .map((g) => {
        const gr = scoreToGrade(g.score);
        return `
          <div class="plv-grade-box">
            <span class="plv-grade-lbl">${esc(g.label)}</span>
            <span class="plv-grade-letter ${gr.cls}">${gr.letter}</span>
            <span class="plv-grade-sub">${esc(g.sub)}</span>
          </div>`;
      })
      .join('');

    const oppReach = oData?.reach || oData?.reach_in || '—';
    const oppStance = oData?.stance || '—';
    const weakNote = fData?.weaknesses || fData?.notes || fData?.scouting_note || '';

    // Check for direct rematch history in fighters.json
    const oppNorm = normKey(opp?.name || '');
    const priorFights = []
      .concat(Array.isArray(fData?.h2h) ? fData.h2h : [])
      .concat(Array.isArray(fData?.recent_fights) ? fData.recent_fights : [])
      .filter((ft) => oppNorm && normKey(ft?.opponent || ft?.name || '').includes(oppNorm));

    const slpmDiff = slpm !== null && oSlpm !== null ? Math.round((slpm - oSlpm) * 100) / 100 : null;
    const accDiff = strikeAcc !== null && oStrAcc !== null ? Math.round((strikeAcc - oStrAcc) * 10) / 10 : null;
    const tddDiff = tdDef !== null && oTdDef !== null ? Math.round((tdDef - oTdDef) * 10) / 10 : null;

    const h2hSectionHtml = priorFights.length
      ? `
        <div class="h2h-opp-box">
          <div class="dossier-card-title">
            <span>Direct Rematch History vs. ${esc(opp?.short || opp?.name)}</span>
            <span class="status-tag ok tnum">n = ${priorFights.length}</span>
          </div>
          <div class="h2h-meeting-list">
            ${priorFights
              .map(
                (ft) => `
                <div class="h2h-meeting-row tnum">
                  <span>${esc(ft.date || 'Prior Bout')} · ${esc(ft.method || '')}</span>
                  <strong>${esc(ft.result || 'Logged')}</strong>
                </div>`
              )
              .join('')}
          </div>
        </div>`
      : `
        <div class="h2h-opp-box">
          <div class="dossier-card-title">
            <span>Matchup Differentials vs. ${esc(opp?.short || opp?.name)}</span>
            <span class="status-tag info">First Meeting</span>
          </div>
          <div class="plv-primary-strip">
            <div class="plv-stat-cell"><span>SLpM EDGE</span><strong class="tnum">${slpmDiff !== null ? `${slpmDiff > 0 ? '+' : ''}${slpmDiff}` : '—'}</strong></div>
            <div class="plv-stat-cell"><span>ACC EDGE</span><strong class="tnum">${accDiff !== null ? `${accDiff > 0 ? '+' : ''}${accDiff}%` : '—'}</strong></div>
            <div class="plv-stat-cell"><span>TDD EDGE</span><strong class="tnum">${tddDiff !== null ? `${tddDiff > 0 ? '+' : ''}${tddDiff}%` : '—'}</strong></div>
          </div>
          <div style="font-size:10.5px;color:var(--text-muted);">No prior direct bout on file; displaying verified per-minute striking &amp; grappling edges against this opponent.</div>
        </div>`;

    container.innerHTML = `
      <div class="plv-card">
        <div class="scout-header-card">
          <div class="scout-identity">
            ${safeUrl(fighter?.logo) ? `<img src="${esc(fighter.logo)}" alt="" class="scout-avatar" />` : `<div class="scout-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:800;">${esc(name.slice(0, 2).toUpperCase())}</div>`}
            <div style="min-width:0;">
              <div class="scout-name">${esc(name)}</div>
              <div class="scout-meta">${esc([game.league, fighter?.record || '', stance !== '—' ? stance : ''].filter(Boolean).join(' · '))}</div>
            </div>
          </div>
          <span class="status-tag ${fData ? 'ok' : 'info'}">${fData ? 'Verified Bio' : 'ESPN Profile'}</span>
        </div>

        <div class="plv-section-hdr">Fighter Scouting Grades</div>
        <div class="plv-grade-grid">${gradeHtml}</div>

        <div class="plv-primary-strip">
          <div class="plv-stat-cell"><span>HEIGHT</span><strong class="tnum">${esc(height)}</strong></div>
          <div class="plv-stat-cell"><span>REACH</span><strong class="tnum">${esc(reach)}</strong></div>
          <div class="plv-stat-cell"><span>STANCE</span><strong>${esc(stance)}</strong></div>
          <div class="plv-stat-cell"><span>SLpM</span><strong class="tnum">${slpm !== null ? slpm.toFixed(2) : '—'}</strong></div>
        </div>

        ${h2hSectionHtml}

        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Tale of the Tape vs ${esc(opp?.short || opp?.name || 'Opponent')}</span>
          </div>
          <table class="data-table">
            <thead><tr><th>Attribute</th><th>${esc(fighter?.short || name)}</th><th>${esc(opp?.short || opp?.name || 'Opp')}</th></tr></thead>
            <tbody>
              <tr><td>Record</td><td class="tnum">${esc(fighter?.record || '—')}</td><td class="tnum">${esc(opp?.record || '—')}</td></tr>
              <tr><td>Reach</td><td class="tnum">${esc(reach)}</td><td class="tnum">${esc(oppReach)}</td></tr>
              <tr><td>Stance</td><td>${esc(stance)}</td><td>${esc(oppStance)}</td></tr>
              <tr><td>Weight Cut</td><td>${esc(cutRiskStr)}</td><td>${esc(oData?.weight_cut || oData?.weightCut || 'Standard')}</td></tr>
            </tbody>
          </table>
          ${weakNote ? `<div style="font-size:11.5px;color:var(--text-muted);line-height:1.4;">${esc(weakNote)}</div>` : ''}
        </div>
        <div id="studio-fighter-mount"></div>
      </div>`;

    const studioEl = container.querySelector('#studio-fighter-mount');
    if (studioEl && global.AlignIQStudio?.renderFighterStudio) {
      global.AlignIQStudio.renderFighterStudio(studioEl, { game, fighter, opp, fData, oData });
    }
  }

  // --- ESPORTS SCOUTING CARD (#1 + #3) ---

  function renderEsportsCardInto(container, game, side) {
    const isHome = side === 'home';
    const team = isHome ? game.home : game.away;
    const opp = isHome ? game.away : game.home;
    const fairProb = game.noVig?.valid
      ? `${((isHome ? game.noVig.homeTwoWayProb : game.noVig.awayTwoWayProb) * 100).toFixed(1)}%`
      : '—';
    const oppFairProb = game.noVig?.valid
      ? `${((isHome ? game.noVig.awayTwoWayProb : game.noVig.homeTwoWayProb) * 100).toFixed(1)}%`
      : '—';
    const bestMl = isHome ? game.bestHome?.ml : game.bestAway?.ml;
    const bestBook = isHome ? game.bestHome?.book : game.bestAway?.book;

    container.innerHTML = `
      <div class="plv-card">
        <div class="scout-header-card">
          <div class="scout-identity">
            <div class="scout-avatar logo" style="display:flex;align-items:center;justify-content:center;font-weight:900;color:var(--purple);">${esc((team?.abbr || 'ESP').slice(0, 3))}</div>
            <div style="min-width:0;">
              <div class="scout-name">${esc(team?.name || 'Team')}</div>
              <div class="scout-meta">${esc([game.league, game.venue || 'Esports Series'].filter(Boolean).join(' · '))}</div>
            </div>
          </div>
          <span class="status-tag mod">ESPORTS</span>
        </div>

        <div class="plv-primary-strip">
          <div class="plv-stat-cell"><span>FAIR WIN%</span><strong class="tnum">${esc(fairProb)}</strong></div>
          <div class="plv-stat-cell"><span>OPP FAIR%</span><strong class="tnum">${esc(oppFairProb)}</strong></div>
          <div class="plv-stat-cell"><span>BEST LINE</span><strong class="tnum">${bestMl ? (bestMl > 0 ? `+${bestMl}` : bestMl) : '—'}</strong></div>
          <div class="plv-stat-cell"><span>PLATFORM</span><strong>${esc(bestBook || 'Exchange')}</strong></div>
        </div>

        <div class="h2h-opp-box">
          <div class="dossier-card-title">
            <span>${esc(team?.name || 'Team')} vs. ${esc(opp?.name || 'Opponent')}</span>
            <span class="status-tag info">Map Pool &amp; Patch</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);line-height:1.45;">
            Scored using the dedicated <strong>ESPORTS</strong> factor profile (L5 Recent Form 28%, Map Pool/H2H 32%, Margin 20%, Season 20%, neutral-venue). Live market consensus across active <code>us_ex</code> and <code>us_dfs</code> books drives the fair implied win probability.
          </div>
        </div>
        <div id="studio-esports-mount"></div>
      </div>`;

    const studioEl = container.querySelector('#studio-esports-mount');
    if (studioEl && global.AlignIQStudio?.renderEsportsStudio) {
      global.AlignIQStudio.renderEsportsStudio(studioEl, { game, team, opp });
    }
  }

  function renderMarketConsensusCardInto(container, game, side) {
    const isHome = side === 'home';
    const team = isHome ? game.home : game.away;
    const opp = isHome ? game.away : game.home;
    const prof = global.AlignIQScoring?.getSportFactorProfile
      ? global.AlignIQScoring.getSportFactorProfile(game.league)
      : { profile_key: 'DEFAULT', neutral_venue: true, matchup_edge_label: 'Market Consensus & Form' };
    const fairProb = game.noVig?.valid
      ? `${((isHome ? game.noVig.homeTwoWayProb : game.noVig.awayTwoWayProb) * 100).toFixed(1)}%`
      : '—';
    const oppFairProb = game.noVig?.valid
      ? `${((isHome ? game.noVig.awayTwoWayProb : game.noVig.homeTwoWayProb) * 100).toFixed(1)}%`
      : '—';
    const bestMl = isHome ? game.bestHome?.ml : game.bestAway?.ml;
    const bestBook = isHome ? game.bestHome?.book : game.bestAway?.book;
    const venueTag = prof.neutral_venue ? 'NEUTRAL VENUE' : 'LIVE BOARD';

    container.innerHTML = `
      <div class="plv-card">
        <div class="scout-header-card">
          <div class="scout-identity">
            <div class="scout-avatar logo" style="display:flex;align-items:center;justify-content:center;font-weight:900;color:var(--blue);">${esc((team?.abbr || game.league || 'MKT').slice(0, 3))}</div>
            <div style="min-width:0;">
              <div class="scout-name">${esc(team?.name || 'Selection')}</div>
              <div class="scout-meta">${esc([game.league, game.venue || 'Live Exchange / DFS Board'].filter(Boolean).join(' · '))}</div>
            </div>
          </div>
          <span class="status-tag info">${esc(venueTag)}</span>
        </div>

        <div class="plv-primary-strip">
          <div class="plv-stat-cell"><span>FAIR WIN%</span><strong class="tnum">${esc(fairProb)}</strong></div>
          <div class="plv-stat-cell"><span>OPP FAIR%</span><strong class="tnum">${esc(oppFairProb)}</strong></div>
          <div class="plv-stat-cell"><span>BEST LINE</span><strong class="tnum">${bestMl ? (bestMl > 0 ? `+${bestMl}` : bestMl) : '—'}</strong></div>
          <div class="plv-stat-cell"><span>PLATFORM</span><strong>${esc(bestBook || 'Kalshi / DFS')}</strong></div>
        </div>

        <div class="h2h-opp-box">
          <div class="dossier-card-title">
            <span>${esc(team?.name || 'Side')} vs. ${esc(opp?.name || 'Opponent')}</span>
            <span class="status-tag mod">${esc(prof.profile_key)}</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);line-height:1.45;">
            Scored via the <strong>${esc(prof.profile_key)}</strong> factor profile (${esc(prof.matchup_edge_label)}). Live pricing is synced at <strong>0 extra Odds API credits</strong> from active Kalshi and PrizePicks boards.
          </div>
        </div>
        <div id="studio-market-mount"></div>
      </div>`;

    const studioEl = container.querySelector('#studio-market-mount');
    if (studioEl && global.AlignIQStudio?.renderTeamStudio) {
      global.AlignIQStudio.renderTeamStudio(studioEl, { game, sideTeam: team, oppTeam: opp, sideStats: {}, oppStats: {}, teamH2H: null });
    }
  }

  // --- MAIN SCOUTING TAB CONTROLLER ---

  let _ctx = { game: null, side: 'away', oppTeam: null, container: null };

  async function renderScoutingTab(container, game, initialSide = 'away') {
    if (!container || !game) return;
    destroyCharts('scout-');
    if (global.AlignIQStudio?.destroyCharts) global.AlignIQStudio.destroyCharts();
    const oppTeam = initialSide === 'home' ? game.away : game.home;
    _ctx = { game, side: initialSide, oppTeam, container };

    const lg = String(game.league || '').toUpperCase();
    const isCombat = ['UFC', 'PFL', 'BOXING', 'BKFC'].includes(lg);
    const isEsports = Boolean(game.isEsports || ESPORTS_LEAGUES.has(lg));
    const awayLbl = game.away?.short || game.away?.name || 'Away';
    const homeLbl = game.home?.short || game.home?.name || 'Home';

    container.innerHTML = `
      <div class="scout-sub-bar">
        <div class="scout-side-toggle">
          <button type="button" class="scout-side-btn ${initialSide === 'away' ? 'active' : ''}" onclick="window.AlignIQScouting.switchSide('away')">${esc(awayLbl)}</button>
          <button type="button" class="scout-side-btn ${initialSide === 'home' ? 'active' : ''}" onclick="window.AlignIQScouting.switchSide('home')">${esc(homeLbl)}</button>
        </div>
      </div>
      <div id="scout-card-mount"><div style="display:flex;flex-direction:column;gap:10px;"><div class="skeleton-card"></div><div class="skeleton-card" style="min-height:140px;"></div></div></div>`;

    const mount = container.querySelector('#scout-card-mount');
    if (isEsports) {
      renderEsportsCardInto(mount, game, initialSide);
      return;
    }
    if (isCombat) {
      await renderFighterCardInto(mount, game, initialSide);
      return;
    }

    const sideTeam = initialSide === 'home' ? game.home : game.away;
    const isMarketOnly = Boolean(
      SPECIALTY_MARKET_LEAGUES.has(lg) ||
      !ESPN_PATHS[lg] ||
      !sideTeam?.id ||
      String(sideTeam.id).startsWith('kal-') ||
      String(sideTeam.id).startsWith('pp-')
    );
    if (isMarketOnly) {
      renderMarketConsensusCardInto(mount, game, initialSide);
      return;
    }

    const [teamBundle, oppBundle, teamH2H] = await Promise.all([
      fetchTeamBundle(game.league, sideTeam?.id),
      fetchTeamBundle(game.league, oppTeam?.id),
      fetchTeamH2HVsOpponent(game.league, sideTeam?.id, oppTeam)
    ]);

    const profile = buildGenericTeamProfile(game.league, teamBundle.stats, oppBundle.stats);

    const gradesHtml = profile.grades
      .map((g) => {
        const gr = scoreToGrade(g.score);
        return `
          <div class="plv-grade-box">
            <span class="plv-grade-lbl">${esc(g.label)}</span>
            <span class="plv-grade-letter ${gr.cls}">${gr.letter}</span>
            <span class="plv-grade-sub tnum">${esc(g.sub)}</span>
          </div>`;
      })
      .join('');

    const stripHtml = profile.primaryStrip
      .map((c) => `<div class="plv-stat-cell"><span>${esc(c.label)}</span><strong class="tnum">${esc(c.val)}</strong></div>`)
      .join('');

    const edgeWins = [];
    const oppWins = [];
    for (const r of profile.splits || []) {
      if (r.left === null || r.right === null || r.left === r.right) continue;
      const leftBetter = r.invert ? r.left < r.right : r.left > r.right;
      if (leftBetter) edgeWins.push(r.label);
      else oppWins.push(r.label);
    }
    const sideAbbr = sideTeam?.abbr || sideTeam?.short || 'Team';
    const oppAbbr = oppTeam?.abbr || oppTeam?.short || 'Opp';
    const scoutingTakeawayHtml = `
      <div class="dense-takeaway" style="margin-bottom:8px;">
        <div style="font-size:11.5px;color:var(--text);line-height:1.4;">
          <strong>${esc(sideAbbr)} Scouting Edge:</strong>
          ${edgeWins.length ? `Leads ${esc(oppAbbr)} in <strong style="color:var(--accent);">${esc(edgeWins.slice(0, 3).join(', '))}</strong>` : `Even or trailing ${esc(oppAbbr)} in primary team splits`}${oppWins.length ? ` · Trails in <span style="color:var(--blue);">${esc(oppWins.slice(0, 2).join(', '))}</span>.` : '.'}
        </div>
      </div>`;

    const h2hHtml = renderTeamH2HBoxHTML(
      sideTeam?.abbr || sideTeam?.short || 'Team',
      oppTeam?.abbr || oppTeam?.short || 'Opponent',
      teamH2H,
      game.league
    );

    const splitsHtml = profile.splits.length
      ? `
        <div class="plv-split-list">
          <div class="plv-split-head">
            <span>${esc(sideTeam?.abbr || sideTeam?.short || 'Team')}</span>
            <span>Metric</span>
            <span>${esc(oppTeam?.abbr || oppTeam?.short || 'Opp')}</span>
          </div>
          ${profile.splits
            .map((r) => {
              const lv = r.left !== null ? r.left : 0;
              const rv = r.right !== null ? r.right : 0;
              const lw = Math.round(clamp((lv / (r.max || 1)) * 100, 6, 100));
              const rw = Math.round(clamp((rv / (r.max || 1)) * 100, 6, 100));
              const leftBetter = r.invert ? lv < rv : lv > rv;
              return `
                <div class="plv-split-row">
                  <div class="plv-split-side left">
                    <span class="plv-split-val ${leftBetter ? 'plv-delta-up' : ''}">${r.left !== null ? esc(r.fmt(r.left)) : '—'}</span>
                    <div class="plv-split-track"><div class="plv-split-bar" style="width:${lw}%;background:var(--accent);"></div></div>
                  </div>
                  <div class="plv-split-center">${esc(r.label)}</div>
                  <div class="plv-split-side right">
                    <div class="plv-split-track"><div class="plv-split-bar" style="width:${rw}%;background:var(--blue);"></div></div>
                    <span class="plv-split-val ${!leftBetter ? 'plv-delta-up' : ''}">${r.right !== null ? esc(r.fmt(r.right)) : '—'}</span>
                  </div>
                </div>`;
            })
            .join('')}
        </div>`
      : '';

    const leadersHtml = teamBundle.leaders.length
      ? `
        <div class="plv-section-hdr">Team Leaders (Tap for vs-${esc(oppTeam?.abbr || 'Opp')} Splits)</div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Player</th><th>Category</th><th style="text-align:right;">Average</th></tr></thead>
            <tbody>
              ${teamBundle.leaders
                .map(
                  (ld) => `
                  <tr class="scout-player-row" onclick="window.AlignIQScouting.openPlayerById('${esc(ld.id)}','${esc(ld.name)}','${esc(ld.position)}','${esc(safeUrl(ld.headshot))}')">
                    <td>
                      <div class="scout-player-btn">
                        ${safeUrl(ld.headshot) ? `<img src="${esc(ld.headshot)}" alt="" class="scout-player-thumb" />` : ''}
                        <span>${esc(ld.name)}</span>
                      </div>
                    </td>
                    <td style="color:var(--text-muted);">${esc(ld.category)}</td>
                    <td style="text-align:right;font-weight:800;" class="tnum">${esc(ld.displayValue)}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
      : '';

    const rosterHtml = teamBundle.roster.length
      ? `
        <div class="plv-section-hdr">Active Roster (Tap for vs-${esc(oppTeam?.abbr || 'Opp')} &amp; L10)</div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Player</th><th>Pos</th><th style="text-align:right;">#</th></tr></thead>
            <tbody>
              ${teamBundle.roster
                .slice(0, 14)
                .map(
                  (p) => `
                  <tr class="scout-player-row" onclick="window.AlignIQScouting.openPlayerById('${esc(p.id)}','${esc(p.displayName || p.fullName)}','${esc(p.position?.abbreviation || '')}','${esc(safeUrl(p.headshot?.href))}')">
                    <td>
                      <div class="scout-player-btn">
                        ${safeUrl(p.headshot?.href) ? `<img src="${esc(p.headshot.href)}" alt="" class="scout-player-thumb" />` : ''}
                        <span>${esc(p.displayName || p.fullName)}</span>
                      </div>
                    </td>
                    <td style="color:var(--text-muted);">${esc(p.position?.abbreviation || '—')}</td>
                    <td style="text-align:right;color:var(--text-dim);" class="tnum">${esc(p.jersey || '—')}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
      : '';

    mount.innerHTML = `
      <div class="plv-card">
        <div class="scout-header-card">
          <div class="scout-identity">
            ${safeUrl(sideTeam?.logo) ? `<img src="${esc(sideTeam.logo)}" alt="" class="scout-avatar logo" />` : ''}
            <div style="min-width:0;">
              <div class="scout-name">${esc(sideTeam?.name || 'Team')}</div>
              <div class="scout-meta">${esc([game.league, sideTeam?.record || teamBundle.record || ''].filter(Boolean).join(' · '))}</div>
            </div>
          </div>
          <span class="status-tag info">${esc(game.league)}</span>
        </div>

        <div class="plv-section-hdr">Team Efficiency Grades</div>
        ${scoutingTakeawayHtml}
        <div class="plv-grade-grid">${gradesHtml}</div>

        <div class="plv-primary-strip">${stripHtml}</div>

        <div class="plv-section-hdr">Head-to-Head vs. ${esc(oppTeam?.abbr || oppTeam?.short || 'Opponent')}</div>
        ${h2hHtml}

        <div class="plv-section-hdr">Head-to-Head Profile Radar</div>
        <div class="chart-panel">
          <div class="plv-radar-wrap"><canvas id="scout-radar-canvas"></canvas></div>
        </div>

        ${splitsHtml ? `<div class="plv-section-hdr">Matchup Stat Splits</div>${splitsHtml}` : ''}
        <div id="studio-team-mount"></div>
        ${leadersHtml}
        ${rosterHtml}
      </div>`;

    const canvas = mount.querySelector('#scout-radar-canvas');
    if (canvas && typeof global.Chart === 'function') {
      const style = getComputedStyle(document.documentElement);
      const accent = style.getPropertyValue('--accent').trim() || '#10b981';
      const blue = style.getPropertyValue('--blue').trim() || '#38bdf8';
      const muted = style.getPropertyValue('--text-muted').trim() || '#94a3b8';

      const chart = new global.Chart(canvas.getContext('2d'), {
        type: 'radar',
        data: {
          labels: profile.radarLabels,
          datasets: [
            {
              label: sideTeam?.short || sideTeam?.name || 'Team',
              data: profile.teamAxes,
              borderColor: accent,
              backgroundColor: 'rgba(16, 185, 129, 0.18)',
              borderWidth: 2,
              pointRadius: 2.5
            },
            {
              label: oppTeam?.short || oppTeam?.name || 'Opponent',
              data: profile.oppAxes,
              borderColor: blue,
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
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
              pointLabels: { color: muted, font: { size: 10, weight: '700' } }
            }
          },
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: muted, boxWidth: 10, font: { size: 10.5, weight: '700' } }
            }
          }
        }
      });
      _charts.set('scout-radar', chart);
    }

    const studioEl = mount.querySelector('#studio-team-mount');
    if (studioEl && global.AlignIQStudio?.renderTeamStudio) {
      global.AlignIQStudio.renderTeamStudio(studioEl, {
        game,
        sideTeam,
        oppTeam,
        sideStats: teamBundle.stats,
        oppStats: oppBundle.stats,
        teamH2H
      });
    }
  }

  const api = {
    VERSION: MODULE_VERSION,
    renderScoutingTab,
    prefetchGame(game) {
      if (!game || !game.league) return;
      const lg = String(game.league).toUpperCase();
      if (!ESPN_PATHS[lg]) return;
      if (game.away?.id && !String(game.away.id).startsWith('kal-')) fetchTeamBundle(lg, game.away.id).catch(() => {});
      if (game.home?.id && !String(game.home.id).startsWith('kal-')) fetchTeamBundle(lg, game.home.id).catch(() => {});
    },
    fetchTeamBundle,
    fetchTeamH2HVsOpponent,
    computePlayerVsOpponentAverages,
    switchSide(side) {
      if (_ctx.container && _ctx.game) renderScoutingTab(_ctx.container, _ctx.game, side);
    },
    backToTeam() {
      if (_ctx.container && _ctx.game) renderScoutingTab(_ctx.container, _ctx.game, _ctx.side);
    },
    openPlayerById(id, name, pos, headshot) {
      const mount = _ctx.container?.querySelector('#scout-card-mount');
      if (!mount || !_ctx.game) return;
      renderPlayerCardInto(
        mount,
        _ctx.game.league,
        { id, displayName: name, position: { abbreviation: pos }, headshot: { href: headshot } },
        _ctx.oppTeam
      );
    },
    loadFightersDb,
    lookupFighter,
    fetchPlayerGameLog,
    computePropHitRate,
    renderPropBarChartHTML,
    setPropLine(val) {
      const num = Math.max(0.5, Math.round(Number(val) * 2) / 2);
      if (!Number.isFinite(num) || !_ctx.activePlayerLogs) return;
      _ctx.activePropLine = num;
      const valEl = document.getElementById('scout-prop-line-val');
      const slEl = document.getElementById('scout-prop-slider');
      if (valEl) valEl.textContent = `${num.toFixed(1)} ${_ctx.activePlayerUnit || ''}`;
      if (slEl) slEl.value = num.toFixed(1);
      const wrap = document.getElementById('scout-l10-chart-wrap');
      if (wrap) {
        const hitData = computePropHitRate(_ctx.activePlayerLogs, _ctx.activePlayerMarket, num, 'over', 10);
        wrap.innerHTML = renderPropBarChartHTML(hitData, _ctx.activePlayerUnit || '');
      }
    },
    adjustPropLine(delta) {
      const cur = Number(_ctx.activePropLine ?? 1);
      this.setPropLine(cur + Number(delta || 0));
    },
    destroyCharts
  };

  global.AlignIQScouting = api;
  global.AlignIQMetrics = api;
})(typeof window !== 'undefined' ? window : globalThis);