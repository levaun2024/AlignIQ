// app.js — AlignIQ Live Multi-Sport Intelligence Engine (v12.0)
// Consumes canonical window.AlignIQScoring (scoring_engine.js) and v2.0 Council reports.
(function (global) {
  'use strict';

  const Scoring = global.AlignIQScoring;

  const LEAGUES = [
    { key: 'ALL', label: 'All Sports' },
    { key: 'NBA', label: 'NBA', sport: 'basketball', espn: 'nba', oddsKey: 'basketball_nba', path: 'nba/game/_/gameId/{id}', box: 'nba/boxscore/_/gameId/{id}' },
    { key: 'NFL', label: 'NFL', sport: 'football', espn: 'nfl', oddsKey: 'americanfootball_nfl', path: 'nfl/game/_/gameId/{id}', box: 'nfl/boxscore/_/gameId/{id}' },
    { key: 'NHL', label: 'NHL', sport: 'hockey', espn: 'nhl', oddsKey: 'icehockey_nhl', path: 'nhl/game/_/gameId/{id}', box: 'nhl/boxscore/_/gameId/{id}' },
    { key: 'NCAAF', label: 'NCAAF', sport: 'football', espn: 'college-football', oddsKey: 'americanfootball_ncaaf', path: 'college-football/game/_/gameId/{id}', box: 'college-football/boxscore/_/gameId/{id}', groups: '80' },
    { key: 'NCAAB', label: 'NCAAB', sport: 'basketball', espn: 'mens-college-basketball', oddsKey: 'basketball_ncaab', path: 'mens-college-basketball/game/_/gameId/{id}', box: 'mens-college-basketball/boxscore/_/gameId/{id}', groups: '50' },
    { key: 'NCAAW', label: 'NCAAW', sport: 'basketball', espn: 'womens-college-basketball', oddsKey: 'basketball_wncaab', path: 'womens-college-basketball/game/_/gameId/{id}', box: 'womens-college-basketball/boxscore/_/gameId/{id}', groups: '50' },
    { key: 'MLB', label: 'MLB', sport: 'baseball', espn: 'mlb', oddsKey: 'baseball_mlb', path: 'mlb/game/_/gameId/{id}', box: 'mlb/boxscore/_/gameId/{id}' },
    { key: 'WNBA', label: 'WNBA', sport: 'basketball', espn: 'wnba', oddsKey: 'basketball_wnba', path: 'wnba/game/_/gameId/{id}', box: 'wnba/boxscore/_/gameId/{id}' },
    { key: 'EPL', label: 'EPL', sport: 'soccer', espn: 'eng.1', oddsKey: 'soccer_epl', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}' },
    { key: 'MLS', label: 'MLS', sport: 'soccer', espn: 'usa.1', oddsKey: 'soccer_usa_mls', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}' },
    { key: 'UFC', label: 'UFC', sport: 'mma', espn: 'ufc', oddsKey: 'mma_mixed_martial_arts', path: 'mma/fightcenter/_/id/{id}', box: 'mma/fightcenter/_/id/{id}' }
  ];

  const BOOKS = [
    { key: 'draftkings', name: 'DraftKings', type: 'Sportsbook' },
    { key: 'fanduel', name: 'FanDuel', type: 'Sportsbook' },
    { key: 'betmgm', name: 'BetMGM', type: 'Sportsbook' },
    { key: 'caesars', name: 'Caesars', type: 'Sportsbook' },
    { key: 'espnbet', name: 'ESPN BET', type: 'Sportsbook' },
    { key: 'kalshi', name: 'Kalshi', type: 'Prediction Exchange' },
    { key: 'novig', name: 'Novig', type: 'Peer Exchange' }
  ];

  const state = {
    selectedDate: getTodayEtStr(),
    selectedLeague: 'ALL',
    filterMode: 'all', // 'all' | 'high' | 'live' | 'upcoming' | 'gem'
    games: [],
    yesterdayTeamIds: new Set(),
    oddsByLeague: {},
    propsCache: {},
    newsCache: {},
    selectedGameId: null,
    activeDetailTab: 'odds',
    activeToolsTab: 'slip',
    activeSettingsTab: 'theme',
    slip: loadSlip(),
    councilWeights: { gem: 10, h2h: 60, ros: 30 },
    councilLeagueWeights: {},
    customWeights: null,
    agentReport: null,
    algoConfig: null,
    loading: false
  };

  // --- UTILITIES ---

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

  function getTodayEtStr(offsetDays = 0) {
    const now = new Date();
    const etNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    etNow.setDate(etNow.getDate() + offsetDays);
    const y = etNow.getFullYear();
    const m = String(etNow.getMonth() + 1).padStart(2, '0');
    const d = String(etNow.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftIsoDate(isoDate, deltaDays) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return dt.toISOString().slice(0, 10);
  }

  function formatDisplayDate(isoDate) {
    const today = getTodayEtStr(0);
    if (isoDate === today) return 'Today';
    if (isoDate === getTodayEtStr(-1)) return 'Yesterday';
    if (isoDate === getTodayEtStr(1)) return 'Tomorrow';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function formatTipoff(isoUtc) {
    if (!isoUtc) return '';
    const dt = new Date(isoUtc);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  function fmtMl(ml) {
    const n = Number(ml);
    if (!Number.isFinite(n) || n === 0) return '—';
    const iv = Math.round(n);
    return iv > 0 ? `+${iv}` : `${iv}`;
  }

  function normalizeTeamKey(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\b(state|university|college|fc|sc|cf|united)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function teamsMatch(a, b) {
    const ka = normalizeTeamKey(a);
    const kb = normalizeTeamKey(b);
    if (!ka || !kb) return false;
    if (ka === kb) return true;
    const lastA = ka.split(' ').pop();
    const lastB = kb.split(' ').pop();
    return Boolean(lastA && lastA.length >= 4 && lastA === lastB);
  }

  function loadSlip() {
    try {
      const raw = JSON.parse(localStorage.getItem('aligniq_parlay_slip') || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function saveSlip() {
    try {
      localStorage.setItem('aligniq_parlay_slip', JSON.stringify(state.slip));
    } catch {}
    const el = document.getElementById('saved-count');
    if (el) el.textContent = String(state.slip.length);
  }

  // --- 4-CIPHER GEMATRIA & DAILY NUMEROLOGY ---

  function reduceDigit(n) {
    let val = Math.abs(Math.round(Number(n) || 0));
    while (val > 9 && val !== 11 && val !== 22 && val !== 33) {
      val = String(val)
        .split('')
        .reduce((acc, ch) => acc + Number(ch), 0);
    }
    return val;
  }

  function computeGematria(text) {
    const clean = String(text || '').replace(/[^A-Za-z]/g, '').toUpperCase();
    let ordinal = 0;
    let reduction = 0;
    let revOrdinal = 0;
    let revReduction = 0;

    for (let i = 0; i < clean.length; i++) {
      const pos = clean.charCodeAt(i) - 64;
      const rpos = 27 - pos;
      ordinal += pos;
      reduction += ((pos - 1) % 9) + 1;
      revOrdinal += rpos;
      revReduction += ((rpos - 1) % 9) + 1;
    }

    return {
      ordinal,
      reduction,
      reverseOrdinal: revOrdinal,
      reverseReduction: revReduction
    };
  }

  function computeDateNumerology(isoDate) {
    const [y, m, d] = (isoDate || getTodayEtStr()).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const startOfYear = new Date(Date.UTC(y, 0, 1));
    const dayOfYear = Math.floor((dt - startOfYear) / 86400000) + 1;
    const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const daysLeft = (isLeap ? 366 : 365) - dayOfYear;

    const yShort = y % 100;
    const digitSum = (num) =>
      String(num)
        .split('')
        .reduce((a, c) => a + Number(c), 0);

    const fullSum = m + d + Math.floor(y / 100) + yShort;
    const shortSum = m + d + yShort;
    const reducedSum = digitSum(m) + digitSum(d) + digitSum(y);
    const lifePath = reduceDigit(reducedSum);

    const targets = [...new Set([fullSum, shortSum, reducedSum, lifePath, dayOfYear, daysLeft, m + d])].sort(
      (a, b) => a - b
    );

    return {
      date: isoDate,
      fullSum,
      shortSum,
      reducedSum,
      lifePath,
      dayOfYear,
      daysLeft,
      targets
    };
  }

  function scoreTeamSignals(teamName, isoDate, venue = '') {
    const ciphers = computeGematria(teamName);
    const dm = computeDateNumerology(isoDate);
    const targetSet = new Set(dm.targets);
    const matches = [];
    let score = 18;

    Object.entries(ciphers).forEach(([cipher, val]) => {
      const red = reduceDigit(val);
      if (targetSet.has(val)) {
        score += 24;
        matches.push({ cipher, value: val, type: 'Exact Date Target' });
      } else if (targetSet.has(red)) {
        score += 11;
        matches.push({ cipher, value: val, reduced: red, type: 'Reduced Target' });
      }
    });

    if (venue) {
      const vCiphers = computeGematria(venue);
      Object.entries(ciphers).forEach(([cipher, val]) => {
        if (val > 0 && val === vCiphers[cipher]) {
          score += 10;
          matches.push({ cipher, value: val, type: 'Venue Mirror' });
        }
      });
    }

    return {
      score: Math.min(100, Math.round(score * 10) / 10),
      ciphers,
      matches,
      targets: dm.targets
    };
  }

  // --- COUNCIL REPORT & WEIGHT SYNC ---

  async function syncCouncilMetadata() {
    try {
      const [repRes, cfgRes] = await Promise.all([
        fetch(`./agent_report.json?t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`./algo_config.json?t=${Date.now()}`, { cache: 'no-store' })
      ]);
      if (repRes.ok) state.agentReport = await repRes.json();
      if (cfgRes.ok) state.algoConfig = await cfgRes.json();
    } catch {}

    const rep = state.agentReport || {};
    const cfg = state.algoConfig || {};

    if (cfg.weights || rep.weights) {
      state.councilWeights = { ...(rep.weights || {}), ...(cfg.weights || {}) };
    }
    if (cfg.league_weights || rep.league_weights) {
      state.councilLeagueWeights = { ...(rep.league_weights || {}), ...(cfg.league_weights || {}) };
    }

    updateAccuracyBanner();
    updateAgentStatusBox();
    syncSlidersToActiveWeights();
  }

  function updateAccuracyBanner() {
    const recEl = document.getElementById('acc-record');
    const pctEl = document.getElementById('acc-pct');
    const subEl = document.getElementById('acc-sub');
    if (!recEl || !pctEl) return;

    const rep = state.agentReport || {};
    const bt = rep.backtest_500plus_summary || {};
    const wins = Number(rep.wins ?? 0);
    const losses = Number(rep.losses ?? 0);
    const wr = Number(rep.win_rate ?? 0);

    recEl.textContent = `Graded Picks: ${wins}–${losses}`;
    pctEl.textContent = `${wr}%`;
    if (subEl) {
      subEl.textContent = bt.sample_size
        ? `Backtest (${bt.sample_size} games): ${bt.win_rate_pct}% WR · Tap for boardroom dossiers`
        : 'Tap to inspect boardroom dossiers, boxscores & locked odds';
    }
  }

  function updateAgentStatusBox() {
    const box = document.getElementById('agent-status-box');
    if (!box) return;

    const rep = state.agentReport || {};
    const bt = rep.backtest_500plus_summary || {};
    const health = rep.platform_health || {};
    const w = state.customWeights || state.councilWeights;

    const healthBadge = health.score ? ` · Council Health ${health.score}/100 (${health.grade})` : '';
    const btLine = bt.sample_size
      ? `500+ Backtest: <strong>${esc(bt.sample_size)} games</strong> (${esc(bt.win_rate_pct)}% WR, Brier ${esc(bt.brier_score ?? 'N/A')}) · `
      : '';

    box.innerHTML = `
      <strong>12-Agent Council Active${esc(healthBadge)}</strong>
      <div style="margin-top:3px;font-size:11px;line-height:1.4;">
        ${btLine}60d Live: <strong>${esc(rep.record || '0-0')}</strong> (${esc(rep.win_rate ?? 0)}%) ·
        Active Weights: <strong>${esc(w.gem)}% Sig / ${esc(w.h2h)}% Odds / ${esc(w.ros)}% Form</strong>
      </div>
    `;
  }

  function syncSlidersToActiveWeights() {
    const w = state.customWeights || state.councilWeights;
    const gEl = document.getElementById('w-gem');
    const hEl = document.getElementById('w-h2h');
    const rEl = document.getElementById('w-ros');
    if (gEl) gEl.value = w.gem;
    if (hEl) hEl.value = w.h2h;
    if (rEl) rEl.value = w.ros;
    const gv = document.getElementById('w-gem-val');
    const hv = document.getElementById('w-h2h-val');
    const rv = document.getElementById('w-ros-val');
    if (gv) gv.textContent = `${w.gem}%`;
    if (hv) hv.textContent = `${w.h2h}%`;
    if (rv) rv.textContent = `${w.ros}%`;
  }

  window.syncOwnerAlgoLock = function () {
    updateAgentStatusBox();
  };

  window.toggleTuner = function () {
    const panel = document.getElementById('tuner-panel');
    if (!panel) return;
    panel.classList.toggle('open');
  };

  window.onWeightChange = function () {
    const gem = Number(document.getElementById('w-gem')?.value ?? 10);
    const h2h = Number(document.getElementById('w-h2h')?.value ?? 60);
    const ros = Number(document.getElementById('w-ros')?.value ?? 30);
    state.customWeights = { gem, h2h, ros };
    syncSlidersToActiveWeights();
    updateAgentStatusBox();
    recomputeAllGameScores();
    renderFeed();
  };

  window.resetToAgentWeights = function () {
    state.customWeights = null;
    syncSlidersToActiveWeights();
    updateAgentStatusBox();
    recomputeAllGameScores();
    renderFeed();
  };

  // --- ESPN & ODDS API INGESTION ---

  async function fetchEspnScoreboard(leagueObj, isoDate) {
    const yyyymmdd = isoDate.replace(/-/g, '');
    let url = `https://site.api.espn.com/apis/site/v2/sports/${leagueObj.sport}/${leagueObj.espn}/scoreboard?dates=${yyyymmdd}&limit=200`;
    if (leagueObj.groups) url += `&groups=${leagueObj.groups}`;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function fetchLeagueOdds(leagueObj, bypassCache = false) {
    if (!leagueObj.oddsKey) return [];
    const url = `https://api.the-odds-api.com/v4/sports/${leagueObj.oddsKey}/odds/?regions=us,us2,us_ex&markets=h2h,spreads,totals&oddsFormat=american`;
    try {
      const headers = {};
      if (bypassCache && global.ALIGNIQ_IS_OWNER) {
        headers['X-Force-Refresh'] = '1';
      }
      const res = await fetch(url, { headers });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  function parseRecordPct(recStr) {
    const m = String(recStr || '').match(/^(\d+)-(\d+)(?:-(\d+))?/);
    if (!m) return null;
    const w = Number(m[1]);
    const l = Number(m[2]);
    const t = Number(m[3] || 0);
    const total = w + l + t;
    return total > 0 ? (w + 0.5 * t) / total : null;
  }

  function extractCompetitorInfo(compTeam, isMma) {
    if (isMma) {
      const ath = compTeam.athlete || {};
      const name = String(ath.fullName || ath.displayName || '').trim();
      const short = String(ath.shortName || name).trim();
      const abbr = name
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 4);
      const logo = (ath.headshot || {}).href || (ath.flag || {}).href || '';
      const recs = compTeam.records || [];
      const overall = (recs[0] && recs[0].summary) || '0-0';
      return {
        id: String(compTeam.id || ath.id || ''),
        name,
        short,
        abbr,
        logo,
        record: overall,
        split: '',
        overallPct: parseRecordPct(overall),
        splitPct: null,
        score: compTeam.score ?? ''
      };
    }

    const team = compTeam.team || {};
    const name = String(team.displayName || team.name || '').trim();
    const short = String(team.shortDisplayName || team.name || name).trim();
    const abbr = String(team.abbreviation || '').toUpperCase();
    const logo = team.logo || (team.logos && team.logos[0] && team.logos[0].href) || '';
    const ha = String(compTeam.homeAway || '').toLowerCase();

    let overall = '';
    let split = '';
    for (const r of compTeam.records || []) {
      const rt = String(r.type || r.name || '').toLowerCase();
      const sum = String(r.summary || '').trim();
      if (!sum) continue;
      if ((rt === 'total' || rt === 'overall' || rt === 'ytd') && !overall) overall = sum;
      if (ha === 'home' && rt === 'home' && !split) split = `Home ${sum}`;
      if (ha === 'away' && (rt === 'road' || rt === 'away') && !split) split = `Away ${sum}`;
    }
    if (!overall && compTeam.records?.[0]?.summary) overall = compTeam.records[0].summary;

    return {
      id: String(team.id || compTeam.id || ''),
      name,
      short,
      abbr,
      logo,
      record: overall || '0-0',
      split,
      overallPct: parseRecordPct(overall),
      splitPct: parseRecordPct(split.replace(/^(Home|Away)\s+/, '')),
      score: compTeam.score ?? ''
    };
  }

  function matchOddsEvent(oddsList, homeName, awayName) {
    if (!Array.isArray(oddsList) || !oddsList.length) return null;
    for (const ev of oddsList) {
      if (teamsMatch(ev.home_team, homeName) && teamsMatch(ev.away_team, awayName)) {
        return ev;
      }
      if (teamsMatch(ev.home_team, awayName) && teamsMatch(ev.away_team, homeName)) {
        return ev;
      }
    }
    return null;
  }

  function buildBookOffers(oddsEv, espnComp, home, away) {
    const offers = [];
    const seenKeys = new Set();

    if (oddsEv && Array.isArray(oddsEv.bookmakers)) {
      const reversed = teamsMatch(oddsEv.home_team, away.name) && teamsMatch(oddsEv.away_team, home.name);
      for (const bm of oddsEv.bookmakers) {
        const bKey = String(bm.key || '').toLowerCase();
        const bookMeta = BOOKS.find((b) => b.key === bKey) || {
          key: bKey,
          name: bm.title || bKey.toUpperCase(),
          type: 'Sportsbook'
        };
        const h2hMkt = (bm.markets || []).find((m) => m.key === 'h2h');
        const spMkt = (bm.markets || []).find((m) => m.key === 'spreads');
        const totMkt = (bm.markets || []).find((m) => m.key === 'totals');

        let homeMl = null;
        let awayMl = null;
        if (h2hMkt && Array.isArray(h2hMkt.outcomes)) {
          for (const out of h2hMkt.outcomes) {
            if (!reversed && teamsMatch(out.name, home.name)) homeMl = out.price;
            else if (!reversed && teamsMatch(out.name, away.name)) awayMl = out.price;
            else if (reversed && teamsMatch(out.name, home.name)) homeMl = out.price;
            else if (reversed && teamsMatch(out.name, away.name)) awayMl = out.price;
          }
        }

        let spreadText = '';
        if (spMkt && Array.isArray(spMkt.outcomes)) {
          const hOut = spMkt.outcomes.find((o) => teamsMatch(o.name, home.name));
          if (hOut && hOut.point !== undefined) {
            const pt = Number(hOut.point);
            spreadText = `${home.abbr} ${pt > 0 ? '+' + pt : pt} (${fmtMl(hOut.price)})`;
          }
        }

        let totalText = '';
        if (totMkt && Array.isArray(totMkt.outcomes)) {
          const ov = totMkt.outcomes.find((o) => String(o.name).toLowerCase() === 'over');
          if (ov && ov.point !== undefined) {
            totalText = `O/U ${ov.point}`;
          }
        }

        if (homeMl !== null || awayMl !== null || spreadText) {
          seenKeys.add(bKey);
          offers.push({
            key: bookMeta.key,
            name: bookMeta.name,
            type: bookMeta.type,
            homeMl,
            awayMl,
            spread: spreadText,
            total: totalText
          });
        }
      }
    }

    // Include ESPN consensus fallback if no bookmaker offers matched
    const espnOdds = (espnComp.odds && espnComp.odds[0]) || null;
    if (espnOdds && !seenKeys.has('espnbet')) {
      const hMl = Number(espnOdds.homeTeamOdds?.moneyLine ?? espnOdds.moneyline?.home?.close?.odds ?? NaN);
      const aMl = Number(espnOdds.awayTeamOdds?.moneyLine ?? espnOdds.moneyline?.away?.close?.odds ?? NaN);
      offers.push({
        key: 'espnbet',
        name: espnOdds.provider?.name || 'ESPN Consensus',
        type: 'Consensus',
        homeMl: Number.isFinite(hMl) && hMl !== 0 ? hMl : null,
        awayMl: Number.isFinite(aMl) && aMl !== 0 ? aMl : null,
        spread: espnOdds.details || '',
        total: espnOdds.overUnder ? `O/U ${espnOdds.overUnder}` : ''
      });
    }

    return offers;
  }

  function findBestOffer(offers, side) {
    let best = null;
    for (const off of offers) {
      const ml = side === 'home' ? off.homeMl : off.awayMl;
      if (ml === null || ml === undefined || !Number.isFinite(Number(ml))) continue;
      if (!best || Number(ml) > Number(best.ml)) {
        best = { book: off.name, type: off.type, ml: Number(ml) };
      }
    }
    return best;
  }

  function computeGameScore(game) {
    const activeWeights = state.customWeights || state.councilLeagueWeights[game.league] || state.councilWeights;

    const calcRos = (team, isHome, isB2b) => {
      const base = team.overallPct !== null ? team.overallPct : 0.5;
      const blended = team.splitPct !== null ? base * 0.65 + team.splitPct * 0.35 : base;
      let score = 22 + blended * 58;
      if (isHome) score += 3;
      if (isB2b) score -= 6.5;
      return Math.max(10, Math.min(95, Math.round(score * 10) / 10));
    };

    const homeRos = calcRos(game.home, true, game.homeB2b);
    const awayRos = calcRos(game.away, false, game.awayB2b);

    let homeH2H = 50;
    let awayH2H = 50;
    if (game.noVig.valid) {
      homeH2H = Math.max(36, Math.min(68, 36 + game.noVig.homeProb * 32));
      awayH2H = Math.max(36, Math.min(68, 36 + game.noVig.awayProb * 32));
    } else {
      const hBase = game.home.overallPct ?? 0.5;
      const aBase = game.away.overallPct ?? 0.5;
      const diff = (hBase - aBase) * 14 + 1.2;
      homeH2H = Math.max(38, Math.min(66, 52 + diff));
      awayH2H = Math.max(38, Math.min(66, 52 - diff));
    }

    // Live score margin nudge if game is currently in-progress
    let liveShift = 0;
    if (game.statusState === 'in') {
      const hPts = Number(game.home.score || 0);
      const aPts = Number(game.away.score || 0);
      const diff = hPts - aPts;
      const scale = game.league === 'NHL' || game.league === 'MLB' || game.league === 'EPL' || game.league === 'MLS' ? 4.5 : 1.1;
      liveShift = Math.max(-18, Math.min(18, diff * scale));
    }

    const scored = Scoring.scoreMatchup(
      { gem: game.homeSignals.score, h2h: homeH2H, ros: homeRos, lineMove: game.homeLineMove || 0 },
      { gem: game.awaySignals.score, h2h: awayH2H, ros: awayRos, lineMove: game.awayLineMove || 0 },
      {
        league: game.league,
        weights: activeWeights,
        liveShift: game.statusState === 'in' ? liveShift : 0,
        fairHomeProb: game.noVig.valid ? game.noVig.homeProb : null
      }
    );

    const pickSide = scored.pick;
    const bestOffer = pickSide === 'home' ? game.bestHome : game.bestAway;
    const fairProb = game.noVig.valid
      ? pickSide === 'home'
        ? game.noVig.homeProb
        : game.noVig.awayProb
      : scored.pregameConfidence / 100;

    const evPct = bestOffer ? Scoring.computeEvPct(scored.pregameConfidence / 100, bestOffer.ml) : 0;
    const kelly = bestOffer ? Scoring.computeQuarterKelly(scored.pregameConfidence / 100, bestOffer.ml) : { units: 0 };

    game.scored = scored;
    game.bestPickOffer = bestOffer;
    game.evPct = evPct;
    game.kellyUnits = kelly.units;
    game.fairPickProb = fairProb;
  }

  function recomputeAllGameScores() {
    state.games.forEach(computeGameScore);
  }

  // --- MAIN SLATE LOADER ---

  window.loadSlate = async function (silent = false) {
    if (state.loading) return;
    state.loading = true;
    const badgeEl = document.getElementById('live-count-badge');
    const feedEl = document.getElementById('games-feed');
    if (badgeEl) badgeEl.textContent = 'Syncing...';
    if (!silent && feedEl && !state.games.length) {
      feedEl.innerHTML = '<div class="empty-card">Syncing live markets, injuries &amp; quantitative projections...</div>';
    }

    await syncCouncilMetadata();

    const activeLeagues = LEAGUES.filter((l) => l.key !== 'ALL');
    const yesterdayIso = shiftIsoDate(state.selectedDate, -1);

    // Fetch yesterday's scoreboards for B2B fatigue detection alongside selected date's scoreboards
    const [todayBoards, yesterdayBoards] = await Promise.all([
      Promise.all(activeLeagues.map((lg) => fetchEspnScoreboard(lg, state.selectedDate))),
      Promise.all(
        activeLeagues.map((lg) =>
          ['NBA', 'NHL', 'NCAAB', 'NCAAW', 'MLB', 'WNBA'].includes(lg.key)
            ? fetchEspnScoreboard(lg, yesterdayIso)
            : Promise.resolve(null)
        )
      )
    ]);

    const yestIds = new Set();
    yesterdayBoards.forEach((sb) => {
      if (!sb || !Array.isArray(sb.events)) return;
      sb.events.forEach((ev) => {
        (ev.competitions || []).forEach((c) => {
          (c.competitors || []).forEach((t) => {
            const tid = String(t.team?.id || t.id || '');
            if (tid) yestIds.add(tid);
          });
        });
      });
    });
    state.yesterdayTeamIds = yestIds;

    // Fetch live odds for leagues that actually have games on the selected date
    const leaguesWithGames = activeLeagues.filter((_, idx) => (todayBoards[idx]?.events || []).length > 0);
    const bypassCache = !silent && Boolean(global.ALIGNIQ_IS_OWNER);

    const oddsResults = await Promise.all(
      leaguesWithGames.map((lg) => fetchLeagueOdds(lg, bypassCache))
    );
    leaguesWithGames.forEach((lg, idx) => {
      state.oddsByLeague[lg.key] = oddsResults[idx] || [];
    });

    const assembled = [];
    activeLeagues.forEach((lg, idx) => {
      const sb = todayBoards[idx];
      if (!sb || !Array.isArray(sb.events)) return;
      const isMma = lg.key === 'UFC';
      const oddsList = state.oddsByLeague[lg.key] || [];

      sb.events.forEach((ev) => {
        const evId = String(ev.id || '');
        const comps = ev.competitions || [];
        const iterComps = isMma ? comps : comps.slice(0, 1);

        iterComps.forEach((comp) => {
          const competitors = comp.competitors || [];
          if (competitors.length < 2) return;

          const homeC = isMma
            ? competitors[0]
            : competitors.find((c) => String(c.homeAway).toLowerCase() === 'home') || competitors[0];
          const awayC = isMma
            ? competitors[1]
            : competitors.find((c) => String(c.homeAway).toLowerCase() === 'away') || competitors[1];

          const home = extractCompetitorInfo(homeC, isMma);
          const away = extractCompetitorInfo(awayC, isMma);
          if (!home.name || !away.name) return;

          const stType = comp.status?.type || {};
          const statusState = String(stType.state || 'pre').toLowerCase(); // 'pre' | 'in' | 'post'
          const statusDetail = String(stType.shortDetail || stType.detail || formatTipoff(comp.date) || '');
          const venue = String(comp.venue?.fullName || '');

          const oddsEv = matchOddsEvent(oddsList, home.name, away.name);
          const offers = buildBookOffers(oddsEv, comp, home, away);
          const bestHome = findBestOffer(offers, 'home');
          const bestAway = findBestOffer(offers, 'away');
          const noVig = Scoring.computeNoVigProbabilities(bestHome?.ml, bestAway?.ml);

          const homeSignals = scoreTeamSignals(home.name, state.selectedDate, venue);
          const awaySignals = scoreTeamSignals(away.name, state.selectedDate, venue);

          const uniqueId = isMma ? `ufc-${evId}-${comp.id}` : evId;
          const gamecastUrl = `https://www.espn.com/${lg.path.replace('{id}', evId)}`;
          const boxscoreUrl = `https://www.espn.com/${lg.box.replace('{id}', evId)}`;

          const gameObj = {
            id: uniqueId,
            espnEventId: evId,
            league: lg.key,
            sport: lg.sport,
            espnLeague: lg.espn,
            oddsKey: lg.oddsKey,
            isMma,
            date: state.selectedDate,
            tipoffUtc: comp.date || '',
            venue,
            broadcast: ((comp.broadcasts && comp.broadcasts[0]?.names) || []).join(', '),
            statusState,
            statusDetail,
            home,
            away,
            homeB2b: Boolean(home.id && yestIds.has(home.id)),
            awayB2b: Boolean(away.id && yestIds.has(away.id)),
            offers,
            bestHome,
            bestAway,
            noVig,
            homeSignals,
            awaySignals,
            homeLineMove: 0,
            awayLineMove: 0,
            gamecastUrl,
            boxscoreUrl
          };

          computeGameScore(gameObj);
          assembled.push(gameObj);
        });
      });
    });

    // Sort: Live first, then highest model confidence
    assembled.sort((a, b) => {
      const rank = (g) => (g.statusState === 'in' ? 0 : g.statusState === 'pre' ? 1 : 2);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return (b.scored?.confidence || 50) - (a.scored?.confidence || 50);
    });

    state.games = assembled;
    state.loading = false;

    renderSportsBar();
    renderFeed();
    renderNumerologyPills();

    const liveCnt = assembled.filter((g) => g.statusState === 'in').length;
    if (badgeEl) {
      badgeEl.textContent = liveCnt > 0 ? `${liveCnt} Live · ${assembled.length} Games` : `${assembled.length} Matchups`;
    }
    const subEl = document.getElementById('feed-sub');
    if (subEl) {
      subEl.textContent = `${formatDisplayDate(state.selectedDate)} · Multi-book lines & canonical model`;
    }
  };

  // --- NAVIGATION & FILTERS ---

  function renderSportsBar() {
    const bar = document.getElementById('sports-bar');
    if (!bar) return;

    const counts = { ALL: state.games.length };
    state.games.forEach((g) => {
      counts[g.league] = (counts[g.league] || 0) + 1;
    });

    bar.innerHTML = LEAGUES.map((lg) => {
      const cnt = counts[lg.key] || 0;
      const active = state.selectedLeague === lg.key ? 'active' : '';
      return `<button class="sport-pill ${active}" onclick="selectLeague('${lg.key}')">${esc(lg.label)} <span style="opacity:0.65;">${cnt}</span></button>`;
    }).join('');
  }

  window.selectLeague = function (leagueKey) {
    state.selectedLeague = leagueKey;
    renderSportsBar();
    renderFeed();
  };

  window.setFilterMode = function (mode) {
    state.filterMode = mode;
    document.querySelectorAll('.mode-pill').forEach((p) => p.classList.remove('active'));
    const pill = document.getElementById(`mode-${mode}`);
    if (pill) pill.classList.add('active');
    renderFeed();
  };

  window.shiftDate = function (delta) {
    state.selectedDate = shiftIsoDate(state.selectedDate, delta);
    syncDateControls();
    window.loadSlate(false);
  };

  window.onPickDate = function (val) {
    if (!val) return;
    state.selectedDate = val;
    syncDateControls();
    window.loadSlate(false);
  };

  window.goToday = function () {
    state.selectedDate = getTodayEtStr(0);
    syncDateControls();
    window.loadSlate(false);
  };

  function syncDateControls() {
    const disp = document.getElementById('date-display');
    const picker = document.getElementById('date-picker');
    const todayBtn = document.getElementById('today-btn');
    if (disp) disp.textContent = formatDisplayDate(state.selectedDate);
    if (picker) picker.value = state.selectedDate;
    if (todayBtn) {
      todayBtn.style.display = state.selectedDate === getTodayEtStr(0) ? 'none' : '';
    }
  }

  // --- MAIN FEED RENDERER ---

  window.renderFeed = function () {
    const feed = document.getElementById('games-feed');
    if (!feed) return;

    const query = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
    const filtered = state.games.filter((g) => {
      if (state.selectedLeague !== 'ALL' && g.league !== state.selectedLeague) return false;
      if (state.filterMode === 'high' && (g.scored?.pregameConfidence || 0) < 70) return false;
      if (state.filterMode === 'live' && g.statusState !== 'in') return false;
      if (state.filterMode === 'upcoming' && g.statusState !== 'pre') return false;
      if (state.filterMode === 'gem' && Math.max(g.homeSignals.score, g.awaySignals.score) < 55) return false;
      if (query) {
        const hay = `${g.league} ${g.away.name} ${g.home.name} ${g.away.abbr} ${g.home.abbr} ${g.venue}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      feed.innerHTML = `<div class="empty-card">No matchups match the current filter on ${esc(formatDisplayDate(state.selectedDate))}.</div>`;
      return;
    }

    feed.innerHTML = filtered.map(renderGameCardHtml).join('');
  };

  function renderGameCardHtml(g) {
    const sc = g.scored;
    const pickedTeam = sc.pick === 'home' ? g.home : g.away;
    const isLive = g.statusState === 'in';
    const isFinal = g.statusState === 'post';
    const inSlip = state.slip.some((s) => s.id === g.id);

    const statusTag = isLive
      ? `<span class="live-tag">● LIVE · ${esc(g.statusDetail)}</span>`
      : isFinal
        ? `<span class="final-tag">FINAL</span>`
        : `<span>${esc(g.statusDetail)}</span>`;

    const confClass = sc.confidence >= 70 ? 'high' : sc.confidence >= 60 ? 'mid' : '';
    const evBadge =
      g.evPct > 0
        ? `<span class="edge-chip pos">+${esc(g.evPct)}% EV</span>`
        : sc.edgePct !== null && sc.edgePct > 0
          ? `<span class="edge-chip">+${esc(sc.edgePct)}% Edge</span>`
          : '';

    const dogChip = sc.isUnderdogPick
      ? `<span class="edge-chip warn">LIVE DOG</span>`
      : sc.dogGateTriggered
        ? `<span class="edge-chip">FAV HELD</span>`
        : '';

    const bestLineText = g.bestPickOffer
      ? `${fmtMl(g.bestPickOffer.ml)} (${esc(g.bestPickOffer.book)})`
      : 'Lines Pending';

    const teamRow = (team, side, isB2b) => {
      const isPick = sc.pick === side;
      const bestOff = side === 'home' ? g.bestHome : g.bestAway;
      const showScore = isLive || isFinal;
      return `
        <div class="team-row ${isPick ? 'picked' : ''}">
          <div class="team-left">
            ${team.logo ? `<img class="team-logo" src="${esc(team.logo)}" alt="" loading="lazy" />` : `<div class="team-logo placeholder">${esc(team.abbr.slice(0, 3))}</div>`}
            <div>
              <div class="team-name">${esc(team.name)} ${isB2b ? '<span class="b2b-tag">B2B</span>' : ''}</div>
              <div class="team-rec">${esc(team.record)}${team.split ? ' · ' + esc(team.split) : ''}</div>
            </div>
          </div>
          <div class="team-right">
            ${showScore ? `<span class="team-score">${esc(team.score)}</span>` : ''}
            <span class="odds-pill ${isPick ? 'accent' : ''}">${bestOff ? fmtMl(bestOff.ml) : '—'}</span>
          </div>
        </div>
      `;
    };

    return `
      <article class="game-card" onclick="openGameDetail('${esc(g.id)}')">
        <div class="card-top">
          <div class="league-badge">${esc(g.league)} · ${statusTag}</div>
          <div class="card-badges">
            ${dogChip}
            ${evBadge}
            <span class="conf-badge ${confClass}">${esc(sc.confidence)}% CONF</span>
          </div>
        </div>

        <div class="teams-stack">
          ${teamRow(g.away, 'away', g.awayB2b)}
          ${teamRow(g.home, 'home', g.homeB2b)}
        </div>

        <div class="card-footer">
          <div class="pick-summary">
            Pick: <strong>${esc(pickedTeam.short || pickedTeam.name)}</strong> · ${bestLineText}
          </div>
          <div class="card-actions" onclick="event.stopPropagation()">
            <button type="button" class="mini-btn" onclick="openSourceBox('${esc(g.id)}')">Sources</button>
            <button type="button" class="mini-btn ${inSlip ? 'saved' : ''}" onclick="toggleSlipLeg('${esc(g.id)}')">${inSlip ? '★ Saved' : '☆ Slip'}</button>
          </div>
        </div>
      </article>
    `;
  }

  // --- GAME DETAIL MODAL ---

  window.openGameDetail = function (gameId) {
    const g = state.games.find((item) => item.id === gameId);
    if (!g) return;
    state.selectedGameId = gameId;
    state.activeDetailTab = 'odds';

    const titleEl = document.getElementById('detail-title');
    if (titleEl) {
      titleEl.textContent = g.isMma ? `${g.away.name} vs ${g.home.name}` : `${g.away.name} @ ${g.home.name}`;
    }

    const rosBtn = document.getElementById('tab-ros-btn');
    if (rosBtn) rosBtn.textContent = g.isMma ? 'Weight Cut' : 'Health';

    document.querySelectorAll('#detail-tabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === 'odds');
    });

    const modal = document.getElementById('detail-modal');
    if (modal) modal.classList.add('open');
    renderDetailTab();
  };

  window.switchTab = function (tabName, btnEl) {
    state.activeDetailTab = tabName;
    document.querySelectorAll('#detail-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    renderDetailTab();
  };

  async function renderDetailTab() {
    const body = document.getElementById('detail-body');
    const g = state.games.find((item) => item.id === state.selectedGameId);
    if (!body || !g) return;

    const tab = state.activeDetailTab;
    if (tab === 'odds') {
      renderOddsTab(body, g);
    } else if (tab === 'props') {
      await renderPropsTab(body, g);
    } else if (tab === 'trends') {
      renderModelEdgeTab(body, g);
    } else if (tab === 'gem') {
      renderSignalsTab(body, g);
    } else if (tab === 'ros') {
      renderHealthTab(body, g);
    } else if (tab === 'news') {
      await renderNewsTab(body, g);
    }
  }

  function renderOddsTab(body, g) {
    const sc = g.scored;
    const pickedTeam = sc.pick === 'home' ? g.home : g.away;
    const nvHomePct = g.noVig.valid ? `${(g.noVig.homeProb * 100).toFixed(1)}%` : '—';
    const nvAwayPct = g.noVig.valid ? `${(g.noVig.awayProb * 100).toFixed(1)}%` : '—';

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;font-size:12px;">
        <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:10.5px;color:var(--text-muted);font-weight:700;">MODEL PROJECTION (${esc(sc.confidenceTier)})</div>
              <div style="font-size:15px;font-weight:800;color:var(--accent);margin-top:2px;">${esc(pickedTeam.name)} (${esc(sc.confidence)}%)</div>
            </div>
            <div style="text-align:right;font-size:11px;">
              <div>+EV: <strong>${g.evPct > 0 ? '+' + g.evPct + '%' : g.evPct + '%'}</strong></div>
              <div>1/4 Kelly: <strong>${esc(g.kellyUnits)}u</strong></div>
            </div>
          </div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">
            No-Vig Fair Odds: ${esc(g.away.abbr)} <strong>${nvAwayPct}</strong> · ${esc(g.home.abbr)} <strong>${nvHomePct}</strong>
            ${g.noVig.valid ? ` (Book Vig ${g.noVig.vigPct}%)` : ''}
          </div>
        </div>

        <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:10px;overflow-x:auto;">
          <div style="font-size:11px;font-weight:800;margin-bottom:6px;">US Sportsbooks &amp; Prediction Exchanges</div>
          ${
            g.offers.length
              ? `<table style="width:100%;border-collapse:collapse;font-size:11.5px;">
                  <thead>
                    <tr style="border-bottom:1px solid var(--border);color:var(--text-muted);">
                      <th style="text-align:left;padding:5px;">Book / Exchange</th>
                      <th style="text-align:right;padding:5px;">${esc(g.away.abbr)}</th>
                      <th style="text-align:right;padding:5px;">${esc(g.home.abbr)}</th>
                      <th style="text-align:right;padding:5px;">Line</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${g.offers
                      .map(
                        (o) => `<tr style="border-bottom:1px solid var(--border);">
                          <td style="padding:6px 5px;font-weight:700;">${esc(o.name)} <span style="font-size:9.5px;color:var(--text-dim);">${esc(o.type)}</span></td>
                          <td style="padding:6px 5px;text-align:right;font-weight:700;">${fmtMl(o.awayMl)}</td>
                          <td style="padding:6px 5px;text-align:right;font-weight:700;">${fmtMl(o.homeMl)}</td>
                          <td style="padding:6px 5px;text-align:right;color:var(--text-muted);">${esc(o.spread || o.total || '—')}</td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>`
              : '<div style="color:var(--text-muted);padding:8px 0;">Live exchange lines have not posted yet for this matchup.</div>'
          }
        </div>
      </div>
    `;
  }

  async function renderPropsTab(body, g) {
    if (g.isMma) {
      body.innerHTML = `<div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:12px;font-size:12px;">Fight props and method-of-victory markets appear here when posted by US books.</div>`;
      return;
    }

    if (state.propsCache[g.id]) {
      body.innerHTML = state.propsCache[g.id];
      return;
    }

    body.innerHTML = '<p style="font-size:12px;color:var(--text-muted);">Loading player props &amp; DFS lines...</p>';

    try {
      const eventsUrl = `https://api.the-odds-api.com/v4/sports/${g.oddsKey}/events`;
      const evRes = await fetch(eventsUrl);
      const evList = evRes.ok ? await evRes.json() : [];
      const matched = matchOddsEvent(evList, g.home.name, g.away.name);

      if (!matched) {
        const emptyHtml = `<div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:12px;font-size:12px;color:var(--text-muted);">Player props are not open yet for this game.</div>`;
        state.propsCache[g.id] = emptyHtml;
        body.innerHTML = emptyHtml;
        return;
      }

      const markets =
        g.sport === 'basketball'
          ? 'player_points,player_rebounds,player_assists,player_threes'
          : g.sport === 'football'
            ? 'player_pass_yds,player_rush_yds,player_reception_yds,player_anytime_td'
            : g.sport === 'hockey'
              ? 'player_points,player_shots_on_goal'
              : 'batter_hits,pitcher_strikeouts';

      const propUrl = `https://api.the-odds-api.com/v4/sports/${g.oddsKey}/events/${matched.id}/odds?regions=us&markets=${markets}&oddsFormat=american`;
      const pRes = await fetch(propUrl);
      const pData = pRes.ok ? await pRes.json() : null;
      const bm = pData?.bookmakers?.[0];

      if (!bm || !Array.isArray(bm.markets) || !bm.markets.length) {
        const emptyHtml = `<div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:12px;font-size:12px;color:var(--text-muted);">No player prop lines posted yet.</div>`;
        state.propsCache[g.id] = emptyHtml;
        body.innerHTML = emptyHtml;
        return;
      }

      const html = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <div style="font-size:11px;color:var(--text-muted);">Source: <strong>${esc(bm.title || bm.key)}</strong></div>
          ${bm.markets
            .map((mkt) => {
              const label = String(mkt.key || '').replace(/^player_/, '').replace(/_/g, ' ').toUpperCase();
              const overs = (mkt.outcomes || []).filter((o) => String(o.name).toLowerCase() === 'over').slice(0, 8);
              return `
                <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:10px;">
                  <div style="font-weight:800;font-size:11px;color:var(--blue);margin-bottom:6px;">${esc(label)}</div>
                  ${overs
                    .map(
                      (o) => `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--border);">
                        <span>${esc(o.description || 'Player')}</span>
                        <strong>Over ${esc(o.point)} (${fmtMl(o.price)})</strong>
                      </div>`
                    )
                    .join('')}
                </div>
              `;
            })
            .join('')}
        </div>
      `;
      state.propsCache[g.id] = html;
      body.innerHTML = html;
    } catch {
      body.innerHTML = `<div style="font-size:12px;color:var(--text-muted);">Unable to load player props right now.</div>`;
    }
  }

  function renderModelEdgeTab(body, g) {
    const sc = g.scored;
    const p = sc.pillars;
    const w = sc.weightsUsed;

    const barRow = (label, aVal, hVal) => `
      <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:9px;">
        <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin-bottom:5px;">
          <span>${esc(g.away.abbr)}: ${esc(aVal)}</span>
          <span style="color:var(--text-muted);">${esc(label)}</span>
          <span>${esc(g.home.abbr)}: ${esc(hVal)}</span>
        </div>
        <div style="display:flex;height:7px;border-radius:999px;overflow:hidden;background:var(--surface-2);">
          <div style="width:${Math.max(5, Math.min(95, (aVal / Math.max(1, aVal + hVal)) * 100))}%;background:#38bdf8;"></div>
          <div style="flex:1;background:#00d285;"></div>
        </div>
      </div>
    `;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;">
          <div style="display:flex;justify-content:space-between;font-weight:800;">
            <span>${esc(g.away.abbr)} Composite: ${esc(sc.awayScore)}</span>
            <span>${esc(g.home.abbr)} Composite: ${esc(sc.homeScore)}</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:5px;">${esc(sc.dogGateReason)}</div>
        </div>

        ${barRow(`Market Odds & Line (${w.h2h}% wt)`, p.away.normH2H, p.home.normH2H)}
        ${barRow(`Form, Rest & Split (${w.ros}% wt)`, p.away.rawRos, p.home.rawRos)}
        ${barRow(`Pattern Signals (${w.gem}% wt)`, p.away.scaledGem, p.home.scaledGem)}
      </div>
    `;
  }

  function renderSignalsTab(body, g) {
    const renderTeamCipherBox = (team, sig) => `
      <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <strong>${esc(team.name)}</strong>
          <span style="font-weight:800;color:var(--accent);">Signal Score: ${esc(sig.score)}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center;font-size:11px;">
          <div style="background:var(--bg);padding:6px;border-radius:8px;"><strong>${sig.ciphers.ordinal}</strong><div style="font-size:9.5px;color:var(--text-muted);">Ordinal</div></div>
          <div style="background:var(--bg);padding:6px;border-radius:8px;"><strong>${sig.ciphers.reduction}</strong><div style="font-size:9.5px;color:var(--text-muted);">Reduction</div></div>
          <div style="background:var(--bg);padding:6px;border-radius:8px;"><strong>${sig.ciphers.reverseOrdinal}</strong><div style="font-size:9.5px;color:var(--text-muted);">Rev Ord</div></div>
          <div style="background:var(--bg);padding:6px;border-radius:8px;"><strong>${sig.ciphers.reverseReduction}</strong><div style="font-size:9.5px;color:var(--text-muted);">Rev Red</div></div>
        </div>
        <div style="margin-top:6px;font-size:11px;color:var(--text-muted);">
          ${
            sig.matches.length
              ? 'Aligned hits: ' + sig.matches.map((m) => `${m.cipher} (${m.value})`).join(', ')
              : 'No direct date-target cipher hits.'
          }
        </div>
      </div>
    `;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        ${renderTeamCipherBox(g.away, g.awaySignals)}
        ${renderTeamCipherBox(g.home, g.homeSignals)}
      </div>
    `;
  }

  function renderHealthTab(body, g) {
    if (g.isMma) {
      const aCut = g.awaySignals.score >= 55 ? 'Watch Late Cut' : 'On Target';
      const hCut = g.homeSignals.score >= 55 ? 'Watch Late Cut' : 'On Target';
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;">
            <strong>Fighter Weigh-In &amp; Readiness Gauge</strong>
            <div style="margin-top:8px;display:flex;justify-content:space-between;"><span>${esc(g.away.name)} (${esc(g.away.record)})</span><strong>${esc(aCut)}</strong></div>
            <div style="margin-top:6px;display:flex;justify-content:space-between;"><span>${esc(g.home.name)} (${esc(g.home.record)})</span><strong>${esc(hCut)}</strong></div>
          </div>
        </div>
      `;
      return;
    }

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;">
          <strong>Rest, Travel &amp; Home/Road Splits</strong>
          <div style="margin-top:8px;padding-bottom:8px;border-bottom:1px solid var(--border);">
            <div style="font-weight:700;">${esc(g.away.name)}</div>
            <div style="color:var(--text-muted);font-size:11px;">Overall: ${esc(g.away.record)} · ${esc(g.away.split || 'Road Split')} · Rest: <strong>${g.awayB2b ? 'Back-to-Back (-6.5)' : 'Normal Rest'}</strong></div>
          </div>
          <div style="margin-top:8px;">
            <div style="font-weight:700;">${esc(g.home.name)}</div>
            <div style="color:var(--text-muted);font-size:11px;">Overall: ${esc(g.home.record)} · ${esc(g.home.split || 'Home Split')} · Rest: <strong>${g.homeB2b ? 'Back-to-Back (-6.5)' : 'Normal Rest (+3 Home)'}</strong></div>
          </div>
        </div>
      </div>
    `;
  }

  async function renderNewsTab(body, g) {
    if (state.newsCache[g.id]) {
      body.innerHTML = state.newsCache[g.id];
      return;
    }

    body.innerHTML = '<p style="font-size:12px;color:var(--text-muted);">Loading official ESPN matchup notes &amp; links...</p>';
    const summaryUrl = `https://site.api.espn.com/apis/site/v2/sports/${g.sport}/${g.espnLeague}/summary?event=${g.espnEventId}`;
    let headline = '';
    let desc = '';

    try {
      const res = await fetch(summaryUrl);
      if (res.ok) {
        const data = await res.json();
        headline = data.article?.headline || data.news?.articles?.[0]?.headline || '';
        desc = data.article?.description || data.news?.articles?.[0]?.description || '';
      }
    } catch {}

    const html = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        ${
          headline
            ? `<div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;">
                <strong>${esc(headline)}</strong>
                ${desc ? `<p style="margin:6px 0 0;color:var(--text-muted);font-size:11.5px;line-height:1.45;">${esc(desc)}</p>` : ''}
              </div>`
            : `<div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;color:var(--text-muted);">No breaking wire recap posted yet. Use the official ESPN links below for live injury reports and boxscores.</div>`
        }
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a href="${esc(safeUrl(g.gamecastUrl))}" target="_blank" rel="noopener noreferrer" class="icon-btn accent" style="text-decoration:none;">ESPN Gamecast ↗</a>
          <a href="${esc(safeUrl(g.boxscoreUrl))}" target="_blank" rel="noopener noreferrer" class="icon-btn" style="text-decoration:none;">Official Boxscore ↗</a>
        </div>
      </div>
    `;
    state.newsCache[g.id] = html;
    body.innerHTML = html;
  }

  // --- VERIFIED SOURCES POPOVER & SHARE ---

  window.openSourceBox = function (gameId) {
    const g = state.games.find((item) => item.id === gameId);
    const pop = document.getElementById('source-popover');
    const title = document.getElementById('source-box-title');
    const list = document.getElementById('source-box-list');
    if (!g || !pop || !list) return;

    if (title) title.textContent = `${g.away.abbr} @ ${g.home.abbr} · Sources`;
    list.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px;padding:10px;font-size:12px;">
        <a href="${esc(safeUrl(g.gamecastUrl))}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">🏟️ ESPN Official Gamecast ↗</a>
        <a href="${esc(safeUrl(g.boxscoreUrl))}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">📊 ESPN Official Boxscore ↗</a>
      </div>
    `;
    pop.classList.add('open');
  };

  window.closeSourceBox = function () {
    const pop = document.getElementById('source-popover');
    if (pop) pop.classList.remove('open');
  };

  window.shareSelectedGame = async function () {
    const g = state.games.find((item) => item.id === state.selectedGameId);
    if (!g) return;
    const picked = g.scored.pick === 'home' ? g.home.name : g.away.name;
    const text = `AlignIQ (${g.league}): ${g.away.name} @ ${g.home.name} — Pick: ${picked} (${g.scored.confidence}% CONF)`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'AlignIQ Projection', text, url: g.gamecastUrl });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch {}
  };

  // --- PARLAY SLIP & CALCULATORS ---

  window.toggleSlipLeg = function (gameId) {
    const idx = state.slip.findIndex((s) => s.id === gameId);
    if (idx !== -1) {
      state.slip.splice(idx, 1);
    } else {
      const g = state.games.find((item) => item.id === gameId);
      if (!g) return;
      const picked = g.scored.pick === 'home' ? g.home : g.away;
      state.slip.push({
        id: g.id,
        league: g.league,
        matchup: `${g.away.abbr} @ ${g.home.abbr}`,
        pick: picked.name,
        ml: g.bestPickOffer?.ml ?? -110,
        book: g.bestPickOffer?.name || 'Consensus',
        conf: g.scored.confidence
      });
    }
    saveSlip();
    renderFeed();
  };

  window.openToolsModal = function (tab = 'slip') {
    state.activeToolsTab = tab;
    const modal = document.getElementById('tools-modal');
    if (modal) modal.classList.add('open');
    ['slip', 'calc', 'conv'].forEach((t) => {
      const el = document.getElementById(`tool-tab-${t}`);
      if (el) el.classList.toggle('active', t === tab);
    });
    renderToolsTab();
  };

  window.switchToolsTab = function (tab, btnEl) {
    state.activeToolsTab = tab;
    document.querySelectorAll('#tools-modal .tab-btn').forEach((b) => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    renderToolsTab();
  };

  function renderToolsTab() {
    const body = document.getElementById('tools-body');
    if (!body) return;

    if (state.activeToolsTab === 'slip') {
      if (!state.slip.length) {
        body.innerHTML = '<div style="padding:14px;font-size:12px;color:var(--text-muted);">Tap <strong>☆ Slip</strong> on any matchup card to build a multi-leg parlay.</div>';
        return;
      }
      const combinedDec = state.slip.reduce((acc, leg) => acc * Scoring.americanToDecimal(leg.ml), 1);
      const combinedAm = Scoring.decimalToAmerican(combinedDec);
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
          ${state.slip
            .map(
              (leg, i) => `<div style="display:flex;justify-content:space-between;align-items:center;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:9px;">
                <div>
                  <strong>${esc(leg.pick)}</strong> <span style="color:var(--accent);">(${fmtMl(leg.ml)})</span>
                  <div style="font-size:10.5px;color:var(--text-muted);">${esc(leg.league)} · ${esc(leg.matchup)} · ${esc(leg.conf)}% CONF</div>
                </div>
                <button type="button" class="icon-btn" onclick="removeSlipIndex(${i})" style="height:26px;">×</button>
              </div>`
            )
            .join('')}
          <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;display:flex;justify-content:space-between;align-items:center;">
            <div>Parlay Odds (${state.slip.length} Legs): <strong style="color:var(--accent);">${fmtMl(combinedAm)}</strong></div>
            <button type="button" class="icon-btn" onclick="clearSlip()" style="height:28px;font-size:11px;">Clear All</button>
          </div>
        </div>
      `;
      return;
    }

    if (state.activeToolsTab === 'calc') {
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;">
            <strong>+EV &amp; Quarter-Kelly Calculator</strong>
            <div class="form-grid" style="margin-top:8px;">
              <div class="form-group"><label>Model Win Prob %</label><input id="calc-prob" class="form-input" type="number" value="58" oninput="runEvCalc()" /></div>
              <div class="form-group"><label>American Odds</label><input id="calc-odds" class="form-input" type="number" value="-110" oninput="runEvCalc()" /></div>
            </div>
            <div id="calc-ev-out" style="font-size:12px;color:var(--accent);font-weight:700;"></div>
          </div>

          <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;">
            <strong>2-Way Arbitrage Calculator ($100 Total Stake)</strong>
            <div class="form-grid" style="margin-top:8px;">
              <div class="form-group"><label>Side A Odds</label><input id="arb-a" class="form-input" type="number" value="+115" oninput="runArbCalc()" /></div>
              <div class="form-group"><label>Side B Odds</label><input id="arb-b" class="form-input" type="number" value="-105" oninput="runArbCalc()" /></div>
            </div>
            <div id="calc-arb-out" style="font-size:12px;font-weight:700;"></div>
          </div>
        </div>
      `;
      window.runEvCalc();
      window.runArbCalc();
      return;
    }

    body.innerHTML = `
      <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;font-size:12px;">
        <strong>American Odds ↔ Prediction Market Cents (Kalshi / Novig)</strong>
        <div class="form-grid" style="margin-top:8px;">
          <div class="form-group"><label>American Odds</label><input id="conv-am" class="form-input" type="number" value="-150" oninput="syncFromAmerican()" /></div>
          <div class="form-group"><label>Contract Price (¢)</label><input id="conv-cents" class="form-input" type="number" value="60" oninput="syncFromCents()" /></div>
        </div>
        <div id="conv-out" style="font-size:11.5px;color:var(--text-muted);"></div>
      </div>
    `;
    window.syncFromAmerican();
  }

  window.removeSlipIndex = function (idx) {
    state.slip.splice(idx, 1);
    saveSlip();
    renderFeed();
    renderToolsTab();
  };

  window.clearSlip = function () {
    state.slip = [];
    saveSlip();
    renderFeed();
    renderToolsTab();
  };

  window.runEvCalc = function () {
    const prob = Number(document.getElementById('calc-prob')?.value || 50) / 100;
    const odds = Number(document.getElementById('calc-odds')?.value || -110);
    const out = document.getElementById('calc-ev-out');
    if (!out) return;
    const ev = Scoring.computeEvPct(prob, odds);
    const kelly = Scoring.computeQuarterKelly(prob, odds);
    out.textContent = `Expected Value: ${ev > 0 ? '+' + ev : ev}% · Recommended 1/4 Kelly: ${kelly.units}u`;
  };

  window.runArbCalc = function () {
    const a = Number(document.getElementById('arb-a')?.value || 0);
    const b = Number(document.getElementById('arb-b')?.value || 0);
    const out = document.getElementById('calc-arb-out');
    if (!out || !a || !b) return;
    const decA = Scoring.americanToDecimal(a);
    const decB = Scoring.americanToDecimal(b);
    const invSum = 1 / decA + 1 / decB;
    const roi = ((1 / invSum - 1) * 100).toFixed(2);
    const stakeA = ((1 / decA / invSum) * 100).toFixed(2);
    const stakeB = (100 - Number(stakeA)).toFixed(2);
    out.style.color = invSum < 1 ? 'var(--accent)' : 'var(--text-muted)';
    out.textContent =
      invSum < 1
        ? `Arbitrage Found (+${roi}%): Bet $${stakeA} on A & $${stakeB} on B`
        : `No Arb (${roi}% hold): Stake split $${stakeA} / $${stakeB}`;
  };

  window.syncFromAmerican = function () {
    const am = Number(document.getElementById('conv-am')?.value || -110);
    const centsEl = document.getElementById('conv-cents');
    const out = document.getElementById('conv-out');
    const c = Scoring.americanToCents(am);
    if (centsEl) centsEl.value = c;
    if (out) out.textContent = `${fmtMl(am)} equals ${c}¢ per $1.00 contract (${c}% implied probability).`;
  };

  window.syncFromCents = function () {
    const c = Math.max(1, Math.min(99, Number(document.getElementById('conv-cents')?.value || 50)));
    const amEl = document.getElementById('conv-am');
    const out = document.getElementById('conv-out');
    const am = Scoring.decimalToAmerican(100 / c);
    if (amEl) amEl.value = am;
    if (out) out.textContent = `${c}¢ contract equals ${fmtMl(am)} American odds.`;
  };

  // --- DAILY NUMEROLOGY & CUSTOM SCANNER ---

  function renderNumerologyPills() {
    const el = document.getElementById('dm-pills');
    if (!el) return;
    const dm = computeDateNumerology(state.selectedDate);
    el.innerHTML = dm.targets
      .slice(0, 4)
      .map((t) => `<span class="mini-pill">${t}</span>`)
      .join('');
  }

  window.openDateMathModal = function () {
    const modal = document.getElementById('dm-modal');
    const body = document.getElementById('dm-modal-body');
    if (!modal || !body) return;
    const dm = computeDateNumerology(state.selectedDate);
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;">
          <strong>Numerology Matrix · ${esc(dm.date)}</strong>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px;">
            <div>Full Sum: <strong>${dm.fullSum}</strong></div>
            <div>Short Sum: <strong>${dm.shortSum}</strong></div>
            <div>Life Path: <strong>${dm.lifePath}</strong></div>
            <div>Day of Year: <strong>${dm.dayOfYear}</strong></div>
            <div>Days Left: <strong>${dm.daysLeft}</strong></div>
            <div>Reduced: <strong>${dm.reducedSum}</strong></div>
          </div>
        </div>
        <div style="font-size:11.5px;color:var(--text-muted);">Active Date Targets: <strong>${dm.targets.join(', ')}</strong></div>
      </div>
    `;
    modal.classList.add('open');
  };

  window.openScanModal = function () {
    const modal = document.getElementById('scan-modal');
    if (modal) modal.classList.add('open');
  };

  window.runCustomScan = function () {
    const away = document.getElementById('sc-away')?.value.trim() || 'Fighter A';
    const home = document.getElementById('sc-home')?.value.trim() || 'Fighter B';
    const awayRec = document.getElementById('sc-away-rec')?.value.trim() || '0-0';
    const homeRec = document.getElementById('sc-home-rec')?.value.trim() || '0-0';
    const venue = document.getElementById('sc-venue')?.value.trim() || '';
    const extra = [
      document.getElementById('sc-artist')?.value.trim(),
      document.getElementById('sc-song')?.value.trim(),
      document.getElementById('sc-extra')?.value.trim()
    ]
      .filter(Boolean)
      .join(' ');

    const aSig = scoreTeamSignals(`${away} ${extra}`, state.selectedDate, venue);
    const hSig = scoreTeamSignals(`${home} ${extra}`, state.selectedDate, venue);
    const aPct = parseRecordPct(awayRec) ?? 0.5;
    const hPct = parseRecordPct(homeRec) ?? 0.5;

    const scored = Scoring.scoreMatchup(
      { gem: hSig.score, h2h: 50 + (hPct - aPct) * 16, ros: 25 + hPct * 55 },
      { gem: aSig.score, h2h: 50 + (aPct - hPct) * 16, ros: 25 + aPct * 55 },
      { weights: state.customWeights || state.councilWeights }
    );

    const winner = scored.pick === 'home' ? home : away;
    const out = document.getElementById('scan-result');
    if (out) {
      out.innerHTML = `
        <div style="background:var(--surface-2);border:1px solid var(--accent);border-radius:12px;padding:11px;font-size:12px;">
          <div style="font-weight:800;color:var(--accent);">Projected Edge: ${esc(winner)} (${esc(scored.pregameConfidence)}% CONF)</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">
            ${esc(away)} Signals: ${aSig.score} (${aSig.ciphers.ordinal}/${aSig.ciphers.reduction}) ·
            ${esc(home)} Signals: ${hSig.score} (${hSig.ciphers.ordinal}/${hSig.ciphers.reduction})
          </div>
        </div>
      `;
    }
  };

  // --- SETTINGS (THEME + HELP ASSISTANT) & MODALS ---

  window.openSettingsModal = function (tab = 'theme') {
    state.activeSettingsTab = tab;
    const modal = document.getElementById('settings-modal');
    if (modal) modal.classList.add('open');
    ['theme', 'help'].forEach((t) => {
      const el = document.getElementById(`set-tab-${t}`);
      if (el) el.classList.toggle('active', t === tab);
    });
    renderSettingsTab();
  };

  window.switchSettingsTab = function (tab, btnEl) {
    state.activeSettingsTab = tab;
    document.querySelectorAll('#settings-modal .tab-btn').forEach((b) => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    renderSettingsTab();
  };

  function applySavedTheme() {
    const saved = localStorage.getItem('aligniq_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', saved === 'light' ? '#f8fafc' : '#06090f');
  }

  window.setAppTheme = function (theme) {
    localStorage.setItem('aligniq_theme', theme);
    applySavedTheme();
    renderSettingsTab();
  };

  window.getHelpAnswer = function (q) {
    const text = String(q || '').toLowerCase();
    if (/conf|confidence|tier|lock/.test(text)) {
      return 'Confidence scores range from 50% to 96% pre-game using canonical weighted Market Odds, Form/Rest splits, and 4-cipher Pattern Signals. Picks at 70%+ appear in Top Locks.';
    }
    if (/ev|expected|kelly|vig/.test(text)) {
      return '+EV compares our model win probability against the best available US sportsbook or prediction market price (Kalshi/Novig) after stripping bookmaker vig. Quarter-Kelly caps stake sizing at 5% max.';
    }
    if (/underdog|gate|dog/.test(text)) {
      return 'The Underdog Agreement Gate blocks low-probability longshots unless the underdog is in a close market (44+ H2H) and backed by dual-pillar agreement, a >=22 form edge, or >=3% sharp line steam.';
    }
    if (/dossier|audit|grade|record/.test(text)) {
      return 'Tap the Graded Picks banner at the top of the feed to inspect Boardroom Audit Dossiers with Chart.js pillar attribution, official ESPN boxscores, and locked pre-game odds.';
    }
    return 'Ask me about confidence tiers, +EV & Quarter-Kelly sizing, the Underdog Agreement Gate, or Boardroom Audit Dossiers.';
  };

  function renderSettingsTab() {
    const body = document.getElementById('settings-body');
    if (!body) return;

    if (state.activeSettingsTab === 'theme') {
      const cur = localStorage.getItem('aligniq_theme') || 'dark';
      body.innerHTML = `
        <div style="display:flex;gap:8px;font-size:12px;">
          <button type="button" class="icon-btn ${cur === 'dark' ? 'accent' : ''}" onclick="setAppTheme('dark')" style="flex:1;height:38px;">🌙 Dark Mode</button>
          <button type="button" class="icon-btn ${cur === 'light' ? 'accent' : ''}" onclick="setAppTheme('light')" style="flex:1;height:38px;">☀️ Light Mode</button>
        </div>
      `;
      return;
    }

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px;font-size:12px;">
        <div style="display:flex;gap:6px;">
          <input id="help-q-input" class="form-input" placeholder="Ask about CONF %, +EV, Underdog Gate, or Dossiers..." />
          <button type="button" class="primary-btn" style="width:auto;padding:0 14px;" onclick="askHelpBox()">Ask</button>
        </div>
        <div id="help-a-box" style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:11px;line-height:1.45;color:var(--text-muted);">
          ${esc(window.getHelpAnswer(''))}
        </div>
      </div>
    `;
  }

  window.askHelpBox = function () {
    const q = document.getElementById('help-q-input')?.value || '';
    const box = document.getElementById('help-a-box');
    if (box) box.textContent = window.getHelpAnswer(q);
  };

  window.closeModal = function (id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  };

  window.closeModalOnBg = function (event, id) {
    if (event && event.target && event.target.id === id) {
      window.closeModal(id);
    }
  };

  // --- BOOTSTRAP ---
  applySavedTheme();
  saveSlip();
  syncDateControls();
  renderNumerologyPills();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.loadSlate(true));
  } else {
    window.loadSlate(true);
  }
})(window);
