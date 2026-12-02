// app.js — AlignIQ Live Multi-Sport Intelligence Engine (v17.0)
// Consumes canonical window.AlignIQScoring (scoring_engine.js v2.1), window.AlignIQScouting (player_metrics.js v1.1),
// v16 styles.css, and v2.3 Council reports.
// Features: Real-time CEO Gate overrides, 1-to-1 L5/Injury ROS parity, KV-cache-safe date navigation,
// Apex conviction filter, Team->Player & Combat Scouting, and 1-tap bet-slip deep links.
(function (global) {
  'use strict';

  const Scoring = global.AlignIQScoring;
  const COMBAT_LEAGUES = new Set(['UFC', 'PFL', 'BOXING', 'BKFC']);

  const LEAGUES = [
    { key: 'ALL', label: 'All Sports' },
    { key: 'NBA', label: 'NBA', sport: 'basketball', espn: 'nba', oddsKey: 'basketball_nba', path: 'nba/game/_/gameId/{id}', box: 'nba/boxscore/_/gameId/{id}', inj: 'https://www.espn.com/nba/injuries', stand: 'https://www.espn.com/nba/standings' },
    { key: 'NFL', label: 'NFL', sport: 'football', espn: 'nfl', oddsKey: 'americanfootball_nfl', path: 'nfl/game/_/gameId/{id}', box: 'nfl/boxscore/_/gameId/{id}', inj: 'https://www.espn.com/nfl/injuries', stand: 'https://www.espn.com/nfl/standings' },
    { key: 'NHL', label: 'NHL', sport: 'hockey', espn: 'nhl', oddsKey: 'icehockey_nhl', path: 'nhl/game/_/gameId/{id}', box: 'nhl/boxscore/_/gameId/{id}', inj: 'https://www.espn.com/nhl/injuries', stand: 'https://www.espn.com/nhl/standings' },
    { key: 'NCAAF', label: 'NCAAF', sport: 'football', espn: 'college-football', oddsKey: 'americanfootball_ncaaf', path: 'college-football/game/_/gameId/{id}', box: 'college-football/boxscore/_/gameId/{id}', groups: '80', inj: 'https://www.espn.com/college-football/injuries', stand: 'https://www.espn.com/college-football/standings' },
    { key: 'NCAAB', label: 'NCAAB', sport: 'basketball', espn: 'mens-college-basketball', oddsKey: 'basketball_ncaab', path: 'mens-college-basketball/game/_/gameId/{id}', box: 'mens-college-basketball/boxscore/_/gameId/{id}', groups: '50', inj: 'https://www.espn.com/mens-college-basketball/injuries', stand: 'https://www.espn.com/mens-college-basketball/standings' },
    { key: 'NCAAW', label: 'NCAAW', sport: 'basketball', espn: 'womens-college-basketball', oddsKey: 'basketball_wncaab', path: 'womens-college-basketball/game/_/gameId/{id}', box: 'womens-college-basketball/boxscore/_/gameId/{id}', groups: '50', inj: 'https://www.espn.com/womens-college-basketball/injuries', stand: 'https://www.espn.com/womens-college-basketball/standings' },
    { key: 'MLB', label: 'MLB', sport: 'baseball', espn: 'mlb', oddsKey: 'baseball_mlb', path: 'mlb/game/_/gameId/{id}', box: 'mlb/boxscore/_/gameId/{id}', inj: 'https://www.espn.com/mlb/injuries', stand: 'https://www.espn.com/mlb/standings' },
    { key: 'WNBA', label: 'WNBA', sport: 'basketball', espn: 'wnba', oddsKey: 'basketball_wnba', path: 'wnba/game/_/gameId/{id}', box: 'wnba/boxscore/_/gameId/{id}', inj: 'https://www.espn.com/wnba/injuries', stand: 'https://www.espn.com/wnba/standings' },
    { key: 'EPL', label: 'EPL', sport: 'soccer', espn: 'eng.1', oddsKey: 'soccer_epl', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', inj: 'https://www.espn.com/soccer/league/_/name/eng.1', stand: 'https://www.espn.com/soccer/table/_/league/eng.1' },
    { key: 'MLS', label: 'MLS', sport: 'soccer', espn: 'usa.1', oddsKey: 'soccer_usa_mls', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', inj: 'https://www.espn.com/soccer/league/_/name/usa.1', stand: 'https://www.espn.com/soccer/table/_/league/usa.1' },
    { key: 'UFC', label: 'UFC', sport: 'mma', espn: 'ufc', oddsKey: 'mma_mixed_martial_arts', isCombat: true, isMma: true, path: 'mma/fightcenter/_/id/{id}', box: 'mma/fightcenter/_/id/{id}', inj: 'https://www.espn.com/mma/', stand: 'https://www.espn.com/mma/rankings' },
    { key: 'PFL', label: 'PFL', sport: 'mma', espn: 'pfl', oddsKey: 'mma_mixed_martial_arts', isCombat: true, isMma: true, path: 'mma/fightcenter/_/id/{id}', box: 'mma/fightcenter/_/id/{id}', inj: 'https://www.espn.com/mma/', stand: 'https://www.espn.com/mma/rankings' },
    { key: 'BOXING', label: 'Boxing', sport: 'boxing', espn: null, oddsKey: 'boxing_boxing', isCombat: true, isMma: false, oddsDriven: true, path: 'boxing/', box: 'boxing/', inj: 'https://www.espn.com/boxing/', stand: 'https://www.espn.com/boxing/story/_/id/21675272/espn-boxing-rankings' }
  ];

  // Verified US Sportsbooks & Prediction Exchanges with Official iOS App Store, Google Play Store & Web URLs
  const BOOK_REGISTRY = {
    draftkings: {
      name: 'DraftKings',
      type: 'Sportsbook',
      web: 'https://sportsbook.draftkings.com',
      ios: 'https://apps.apple.com/us/app/draftkings-sports-casino/id1375031369',
      android: 'https://play.google.com/store/apps/details?id=com.draftkings.sportsbook'
    },
    fanduel: {
      name: 'FanDuel',
      type: 'Sportsbook',
      web: 'https://sportsbook.fanduel.com',
      ios: 'https://apps.apple.com/us/app/fanduel-sportsbook-casino/id1413721906',
      android: 'https://play.google.com/store/apps/details?id=com.fanduel.sportsbook'
    },
    betmgm: {
      name: 'BetMGM',
      type: 'Sportsbook',
      web: 'https://sports.betmgm.com',
      ios: 'https://apps.apple.com/us/app/betmgm-sportsbook-casino/id1430875409',
      android: 'https://play.google.com/store/apps/details?id=com.playmgm.nj.sports'
    },
    caesars: {
      name: 'Caesars',
      type: 'Sportsbook',
      web: 'https://sportsbook.caesars.com',
      ios: 'https://apps.apple.com/us/app/caesars-sportsbook-casino/id1413099571',
      android: 'https://play.google.com/store/apps/details?id=com.williamhill.us.nj.sports'
    },
    williamhill_us: {
      name: 'Caesars',
      type: 'Sportsbook',
      web: 'https://sportsbook.caesars.com',
      ios: 'https://apps.apple.com/us/app/caesars-sportsbook-casino/id1413099571',
      android: 'https://play.google.com/store/apps/details?id=com.williamhill.us.nj.sports'
    },
    espnbet: {
      name: 'theScore Bet',
      type: 'Sportsbook',
      web: 'https://thescore.bet',
      ios: 'https://apps.apple.com/us/app/thescore-bet-sportsbook-casino/id6463805689',
      android: 'https://play.google.com/store/apps/details?id=bet.thescore.android'
    },
    thescorebet: {
      name: 'theScore Bet',
      type: 'Sportsbook',
      web: 'https://thescore.bet',
      ios: 'https://apps.apple.com/us/app/thescore-bet-sportsbook-casino/id6463805689',
      android: 'https://play.google.com/store/apps/details?id=bet.thescore.android'
    },
    hardrockbet: {
      name: 'Hard Rock Bet',
      type: 'Sportsbook',
      web: 'https://app.hardrock.bet',
      ios: 'https://apps.apple.com/us/app/hard-rock-bet-sportsbook/id1572525917',
      android: 'https://play.google.com/store/apps/details?id=com.hardrockdigital.client'
    },
    fanatics: {
      name: 'Fanatics',
      type: 'Sportsbook',
      web: 'https://sportsbook.fanatics.com',
      ios: 'https://apps.apple.com/us/app/fanatics-sports-casino/id1616738407',
      android: 'https://play.google.com/store/apps/details?id=com.betfanatics.sportsbook.android'
    },
    betrivers: {
      name: 'BetRivers',
      type: 'Sportsbook',
      web: 'https://www.betrivers.com',
      ios: 'https://apps.apple.com/us/app/betrivers-casino-sportsbook/id1635357259',
      android: 'https://play.google.com/store/apps/details?id=com.rush.ri'
    },
    bet365: {
      name: 'bet365',
      type: 'Sportsbook',
      web: 'https://www.bet365.com',
      ios: 'https://apps.apple.com/us/app/bet365-sportsbook-casino/id1465717844',
      android: 'https://play.google.com/store/apps/details?id=com.bet365SportsNJ.Bet365_ApplicationNJ'
    },
    kalshi: {
      name: 'Kalshi',
      type: 'Prediction Exchange',
      web: 'https://kalshi.com',
      ios: 'https://apps.apple.com/us/app/kalshi-trade-sports-events/id1632713844',
      android: 'https://play.google.com/store/apps/details?id=com.kalshi.mobile'
    },
    novig: {
      name: 'Novig',
      type: 'Peer Exchange',
      web: 'https://www.novig.us',
      ios: 'https://apps.apple.com/us/app/novig-prediction-market/id6443958997',
      android: 'https://play.google.com/store/apps/details?id=us.novig.app'
    },
    polymarket: {
      name: 'Polymarket (US)',
      type: 'Prediction Exchange',
      web: 'https://polymarket.com',
      ios: 'https://apps.apple.com/us/app/polymarket-trade-live-sports/id6648798962',
      android: 'https://play.google.com/store/apps/details?id=com.polymarket.android'
    },
    polymarket_us: {
      name: 'Polymarket (US)',
      type: 'Prediction Exchange',
      web: 'https://polymarket.com',
      ios: 'https://apps.apple.com/us/app/polymarket-trade-live-sports/id6648798962',
      android: 'https://play.google.com/store/apps/details?id=com.polymarket.android'
    },
    betopenly: {
      name: 'BetOpenly',
      type: 'Peer Exchange',
      web: 'https://app.betopenly.com',
      ios: 'https://apps.apple.com/us/app/betopenly/id6471480892',
      android: 'https://play.google.com/store/apps/details?id=com.opengames.betopenly'
    },
    bovada: { name: 'Bovada', type: 'Sportsbook', web: 'https://www.bovada.lv/sports', ios: null, android: null },
    betonlineag: { name: 'BetOnline', type: 'Sportsbook', web: 'https://www.betonline.ag/sportsbook', ios: null, android: null },
    mybookieag: { name: 'MyBookie', type: 'Sportsbook', web: 'https://www.mybookie.ag/sportsbook/', ios: null, android: null },
    lowvig: { name: 'LowVig', type: 'Sportsbook', web: 'https://www.lowvig.ag/sportsbook', ios: null, android: null },
    betus: { name: 'BetUS', type: 'Sportsbook', web: 'https://www.betus.com.pa/sportsbook/', ios: null, android: null }
  };

  const BODY_ZONES = [
    { id: 'head', label: 'Head / Neck', cx: 70, cy: 26, re: /head|concuss|neck|eye|face|nose|jaw|ear|illness|migraine|flu/i },
    { id: 'shoulder', label: 'Shoulder / Arm', cx: 46, cy: 58, re: /shoulder|arm|elbow|bicep|tricep|wrist|hand|finger|thumb|collarbone|clavicle/i },
    { id: 'torso', label: 'Chest / Back / Core', cx: 70, cy: 76, re: /back|rib|chest|core|abdom|oblique|pectoral|torso|spine|lumbar/i },
    { id: 'hip', label: 'Hip / Groin', cx: 70, cy: 112, re: /hip|groin|pelvis|glute|adductor/i },
    { id: 'knee', label: 'Knee / Thigh / Leg', cx: 58, cy: 148, re: /knee|hamstring|quad|thigh|calf|shin|leg|acl|mcl|meniscus|patella/i },
    { id: 'ankle', label: 'Ankle / Foot', cx: 82, cy: 184, re: /ankle|foot|toe|heel|achilles|plantar/i }
  ];

  const state = {
    selectedDate: getTodayEtStr(),
    selectedLeague: 'ALL',
    filterMode: 'all',
    games: [],
    yesterdayTeamIds: new Set(),
    oddsByKey: {},
    summaryCache: {},
    propsCache: {},
    selectedGameId: null,
    activeDetailTab: 'odds',
    scoutInitialSide: 'away',
    scoutInitialView: 'team',
    healthTeamFilter: 'ALL',
    healthZoneFilter: 'ALL',
    activeToolsTab: 'slip',
    activeSettingsTab: 'theme',
    slip: loadSlip(),
    councilWeights: { gem: 10, h2h: 60, ros: 30 },
    councilLeagueWeights: {},
    runtimeTunables: Scoring.getRuntimeTunables(),
    uiOverrides: { default_filter: 'all', owner_auto_bypass_cache: false },
    agentReport: null,
    algoConfig: null,
    historyGamesCache: null,
    historyLoading: false,
    detailCharts: {},
    loading: false
  };

  // --- REAL-TIME CEO GATE OVERRIDE STORE ---

  function loadCeoLocalOverrides() {
    try {
      const raw = JSON.parse(localStorage.getItem('aligniq_ceo_overrides') || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function saveCeoLocalOverrides(obj) {
    try {
      localStorage.setItem('aligniq_ceo_overrides', JSON.stringify(obj));
    } catch {}
  }

  function applyEffectiveConfig() {
    const rep = state.agentReport || {};
    const cfg = state.algoConfig || {};
    const local = loadCeoLocalOverrides();

    const baseWeights = cfg.weights || rep.weights || { gem: 10, h2h: 60, ros: 30 };
    const localGlobalW = local.weights && typeof local.weights === 'object' ? local.weights : null;
    const effGlobal = localGlobalW || baseWeights;
    state.councilWeights = {
      gem: Number(effGlobal.gem ?? 10),
      h2h: Number(effGlobal.h2h ?? 60),
      ros: Number(effGlobal.ros ?? 30)
    };

    const mergedLeagueW = {
      ...(Scoring.LEAGUE_WEIGHTS || {}),
      ...(rep.league_weights || {}),
      ...(cfg.league_weights || {}),
      ...(local.league_weights || {})
    };
    state.councilLeagueWeights = mergedLeagueW;

    const mergedTunables = {
      ...(rep.runtime_tunables || {}),
      ...(cfg.runtime_tunables || {}),
      ...(local.runtime_tunables || {})
    };
    state.runtimeTunables = Scoring.getRuntimeTunables(mergedTunables);

    const mergedUi = {
      default_filter: 'all',
      owner_auto_bypass_cache: false,
      ...(rep.ui_overrides || {}),
      ...(cfg.ui_overrides || {}),
      ...(local.ui_overrides || {})
    };
    state.uiOverrides = mergedUi;

    syncApexFilterPillLabel();
    syncReadOnlyWeights();
    updateAgentStatusBox();
  }

  function syncApexFilterPillLabel() {
    const apexBtn = document.getElementById('mode-apex');
    if (apexBtn) {
      apexBtn.textContent = `⚡ Apex ${state.runtimeTunables.apex_threshold}%+`;
    }
  }

  global.applyCeoRuntimePatch = function (patch, meta = {}) {
    if (!patch || typeof patch !== 'object') return;
    const local = loadCeoLocalOverrides();

    if (patch.weights && typeof patch.weights === 'object') {
      const lg = String(patch.league || 'GLOBAL').toUpperCase();
      const vec = {
        gem: Number(patch.weights.gem),
        h2h: Number(patch.weights.h2h),
        ros: Number(patch.weights.ros)
      };
      if (lg === 'GLOBAL') {
        local.weights = vec;
      } else {
        local.league_weights = local.league_weights || {};
        local.league_weights[lg] = vec;
      }
    }

    if (patch.runtime_tunables && typeof patch.runtime_tunables === 'object') {
      local.runtime_tunables = { ...(local.runtime_tunables || {}), ...patch.runtime_tunables };
    }

    if (patch.ui_overrides && typeof patch.ui_overrides === 'object') {
      local.ui_overrides = { ...(local.ui_overrides || {}), ...patch.ui_overrides };
    }

    if (meta && meta.proposal_id) {
      local.decisions = local.decisions || {};
      local.decisions[meta.proposal_id] = {
        ...meta,
        parameter_patch: patch
      };
    }

    saveCeoLocalOverrides(local);
    applyEffectiveConfig();

    if (patch.ui_overrides?.default_filter) {
      window.setFilterMode(patch.ui_overrides.default_filter);
    }

    // Re-score every loaded game immediately in real time
    state.games.forEach((g) => computeGameScore(g));
    renderFeed();
  };

  global.resetCeoRuntimeOverrides = function () {
    try {
      localStorage.removeItem('aligniq_ceo_overrides');
    } catch {}
    applyEffectiveConfig();
    state.games.forEach((g) => computeGameScore(g));
    renderFeed();
  };

  global.getAlignIQSelectedDate = function () {
    return state.selectedDate;
  };

  global.getAlignIQSlateSummary = function (customApexThreshold) {
    const thresh = Number(customApexThreshold) || state.runtimeTunables.apex_threshold || 85;
    const exactGames = state.games.filter((g) => g.exactDateMatch);
    const apexCount = exactGames.filter((g) => (g.scored?.pregameConfidence || 0) >= thresh).length;
    const highCount = exactGames.filter((g) => (g.scored?.pregameConfidence || 0) >= 70).length;
    return {
      date: state.selectedDate,
      total: exactGames.length,
      apexThreshold: thresh,
      apexCount,
      highCount
    };
  };

  // --- PLATFORM & DEEP-LINK HELPERS ---

  function detectClientPlatform() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      return 'ios';
    }
    if (/Android/i.test(ua)) {
      return 'android';
    }
    return 'web';
  }

  function resolveBookMeta(bookKey, titleFallback) {
    const k = String(bookKey || '').toLowerCase().trim();
    if (BOOK_REGISTRY[k]) return { key: k, ...BOOK_REGISTRY[k] };
    const normTitle = String(titleFallback || k).toLowerCase();
    for (const [rk, meta] of Object.entries(BOOK_REGISTRY)) {
      if (normTitle.includes(meta.name.toLowerCase()) || normTitle.includes(rk)) {
        return { key: k, ...meta };
      }
    }
    return {
      key: k,
      name: titleFallback || k.toUpperCase(),
      type: 'Sportsbook',
      web: '',
      ios: null,
      android: null
    };
  }

  function resolveDeepLink(rawUrl, fallbackUrl) {
    let candidate = String(rawUrl || '').trim();
    if (candidate && candidate.includes('{state}')) {
      const userState = (localStorage.getItem('aligniq_user_state') || 'ny').toLowerCase();
      candidate = candidate.replace(/\{state\}/gi, userState);
    }
    return safeUrl(candidate) || safeUrl(fallbackUrl) || '';
  }

  function getStoreActionForBook(bookMeta, fallbackLink) {
    const platform = detectClientPlatform();
    if (platform === 'ios') {
      if (bookMeta.ios) return { url: bookMeta.ios, label: 'App Store' };
      const web = safeUrl(bookMeta.web) || safeUrl(fallbackLink);
      return web ? { url: web, label: 'Web' } : null;
    }
    if (platform === 'android') {
      if (bookMeta.android) return { url: bookMeta.android, label: 'Play Store' };
      const web = safeUrl(bookMeta.web) || safeUrl(fallbackLink);
      return web ? { url: web, label: 'Web' } : null;
    }
    const web = safeUrl(bookMeta.web) || safeUrl(fallbackLink);
    return web ? { url: web, label: 'Site' } : null;
  }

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

  function cleanTeamTitle(name) {
    return String(name || '').replace(/\s*\bB2B\b\s*$/i, '').trim();
  }

  function chartAxisColors() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    return {
      tick: isLight ? '#475569' : '#94a3b8',
      grid: isLight ? 'rgba(148,163,184,0.22)' : 'rgba(51,65,85,0.38)'
    };
  }

  function destroyDetailCharts() {
    Object.keys(state.detailCharts).forEach((k) => {
      try {
        state.detailCharts[k].destroy();
      } catch {}
      delete state.detailCharts[k];
    });
    if (global.AlignIQScouting && typeof global.AlignIQScouting.destroyCharts === 'function') {
      global.AlignIQScouting.destroyCharts();
    }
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

  function etDateFromIsoUtc(isoUtc) {
    if (!isoUtc) return '';
    const dt = new Date(isoUtc);
    if (Number.isNaN(dt.getTime())) return '';
    const et = new Date(dt.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const y = et.getFullYear();
    const m = String(et.getMonth() + 1).padStart(2, '0');
    const d = String(et.getDate()).padStart(2, '0');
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

  function fmtSigned(n, suffix = '') {
    const num = Number(n);
    if (!Number.isFinite(num)) return '—';
    return `${num > 0 ? '+' : ''}${num}${suffix}`;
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

  function initialsForName(name) {
    return String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 4) || 'FTR';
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
    const hitCiphers = new Set();
    let score = 18;

    Object.entries(ciphers).forEach(([cipher, val]) => {
      const red = reduceDigit(val);
      if (targetSet.has(val)) {
        score += 24;
        hitCiphers.add(cipher);
        matches.push({ cipher, value: val, type: 'Exact Date Target' });
      } else if (targetSet.has(red)) {
        score += 11;
        hitCiphers.add(cipher);
        matches.push({ cipher, value: val, reduced: red, type: 'Reduced Target' });
      }
    });

    if (venue) {
      const vCiphers = computeGematria(venue);
      Object.entries(ciphers).forEach(([cipher, val]) => {
        if (val > 0 && val === vCiphers[cipher]) {
          score += 10;
          hitCiphers.add(cipher);
          matches.push({ cipher, value: val, type: 'Venue Mirror' });
        }
      });
    }

    return {
      score: Math.min(100, Math.round(score * 10) / 10),
      ciphers,
      matches,
      hitCiphers,
      targets: dm.targets
    };
  }

  // --- COUNCIL REPORT, HISTORY FALLBACK & READ-ONLY WEIGHT SYNC ---

  async function ensureHistoryCacheLoaded() {
    if (state.historyGamesCache !== null || state.historyLoading) return;
    state.historyLoading = true;
    try {
      const res = await fetch(`./history.json?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const doc = await res.json();
        state.historyGamesCache = Array.isArray(doc?.games) ? doc.games : [];
      } else {
        state.historyGamesCache = [];
      }
    } catch {
      state.historyGamesCache = [];
    }
    state.historyLoading = false;
    updateAccuracyBanner();
  }

  async function syncCouncilMetadata() {
    try {
      const [repRes, cfgRes] = await Promise.all([
        fetch(`./agent_report.json?t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`./algo_config.json?t=${Date.now()}`, { cache: 'no-store' })
      ]);
      if (repRes.ok) state.agentReport = await repRes.json();
      if (cfgRes.ok) state.algoConfig = await cfgRes.json();
    } catch {}

    applyEffectiveConfig();
    updateAccuracyBanner();
  }

  function updateAccuracyBanner() {
    const recEl = document.getElementById('acc-record');
    const pctEl = document.getElementById('acc-pct');
    const subEl = document.getElementById('acc-sub');
    if (!recEl || !pctEl) return;

    const targetDate = state.selectedDate;
    const dateLabel = formatDisplayDate(targetDate);
    const rep = state.agentReport || {};
    const bt = rep.backtest_500plus_summary || {};

    const byId = new Map();
    if (Array.isArray(state.historyGamesCache)) {
      state.historyGamesCache.forEach((g) => {
        if (g && g.event_id) byId.set(String(g.event_id), g);
      });
    }
    if (Array.isArray(rep.dossiers)) {
      rep.dossiers.forEach((d) => {
        if (d && d.event_id) byId.set(String(d.event_id), d);
      });
    }

    const allRecords = Array.from(byId.values());
    const dayRecords = allRecords.filter((r) => String(r.date || '').slice(0, 10) === targetDate);

    if (!dayRecords.length && state.historyGamesCache === null && !state.historyLoading) {
      ensureHistoryCacheLoaded();
    }

    let wins = 0;
    let losses = 0;
    let pushes = 0;
    let pending = 0;

    dayRecords.forEach((r) => {
      const st = String(r.status || '').toUpperCase();
      const res = String(r.result || '').toUpperCase();
      if (st === 'GRADED' && (res === 'WIN' || res === 'LOSS' || res === 'PUSH')) {
        if (res === 'WIN') wins += 1;
        else if (res === 'LOSS') losses += 1;
        else pushes += 1;
      } else if (st === 'LOCKED') {
        pending += 1;
      }
    });

    const decided = wins + losses;
    const wrStr = decided > 0 ? `${((wins / decided) * 100).toFixed(1)}%` : '—';
    const recText = pushes > 0 ? `${wins}–${losses}–${pushes}` : `${wins}–${losses}`;

    recEl.textContent = `Graded Picks (${dateLabel}): ${recText}`;
    pctEl.textContent = wrStr;

    if (subEl) {
      const parts = [];
      if (pending > 0) parts.push(`${pending} locked/pending`);
      else if (decided === 0) parts.push('No games graded on this date yet');
      if (bt.sample_size) parts.push(`500+ Backtest: ${bt.win_rate_pct}% WR`);
      parts.push(`Tap for ${dateLabel} dossiers`);
      subEl.textContent = parts.join(' · ');
    }
  }

  function updateAgentStatusBox() {
    const box = document.getElementById('agent-status-box');
    if (!box) return;

    const rep = state.agentReport || {};
    const bt = rep.backtest_500plus_summary || {};
    const health = rep.platform_health || {};
    const w = state.councilWeights;
    const t = state.runtimeTunables;

    const healthBadge = health.score ? ` · Council Health ${health.score}/100 (${health.grade})` : '';
    const btLine = bt.sample_size
      ? `500+ Backtest: <strong>${esc(bt.sample_size)} games</strong> (${esc(bt.win_rate_pct)}% WR, Brier ${esc(bt.brier_score ?? 'N/A')}) · `
      : '';

    box.innerHTML = `
      <strong>12-Agent Council Active${esc(healthBadge)}</strong>
      <div style="margin-top:3px;font-size:11px;line-height:1.4;">
        ${btLine}60d Live: <strong>${esc(rep.record || '0-0')}</strong> (${esc(rep.win_rate ?? 0)}%) ·
        Weights: <strong>${esc(w.gem)}% Sig / ${esc(w.h2h)}% Odds / ${esc(w.ros)}% Form</strong> ·
        L5 Blend: <strong>${Math.round(t.l5_weight * 100)}%</strong> · Inj Cap: <strong>-${t.injury_cap}</strong>
      </div>
    `;
  }

  function syncReadOnlyWeights() {
    const w = state.councilWeights;
    const gv = document.getElementById('w-gem-val');
    const hv = document.getElementById('w-h2h-val');
    const rv = document.getElementById('w-ros-val');
    const gb = document.getElementById('w-gem-bar');
    const hb = document.getElementById('w-h2h-bar');
    const rb = document.getElementById('w-ros-bar');
    if (gv) gv.textContent = `${w.gem}%`;
    if (hv) hv.textContent = `${w.h2h}%`;
    if (rv) rv.textContent = `${w.ros}%`;
    if (gb) gb.style.width = `${Math.max(0, Math.min(100, w.gem))}%`;
    if (hb) hb.style.width = `${Math.max(0, Math.min(100, w.h2h))}%`;
    if (rb) rb.style.width = `${Math.max(0, Math.min(100, w.ros))}%`;
  }

  window.syncOwnerAlgoLock = function () {
    updateAgentStatusBox();
    syncReadOnlyWeights();
  };

  window.toggleTuner = function () {
    const panel = document.getElementById('tuner-panel');
    if (panel) panel.classList.toggle('open');
  };

  // --- ESPN & ODDS API INGESTION (KV-CACHE SAFE + 0-CREDIT DEEP LINKS) ---

  async function fetchEspnScoreboard(leagueObj, isoDate) {
    if (!leagueObj.espn) return null;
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

  async function fetchOddsByKey(oddsKey, forceBypass = false) {
    if (!oddsKey) return [];
    const url = `https://api.the-odds-api.com/v4/sports/${oddsKey}/odds/?regions=us,us2,us_ex&markets=h2h,spreads,totals&oddsFormat=american&includeLinks=true&includeSids=true`;
    try {
      const headers = {};
      if (forceBypass && global.ALIGNIQ_IS_OWNER) {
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

  function hydrateSummaryContextIntoGame(g, summary) {
    if (!g || !summary || g.isCombat) return;
    let changed = false;

    const matchSide = (tObj) => {
      const tid = String(tObj?.id || '');
      const tabbr = String(tObj?.abbreviation || '').toUpperCase();
      if ((g.home.id && tid === g.home.id) || (g.home.abbr && tabbr === g.home.abbr)) return 'home';
      if ((g.away.id && tid === g.away.id) || (g.away.abbr && tabbr === g.away.abbr)) return 'away';
      return null;
    };

    // 1. Hydrate L5 win % from summary.lastFiveGames
    if (Array.isArray(summary.lastFiveGames)) {
      summary.lastFiveGames.forEach((blk) => {
        const side = matchSide(blk.team);
        if (!side) return;
        const evs = (blk.events || []).slice(0, 5);
        let pts = 0;
        let dec = 0;
        evs.forEach((ev) => {
          const r = String(ev.gameResult || '').toUpperCase();
          if (r === 'W') { pts += 1; dec += 1; }
          else if (r === 'L') { dec += 1; }
          else if (r === 'T' || r === 'D') { pts += 0.5; dec += 1; }
        });
        if (dec > 0) {
          const pct = Math.round((pts / dec) * 10000) / 10000;
          if (g[side].l5Pct !== pct) {
            g[side].l5Pct = pct;
            changed = true;
          }
        }
      });
    }

    // 2. Hydrate OUT / Doubtful counts from summary.injuries
    if (Array.isArray(summary.injuries)) {
      const counts = { home: { out: 0, doubtful: 0 }, away: { out: 0, doubtful: 0 } };
      summary.injuries.forEach((grp) => {
        const side = matchSide(grp.team);
        if (!side) return;
        (grp.injuries || []).forEach((inj) => {
          const st = String(inj.status || inj.type?.description || '').toLowerCase();
          if (/\b(out|ir|injured reserve|suspend|pup|nfi)\b/.test(st)) {
            counts[side].out += 1;
          } else if (st.includes('doubt')) {
            counts[side].doubtful += 1;
          }
        });
      });

      if (g.home.injuryOut !== counts.home.out || g.home.injuryDoubtful !== counts.home.doubtful) {
        g.home.injuryOut = counts.home.out;
        g.home.injuryDoubtful = counts.home.doubtful;
        changed = true;
      }
      if (g.away.injuryOut !== counts.away.out || g.away.injuryDoubtful !== counts.away.doubtful) {
        g.away.injuryOut = counts.away.out;
        g.away.injuryDoubtful = counts.away.doubtful;
        changed = true;
      }
    }

    if (changed) {
      computeGameScore(g);
      renderFeed();
    }
  }

  async function fetchGameSummary(g) {
    if (!g || g.league === 'BOXING' || !g.espnLeague) return null;
    if (state.summaryCache[g.id]) return state.summaryCache[g.id];
    const url = `https://site.api.espn.com/apis/site/v2/sports/${g.sport}/${g.espnLeague}/summary?event=${g.espnEventId}`;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      state.summaryCache[g.id] = data;
      hydrateSummaryContextIntoGame(g, data);
      return data;
    } catch {
      return null;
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

  function parseFormString(formStr) {
    const tokens = String(formStr || '')
      .toUpperCase()
      .split('')
      .filter((ch) => ['W', 'L', 'T', 'D'].includes(ch));
    if (!tokens.length) return null;
    const recent = tokens.slice(-5);
    const pts = recent.reduce((acc, ch) => acc + (ch === 'W' ? 1 : ch === 'T' || ch === 'D' ? 0.5 : 0), 0);
    return Math.round((pts / recent.length) * 10000) / 10000;
  }

  function extractCompetitorInfo(compTeam, isMma) {
    if (isMma) {
      const ath = compTeam.athlete || {};
      const name = cleanTeamTitle(ath.fullName || ath.displayName || '');
      const short = cleanTeamTitle(ath.shortName || name);
      const abbr = initialsForName(name);
      const logo = (ath.headshot || {}).href || (ath.flag || {}).href || '';
      const recs = compTeam.records || [];
      const overall = (recs[0] && recs[0].summary) || '0-0';
      return {
        id: String(ath.id || compTeam.id || ''),
        name,
        short,
        abbr,
        logo,
        record: overall,
        split: '',
        overallPct: parseRecordPct(overall),
        splitPct: null,
        l5Pct: parseFormString(compTeam.form),
        injuryOut: 0,
        injuryDoubtful: 0,
        score: compTeam.score ?? ''
      };
    }

    const team = compTeam.team || {};
    const name = cleanTeamTitle(team.displayName || team.name || '');
    const short = cleanTeamTitle(team.shortDisplayName || team.name || name);
    const abbr = String(team.abbreviation || '').toUpperCase();
    const logo = team.logo || (team.logos && team.logos[0] && team.logos[0].href) || '';
    const ha = String(compTeam.homeAway || '').toLowerCase();

    let overall = '';
    let split = '';
    let l5Pct = parseFormString(compTeam.form);

    for (const r of compTeam.records || []) {
      const rt = String(r.type || r.name || '').toLowerCase().replace(/[_-]/g, '');
      const sum = String(r.summary || '').trim();
      if (!sum) continue;
      if ((rt === 'total' || rt === 'overall' || rt === 'ytd') && !overall) overall = sum;
      if (ha === 'home' && rt === 'home' && !split) split = `Home ${sum}`;
      if (ha === 'away' && (rt === 'road' || rt === 'away') && !split) split = `Away ${sum}`;
      if ((rt === 'last5' || rt === 'l5' || rt === 'last10' || rt === 'l10') && l5Pct === null) {
        l5Pct = parseRecordPct(sum);
      }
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
      l5Pct,
      injuryOut: 0,
      injuryDoubtful: 0,
      score: compTeam.score ?? ''
    };
  }

  function matchOddsEvent(oddsList, homeName, awayName) {
    if (!Array.isArray(oddsList) || !oddsList.length) return null;
    for (const ev of oddsList) {
      if (teamsMatch(ev.home_team, homeName) && teamsMatch(ev.away_team, awayName)) return ev;
      if (teamsMatch(ev.home_team, awayName) && teamsMatch(ev.away_team, homeName)) return ev;
    }
    return null;
  }

  function buildBookOffers(oddsEv, espnComp, home, away) {
    const offers = [];
    const seenKeys = new Set();

    if (oddsEv && Array.isArray(oddsEv.bookmakers)) {
      for (const bm of oddsEv.bookmakers) {
        const bKey = String(bm.key || '').toLowerCase();
        const bookMeta = resolveBookMeta(bKey, bm.title);
        const bookEventLink = resolveDeepLink(bm.link, bookMeta.web);

        const h2hMkt = (bm.markets || []).find((m) => m.key === 'h2h');
        const spMkt = (bm.markets || []).find((m) => m.key === 'spreads');
        const totMkt = (bm.markets || []).find((m) => m.key === 'totals');

        const h2hMarketLink = resolveDeepLink(h2hMkt?.link, bookEventLink);
        const spMarketLink = resolveDeepLink(spMkt?.link, bookEventLink);
        const totMarketLink = resolveDeepLink(totMkt?.link, bookEventLink);

        let homeMl = null;
        let awayMl = null;
        let homeMlLink = h2hMarketLink;
        let awayMlLink = h2hMarketLink;

        if (h2hMkt && Array.isArray(h2hMkt.outcomes)) {
          for (const out of h2hMkt.outcomes) {
            if (teamsMatch(out.name, home.name)) {
              homeMl = out.price;
              homeMlLink = resolveDeepLink(out.link, h2hMarketLink);
            } else if (teamsMatch(out.name, away.name)) {
              awayMl = out.price;
              awayMlLink = resolveDeepLink(out.link, h2hMarketLink);
            }
          }
        }

        let spreadText = '';
        let spreadLink = spMarketLink;
        if (spMkt && Array.isArray(spMkt.outcomes)) {
          const hOut = spMkt.outcomes.find((o) => teamsMatch(o.name, home.name)) || spMkt.outcomes[0];
          if (hOut && hOut.point !== undefined) {
            const pt = Number(hOut.point);
            const labelAbbr = teamsMatch(hOut.name, away.name) ? away.abbr : home.abbr;
            spreadText = `${labelAbbr} ${pt > 0 ? '+' + pt : pt} (${fmtMl(hOut.price)})`;
            spreadLink = resolveDeepLink(hOut.link, spMarketLink);
          }
        }

        let totalText = '';
        let totalLink = totMarketLink;
        if (totMkt && Array.isArray(totMkt.outcomes)) {
          const ov = totMkt.outcomes.find((o) => String(o.name).toLowerCase() === 'over') || totMkt.outcomes[0];
          if (ov && ov.point !== undefined) {
            totalText = `O/U ${ov.point}`;
            totalLink = resolveDeepLink(ov.link, totMarketLink);
          }
        }

        if (homeMl !== null || awayMl !== null || spreadText || totalText) {
          seenKeys.add(bKey);
          offers.push({
            key: bookMeta.key,
            name: bookMeta.name,
            type: bookMeta.type,
            bookMeta,
            bookLink: bookEventLink,
            homeMl,
            awayMl,
            homeMlLink,
            awayMlLink,
            spread: spreadText,
            spreadLink,
            total: totalText,
            totalLink
          });
        }
      }
    }

    const espnOdds = (espnComp && espnComp.odds && espnComp.odds[0]) || null;
    if (espnOdds && !seenKeys.has('espnbet') && !seenKeys.has('thescorebet')) {
      const hMl = Number(espnOdds.homeTeamOdds?.moneyLine ?? espnOdds.moneyline?.home?.close?.odds ?? NaN);
      const aMl = Number(espnOdds.awayTeamOdds?.moneyLine ?? espnOdds.moneyline?.away?.close?.odds ?? NaN);
      const bookMeta = resolveBookMeta('thescorebet', espnOdds.provider?.name || 'theScore Bet');
      const fallbackUrl = resolveDeepLink(espnOdds.moneyline?.home?.close?.link?.href, bookMeta.web);
      if (Number.isFinite(hMl) || Number.isFinite(aMl) || espnOdds.details) {
        offers.push({
          key: 'thescorebet',
          name: espnOdds.provider?.name || bookMeta.name,
          type: 'Consensus',
          bookMeta,
          bookLink: fallbackUrl,
          homeMl: Number.isFinite(hMl) && hMl !== 0 ? hMl : null,
          awayMl: Number.isFinite(aMl) && aMl !== 0 ? aMl : null,
          homeMlLink: fallbackUrl,
          awayMlLink: fallbackUrl,
          spread: espnOdds.details || '',
          spreadLink: fallbackUrl,
          total: espnOdds.overUnder ? `O/U ${espnOdds.overUnder}` : '',
          totalLink: fallbackUrl
        });
      }
    }

    return offers;
  }

  function findBestOffer(offers, side) {
    let best = null;
    for (const off of offers) {
      const ml = side === 'home' ? off.homeMl : off.awayMl;
      const link = side === 'home' ? off.homeMlLink : off.awayMlLink;
      if (ml === null || ml === undefined || !Number.isFinite(Number(ml))) continue;
      if (!best || Number(ml) > Number(best.ml)) {
        best = {
          book: off.name,
          type: off.type,
          ml: Number(ml),
          link: link || off.bookLink || off.bookMeta?.web || ''
        };
      }
    }
    return best;
  }

  function computeGameScore(game) {
    const activeWeights = state.councilLeagueWeights[game.league] || state.councilWeights;
    const tunables = state.runtimeTunables;

    const homeRos = Scoring.computeRosScore(
      {
        overallPct: game.home.overallPct,
        splitPct: game.home.splitPct,
        l5Pct: game.home.l5Pct,
        isHome: true,
        isCombat: game.isCombat,
        isB2b: game.homeB2b,
        injuryOutCount: game.home.injuryOut || 0,
        injuryDoubtfulCount: game.home.injuryDoubtful || 0
      },
      tunables
    );

    const awayRos = Scoring.computeRosScore(
      {
        overallPct: game.away.overallPct,
        splitPct: game.away.splitPct,
        l5Pct: game.away.l5Pct,
        isHome: false,
        isCombat: game.isCombat,
        isB2b: game.awayB2b,
        injuryOutCount: game.away.injuryOut || 0,
        injuryDoubtfulCount: game.away.injuryDoubtful || 0
      },
      tunables
    );

    let homeH2H = 50;
    let awayH2H = 50;
    if (game.noVig.valid) {
      homeH2H = Math.max(36, Math.min(68, 36 + game.noVig.homeProb * 32));
      awayH2H = Math.max(36, Math.min(68, 36 + game.noVig.awayProb * 32));
    } else {
      const hBase = game.home.overallPct ?? 0.5;
      const aBase = game.away.overallPct ?? 0.5;
      const diff = (hBase - aBase) * 14 + (game.isCombat ? 0 : 1.2);
      homeH2H = Math.max(38, Math.min(66, 52 + diff));
      awayH2H = Math.max(38, Math.min(66, 52 - diff));
    }

    let liveShift = 0;
    if (game.statusState === 'in') {
      const hPts = Number(game.home.score || 0);
      const aPts = Number(game.away.score || 0);
      const diff = hPts - aPts;
      const scale = ['NHL', 'MLB', 'EPL', 'MLS'].includes(game.league) ? 4.5 : 1.1;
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
    const kelly = bestOffer ? Scoring.computeQuarterKelly(scored.pregameConfidence / 100, bestOffer.ml) : { units: 0, dollars: 0 };

    game.scored = scored;
    game.bestPickOffer = bestOffer;
    game.evPct = evPct;
    game.kellyUnits = kelly.units;
    game.kellyDollars = kelly.dollars || 0;
    game.fairPickProb = fairProb;
  }

  // --- MAIN SLATE LOADER (SHARED KV CACHE BY DEFAULT; EXPLICIT BYPASS ONLY ON MANUAL REFRESH) ---

  window.manualRefreshSlate = function () {
    return window.loadSlate(false, true);
  };

  window.loadSlate = async function (silent = false, explicitForceBypass = false) {
    if (state.loading) return;
    state.loading = true;
    const badgeEl = document.getElementById('live-count-badge');
    const feedEl = document.getElementById('games-feed');
    if (badgeEl) badgeEl.textContent = 'Syncing...';
    if (!silent && feedEl && !state.games.length) {
      feedEl.innerHTML = '<div class="empty-card">Syncing live markets, scouting rosters &amp; quantitative projections...</div>';
    }

    await syncCouncilMetadata();

    const activeLeagues = LEAGUES.filter((l) => l.key !== 'ALL');
    const espnLeagues = activeLeagues.filter((l) => Boolean(l.espn));
    const yesterdayIso = shiftIsoDate(state.selectedDate, -1);

    const [todayBoards, yesterdayBoards] = await Promise.all([
      Promise.all(espnLeagues.map((lg) => fetchEspnScoreboard(lg, state.selectedDate))),
      Promise.all(
        espnLeagues.map((lg) =>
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

    // Fetch Odds API only for Today or future dates (never burn credits on past dates)
    const isTodayOrFuture = state.selectedDate >= getTodayEtStr(0);
    const neededOddsKeys = new Set();

    if (isTodayOrFuture) {
      espnLeagues.forEach((lg, idx) => {
        if ((todayBoards[idx]?.events || []).length > 0 && lg.oddsKey) {
          neededOddsKeys.add(lg.oddsKey);
        }
      });

      const boxingMeta = LEAGUES.find((l) => l.key === 'BOXING');
      if (boxingMeta?.oddsKey) {
        neededOddsKeys.add(boxingMeta.oddsKey);
      }
    }

    // Only bypass KV cache when Owner explicitly triggers manual refresh (never on date arrows)
    const forceBypass = Boolean(explicitForceBypass && global.ALIGNIQ_IS_OWNER);
    const keysToFetch = Array.from(neededOddsKeys);
    const oddsResults = await Promise.all(keysToFetch.map((ok) => fetchOddsByKey(ok, forceBypass)));
    keysToFetch.forEach((ok, idx) => {
      state.oddsByKey[ok] = oddsResults[idx] || [];
    });

    const assembled = [];

    // 1. Assemble ESPN-backed leagues (Team Sports + UFC + PFL)
    espnLeagues.forEach((lg, idx) => {
      const sb = todayBoards[idx];
      if (!sb || !Array.isArray(sb.events)) return;
      const isMma = Boolean(lg.isMma);
      const isCombat = Boolean(lg.isCombat || COMBAT_LEAGUES.has(lg.key));
      const oddsList = isTodayOrFuture ? (state.oddsByKey[lg.oddsKey] || []) : [];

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
          const statusState = String(stType.state || 'pre').toLowerCase();
          const statusDetail = String(stType.shortDetail || stType.detail || formatTipoff(comp.date) || '');
          const venue = String(comp.venue?.fullName || '');

          const oddsEv = matchOddsEvent(oddsList, home.name, away.name);
          const offers = buildBookOffers(oddsEv, comp, home, away);
          const bestHome = findBestOffer(offers, 'home');
          const bestAway = findBestOffer(offers, 'away');
          const noVig = Scoring.computeNoVigProbabilities(bestHome?.ml, bestAway?.ml);

          const homeSignals = scoreTeamSignals(home.name, state.selectedDate, venue);
          const awaySignals = scoreTeamSignals(away.name, state.selectedDate, venue);

          const uniqueId = isMma ? `${lg.key.toLowerCase()}-${evId}-${comp.id}` : evId;
          const gamecastUrl = `https://www.espn.com/${lg.path.replace('{id}', evId)}`;
          const boxscoreUrl = `https://www.espn.com/${lg.box.replace('{id}', evId)}`;
          const consensusSpread = offers.find((o) => o.spread)?.spread || '';
          const consensusTotal = offers.find((o) => o.total)?.total || '';

          const gameObj = {
            id: uniqueId,
            espnEventId: evId,
            league: lg.key,
            leagueMeta: lg,
            sport: lg.sport,
            espnLeague: lg.espn,
            oddsKey: lg.oddsKey,
            isMma,
            isCombat,
            date: state.selectedDate,
            exactDateMatch: true,
            tipoffUtc: comp.date || '',
            venue,
            broadcast: ((comp.broadcasts && comp.broadcasts[0]?.names) || []).join(', '),
            statusState,
            statusDetail,
            home,
            away,
            homeB2b: !isCombat && Boolean(home.id && yestIds.has(home.id)),
            awayB2b: !isCombat && Boolean(away.id && yestIds.has(away.id)),
            offers,
            bestHome,
            bestAway,
            noVig,
            consensusSpread,
            consensusTotal,
            homeSignals,
            awaySignals,
            homeLineMove: 0,
            awayLineMove: 0,
            gamecastUrl,
            boxscoreUrl
          };

          // Apply cached summary L5 & injuries if already loaded
          if (state.summaryCache[uniqueId]) {
            hydrateSummaryContextIntoGame(gameObj, state.summaryCache[uniqueId]);
          } else {
            computeGameScore(gameObj);
          }

          assembled.push(gameObj);
        });
      });
    });

    // 2. Assemble Odds-API-backed Boxing bouts
    const boxingMeta = LEAGUES.find((l) => l.key === 'BOXING');
    if (isTodayOrFuture && boxingMeta) {
      const boxEvents = state.oddsByKey[boxingMeta.oddsKey] || [];
      const nowMs = Date.now();
      boxEvents.slice(0, 30).forEach((ev) => {
        if (!ev || !ev.home_team || !ev.away_team) return;
        const boutDate = etDateFromIsoUtc(ev.commence_time) || state.selectedDate;
        const exactDateMatch = boutDate === state.selectedDate;
        const startMs = new Date(ev.commence_time || 0).getTime();
        const isLive = Number.isFinite(startMs) && startMs <= nowMs && nowMs - startMs < 4 * 3600 * 1000;

        const home = {
          id: `box-h-${ev.id}`,
          name: cleanTeamTitle(ev.home_team),
          short: cleanTeamTitle(ev.home_team),
          abbr: initialsForName(ev.home_team),
          logo: '',
          record: 'Pro Boxing',
          split: '',
          overallPct: null,
          splitPct: null,
          l5Pct: null,
          injuryOut: 0,
          injuryDoubtful: 0,
          score: ''
        };
        const away = {
          id: `box-a-${ev.id}`,
          name: cleanTeamTitle(ev.away_team),
          short: cleanTeamTitle(ev.away_team),
          abbr: initialsForName(ev.away_team),
          logo: '',
          record: 'Pro Boxing',
          split: '',
          overallPct: null,
          splitPct: null,
          l5Pct: null,
          injuryOut: 0,
          injuryDoubtful: 0,
          score: ''
        };

        const offers = buildBookOffers(ev, null, home, away);
        const bestHome = findBestOffer(offers, 'home');
        const bestAway = findBestOffer(offers, 'away');
        const noVig = Scoring.computeNoVigProbabilities(bestHome?.ml, bestAway?.ml);

        const homeSignals = scoreTeamSignals(home.name, boutDate, '');
        const awaySignals = scoreTeamSignals(away.name, boutDate, '');

        const statusDetail = isLive
          ? 'Fight Night Live'
          : exactDateMatch
            ? formatTipoff(ev.commence_time) || 'Scheduled'
            : `${formatDisplayDate(boutDate)} · ${formatTipoff(ev.commence_time) || 'Card'}`;

        const gameObj = {
          id: `boxing-${ev.id}`,
          espnEventId: ev.id,
          league: 'BOXING',
          leagueMeta: boxingMeta,
          sport: 'boxing',
          espnLeague: null,
          oddsKey: boxingMeta.oddsKey,
          isMma: false,
          isCombat: true,
          date: boutDate,
          exactDateMatch,
          tipoffUtc: ev.commence_time || '',
          venue: 'Boxing Fight Card',
          broadcast: '',
          statusState: isLive ? 'in' : 'pre',
          statusDetail,
          home,
          away,
          homeB2b: false,
          awayB2b: false,
          offers,
          bestHome,
          bestAway,
          noVig,
          consensusSpread: offers.find((o) => o.spread)?.spread || '',
          consensusTotal: offers.find((o) => o.total)?.total || '',
          homeSignals,
          awaySignals,
          homeLineMove: 0,
          awayLineMove: 0,
          gamecastUrl: 'https://www.espn.com/boxing/',
          boxscoreUrl: 'https://www.espn.com/boxing/'
        };

        computeGameScore(gameObj);
        assembled.push(gameObj);
      });
    }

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

    const todaySlate = assembled.filter((g) => g.exactDateMatch);
    const liveCnt = todaySlate.filter((g) => g.statusState === 'in').length;
    if (badgeEl) {
      badgeEl.textContent = liveCnt > 0 ? `${liveCnt} Live · ${todaySlate.length} Games` : `${todaySlate.length} Matchups`;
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

    const counts = { ALL: state.games.filter((g) => g.exactDateMatch).length };
    state.games.forEach((g) => {
      counts[g.league] = (counts[g.league] || 0) + 1;
    });

    bar.innerHTML = LEAGUES.map((lg) => {
      const cnt = counts[lg.key] || 0;
      const active = state.selectedLeague === lg.key ? 'active' : '';
      return `<button type="button" class="sport-pill ${active}" onclick="selectLeague('${lg.key}')">${esc(lg.label)} <span style="opacity:0.7;">${cnt}</span></button>`;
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
    updateAccuracyBanner();
    window.loadSlate(false, false);
  };

  window.onPickDate = function (val) {
    if (!val) return;
    state.selectedDate = val;
    syncDateControls();
    updateAccuracyBanner();
    window.loadSlate(false, false);
  };

  window.goToday = function () {
    state.selectedDate = getTodayEtStr(0);
    syncDateControls();
    updateAccuracyBanner();
    window.loadSlate(false, false);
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

    const apexThresh = state.runtimeTunables.apex_threshold || 85;
    const query = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
    const filtered = state.games.filter((g) => {
      if (state.selectedLeague === 'ALL') {
        if (!g.exactDateMatch) return false;
      } else if (g.league !== state.selectedLeague) {
        return false;
      }
      if (state.filterMode === 'apex' && (g.scored?.pregameConfidence || 0) < apexThresh) return false;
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
      const modeHint = state.filterMode === 'apex' ? ` at >=${apexThresh}% Apex confidence` : '';
      feed.innerHTML = `<div class="empty-card">No matchups match the current filter${esc(modeHint)} on ${esc(formatDisplayDate(state.selectedDate))}.</div>`;
      return;
    }

    feed.innerHTML = filtered.map(renderGameCardHtml).join('');
  };

  function renderGameCardHtml(g) {
    const sc = g.scored;
    const pickedTeam = sc.pick === 'home' ? g.home : g.away;
    const isLive = g.statusState === 'in';
    const isFinal = g.statusState === 'post';
    const isApex = sc.pregameConfidence >= (state.runtimeTunables.apex_threshold || 85);
    const isHigh = sc.confidence >= 70;
    const inSlip = state.slip.some((s) => s.id === g.id);

    const statusTag = isLive
      ? `<span class="live-tag">● LIVE · ${esc(g.statusDetail)}</span>`
      : isFinal
        ? `<span class="final-tag">FINAL</span>`
        : `<span>${esc(g.statusDetail)}</span>`;

    const apexChip = isApex ? `<span class="edge-chip apex">⚡ APEX</span>` : '';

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
      const cleanName = cleanTeamTitle(team.name);
      const outCnt = Number(team.injuryOut || 0);

      return `
        <div
          class="team-row scoutable ${isPick ? 'picked' : ''}"
          title="Tap to inspect ${esc(cleanName)} ${g.isCombat ? 'fighter' : 'team & player'} scouting metrics"
          onclick="event.stopPropagation(); openGameScouting('${esc(g.id)}', '${side}')">
          <div class="team-left">
            ${team.logo ? `<img class="team-logo" src="${esc(team.logo)}" alt="" loading="lazy" />` : `<div class="team-logo placeholder">${esc(team.abbr.slice(0, 3))}</div>`}
            <div class="team-meta">
              <div class="team-name-line">
                <span class="team-name">${esc(cleanName)}</span>
                ${isB2b ? '<span class="b2b-badge">B2B</span>' : ''}
                ${outCnt > 0 ? `<span class="inj-badge">${outCnt} OUT</span>` : ''}
              </div>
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

    const metaLeft = [g.venue, g.broadcast].filter(Boolean).join(' · ');
    const metaRight = [g.consensusSpread, g.consensusTotal].filter(Boolean).join(' · ');

    return `
      <article class="game-card" onclick="openGameDetail('${esc(g.id)}')">
        <div class="card-top">
          <div class="league-meta">
            <span class="league-pill">${esc(g.league)}</span>
            ${statusTag}
          </div>
          <div class="card-badges">
            ${apexChip}
            ${dogChip}
            ${evBadge}
          </div>
        </div>

        <div class="card-main">
          <div class="teams-stack">
            ${teamRow(g.away, 'away', g.awayB2b)}
            ${teamRow(g.home, 'home', g.homeB2b)}
          </div>
          <div class="conf-box ${isHigh ? 'high' : ''}">
            <span class="conf-num">${esc(sc.confidence)}%</span>
            <span class="conf-lbl">CONF</span>
          </div>
        </div>

        ${
          metaLeft || metaRight
            ? `<div class="card-meta-strip">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(metaLeft)}</span>
                <span style="flex-shrink:0;font-weight:700;color:var(--text-muted);">${esc(metaRight)}</span>
              </div>`
            : ''
        }

        <div class="pick-highlight-box">
          <div class="pick-row-top">
            <div class="pick-summary ${isHigh ? 'high' : ''}">
              Pick: <strong>${esc(pickedTeam.short || pickedTeam.name)}</strong> · ${bestLineText}
            </div>
            <span class="decode-link">Scout, +EV &amp; Body Map →</span>
          </div>
          <div class="pick-progress-track">
            <div class="pick-progress-fill ${isHigh ? 'high' : ''}" style="width:${Math.max(12, Math.min(100, sc.confidence))}%;"></div>
          </div>
        </div>

        <div class="card-footer" onclick="event.stopPropagation()">
          <div class="card-actions">
            <button type="button" class="mini-btn" onclick="openGameScouting('${esc(g.id)}', '${sc.pick}')">${g.isCombat ? 'Fighter Card' : 'Scout Team'}</button>
            <button type="button" class="mini-btn" onclick="openSourceBox('${esc(g.id)}')">Sources</button>
            <button type="button" class="mini-btn ${inSlip ? 'saved' : ''}" onclick="toggleSlipLeg('${esc(g.id)}')">${inSlip ? '★ Saved' : '☆ Slip'}</button>
          </div>
          <span style="font-size:10.5px;color:var(--text-muted);font-weight:700;">
            ${g.kellyUnits > 0 ? `1/4 Kelly: ${esc(g.kellyUnits)}u` : `${esc(sc.confidenceTier)} Tier`}
          </span>
        </div>
      </article>
    `;
  }

  // --- BOARDROOM-GRADE GAME DETAIL MODAL ---

  window.openGameScouting = function (gameId, side = 'away') {
    window.openGameDetail(gameId, 'scouting', side);
  };

  window.openGameDetail = function (gameId, initialTab = 'odds', scoutSide = 'away') {
    const g = state.games.find((item) => item.id === gameId);
    if (!g) return;
    destroyDetailCharts();
    state.selectedGameId = gameId;
    state.activeDetailTab = initialTab || 'odds';
    state.scoutInitialSide = scoutSide === 'home' ? 'home' : 'away';
    state.scoutInitialView = g.isCombat ? 'fighter' : 'team';
    state.healthTeamFilter = 'ALL';
    state.healthZoneFilter = 'ALL';

    const titleEl = document.getElementById('detail-title');
    if (titleEl) {
      titleEl.textContent = g.isCombat ? `${g.away.name} vs ${g.home.name}` : `${g.away.name} @ ${g.home.name}`;
    }

    const rosBtn = document.getElementById('tab-ros-btn');
    if (rosBtn) rosBtn.textContent = g.isCombat ? 'Weight Cut' : 'Health';

    const scoutBtn = document.getElementById('tab-scouting-btn');
    if (scoutBtn) scoutBtn.textContent = g.isCombat ? 'Fighters' : 'Scouting';

    document.querySelectorAll('#detail-tabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === state.activeDetailTab);
    });

    const modal = document.getElementById('detail-modal');
    if (modal) modal.classList.add('open');

    fetchGameSummary(g).catch(() => {});
    renderDetailTab();
  };

  window.switchTab = function (tabName, btnEl) {
    destroyDetailCharts();
    state.activeDetailTab = tabName;
    document.querySelectorAll('#detail-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    renderDetailTab();
  };

  async function renderDetailTab() {
    const body = document.getElementById('detail-body');
    const g = state.games.find((item) => item.id === state.selectedGameId);
    if (!body || !g) return;

    destroyDetailCharts();
    const tab = state.activeDetailTab;
    if (tab === 'odds') {
      renderOddsTab(body, g);
    } else if (tab === 'value') {
      await renderValueTab(body, g);
    } else if (tab === 'props') {
      await renderPropsTab(body, g);
    } else if (tab === 'scouting') {
      await renderScoutingTab(body, g);
    } else if (tab === 'trends') {
      await renderModelEdgeTab(body, g);
    } else if (tab === 'gem') {
      renderSignalsTab(body, g);
    } else if (tab === 'ros') {
      await renderHealthTab(body, g);
    } else if (tab === 'news') {
      await renderNewsTab(body, g);
    }
  }

  async function renderScoutingTab(body, g) {
    if (!global.AlignIQScouting || typeof global.AlignIQScouting.renderScoutingTab !== 'function') {
      body.innerHTML = '<div class="empty-card">Scouting module (`player_metrics.js`) is loading. Refresh once if needed.</div>';
      return;
    }
    const summary = await fetchGameSummary(g);
    await global.AlignIQScouting.renderScoutingTab(body, g, summary, {
      initialSide: state.scoutInitialSide,
      initialView: state.scoutInitialView
    });
  }

  function extractEspnPredictor(summary) {
    const pred = summary?.predictor;
    if (!pred) return null;
    const hPct = Number(pred.homeTeam?.gameProjection ?? NaN);
    const aPct = Number(pred.awayTeam?.gameProjection ?? NaN);
    if (!Number.isFinite(hPct) || !Number.isFinite(aPct)) return null;
    return { homePct: Math.round(hPct * 10) / 10, awayPct: Math.round(aPct * 10) / 10 };
  }

  // --- TAB 1: BEST ODDS ---

  function renderOddsCellHtml(ml, link, isBest, teamLabel, bookName) {
    if (ml === null || ml === undefined) {
      return '<span style="color:var(--text-dim);">—</span>';
    }
    const cents = `${Scoring.americanToCents(ml)}¢`;
    const href = safeUrl(link);
    if (!href) {
      return `<span class="odds-link-btn ${isBest ? 'best' : ''}"><span>${fmtMl(ml)}</span><span class="odds-link-sub">${cents}</span></span>`;
    }
    return `
      <a
        class="odds-link-btn ${isBest ? 'best' : ''}"
        href="${esc(href)}"
        target="_blank"
        rel="noopener noreferrer"
        title="Open ${esc(teamLabel)} (${fmtMl(ml)}) bet slip on ${esc(bookName)}">
        <span>${fmtMl(ml)} ↗</span>
        <span class="odds-link-sub">${cents}</span>
      </a>
    `;
  }

  function renderOddsTab(body, g) {
    const platform = detectClientPlatform();
    const storeHint =
      platform === 'ios'
        ? 'Tap any price to open the installed app or mobile bet slip · Use App Store to install.'
        : platform === 'android'
          ? 'Tap any price to open the installed app or mobile bet slip · Use Play Store to install.'
          : 'Tap any odds, spread, or total to open that exchange’s bet slip directly.';

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div style="font-size:11px;color:var(--text-muted);background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:8px 10px;line-height:1.4;">
          ⚡ ${esc(storeHint)}
        </div>

        <div class="dossier-card" style="overflow-x:auto;">
          <div class="dossier-card-title">
            <span>US Sportsbooks &amp; Prediction Exchanges (${g.offers.length})</span>
            <span style="font-size:10px;color:var(--text-muted);">¢ = Implied Contract</span>
          </div>
          ${
            g.offers.length
              ? `<table class="data-table">
                  <thead>
                    <tr>
                      <th>Book / Exchange</th>
                      <th style="text-align:right;">${esc(g.away.abbr)}</th>
                      <th style="text-align:right;">${esc(g.home.abbr)}</th>
                      <th style="text-align:right;">Spread / O-U</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${g.offers
                      .map((o) => {
                        const isBestA = g.bestAway && o.awayMl === g.bestAway.ml;
                        const isBestH = g.bestHome && o.homeMl === g.bestHome.ml;
                        const storeAct = getStoreActionForBook(o.bookMeta, o.bookLink);
                        const spreadHref = safeUrl(o.spreadLink);
                        const totalHref = safeUrl(o.totalLink);

                        return `<tr>
                          <td>
                            <strong>${esc(o.name)}</strong>
                            <div style="font-size:9.5px;color:var(--text-dim);">${esc(o.type)}</div>
                            ${
                              storeAct
                                ? `<a class="get-app-btn" href="${esc(storeAct.url)}" target="_blank" rel="noopener noreferrer">${esc(storeAct.label)} ↗</a>`
                                : ''
                            }
                          </td>
                          <td style="text-align:right;">
                            ${renderOddsCellHtml(o.awayMl, o.awayMlLink, isBestA, g.away.short || g.away.name, o.name)}
                          </td>
                          <td style="text-align:right;">
                            ${renderOddsCellHtml(o.homeMl, o.homeMlLink, isBestH, g.home.short || g.home.name, o.name)}
                          </td>
                          <td style="text-align:right;">
                            <div class="line-link-stack">
                              ${
                                o.spread
                                  ? spreadHref
                                    ? `<a class="line-link-btn" href="${esc(spreadHref)}" target="_blank" rel="noopener noreferrer">${esc(o.spread)} ↗</a>`
                                    : `<span class="line-link-btn">${esc(o.spread)}</span>`
                                  : '<span style="color:var(--text-dim);font-size:10.5px;">—</span>'
                              }
                              ${
                                o.total
                                  ? totalHref
                                    ? `<a class="line-link-btn" href="${esc(totalHref)}" target="_blank" rel="noopener noreferrer">${esc(o.total)} ↗</a>`
                                    : `<span class="line-link-btn">${esc(o.total)}</span>`
                                  : ''
                              }
                            </div>
                          </td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>`
              : '<div style="color:var(--text-muted);padding:8px 0;">Live exchange lines have not posted yet for this matchup.</div>'
          }
        </div>
      </div>
    `;
  }

  // --- TAB 2: VALUE & EV ---

  async function renderValueTab(body, g) {
    const summary = await fetchGameSummary(g);
    const pred = extractEspnPredictor(summary);
    const sc = g.scored;
    const pickedTeam = sc.pick === 'home' ? g.home : g.away;

    let arbBanner = '';
    if (g.bestHome && g.bestAway) {
      const decH = Scoring.americanToDecimal(g.bestHome.ml);
      const decA = Scoring.americanToDecimal(g.bestAway.ml);
      const invSum = 1 / decH + 1 / decA;
      const holdPct = ((invSum - 1) * 100).toFixed(2);
      if (invSum < 1) {
        const arbRoi = ((1 / invSum - 1) * 100).toFixed(2);
        const awayHref = safeUrl(g.bestAway.link);
        const homeHref = safeUrl(g.bestHome.link);
        arbBanner = `
          <div class="dossier-card" style="border-color:var(--accent-border);background:var(--accent-soft);">
            <div class="dossier-card-title" style="color:var(--accent);">⚡ Live Arbitrage Window (+${arbRoi}% Guaranteed)</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;">
              ${
                awayHref
                  ? `<a class="arb-leg-link" href="${esc(awayHref)}" target="_blank" rel="noopener noreferrer">${esc(g.away.abbr)} ${fmtMl(g.bestAway.ml)} (${esc(g.bestAway.book)}) ↗</a>`
                  : `<span class="arb-leg-link">${esc(g.away.abbr)} ${fmtMl(g.bestAway.ml)} (${esc(g.bestAway.book)})</span>`
              }
              ${
                homeHref
                  ? `<a class="arb-leg-link" href="${esc(homeHref)}" target="_blank" rel="noopener noreferrer">${esc(g.home.abbr)} ${fmtMl(g.bestHome.ml)} (${esc(g.bestHome.book)}) ↗</a>`
                  : `<span class="arb-leg-link">${esc(g.home.abbr)} ${fmtMl(g.bestHome.ml)} (${esc(g.bestHome.book)})</span>`
              }
            </div>
          </div>
        `;
      } else {
        arbBanner = `
          <div style="font-size:11px;color:var(--text-muted);padding:0 2px;">
            Best-Line Synthetic Hold: <strong>${holdPct}%</strong> · No-Vig Fair:
            ${esc(g.away.abbr)} <strong>${g.noVig.valid ? (g.noVig.awayProb * 100).toFixed(1) + '%' : '—'}</strong> vs
            ${esc(g.home.abbr)} <strong>${g.noVig.valid ? (g.noVig.homeProb * 100).toFixed(1) + '%' : '—'}</strong>
          </div>
        `;
      }
    }

    const bestBookImp = g.bestPickOffer ? Math.round(Scoring.americanToImplied(g.bestPickOffer.ml) * 1000) / 10 : null;
    const espnPickPct = pred ? (sc.pick === 'home' ? pred.homePct : pred.awayPct) : null;
    const bestPickHref = safeUrl(g.bestPickOffer?.link);

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
        <div class="metric-grid-4">
          <div class="metric-tile">
            <div class="metric-tile-lbl">Model Pick</div>
            <div class="metric-tile-val" style="color:var(--accent);">${esc(sc.confidence)}%</div>
            <div class="metric-tile-sub">${esc(pickedTeam.short || pickedTeam.name)} · ${esc(sc.confidenceTier)}</div>
          </div>
          ${
            bestPickHref
              ? `<a class="metric-tile" href="${esc(bestPickHref)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit;border-color:var(--blue-border);">
                  <div class="metric-tile-lbl" style="color:var(--blue);">Best Price ↗</div>
                  <div class="metric-tile-val">${g.bestPickOffer ? fmtMl(g.bestPickOffer.ml) : '—'}</div>
                  <div class="metric-tile-sub">${esc(g.bestPickOffer?.book || 'Pending')}</div>
                </a>`
              : `<div class="metric-tile">
                  <div class="metric-tile-lbl">Best Price</div>
                  <div class="metric-tile-val">${g.bestPickOffer ? fmtMl(g.bestPickOffer.ml) : '—'}</div>
                  <div class="metric-tile-sub">${esc(g.bestPickOffer?.book || 'Pending')}</div>
                </div>`
          }
          <div class="metric-tile">
            <div class="metric-tile-lbl">Expected Value</div>
            <div class="metric-tile-val" style="color:${g.evPct > 0 ? 'var(--accent)' : 'var(--text)'};">${fmtSigned(g.evPct, '%')}</div>
            <div class="metric-tile-sub">Edge ${sc.edgePct !== null ? fmtSigned(sc.edgePct, '%') : '—'}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">1/4 Kelly Size</div>
            <div class="metric-tile-val" style="color:var(--blue);">${esc(g.kellyUnits)}u</div>
            <div class="metric-tile-sub">$${esc(g.kellyDollars)} / $1k BR</div>
          </div>
        </div>

        ${arbBanner}

        <div class="chart-panel">
          <div class="dossier-card-title" style="margin-bottom:6px;">
            <span>Probability Pricing Benchmark (${esc(pickedTeam.short || pickedTeam.name)})</span>
            <span style="font-size:10px;color:var(--text-muted);">Model vs Market</span>
          </div>
          <div class="chart-canvas-wrap"><canvas id="detail-odds-chart"></canvas></div>
        </div>
      </div>
    `;

    if (typeof Chart !== 'undefined') {
      const ctx = document.getElementById('detail-odds-chart');
      if (ctx) {
        const ax = chartAxisColors();
        const labels = ['AlignIQ Model'];
        const values = [sc.pregameConfidence];
        const colors = ['#00d285'];
        if (sc.fairPickProbPct !== null && sc.fairPickProbPct !== undefined) {
          labels.push('No-Vig Fair');
          values.push(sc.fairPickProbPct);
          colors.push('#38bdf8');
        }
        if (bestBookImp !== null) {
          labels.push('Best Book Imp.');
          values.push(bestBookImp);
          colors.push('#f59e0b');
        }
        if (espnPickPct !== null) {
          labels.push('ESPN Predictor');
          values.push(espnPickPct);
          colors.push('#a78bfa');
        }
        state.detailCharts.oddsProb = new Chart(ctx, {
          type: 'bar',
          data: {
            labels,
            datasets: [{ label: '% Probability', data: values, backgroundColor: colors, borderRadius: 6 }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { min: 0, max: 100, ticks: { color: ax.tick }, grid: { color: ax.grid } },
              x: { ticks: { color: ax.tick, font: { size: 10 } }, grid: { display: false } }
            },
            plugins: { legend: { display: false } }
          }
        });
      }
    }
  }

  // --- TAB 3: PROPS ---

  async function renderPropsTab(body, g) {
    body.innerHTML = '<div class="empty-card">Loading player props, DFS lines &amp; team statistical leaders...</div>';

    const summary = await fetchGameSummary(g);
    const leadersHtml = renderEspnLeadersHtml(summary);

    if (g.isCombat) {
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <div class="dossier-card">
            <div class="dossier-card-title">${esc(g.league)} Fight Props &amp; Method Markets</div>
            <div style="color:var(--text-muted);">Round totals and method-of-victory props appear automatically when US sportsbooks post alternate fight markets. Open the <strong>Fighters</strong> tab for full fighter grades and target splits.</div>
          </div>
          ${leadersHtml}
        </div>
      `;
      return;
    }

    if (state.propsCache[g.id]) {
      body.innerHTML = state.propsCache[g.id] + leadersHtml;
      return;
    }

    let propsHtml = '';
    try {
      const eventsUrl = `https://api.the-odds-api.com/v4/sports/${g.oddsKey}/events`;
      const evRes = await fetch(eventsUrl);
      const evList = evRes.ok ? await evRes.json() : [];
      const matched = matchOddsEvent(evList, g.home.name, g.away.name);

      if (matched) {
        const markets =
          g.sport === 'basketball'
            ? 'player_points,player_rebounds,player_assists,player_threes'
            : g.sport === 'football'
              ? 'player_pass_yds,player_rush_yds,player_reception_yds,player_anytime_td'
              : g.sport === 'hockey'
                ? 'player_points,player_shots_on_goal'
                : 'batter_hits,pitcher_strikeouts';

        const propUrl = `https://api.the-odds-api.com/v4/sports/${g.oddsKey}/events/${matched.id}/odds?regions=us&markets=${markets}&oddsFormat=american&includeLinks=true&includeSids=true`;
        const pRes = await fetch(propUrl);
        const pData = pRes.ok ? await pRes.json() : null;
        const bm = pData?.bookmakers?.[0];

        if (bm && Array.isArray(bm.markets) && bm.markets.length) {
          const bookMeta = resolveBookMeta(bm.key, bm.title);
          const bookFallback = resolveDeepLink(bm.link, bookMeta.web);
          propsHtml = `
            <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;margin-bottom:10px;">
              <div style="font-size:11px;color:var(--text-muted);">Live Player Props Source: <strong>${esc(bookMeta.name)}</strong> · Tap Over/Under to open slip</div>
              ${bm.markets
                .map((mkt) => {
                  const label = String(mkt.key || '').replace(/^player_/, '').replace(/_/g, ' ').toUpperCase();
                  const mktFallback = resolveDeepLink(mkt.link, bookFallback);
                  const byPlayer = {};
                  (mkt.outcomes || []).forEach((o) => {
                    const pName = o.description || o.name || 'Player';
                    if (!byPlayer[pName]) {
                      byPlayer[pName] = { point: o.point, over: null, overLink: '', under: null, underLink: '' };
                    }
                    const outLink = resolveDeepLink(o.link, mktFallback);
                    if (String(o.name).toLowerCase() === 'over') {
                      byPlayer[pName].over = o.price;
                      byPlayer[pName].overLink = outLink;
                    } else if (String(o.name).toLowerCase() === 'under') {
                      byPlayer[pName].under = o.price;
                      byPlayer[pName].underLink = outLink;
                    } else {
                      byPlayer[pName].over = o.price;
                      byPlayer[pName].overLink = outLink;
                    }
                  });
                  const rows = Object.entries(byPlayer).slice(0, 10);
                  return `
                    <div class="dossier-card">
                      <div class="dossier-card-title" style="color:var(--blue);">${esc(label)}</div>
                      <table class="data-table">
                        <thead>
                          <tr>
                            <th>Player</th>
                            <th style="text-align:right;">Line</th>
                            <th style="text-align:right;">Over</th>
                            <th style="text-align:right;">Under</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${rows
                            .map(([pName, v]) => {
                              const ovCell =
                                v.over !== null
                                  ? v.overLink
                                    ? `<a class="line-link-btn" style="color:var(--accent);border-color:var(--accent-border);" href="${esc(v.overLink)}" target="_blank" rel="noopener noreferrer">${fmtMl(v.over)} ↗</a>`
                                    : `<strong style="color:var(--accent);">${fmtMl(v.over)}</strong>`
                                  : '—';
                              const unCell =
                                v.under !== null
                                  ? v.underLink
                                    ? `<a class="line-link-btn" href="${esc(v.underLink)}" target="_blank" rel="noopener noreferrer">${fmtMl(v.under)} ↗</a>`
                                    : `<span>${fmtMl(v.under)}</span>`
                                  : '—';
                              return `<tr>
                                <td><strong>${esc(pName)}</strong></td>
                                <td style="text-align:right;">${esc(v.point ?? 'Yes')}</td>
                                <td style="text-align:right;">${ovCell}</td>
                                <td style="text-align:right;">${unCell}</td>
                              </tr>`;
                            })
                            .join('')}
                        </tbody>
                      </table>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `;
        }
      }
    } catch {}

    if (!propsHtml) {
      propsHtml = `
        <div class="dossier-card" style="margin-bottom:10px;">
          <div class="dossier-card-title">Player Props &amp; DFS Lines</div>
          <div style="font-size:11.5px;color:var(--text-muted);">Live player prop markets have not posted yet for this matchup. Season statistical leaders are loaded below for prop research.</div>
        </div>
      `;
    }

    state.propsCache[g.id] = propsHtml;
    body.innerHTML = propsHtml + leadersHtml;
  }

  function renderEspnLeadersHtml(summary) {
    const leaders = Array.isArray(summary?.leaders) ? summary.leaders : [];
    if (!leaders.length) return '';

    return `
      <div class="dossier-card" style="font-size:12px;">
        <div class="dossier-card-title">
          <span>ESPN Team Statistical Leaders</span>
          <span style="font-size:10px;color:var(--text-muted);">Live Season Averages</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;">
          ${leaders
            .map((teamBlock) => {
              const tName = teamBlock.team?.shortDisplayName || teamBlock.team?.displayName || 'Team';
              const cats = (teamBlock.leaders || []).slice(0, 3);
              return `
                <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:9px;">
                  <div style="font-weight:800;margin-bottom:6px;color:var(--blue);">${esc(tName)}</div>
                  ${cats
                    .map((cat) => {
                      const top = cat.leaders && cat.leaders[0];
                      if (!top) return '';
                      const pName = top.athlete?.displayName || top.athlete?.shortName || '';
                      const pos = top.athlete?.position?.abbreviation || '';
                      return `<div style="display:flex;justify-content:space-between;gap:6px;padding:3px 0;font-size:11px;border-bottom:1px solid rgba(34,50,79,0.4);">
                        <span>${esc(pName)} ${pos ? `<span style="color:var(--text-dim);">(${esc(pos)})</span>` : ''}</span>
                        <strong>${esc(top.displayValue || '')} ${esc(cat.shortDisplayName || '')}</strong>
                      </div>`;
                    })
                    .join('')}
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  // --- TAB 5: MODEL EDGE ---

  async function renderModelEdgeTab(body, g) {
    const summary = await fetchGameSummary(g);
    const pred = extractEspnPredictor(summary);
    const sc = g.scored;
    const p = sc.pillars;
    const w = sc.weightsUsed;
    const pickedTeam = sc.pick === 'home' ? g.home : g.away;

    const l5Blocks = Array.isArray(summary?.lastFiveGames) ? summary.lastFiveGames : [];
    const l5Html = l5Blocks.length
      ? `
        <div class="dossier-card">
          <div class="dossier-card-title">Recent L5 Form (ESPN Verified)</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;">
            ${l5Blocks
              .map((blk) => {
                const tName = blk.team?.shortDisplayName || blk.team?.abbreviation || 'Team';
                const evs = (blk.events || []).slice(0, 5);
                const badges = evs
                  .map((ev) => {
                    const res = String(ev.gameResult || '').toUpperCase();
                    const isW = res === 'W';
                    return `<span class="status-tag ${isW ? 'ok' : 'out'}" title="${esc(ev.score || '')}">${esc(res || '—')}</span>`;
                  })
                  .join(' ');
                return `<div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:8px;">
                  <div style="font-weight:800;font-size:11.5px;margin-bottom:5px;">${esc(tName)}</div>
                  <div style="display:flex;gap:4px;flex-wrap:wrap;">${badges || '<span style="color:var(--text-dim);">No recent results</span>'}</div>
                </div>`;
              })
              .join('')}
          </div>
        </div>
      `
      : '';

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
        <div class="dossier-card" style="border-left:3px solid var(--accent);">
          <div class="dossier-card-title">
            <span>Quantitative Verdict: ${esc(pickedTeam.name)} (${esc(sc.confidence)}%)</span>
            <span class="edge-chip pos">${esc(sc.confidenceTier)}</span>
          </div>
          <div style="font-size:11.5px;color:var(--text-muted);line-height:1.45;">
            Composite Score: <strong>${esc(g.away.abbr)} ${esc(sc.awayScore)}</strong> vs <strong>${esc(g.home.abbr)} ${esc(sc.homeScore)}</strong> (Margin ${esc(sc.scoreMargin)} pts).
            ${esc(sc.dogGateReason)}
          </div>
          ${
            pred
              ? `<div style="font-size:11px;color:var(--blue);">ESPN Matchup Predictor: <strong>${esc(g.away.abbr)} ${pred.awayPct}%</strong> vs <strong>${esc(g.home.abbr)} ${pred.homePct}%</strong></div>`
              : ''
          }
        </div>

        <div class="chart-panel">
          <div class="dossier-card-title" style="margin-bottom:6px;">
            <span>Weighted Pillar Attribution (${esc(w.gem)}/${esc(w.h2h)}/${esc(w.ros)})</span>
            <span style="font-size:10px;color:var(--text-muted);">Boardroom Breakdown</span>
          </div>
          <div class="chart-canvas-wrap"><canvas id="detail-pillar-chart"></canvas></div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title">Factor-by-Factor Model Ledger</div>
          <table class="data-table">
            <thead>
              <tr>
                <th>Pillar (Weight)</th>
                <th style="text-align:right;">${esc(g.away.abbr)}</th>
                <th style="text-align:right;">${esc(g.home.abbr)}</th>
                <th style="text-align:right;">Lean</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Market Odds</strong> <span style="color:var(--text-dim);">(${esc(w.h2h)}%)</span></td>
                <td style="text-align:right;">${esc(p.away.normH2H)} <span style="color:var(--text-dim);">(${esc(p.awayWeighted.h2h)} pts)</span></td>
                <td style="text-align:right;">${esc(p.home.normH2H)} <span style="color:var(--text-dim);">(${esc(p.homeWeighted.h2h)} pts)</span></td>
                <td style="text-align:right;font-weight:800;color:var(--accent);">${esc(sc.pillarLeans.h2h === 'home' ? g.home.abbr : sc.pillarLeans.h2h === 'away' ? g.away.abbr : 'EVEN')}</td>
              </tr>
              <tr>
                <td><strong>Form, L5 &amp; Injuries</strong> <span style="color:var(--text-dim);">(${esc(w.ros)}%)</span></td>
                <td style="text-align:right;">${esc(p.away.rawRos)} <span style="color:var(--text-dim);">(${esc(p.awayWeighted.ros)} pts)</span></td>
                <td style="text-align:right;">${esc(p.home.rawRos)} <span style="color:var(--text-dim);">(${esc(p.homeWeighted.ros)} pts)</span></td>
                <td style="text-align:right;font-weight:800;color:var(--accent);">${esc(sc.pillarLeans.ros === 'home' ? g.home.abbr : sc.pillarLeans.ros === 'away' ? g.away.abbr : 'EVEN')}</td>
              </tr>
              <tr>
                <td><strong>Pattern Signals</strong> <span style="color:var(--text-dim);">(${esc(w.gem)}%)</span></td>
                <td style="text-align:right;">${esc(p.away.scaledGem)} <span style="color:var(--text-dim);">(${esc(p.awayWeighted.gem)} pts)</span></td>
                <td style="text-align:right;">${esc(p.home.scaledGem)} <span style="color:var(--text-dim);">(${esc(p.homeWeighted.gem)} pts)</span></td>
                <td style="text-align:right;font-weight:800;color:var(--accent);">${esc(sc.pillarLeans.gem === 'home' ? g.home.abbr : sc.pillarLeans.gem === 'away' ? g.away.abbr : 'EVEN')}</td>
              </tr>
            </tbody>
          </table>
        </div>

        ${l5Html}
      </div>
    `;

    if (typeof Chart !== 'undefined') {
      const ctx = document.getElementById('detail-pillar-chart');
      if (ctx) {
        const ax = chartAxisColors();
        state.detailCharts.edgePillars = new Chart(ctx, {
          type: 'bar',
          data: {
            labels: [`Market Odds (${w.h2h}%)`, `Form & Rest (${w.ros}%)`, `Signals (${w.gem}%)`],
            datasets: [
              {
                label: g.away.short || g.away.abbr,
                data: [p.awayWeighted.h2h, p.awayWeighted.ros, p.awayWeighted.gem],
                backgroundColor: '#38bdf8',
                borderRadius: 5
              },
              {
                label: g.home.short || g.home.abbr,
                data: [p.homeWeighted.h2h, p.homeWeighted.ros, p.homeWeighted.gem],
                backgroundColor: '#00d285',
                borderRadius: 5
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { ticks: { color: ax.tick }, grid: { color: ax.grid } },
              x: { ticks: { color: ax.tick, font: { size: 10 } }, grid: { display: false } }
            },
            plugins: { legend: { labels: { color: ax.tick, boxWidth: 10, font: { size: 11 } } } }
          }
        });
      }
    }
  }

  // --- TAB 6: SIGNALS ---

  function renderSignalsTab(body, g) {
    const dm = computeDateNumerology(g.date);
    const vCiphers = g.venue ? computeGematria(g.venue) : null;

    const renderTeamCipherCard = (team, sig) => {
      const cells = [
        { key: 'ordinal', label: 'Ordinal', val: sig.ciphers.ordinal },
        { key: 'reduction', label: 'Reduction', val: sig.ciphers.reduction },
        { key: 'reverseOrdinal', label: 'Rev Ord', val: sig.ciphers.reverseOrdinal },
        { key: 'reverseReduction', label: 'Rev Red', val: sig.ciphers.reverseReduction }
      ];
      return `
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>${esc(team.name)}</span>
            <span class="edge-chip ${sig.score >= 55 ? 'pos' : ''}">Signal ${esc(sig.score)} / 100</span>
          </div>
          <div class="cipher-grid">
            ${cells
              .map(
                (c) => `<div class="cipher-cell ${sig.hitCiphers.has(c.key) ? 'hit' : ''}">
                  <strong>${c.val}</strong>
                  <span>${c.label} (${reduceDigit(c.val)})</span>
                </div>`
              )
              .join('')}
          </div>
          <div style="font-size:11px;color:var(--text-muted);">
            ${
              sig.matches.length
                ? sig.matches
                    .map(
                      (m) =>
                        `<span class="edge-chip pos" style="margin-right:4px;display:inline-block;margin-top:3px;">${esc(m.type)}: ${esc(m.cipher)} = ${esc(m.value)}</span>`
                    )
                    .join('')
                : 'No direct date-target or venue-mirror cipher hits.'
            }
          </div>
        </div>
      `;
    };

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Daily Numerology Targets (${esc(dm.date)})</span>
            <span style="font-size:10px;color:var(--blue);">Day ${dm.dayOfYear} / ${dm.daysLeft} Left</span>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <span class="mini-pill">Full ${dm.fullSum}</span>
            <span class="mini-pill">Short ${dm.shortSum}</span>
            <span class="mini-pill">Reduced ${dm.reducedSum}</span>
            <span class="mini-pill">Life Path ${dm.lifePath}</span>
            <span class="mini-pill">DOY ${dm.dayOfYear}</span>
            <span class="mini-pill">Left ${dm.daysLeft}</span>
          </div>
        </div>

        <div class="chart-panel">
          <div class="dossier-card-title" style="margin-bottom:6px;">4-Cipher Signal Alignment Comparison</div>
          <div style="height:125px;position:relative;"><canvas id="detail-signals-chart"></canvas></div>
        </div>

        ${renderTeamCipherCard(g.away, g.awaySignals)}
        ${renderTeamCipherCard(g.home, g.homeSignals)}

        ${
          vCiphers
            ? `<div class="dossier-card">
                <div class="dossier-card-title">
                  <span>Venue Mirror Check: ${esc(g.venue)}</span>
                </div>
                <div class="cipher-grid">
                  <div class="cipher-cell"><strong>${vCiphers.ordinal}</strong><span>Ordinal</span></div>
                  <div class="cipher-cell"><strong>${vCiphers.reduction}</strong><span>Reduction</span></div>
                  <div class="cipher-cell"><strong>${vCiphers.reverseOrdinal}</strong><span>Rev Ord</span></div>
                  <div class="cipher-cell"><strong>${vCiphers.reverseReduction}</strong><span>Rev Red</span></div>
                </div>
              </div>`
            : ''
        }
      </div>
    `;

    if (typeof Chart !== 'undefined') {
      const ctx = document.getElementById('detail-signals-chart');
      if (ctx) {
        const ax = chartAxisColors();
        state.detailCharts.signals = new Chart(ctx, {
          type: 'bar',
          data: {
            labels: [g.away.short || g.away.abbr, g.home.short || g.home.abbr],
            datasets: [
              {
                label: 'Signal Score',
                data: [g.awaySignals.score, g.homeSignals.score],
                backgroundColor: ['#38bdf8', '#00d285'],
                borderRadius: 6
              }
            ]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: { min: 0, max: 100, ticks: { color: ax.tick }, grid: { color: ax.grid } },
              y: { ticks: { color: ax.tick }, grid: { display: false } }
            },
            plugins: { legend: { display: false } }
          }
        });
      }
    }
  }

  // --- TAB 7: HEALTH / WEIGHT CUT ---

  function extractEspnInjuries(summary, g) {
    const rawGroups = Array.isArray(summary?.injuries) ? summary.injuries : [];
    const list = [];

    rawGroups.forEach((grp) => {
      const tObj = grp.team || {};
      const tid = String(tObj.id || '');
      const tabbr = String(tObj.abbreviation || '').toUpperCase();
      const side =
        tid === g.home.id || tabbr === g.home.abbr
          ? 'home'
          : tid === g.away.id || tabbr === g.away.abbr
            ? 'away'
            : 'other';
      const teamLabel = side === 'home' ? g.home.short : side === 'away' ? g.away.short : tObj.displayName || '';

      (grp.injuries || []).forEach((inj) => {
        const ath = inj.athlete || {};
        const name = ath.displayName || ath.shortName || 'Player';
        const pos = ath.position?.abbreviation || '';
        const status = String(inj.status || inj.type?.description || 'Questionable').trim();
        const detail = String(
          inj.shortComment || inj.longComment || inj.details?.detail || inj.details?.type || 'Injury status'
        ).trim();
        const combined = `${detail} ${inj.details?.type || ''} ${inj.details?.location || ''}`;
        const matchedZone = BODY_ZONES.find((z) => z.re.test(combined)) || BODY_ZONES[2];

        list.push({
          side,
          teamLabel,
          name,
          pos,
          status,
          detail,
          zoneId: matchedZone.id,
          zoneLabel: matchedZone.label
        });
      });
    });

    return list;
  }

  function renderBodyMapSvg(injuries) {
    const zoneCounts = {};
    injuries.forEach((inj) => {
      zoneCounts[inj.zoneId] = (zoneCounts[inj.zoneId] || 0) + 1;
    });

    const markers = BODY_ZONES.map((z) => {
      const cnt = zoneCounts[z.id] || 0;
      const isActive = state.healthZoneFilter === z.id;
      const fill = cnt > 0 ? (isActive ? '#00d285' : '#ef4444') : '#334155';
      const r = cnt > 0 ? 8 : 5;
      return `
        <g style="cursor:pointer;" onclick="setHealthZoneFilter('${z.id}')">
          ${cnt > 0 ? `<circle cx="${z.cx}" cy="${z.cy}" r="${r + 5}" fill="${fill}" opacity="0.26" />` : ''}
          <circle cx="${z.cx}" cy="${z.cy}" r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="1.4" />
          ${cnt > 0 ? `<text x="${z.cx}" y="${z.cy + 3.5}" text-anchor="middle" fill="#ffffff" font-size="9" font-weight="900">${cnt}</text>` : ''}
        </g>
      `;
    }).join('');

    return `
      <svg viewBox="0 0 140 210" style="width:128px;height:192px;flex-shrink:0;" aria-label="Interactive Injury Body Map">
        <g fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-width="1.5" stroke-linejoin="round">
          <circle cx="70" cy="24" r="14" />
          <path d="M52,44 L88,44 L96,102 L86,106 L82,66 L82,118 L58,118 L58,66 L54,106 L44,102 Z" />
          <path d="M58,118 L68,118 L65,194 L53,194 Z" />
          <path d="M72,118 L82,118 L87,194 L75,194 Z" />
        </g>
        ${markers}
      </svg>
    `;
  }

  window.setHealthTeamFilter = function (side) {
    state.healthTeamFilter = side;
    renderDetailTab();
  };

  window.setHealthZoneFilter = function (zoneId) {
    state.healthZoneFilter = state.healthZoneFilter === zoneId ? 'ALL' : zoneId;
    renderDetailTab();
  };

  async function renderHealthTab(body, g) {
    if (g.isCombat) {
      const aRisk = g.awaySignals.score >= 55 ? 'Elevated Cut Watch' : 'Standard Camp Weight';
      const hRisk = g.homeSignals.score >= 55 ? 'Elevated Cut Watch' : 'Standard Camp Weight';
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
          <div class="dossier-card">
            <div class="dossier-card-title">${esc(g.league)} Weight-Cut &amp; Camp Readiness Gauge</div>
            <div class="injury-row">
              <div><strong>${esc(g.away.name)}</strong><div style="font-size:10.5px;color:var(--text-muted);">Record: ${esc(g.away.record)}</div></div>
              <span class="status-tag ${g.awaySignals.score >= 55 ? 'q' : 'ok'}">${esc(aRisk)}</span>
            </div>
            <div class="injury-row">
              <div><strong>${esc(g.home.name)}</strong><div style="font-size:10.5px;color:var(--text-muted);">Record: ${esc(g.home.record)}</div></div>
              <span class="status-tag ${g.homeSignals.score >= 55 ? 'q' : 'ok'}">${esc(hRisk)}</span>
            </div>
          </div>
          <div class="dossier-card">
            <div class="dossier-card-title">Official Fight Center &amp; Weigh-In Resources</div>
            <div class="resource-grid">
              <a class="resource-link" href="${esc(safeUrl(g.gamecastUrl))}" target="_blank" rel="noopener noreferrer">ESPN ${esc(g.league)} Center ↗</a>
              <a class="resource-link" href="${esc(safeUrl(g.leagueMeta.stand))}" target="_blank" rel="noopener noreferrer">${esc(g.league)} Rankings ↗</a>
            </div>
          </div>
        </div>
      `;
      return;
    }

    body.innerHTML = '<div class="empty-card">Loading live ESPN injury reports &amp; Body Weak-Point Map...</div>';
    const summary = await fetchGameSummary(g);
    const allInjuries = extractEspnInjuries(summary, g);

    const teamFiltered =
      state.healthTeamFilter === 'ALL'
        ? allInjuries
        : allInjuries.filter((i) => i.side === state.healthTeamFilter);

    const visibleInjuries =
      state.healthZoneFilter === 'ALL'
        ? teamFiltered
        : teamFiltered.filter((i) => i.zoneId === state.healthZoneFilter);

    const statusClass = (st) => {
      const s = st.toLowerCase();
      if (/out|ir|suspend|doubt/.test(s)) return 'out';
      if (/quest|day-to-day|gtd/.test(s)) return 'q';
      return 'ok';
    };

    const t = state.runtimeTunables;
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Rest, B2B Fatigue &amp; Split Matrix</span>
          </div>
          <div class="metric-grid-4" style="grid-template-columns:1fr 1fr;">
            <div class="metric-tile">
              <div class="metric-tile-lbl">${esc(g.away.abbr)} (Away)</div>
              <div class="metric-tile-val" style="font-size:13px;">${esc(g.away.record)}</div>
              <div class="metric-tile-sub">${esc(g.away.split || 'Road Split')} · ${g.awayB2b ? `B2B (-${t.b2b_penalty})` : 'Normal Rest'}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">${esc(g.home.abbr)} (Home)</div>
              <div class="metric-tile-val" style="font-size:13px;">${esc(g.home.record)}</div>
              <div class="metric-tile-sub">${esc(g.home.split || 'Home Split')} · ${g.homeB2b ? `B2B (-${t.b2b_penalty})` : 'Normal Rest (+3)'}</div>
            </div>
          </div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Interactive Body Weak-Point Map (${teamFiltered.length} Reported)</span>
            <div style="display:flex;gap:4px;">
              <button type="button" class="mini-btn ${state.healthTeamFilter === 'ALL' ? 'saved' : ''}" style="height:24px;font-size:10px;" onclick="setHealthTeamFilter('ALL')">Both</button>
              <button type="button" class="mini-btn ${state.healthTeamFilter === 'away' ? 'saved' : ''}" style="height:24px;font-size:10px;" onclick="setHealthTeamFilter('away')">${esc(g.away.abbr)}</button>
              <button type="button" class="mini-btn ${state.healthTeamFilter === 'home' ? 'saved' : ''}" style="height:24px;font-size:10px;" onclick="setHealthTeamFilter('home')">${esc(g.home.abbr)}</button>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            ${renderBodyMapSvg(teamFiltered)}
            <div style="flex:1;min-width:170px;display:flex;flex-direction:column;gap:6px;">
              <div style="font-size:11px;color:var(--text-muted);">Tap any highlighted body zone to filter affected players.</div>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                <button type="button" class="mini-btn ${state.healthZoneFilter === 'ALL' ? 'saved' : ''}" style="height:24px;font-size:10px;" onclick="setHealthZoneFilter('ALL')">All Zones</button>
                ${BODY_ZONES.map((z) => {
                  const cnt = teamFiltered.filter((i) => i.zoneId === z.id).length;
                  if (!cnt) return '';
                  return `<button type="button" class="mini-btn ${state.healthZoneFilter === z.id ? 'saved' : ''}" style="height:24px;font-size:10px;" onclick="setHealthZoneFilter('${z.id}')">${esc(z.label)} (${cnt})</button>`;
                }).join('')}
              </div>
              <a class="resource-link" href="${esc(safeUrl(g.leagueMeta.inj))}" target="_blank" rel="noopener noreferrer" style="margin-top:4px;">Official ${esc(g.league)} Injury Wire ↗</a>
            </div>
          </div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title">Live ESPN Injury Roster (${visibleInjuries.length})</div>
          ${
            visibleInjuries.length
              ? visibleInjuries
                  .slice(0, 14)
                  .map(
                    (inj) => `<div class="injury-row">
                      <div>
                        <strong>${esc(inj.name)}</strong>
                        <span style="font-size:10px;color:var(--blue);font-weight:700;"> · ${esc(inj.teamLabel)} ${inj.pos ? '(' + esc(inj.pos) + ')' : ''}</span>
                        <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">${esc(inj.zoneLabel)} — ${esc(inj.detail)}</div>
                      </div>
                      <span class="status-tag ${statusClass(inj.status)}">${esc(inj.status)}</span>
                    </div>`
                  )
                  .join('')
              : `<div style="font-size:11.5px;color:var(--text-muted);">No active injuries reported in ESPN's live feed for this filter. Check the Official ${esc(g.league)} Injury Wire link above for late game-time scratches.</div>`
          }
        </div>
      </div>
    `;
  }

  // --- TAB 8: NEWS & MULTI-SOURCE RESEARCH HUB ---

  async function renderNewsTab(body, g) {
    body.innerHTML = '<div class="empty-card">Loading live ESPN wire stories, game conditions &amp; verified sources...</div>';
    const summary = await fetchGameSummary(g);

    const articles = [];
    if (summary?.article?.headline) {
      articles.push({
        headline: summary.article.headline,
        description: summary.article.description || '',
        url: summary.article.links?.web?.href || g.gamecastUrl
      });
    }
    const newsArr = Array.isArray(summary?.news?.articles) ? summary.news.articles : [];
    newsArr.slice(0, 5).forEach((art) => {
      if (art?.headline && !articles.some((a) => a.headline === art.headline)) {
        articles.push({
          headline: art.headline,
          description: art.description || '',
          url: art.links?.web?.href || g.gamecastUrl
        });
      }
    });

    const gameInfo = summary?.gameInfo || {};
    const officials = Array.isArray(gameInfo.officials)
      ? gameInfo.officials.map((o) => o.displayName || o.fullName).filter(Boolean).slice(0, 4).join(', ')
      : '';
    const weather = gameInfo.weather?.displayValue || '';
    const qNews = encodeURIComponent(`${g.away.name} vs ${g.home.name} ${g.league} preview injury report`);
    const qVid = encodeURIComponent(`${g.away.name} vs ${g.home.name} ${g.league} highlights press conference`);

    const hasDossier = Array.isArray(state.agentReport?.dossiers)
      ? state.agentReport.dossiers.some((d) => d.event_id === g.id || d.event_id === g.espnEventId)
      : false;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;font-size:12px;">
        <div class="dossier-card">
          <div class="dossier-card-title">Game Environment &amp; Logistics</div>
          <div style="display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--text-muted);">
            <div><strong>Venue:</strong> ${esc(g.venue || gameInfo.venue?.fullName || 'TBD')}</div>
            ${g.broadcast ? `<div><strong>Broadcast:</strong> ${esc(g.broadcast)}</div>` : ''}
            ${weather ? `<div><strong>Weather:</strong> ${esc(weather)}</div>` : ''}
            ${officials ? `<div><strong>Officials:</strong> ${esc(officials)}</div>` : ''}
          </div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title">ESPN Wire &amp; Matchup Coverage (${articles.length})</div>
          ${
            articles.length
              ? articles
                  .map(
                    (a) => `<a href="${esc(safeUrl(a.url) || g.gamecastUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:9px;color:var(--text);">
                      <div style="font-weight:800;font-size:12px;color:var(--blue);">${esc(a.headline)} ↗</div>
                      ${a.description ? `<div style="font-size:11px;color:var(--text-muted);margin-top:4px;line-height:1.4;">${esc(a.description)}</div>` : ''}
                    </a>`
                  )
                  .join('')
              : `<div style="font-size:11.5px;color:var(--text-muted);">No ESPN preview article published yet. Use the live wire links below for beat-writer updates and starting lineups.</div>`
          }
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title">Verified Research &amp; Resource Hub</div>
          <div class="resource-grid">
            <a class="resource-link" href="${esc(safeUrl(g.gamecastUrl))}" target="_blank" rel="noopener noreferrer">ESPN Gamecast ↗</a>
            <a class="resource-link" href="${esc(safeUrl(g.boxscoreUrl))}" target="_blank" rel="noopener noreferrer">Official Boxscore ↗</a>
            <a class="resource-link" href="${esc(safeUrl(g.leagueMeta.inj))}" target="_blank" rel="noopener noreferrer">Injury Wire ↗</a>
            <a class="resource-link" href="${esc(safeUrl(g.leagueMeta.stand))}" target="_blank" rel="noopener noreferrer">Standings &amp; Splits ↗</a>
            <a class="resource-link" href="https://news.google.com/search?q=${qNews}" target="_blank" rel="noopener noreferrer">Beat Writer News ↗</a>
            <a class="resource-link" href="https://www.youtube.com/results?search_query=${qVid}" target="_blank" rel="noopener noreferrer">Highlights / Pressers ↗</a>
          </div>
          ${
            hasDossier
              ? `<button type="button" class="primary-btn" style="margin-top:4px;height:36px;" onclick="closeModal('detail-modal'); openGradedAuditModal('${esc(g.id)}')">Open Boardroom Audit Dossier</button>`
              : ''
          }
        </div>
      </div>
    `;
  }

  // --- FLOATING MULTI-SOURCE POPOVER & SHARE ---

  window.openSourceBox = function (gameId) {
    const g = state.games.find((item) => item.id === gameId);
    const pop = document.getElementById('source-popover');
    const title = document.getElementById('source-box-title');
    const list = document.getElementById('source-box-list');
    if (!g || !pop || !list) return;

    const qNews = encodeURIComponent(`${g.away.name} vs ${g.home.name} ${g.league} injury lineup`);
    if (title) title.textContent = `${g.away.abbr} ${g.isCombat ? 'vs' : '@'} ${g.home.abbr} · Verified Sources`;
    list.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px;padding:12px;font-size:12px;">
        <a href="${esc(safeUrl(g.gamecastUrl))}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">🏟️ ESPN Official Gamecast ↗</a>
        <a href="${esc(safeUrl(g.boxscoreUrl))}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">📊 ESPN Official Boxscore ↗</a>
        <a href="${esc(safeUrl(g.leagueMeta.inj))}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">🩺 ${esc(g.league)} Official Injury Wire ↗</a>
        <a href="https://news.google.com/search?q=${qNews}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">📰 Beat Writer News &amp; Lineups ↗</a>
        <button type="button" class="drawer-item accent" onclick="closeSourceBox(); openGameDetail('${esc(g.id)}')">🔍 Open Full Matchup Breakdown</button>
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
    const text = `AlignIQ (${g.league}): ${g.away.name} ${g.isCombat ? 'vs' : '@'} ${g.home.name} — Pick: ${picked} (${g.scored.confidence}% CONF)`;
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
        matchup: `${g.away.abbr} ${g.isCombat ? 'vs' : '@'} ${g.home.abbr}`,
        pick: picked.name,
        ml: g.bestPickOffer?.ml ?? -110,
        book: g.bestPickOffer?.book || 'Consensus',
        link: g.bestPickOffer?.link || '',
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
        body.innerHTML = '<div class="empty-card">Tap <strong>☆ Slip</strong> on any matchup card to build a multi-leg parlay.</div>';
        return;
      }
      const combinedDec = state.slip.reduce((acc, leg) => acc * Scoring.americanToDecimal(leg.ml), 1);
      const combinedAm = Scoring.decimalToAmerican(combinedDec);
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
          ${state.slip
            .map((leg, i) => {
              const legHref = safeUrl(leg.link);
              return `<div class="injury-row">
                <div>
                  <strong>${esc(leg.pick)}</strong> <span style="color:var(--accent);font-weight:800;">(${fmtMl(leg.ml)})</span>
                  <div style="font-size:10.5px;color:var(--text-muted);">${esc(leg.league)} · ${esc(leg.matchup)} · ${esc(leg.conf)}% CONF · ${esc(leg.book)}</div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  ${legHref ? `<a class="get-app-btn" style="margin-top:0;" href="${esc(legHref)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ''}
                  <button type="button" class="icon-btn" onclick="removeSlipIndex(${i})" style="height:26px;">×</button>
                </div>
              </div>`;
            })
            .join('')}
          <div class="dossier-card" style="flex-direction:row;justify-content:space-between;align-items:center;">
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
          <div class="dossier-card">
            <div class="dossier-card-title">+EV &amp; Quarter-Kelly Calculator</div>
            <div class="form-grid">
              <div class="form-group"><label>Model Win Prob %</label><input id="calc-prob" class="form-input" type="number" value="58" oninput="runEvCalc()" /></div>
              <div class="form-group"><label>American Odds</label><input id="calc-odds" class="form-input" type="number" value="-110" oninput="runEvCalc()" /></div>
            </div>
            <div id="calc-ev-out" style="font-size:12px;color:var(--accent);font-weight:800;"></div>
          </div>

          <div class="dossier-card">
            <div class="dossier-card-title">2-Way Arbitrage Calculator ($100 Total Stake)</div>
            <div class="form-grid">
              <div class="form-group"><label>Side A Odds</label><input id="arb-a" class="form-input" type="number" value="+115" oninput="runArbCalc()" /></div>
              <div class="form-group"><label>Side B Odds</label><input id="arb-b" class="form-input" type="number" value="-105" oninput="runArbCalc()" /></div>
            </div>
            <div id="calc-arb-out" style="font-size:12px;font-weight:800;"></div>
          </div>
        </div>
      `;
      window.runEvCalc();
      window.runArbCalc();
      return;
    }

    body.innerHTML = `
      <div class="dossier-card" style="font-size:12px;">
        <div class="dossier-card-title">American Odds ↔ Prediction Market Cents (Kalshi / Novig)</div>
        <div class="form-grid">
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
    out.textContent = `Expected Value: ${fmtSigned(ev, '%')} · Recommended 1/4 Kelly: ${kelly.units}u ($${kelly.dollars} / $1k)`;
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
        <div class="dossier-card">
          <div class="dossier-card-title">Numerology Matrix · ${esc(dm.date)}</div>
          <div class="metric-grid-3">
            <div class="metric-tile"><div class="metric-tile-lbl">Full Sum</div><div class="metric-tile-val">${dm.fullSum}</div></div>
            <div class="metric-tile"><div class="metric-tile-lbl">Short Sum</div><div class="metric-tile-val">${dm.shortSum}</div></div>
            <div class="metric-tile"><div class="metric-tile-lbl">Life Path</div><div class="metric-tile-val" style="color:var(--accent);">${dm.lifePath}</div></div>
            <div class="metric-tile"><div class="metric-tile-lbl">Day of Year</div><div class="metric-tile-val">${dm.dayOfYear}</div></div>
            <div class="metric-tile"><div class="metric-tile-lbl">Days Left</div><div class="metric-tile-val">${dm.daysLeft}</div></div>
            <div class="metric-tile"><div class="metric-tile-lbl">Reduced</div><div class="metric-tile-val">${dm.reducedSum}</div></div>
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
      { weights: state.councilWeights }
    );

    const winner = scored.pick === 'home' ? home : away;
    const out = document.getElementById('scan-result');
    if (out) {
      out.innerHTML = `
        <div class="dossier-card" style="border-color:var(--accent-border);">
          <div class="dossier-card-title" style="color:var(--accent);">Projected Edge: ${esc(winner)} (${esc(scored.pregameConfidence)}% CONF)</div>
          <div style="font-size:11px;color:var(--text-muted);">
            ${esc(away)} Signals: <strong>${aSig.score}</strong> (${aSig.ciphers.ordinal}/${aSig.ciphers.reduction}/${aSig.ciphers.reverseOrdinal}/${aSig.ciphers.reverseReduction}) ·
            ${esc(home)} Signals: <strong>${hSig.score}</strong> (${hSig.ciphers.ordinal}/${hSig.ciphers.reduction}/${hSig.ciphers.reverseOrdinal}/${hSig.ciphers.reverseReduction})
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
    if (meta) meta.setAttribute('content', saved === 'light' ? '#f1f5f9' : '#06090f');
  }

  window.setAppTheme = function (theme) {
    localStorage.setItem('aligniq_theme', theme);
    applySavedTheme();
    renderSettingsTab();
  };

  window.getHelpAnswer = function (q) {
    const text = String(q || '').toLowerCase();
    if (/scout|player|fighter|pfl|boxing|plv|grade/.test(text)) {
      return 'Tap any team or fighter row (or open the Scouting / Fighters tab inside a matchup) to view PLV-style letter grades, diverging split bars, 6-axis radars, MLB pitch profiles, and active player rosters at 0 Odds API credits.';
    }
    if (/conf|confidence|tier|lock|apex/.test(text)) {
      return `Confidence scores range from 50% to 96% pre-game using weighted Market Odds, Form/Rest/L5/Injury splits, and 4-cipher Pattern Signals. Picks at 70%+ appear in Top Locks and ${state.runtimeTunables.apex_threshold}%+ appear in Apex.`;
    }
    if (/weight|slider|council|ceo|gate|modify/.test(text)) {
      return 'Model weights and runtime tunables are governed by the 12-Agent Council and CEO Gate. Approved or Modified CEO Gate proposals apply in real time and persist across Council runs.';
    }
    if (/ev|expected|kelly|vig/.test(text)) {
      return 'Open the Value & EV tab inside any matchup to compare Model Confidence against No-Vig Fair and Best Book Implied probabilities, view live arbitrage windows, and check 1/4 Kelly stake sizing.';
    }
    if (/slip|app|link|exchange|odds/.test(text)) {
      return 'In Best Odds or Props, tap any moneyline, spread, total, or prop price to launch that specific bet slip in the installed sportsbook/exchange app (or its mobile site). Use the App Store / Play Store button on any row to install.';
    }
    if (/underdog|gate|dog/.test(text)) {
      return 'The Underdog Agreement Gate blocks low-probability longshots unless the underdog is in a close market (44+ H2H) and backed by dual-pillar agreement, a >=22 form edge, or >=3% sharp line steam.';
    }
    if (/body|injur|health|map/.test(text)) {
      return 'Tap any matchup card and open the Health tab to view the interactive Body Weak-Point Map plotted live from ESPN injury reports, plus B2B fatigue and home/road split comparisons.';
    }
    if (/dossier|audit|grade|record/.test(text)) {
      return 'The Graded Picks banner tracks wins and losses strictly for the date you are viewing. Tap it to open Boardroom Audit Dossiers filtered to that day (with a 1-tap toggle for all 60 days).';
    }
    return 'Ask me about Team & Player Scouting cards, Apex locks, Best Odds deep links, the Value & EV tab, the Body Weak-Point Map, or Boardroom Audit Dossiers.';
  };

  function renderSettingsTab() {
    const body = document.getElementById('settings-body');
    if (!body) return;

    if (state.activeSettingsTab === 'theme') {
      const cur = localStorage.getItem('aligniq_theme') || 'dark';
      body.innerHTML = `
        <div style="display:flex;gap:8px;font-size:12px;">
          <button type="button" class="icon-btn ${cur === 'dark' ? 'accent' : ''}" onclick="setAppTheme('dark')" style="flex:1;height:40px;">🌙 Dark Mode</button>
          <button type="button" class="icon-btn ${cur === 'light' ? 'accent' : ''}" onclick="setAppTheme('light')" style="flex:1;height:40px;">☀️ Light Mode</button>
        </div>
      `;
      return;
    }

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px;font-size:12px;">
        <div style="display:flex;gap:6px;">
          <input id="help-q-input" class="form-input" placeholder="Ask about Scouting cards, Apex locks, Best Odds, or Dossiers..." />
          <button type="button" class="primary-btn" style="width:auto;padding:0 14px;" onclick="askHelpBox()">Ask</button>
        </div>
        <div id="help-a-box" class="dossier-card" style="line-height:1.45;color:var(--text-muted);">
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
    if (id === 'detail-modal') destroyDetailCharts();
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
  applyEffectiveConfig();
  saveSlip();
  syncDateControls();
  renderNumerologyPills();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (state.uiOverrides.default_filter && state.uiOverrides.default_filter !== 'all') {
        window.setFilterMode(state.uiOverrides.default_filter);
      }
      window.loadSlate(true, false);
    });
  } else {
    if (state.uiOverrides.default_filter && state.uiOverrides.default_filter !== 'all') {
      window.setFilterMode(state.uiOverrides.default_filter);
    }
    window.loadSlate(true, false);
  }
})(window);