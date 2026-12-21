// app.js — AlignIQ DFS & Prediction-Exchange Market Intelligence Engine (v22.0)
// Powers:
//   - Strict us_ex (Exchanges) + us_dfs (DFS / Pick'em) market gating (including dynamic Esports discovery)
//   - 5 primary tabs: Slate · +EV · Props · Tracker · Audits
//   - Dual-mode per-sport weights: Core 2-Pillar (default) vs. Alternative Signals Lab (3-Pillar)
//   - Per-sport outcome-driving factor profiles rendered transparently in Model Edge
//   - Audited 4-cipher Gematria & Date Numerology delegated 1-to-1 to scoring_engine.js
//   - Outlier-style L5/L10 Player Prop hit-rate bar charts
//   - Interactive Parlay Builder + Target Exchange Transfer Sheet + Personal Bet Tracker (Monthly P/L Calendar + JSON Backup)
//   - Immutable FINAL card rendering from history.json & team-filtered Context tab

(function (global) {
  'use strict';

  const Scoring = global.AlignIQScoring;
  const Scouting = global.AlignIQScouting;
  const COMBAT_LEAGUES = new Set(['UFC', 'PFL', 'BOXING', 'BKFC']);
  const COLLEGE_LEAGUES = new Set(['NCAAB', 'NCAAW', 'NCAAF']);
  const THREE_WAY_LEAGUES = new Set(['EPL', 'MLS', 'UCL', 'SERIE_A', 'LA_LIGA', 'BUNDESLIGA', 'LIGUE_1', 'LIGA_MX']);
  const ESPORTS_LEAGUES = new Set(['ESPORTS', 'LOL', 'CS2', 'VALORANT', 'DOTA2', 'COD', 'RL']);
  const SPECIALTY_LEAGUES = new Set(['TT', 'BAD', 'TENNIS', 'PGA', 'EUROGOLF', 'CRICKET']);
  const PERIOD_LEAGUES = new Set(['NBA1Q', 'NFL1H', 'NFL1Q']);

  const STORAGE_KEYS = {
    SLIP: 'aligniq_parlay_slip_v1',
    BETS: 'aligniq_personal_bets_v1',
    MY_BOOKS: 'aligniq_my_books_v1',
    ALT_SIGNALS: 'aligniq_alt_signals_v1',
    SORT: 'aligniq_feed_sort_v1',
    THEME: 'aligniq_theme',
    ACCENT: 'aligniq_accent'
  };

  const LEAGUES = [
    { key: 'ALL', label: 'All' },
    { key: 'NBA', label: 'NBA', sport: 'basketball', espn: 'nba', oddsKey: 'basketball_nba', path: 'nba/game/_/gameId/{id}', box: 'nba/boxscore/_/gameId/{id}', stand: 'https://www.espn.com/nba/standings' },
    { key: 'NFL', label: 'NFL', sport: 'football', espn: 'nfl', oddsKey: 'americanfootball_nfl', path: 'nfl/game/_/gameId/{id}', box: 'nfl/boxscore/_/gameId/{id}', stand: 'https://www.espn.com/nfl/standings' },
    { key: 'NHL', label: 'NHL', sport: 'hockey', espn: 'nhl', oddsKey: 'icehockey_nhl', path: 'nhl/game/_/gameId/{id}', box: 'nhl/boxscore/_/gameId/{id}', stand: 'https://www.espn.com/nhl/standings' },
    { key: 'NCAAF', label: 'NCAAF', sport: 'football', espn: 'college-football', oddsKey: 'americanfootball_ncaaf', path: 'college-football/game/_/gameId/{id}', box: 'college-football/boxscore/_/gameId/{id}', groups: '80', stand: 'https://www.espn.com/college-football/standings' },
    { key: 'NCAAB', label: 'NCAAB', sport: 'basketball', espn: 'mens-college-basketball', oddsKey: 'basketball_ncaab', path: 'mens-college-basketball/game/_/gameId/{id}', box: 'mens-college-basketball/boxscore/_/gameId/{id}', groups: '50', stand: 'https://www.espn.com/mens-college-basketball/standings' },
    { key: 'NCAAW', label: 'NCAAW', sport: 'basketball', espn: 'womens-college-basketball', oddsKey: 'basketball_wncaab', path: 'womens-college-basketball/game/_/gameId/{id}', box: 'womens-college-basketball/boxscore/_/gameId/{id}', groups: '50', stand: 'https://www.espn.com/womens-college-basketball/standings' },
    { key: 'MLB', label: 'MLB', sport: 'baseball', espn: 'mlb', oddsKey: 'baseball_mlb', path: 'mlb/game/_/gameId/{id}', box: 'mlb/boxscore/_/gameId/{id}', stand: 'https://www.espn.com/mlb/standings' },
    { key: 'WNBA', label: 'WNBA', sport: 'basketball', espn: 'wnba', oddsKey: 'basketball_wnba', path: 'wnba/game/_/gameId/{id}', box: 'wnba/boxscore/_/gameId/{id}', stand: 'https://www.espn.com/wnba/standings' },
    { key: 'NBA1Q', label: 'NBA 1Q', sport: 'basketball', espn: null, oddsKey: null, isPeriod: true, path: 'nba/', box: 'nba/', stand: 'https://www.espn.com/nba/standings' },
    { key: 'NFL1H', label: 'NFL 1H', sport: 'football', espn: null, oddsKey: null, isPeriod: true, path: 'nfl/', box: 'nfl/', stand: 'https://www.espn.com/nfl/standings' },
    { key: 'NFL1Q', label: 'NFL 1Q', sport: 'football', espn: null, oddsKey: null, isPeriod: true, path: 'nfl/', box: 'nfl/', stand: 'https://www.espn.com/nfl/standings' },
    { key: 'EPL', label: 'EPL', sport: 'soccer', espn: 'eng.1', oddsKey: 'soccer_epl', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', stand: 'https://www.espn.com/soccer/table/_/league/eng.1' },
    { key: 'MLS', label: 'MLS', sport: 'soccer', espn: 'usa.1', oddsKey: 'soccer_usa_mls', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', stand: 'https://www.espn.com/soccer/table/_/league/usa.1' },
    { key: 'UCL', label: 'UCL', sport: 'soccer', espn: 'uefa.champions', oddsKey: 'soccer_uefa_champs_league', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', stand: 'https://www.espn.com/soccer/table/_/league/uefa.champions' },
    { key: 'SERIE_A', label: 'Serie A', sport: 'soccer', espn: 'ita.1', oddsKey: 'soccer_italy_serie_a', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', stand: 'https://www.espn.com/soccer/table/_/league/ita.1' },
    { key: 'LA_LIGA', label: 'La Liga', sport: 'soccer', espn: 'esp.1', oddsKey: 'soccer_spain_la_liga', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', stand: 'https://www.espn.com/soccer/table/_/league/esp.1' },
    { key: 'BUNDESLIGA', label: 'Bundesliga', sport: 'soccer', espn: 'ger.1', oddsKey: 'soccer_germany_bundesliga', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', stand: 'https://www.espn.com/soccer/table/_/league/ger.1' },
    { key: 'LIGUE_1', label: 'Ligue 1', sport: 'soccer', espn: 'fra.1', oddsKey: 'soccer_france_ligue_one', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', stand: 'https://www.espn.com/soccer/table/_/league/fra.1' },
    { key: 'LIGA_MX', label: 'Liga MX', sport: 'soccer', espn: 'mex.1', oddsKey: 'soccer_mexico_ligamx', path: 'soccer/match/_/gameId/{id}', box: 'soccer/matchstats/_/gameId/{id}', stand: 'https://www.espn.com/soccer/table/_/league/mex.1' },
    { key: 'UFC', label: 'UFC', sport: 'mma', espn: 'ufc', oddsKey: 'mma_mixed_martial_arts', isCombat: true, isMma: true, path: 'mma/fightcenter/_/id/{id}', box: 'mma/fightcenter/_/id/{id}', stand: 'https://www.espn.com/mma/rankings' },
    { key: 'PFL', label: 'PFL', sport: 'mma', espn: 'pfl', oddsKey: 'mma_mixed_martial_arts', isCombat: true, isMma: true, path: 'mma/fightcenter/_/id/{id}', box: 'mma/fightcenter/_/id/{id}', stand: 'https://www.espn.com/mma/rankings' },
    { key: 'BOXING', label: 'Boxing', sport: 'boxing', espn: null, oddsKey: 'boxing_boxing', isCombat: true, isMma: false, path: 'boxing/', box: 'boxing/', stand: 'https://www.espn.com/boxing/' },
    { key: 'TENNIS', label: 'Tennis', sport: 'tennis', espn: null, oddsKey: 'tennis_atp_us_open', isSpecialty: true, path: 'tennis/', box: 'tennis/', stand: 'https://www.espn.com/tennis/' },
    { key: 'PGA', label: 'PGA', sport: 'golf', espn: null, oddsKey: 'golf_pga_championship', isSpecialty: true, path: 'golf/', box: 'golf/', stand: 'https://www.espn.com/golf/leaderboard' },
    { key: 'EUROGOLF', label: 'EuroGolf', sport: 'golf', espn: null, oddsKey: 'golf_dp_world_tour', isSpecialty: true, path: 'golf/', box: 'golf/', stand: 'https://www.europeantour.com/' },
    { key: 'CRICKET', label: 'Cricket', sport: 'cricket', espn: null, oddsKey: 'cricket_international_t20', isSpecialty: true, path: 'cricket/', box: 'cricket/', stand: 'https://www.espncricinfo.com/' },
    { key: 'CS2', label: 'CS2', sport: 'esports', espn: null, oddsKey: null, isEsports: true, path: 'esports/', box: 'esports/', stand: 'https://www.hltv.org/' },
    { key: 'VALORANT', label: 'VAL', sport: 'esports', espn: null, oddsKey: null, isEsports: true, path: 'esports/', box: 'esports/', stand: 'https://www.vlr.gg/' },
    { key: 'DOTA2', label: 'Dota 2', sport: 'esports', espn: null, oddsKey: null, isEsports: true, path: 'esports/', box: 'esports/', stand: 'https://liquipedia.net/dota2/' },
    { key: 'RL', label: 'RL', sport: 'esports', espn: null, oddsKey: null, isEsports: true, path: 'esports/', box: 'esports/', stand: 'https://liquipedia.net/rocketleague/' },
    { key: 'COD', label: 'CoD', sport: 'esports', espn: null, oddsKey: null, isEsports: true, path: 'esports/', box: 'esports/', stand: 'https://callofdutyleague.com/' },
    { key: 'LOL', label: 'LoL', sport: 'esports', espn: null, oddsKey: null, isEsports: true, path: 'esports/', box: 'esports/', stand: 'https://lolesports.com/' },
    { key: 'TT', label: 'TT', sport: 'table_tennis', espn: null, oddsKey: null, isSpecialty: true, path: 'table-tennis/', box: 'table-tennis/', stand: 'https://www.worldtabletennis.com/' },
    { key: 'BAD', label: 'BAD', sport: 'badminton', espn: null, oddsKey: null, isSpecialty: true, path: 'badminton/', box: 'badminton/', stand: 'https://bwfbadminton.com/' },
    { key: 'ESPORTS', label: 'Esports', sport: 'esports', espn: null, oddsKey: null, isEsports: true, path: 'esports/', box: 'esports/', stand: 'https://www.espn.com/esports/' }
  ];

  // Canonical US Prediction Exchanges (us_ex) & DFS / Pick'em Platforms (us_dfs) ONLY
  const BOOK_REGISTRY = {
    kalshi:      { id: 'kalshi',      name: 'Kalshi',           type: 'Exchange', web: 'https://kalshi.com', ios: 'https://apps.apple.com/us/app/kalshi-trade-sports-events/id1632713844', android: 'https://play.google.com/store/apps/details?id=com.kalshi.mobile' },
    novig:       { id: 'novig',       name: 'Novig',            type: 'Exchange', web: 'https://www.novig.us', ios: 'https://apps.apple.com/us/app/novig-prediction-market/id6443958997', android: 'https://play.google.com/store/apps/details?id=us.novig.app' },
    polymarket:  { id: 'polymarket',  name: 'Polymarket (US)',  type: 'Exchange', web: 'https://polymarket.com', ios: 'https://apps.apple.com/us/app/polymarket-trade-live-sports/id6648798962', android: 'https://play.google.com/store/apps/details?id=com.polymarket.android' },
    betopenly:   { id: 'betopenly',   name: 'BetOpenly',        type: 'Exchange', web: 'https://app.betopenly.com', ios: 'https://apps.apple.com/us/app/betopenly/id6471480892', android: 'https://play.google.com/store/apps/details?id=com.opengames.betopenly' },
    prophetx:    { id: 'prophetx',    name: 'ProphetX',         type: 'Exchange', web: 'https://prophetx.co', ios: 'https://apps.apple.com/us/app/prophetx/id6449852002', android: null },
    limitless:   { id: 'limitless',   name: 'Limitless',        type: 'Exchange', web: 'https://limitless.exchange', ios: null, android: null },
    prizepicks:  { id: 'prizepicks',  name: 'PrizePicks',       type: 'DFS',      web: 'https://app.prizepicks.com', ios: 'https://apps.apple.com/us/app/prizepicks-fantasy-sports/id1438090964', android: 'https://play.google.com/store/apps/details?id=com.prizepicks.app' },
    underdog:    { id: 'underdog',    name: 'Underdog Fantasy', type: 'DFS',      web: 'https://underdogfantasy.com', ios: 'https://apps.apple.com/us/app/underdog-fantasy-sports/id1514665962', android: 'https://play.google.com/store/apps/details?id=com.underdogsports.fantasy' },
    pick6:       { id: 'pick6',       name: 'DraftKings Pick6', type: 'DFS',      web: 'https://pick6.draftkings.com', ios: 'https://apps.apple.com/us/app/draftkings-pick6-fantasy/id6469087857', android: 'https://play.google.com/store/apps/details?id=com.draftkings.pick6' },
    parlayplay:  { id: 'parlayplay',  name: 'ParlayPlay',       type: 'DFS',      web: 'https://parlayplay.io', ios: 'https://apps.apple.com/us/app/parlayplay-fantasy-sports/id1558301060', android: 'https://play.google.com/store/apps/details?id=io.parlayplay.app' },
    dabble:      { id: 'dabble',      name: 'Dabble',           type: 'DFS',      web: 'https://www.dabble.com', ios: 'https://apps.apple.com/us/app/dabble-real-money-dfs/id6449757766', android: 'https://play.google.com/store/apps/details?id=com.dabble.us' },
    sleeper:     { id: 'sleeper',     name: 'Sleeper',          type: 'DFS',      web: 'https://sleeper.com', ios: 'https://apps.apple.com/us/app/sleeper-fantasy-sports/id987367543', android: 'https://play.google.com/store/apps/details?id=com.sleeperbot' },
    betr_us_dfs: { id: 'betr_us_dfs', name: 'Betr Picks',       type: 'DFS',      web: 'https://www.betr.app', ios: 'https://apps.apple.com/us/app/betr-picks-fantasy-sports/id1641517271', android: 'https://play.google.com/store/apps/details?id=com.betr.picks' }
  };

  const BOOK_ALIAS = {
    polymarket_us: 'polymarket',
    underdog_fantasy: 'underdog',
    draftkings_pick6: 'pick6',
    dk_pick6: 'pick6',
    dabble_au: 'dabble',
    dabble_us: 'dabble',
    betr: 'betr_us_dfs',
    betr_picks: 'betr_us_dfs'
  };

  const BODY_ZONES = [
    { id: 'head', label: 'Head / Neck', cx: 70, cy: 24, re: /head|concuss|neck|eye|face|nose|jaw|ear|illness|migraine|flu|sick/i },
    { id: 'shoulder', label: 'Upper Body / Arm', cx: 46, cy: 58, re: /upper\s*body|shoulder|arm|elbow|bicep|tricep|wrist|hand|finger|thumb|collarbone|clavicle/i },
    { id: 'torso', label: 'Chest / Back', cx: 70, cy: 76, re: /back|rib|chest|core|abdom|oblique|pectoral|torso|spine|lumbar/i },
    { id: 'hip', label: 'Lower Body / Hip', cx: 70, cy: 112, re: /lower\s*body|hip|groin|pelvis|glute|adductor/i },
    { id: 'knee', label: 'Knee / Leg', cx: 58, cy: 148, re: /knee|hamstring|quad|thigh|calf|shin|leg|acl|mcl|meniscus|patella/i },
    { id: 'ankle', label: 'Ankle / Foot', cx: 82, cy: 184, re: /ankle|foot|toe|heel|achilles|plantar/i }
  ];

  const state = {
    primaryView: 'slate',
    trackerTab: 'bets',
    selectedDate: getTodayEtStr(0),
    selectedLeague: 'ALL',
    filterMode: 'all',
    sortBy: localStorage.getItem(STORAGE_KEYS.SORT) || 'playable',
    altSignalsEnabled: loadAltSignalsPref(),
    myBooks: loadMyBooksPref(),
    games: [],
    archivedByEventId: new Map(),
    yesterdayTeamIds: new Set(),
    oddsByKey: {},
    esportsCatalogCache: null,
    summaryCache: {},
    propsCache: {},
    propsCardHits: new Map(),
    prizePicksProps: [],
    prizePicksStatus: null,
    kalshiStatus: null,
    feedNotices: [],
    selectedGameId: null,
    activeDetailTab: 'odds',
    scoutInitialSide: 'away',
    healthTeamFilter: 'ALL',
    healthZoneFilter: 'ALL',
    activeToolsTab: 'calc',
    activeSettingsTab: 'theme',
    slip: loadJsonList(STORAGE_KEYS.SLIP),
    targetExchangeKey: '',
    bets: loadJsonList(STORAGE_KEYS.BETS),
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(),
    calSelectedDate: '',
    coreWeights: { ...(Scoring?.DEFAULT_WEIGHTS || { gem: 0, h2h: 64, ros: 36 }) },
    coreLeagueWeights: { ...(Scoring?.LEAGUE_WEIGHTS || {}) },
    altWeights: { ...(Scoring?.ALT_DEFAULT_WEIGHTS || { gem: 6, h2h: 60, ros: 34 }) },
    altLeagueWeights: { ...(Scoring?.ALT_LEAGUE_WEIGHTS || {}) },
    runtimeTunables: Scoring ? Scoring.getRuntimeTunables() : { l5_weight: 0.25, injury_out_penalty: 3.0, injury_cap: 12.0, b2b_penalty: 6.5, apex_threshold: 80 },
    agentReport: null,
    historyGamesCache: null,
    detailCharts: {},
    loading: false
  };

  // --- STORAGE & PREFERENCES ---

  function loadJsonList(key) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function loadAltSignalsPref() {
    const saved = localStorage.getItem(STORAGE_KEYS.ALT_SIGNALS);
    return saved === '1' || saved === 'true';
  }

  function loadMyBooksPref() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.MY_BOOKS) || '[]');
      if (!Array.isArray(raw)) return [];
      return [...new Set(raw.map((k) => canonicalBookKey(k)).filter((k) => Boolean(BOOK_REGISTRY[k])))];
    } catch {
      return [];
    }
  }

  function canonicalBookKey(rawKey) {
    const k = String(rawKey || '').toLowerCase().trim();
    const mapped = BOOK_ALIAS[k] || k;
    if (BOOK_REGISTRY[mapped]) return mapped;
    for (const [id, meta] of Object.entries(BOOK_REGISTRY)) {
      if (k.includes(meta.name.toLowerCase()) || k.includes(id)) return id;
    }
    return mapped;
  }

  function isSupportedPlatform(rawKey, titleFallback) {
    const canon = canonicalBookKey(rawKey || titleFallback);
    return Boolean(BOOK_REGISTRY[canon]);
  }

  function resolveBookMeta(rawKey, titleFallback) {
    const canon = canonicalBookKey(rawKey || titleFallback);
    if (BOOK_REGISTRY[canon]) return { ...BOOK_REGISTRY[canon], key: canon };
    return {
      id: canon || 'platform',
      key: canon || 'platform',
      name: titleFallback || String(rawKey || 'Platform').trim(),
      type: 'Exchange',
      web: '',
      ios: null,
      android: null
    };
  }

  function saveSlip() {
    try { localStorage.setItem(STORAGE_KEYS.SLIP, JSON.stringify(state.slip)); } catch {}
    syncSlipBadges();
  }

  function saveBets() {
    try { localStorage.setItem(STORAGE_KEYS.BETS, JSON.stringify(state.bets)); } catch {}
  }

  function saveMyBooks() {
    try { localStorage.setItem(STORAGE_KEYS.MY_BOOKS, JSON.stringify(state.myBooks)); } catch {}
    syncMyBooksIndicator();
  }

  function syncSlipBadges() {
    const cnt = state.slip.length;
    const badge = document.getElementById('saved-count');
    const tabCnt = document.getElementById('slip-tab-count');
    if (badge) {
      badge.textContent = String(cnt);
      badge.classList.toggle('empty', cnt === 0);
    }
    if (tabCnt) tabCnt.textContent = String(cnt);
  }

  function syncMyBooksIndicator() {
    const dot = document.getElementById('mybooks-dot');
    const pill = document.getElementById('mybooks-count');
    const activeCount = state.myBooks.length;
    if (dot) dot.style.display = activeCount > 0 ? 'block' : 'none';
    if (pill) pill.textContent = activeCount > 0 ? `${activeCount} Selected` : 'All';
  }

  function syncAltSignalsUI() {
    const on = Boolean(state.altSignalsEnabled);
    const toggle = document.getElementById('alt-signals-toggle');
    if (toggle) toggle.checked = on;
    document.querySelectorAll('.alt-signals-only').forEach((el) => {
      el.style.display = on ? '' : 'none';
    });
    if (!on && state.filterMode === 'gem') {
      state.filterMode = 'all';
      document.querySelectorAll('.mode-pill').forEach((p) => p.classList.toggle('active', p.id === 'mode-all'));
    }
    syncWeightsPanelUI();
  }

  function syncWeightsPanelUI() {
    const on = Boolean(state.altSignalsEnabled);
    const w = on
      ? (state.selectedLeague !== 'ALL' && state.altLeagueWeights[state.selectedLeague]) || state.altWeights
      : (state.selectedLeague !== 'ALL' && state.coreLeagueWeights[state.selectedLeague]) || state.coreWeights;
    const prof = Scoring?.getSportFactorProfile ? Scoring.getSportFactorProfile(state.selectedLeague === 'ALL' ? null : state.selectedLeague) : null;

    const titleEl = document.getElementById('tuner-title');
    const subEl = document.getElementById('tuner-mode-sub');
    const gemRow = document.getElementById('w-gem-row');
    const h2hVal = document.getElementById('w-h2h-val');
    const rosVal = document.getElementById('w-ros-val');
    const gemVal = document.getElementById('w-gem-val');
    const h2hBar = document.getElementById('w-h2h-bar');
    const rosBar = document.getElementById('w-ros-bar');
    const gemBar = document.getElementById('w-gem-bar');

    const scopeLabel = state.selectedLeague === 'ALL' ? 'Default' : state.selectedLeague;
    if (titleEl) titleEl.textContent = `${scopeLabel} Model Weights`;
    if (subEl) {
      const profTag = prof && prof.profile_key !== 'DEFAULT' ? ` · ${prof.profile_key}` : '';
      subEl.textContent = on
        ? `Alternative Signals 3-Pillar${profTag}`
        : `Core 2-Pillar${profTag}`;
    }
    if (gemRow) gemRow.style.display = on ? '' : 'none';
    if (h2hVal) h2hVal.textContent = `${w.h2h}%`;
    if (rosVal) rosVal.textContent = `${w.ros}%`;
    if (gemVal) gemVal.textContent = `${w.gem}%`;
    if (h2hBar) h2hBar.style.width = `${Math.max(0, Math.min(100, w.h2h))}%`;
    if (rosBar) rosBar.style.width = `${Math.max(0, Math.min(100, w.ros))}%`;
    if (gemBar) gemBar.style.width = `${Math.max(0, Math.min(100, w.gem))}%`;
  }

  window.toggleAltSignalsMode = function (checked) {
    state.altSignalsEnabled = Boolean(checked);
    localStorage.setItem(STORAGE_KEYS.ALT_SIGNALS, state.altSignalsEnabled ? '1' : '0');
    syncAltSignalsUI();
    state.games.forEach((g) => computeGameScore(g));
    renderCurrentPrimaryView();
    showToast(state.altSignalsEnabled ? 'Alternative Signals Lab ON (3-Pillar)' : 'Core 2-Pillar Model Active');
  };

  // --- TOAST & BASIC HELPERS ---

  window.showToast = function (msg) {
    let el = document.getElementById('aligniq-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'aligniq-toast';
      el.className = 'aligniq-toast';
      document.body.appendChild(el);
    }
    el.textContent = String(msg || '');
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2200);
  };

  // Phase 4 Strangler-Fig Delegation -> modules/core_utils.js (hoisted function declarations — zero TDZ)
  function _getU() { return window.AlignIQUtils || {}; }
  function esc(v) { const u = _getU(); return u.esc ? u.esc(v) : String(v ?? ''); }
  function safeUrl(u) { const util = _getU(); return util.safeUrl ? util.safeUrl(u) : ''; }
  function toNum(v, fb = null) { const u = _getU(); return u.toNum ? u.toNum(v, fb) : Number(v); }
  function cleanTeamTitle(name) { const u = _getU(); return u.cleanTeamTitle ? u.cleanTeamTitle(name) : String(name || '').trim(); }
  function fmtMl(ml) {
    const u = _getU();
    return u.fmtMl
      ? u.fmtMl(ml, window.AlignIQPro && typeof window.AlignIQPro.formatOdds === 'function' ? window.AlignIQPro.formatOdds : null)
      : String(ml ?? '—');
  }
  function fmtSigned(n, suffix = '') { const u = _getU(); return u.fmtSigned ? u.fmtSigned(n, suffix) : String(n ?? '—'); }
  function fmtCurrency(n) { const u = _getU(); return u.fmtCurrency ? u.fmtCurrency(n) : `$${Number(n || 0).toFixed(2)}`; }
  function getTodayEtStr(offsetDays = 0) { const u = _getU(); return u.getTodayEtStr ? u.getTodayEtStr(offsetDays) : new Date().toISOString().slice(0, 10); }
  function etDateFromIsoUtc(isoUtc) { const u = _getU(); return u.etDateFromIsoUtc ? u.etDateFromIsoUtc(isoUtc) : ''; }
  function shiftIsoDate(isoDate, deltaDays) { const u = _getU(); return u.shiftIsoDate ? u.shiftIsoDate(isoDate, deltaDays) : isoDate; }
  function formatDisplayDate(isoDate) { const u = _getU(); return u.formatDisplayDate ? u.formatDisplayDate(isoDate) : isoDate; }
  function formatTipoff(isoUtc) { const u = _getU(); return u.formatTipoff ? u.formatTipoff(isoUtc) : ''; }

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
      .slice(0, 4) || 'TM';
  }

  function detectClientPlatform() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/i.test(ua)) return 'android';
    return 'web';
  }

  function resolveDeepLink(rawUrl, fallbackUrl) {
    let candidate = String(rawUrl || '').trim();
    if (candidate && candidate.includes('{state}')) {
      const userState = (localStorage.getItem('aligniq_user_state') || 'ga').toLowerCase();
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

  function destroyDetailCharts() {
    Object.keys(state.detailCharts).forEach((k) => {
      try { state.detailCharts[k].destroy(); } catch {}
      delete state.detailCharts[k];
    });
    if (Scouting && typeof Scouting.destroyCharts === 'function') {
      Scouting.destroyCharts('scout-');
    }
  }

  function chartAxisColors() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    return {
      tick: isLight ? '#475569' : '#94a3b8',
      grid: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.15)'
    };
  }

  // --- AUDITED 4-CIPHER GEMATRIA & DATE NUMEROLOGY (DELEGATED 1-TO-1 TO SCORING_ENGINE.JS) ---

  function getDateNumerology(isoDate) {
    if (Scoring?.computeDateNumerology) {
      return Scoring.computeDateNumerology(isoDate || getTodayEtStr(0));
    }
    return {
      valid: false,
      date: isoDate || getTodayEtStr(0),
      full_date_num: 0,
      short_date_num: 0,
      digit_sum: 0,
      short_digit_sum: 0,
      life_path: 0,
      day_of_year: 0,
      days_remaining: 0
    };
  }

  function scoreTeamSignals(teamName, isoDate, venue = '') {
    if (Scoring?.computeGematriaAlignment) {
      const res = Scoring.computeGematriaAlignment(teamName, isoDate, venue);
      const hitCiphers = new Set((res.matches || []).map((m) => m.cipher));
      return { ...res, hitCiphers };
    }
    return {
      name: String(teamName || ''),
      ciphers: { clean_text: '', english_ordinal: 0, full_reduction: 0, reverse_ordinal: 0, reverse_full_reduction: 0, roots: {} },
      date_numerology: getDateNumerology(isoDate),
      matches: [],
      hitCiphers: new Set(),
      score: 0
    };
  }

  // --- COUNCIL & HISTORY SYNC ---

  async function ensureHistoryCacheLoaded() {
    if (state.historyGamesCache !== null) return state.historyGamesCache;
    try {
      const res = await fetch(`./history.json?v=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const doc = await res.json();
        const list = Array.isArray(doc?.games) ? doc.games : [];
        state.historyGamesCache = list;
        state.archivedByEventId = new Map();
        for (const g of list) {
          if (g?.event_id) state.archivedByEventId.set(String(g.event_id), g);
          if (g?.espn_event_id && !state.archivedByEventId.has(String(g.espn_event_id))) {
            state.archivedByEventId.set(String(g.espn_event_id), g);
          }
        }
        return list;
      }
    } catch {}
    state.historyGamesCache = [];
    return [];
  }

  async function syncCouncilMetadata() {
    try {
      const res = await fetch(`./agent_report.json?v=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const rep = await res.json();
        state.agentReport = rep;
        if (rep.weights) state.coreWeights = { ...state.coreWeights, ...rep.weights };
        if (rep.league_weights) state.coreLeagueWeights = { ...state.coreLeagueWeights, ...rep.league_weights };
        if (rep.alt_weights) state.altWeights = { ...state.altWeights, ...rep.alt_weights };
        if (rep.alt_league_weights) state.altLeagueWeights = { ...state.altLeagueWeights, ...rep.alt_league_weights };
        if (rep.runtime_tunables && Scoring) {
          state.runtimeTunables = Scoring.getRuntimeTunables(rep.runtime_tunables);
        }
      }
    } catch {}

    syncWeightsPanelUI();
    updateAccuracyBanner();

    // v29 Turbo Perf: Load 6.5MB history.json in background without blocking initial slate paint
    ensureHistoryCacheLoaded()
      .then(() => {
        autoGradeTrackedBets();
        updateAccuracyBanner();
        if (state.games.length && !state.loading) {
          window.renderFeed();
        }
      })
      .catch(() => {});
  }

  function updateAccuracyBanner() {
    const recEl = document.getElementById('acc-record');
    const pctEl = document.getElementById('acc-pct');
    const subEl = document.getElementById('acc-sub');
    if (!recEl || !pctEl) return;

    const live60d = state.agentReport?.live_60d;
    const allHist = state.historyGamesCache || [];
    const dayGraded = allHist.filter(
      (g) => String(g.date || '').slice(0, 10) === state.selectedDate && String(g.status || '').toUpperCase() === 'GRADED'
    );

    if (dayGraded.length > 0) {
      const w = dayGraded.filter((g) => String(g.result || '').toUpperCase() === 'WIN').length;
      const l = dayGraded.filter((g) => String(g.result || '').toUpperCase() === 'LOSS').length;
      const p = dayGraded.filter((g) => String(g.result || '').toUpperCase() === 'PUSH').length;
      const dec = w + l;
      const wr = dec > 0 ? `${((w / dec) * 100).toFixed(1)}%` : '—';
      recEl.textContent = `${formatDisplayDate(state.selectedDate)}: ${w}–${l}${p ? `–${p}` : ''}`;
      pctEl.textContent = wr;
      if (subEl) subEl.textContent = `60d Archive: ${live60d?.record || '0-0'} (${live60d?.win_rate_pct ?? 0}%) · Tap for Audits →`;
    } else if (live60d && live60d.sample_size > 0) {
      recEl.textContent = `60-Day Archive: ${live60d.record}`;
      pctEl.textContent = `${live60d.win_rate_pct}%`;
      if (subEl) subEl.textContent = `${formatDisplayDate(state.selectedDate)} slate pending · Tap for Audits →`;
    } else {
      recEl.textContent = `${formatDisplayDate(state.selectedDate)}: 0–0`;
      pctEl.textContent = '—';
      if (subEl) subEl.textContent = 'Verified Pre-Game Archive · Tap for Audits →';
    }
  }

  window.toggleTuner = function () {
    syncWeightsPanelUI();
    document.getElementById('tuner-panel')?.classList.toggle('open');
  };

  // --- ESPN, DYNAMIC ESPORTS & ODDS API INGESTION (STRICT us_ex + us_dfs REGIONS) ---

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

  function mapEsportsSportToLeague(sportKey, sportTitle = '') {
    const hay = `${sportKey || ''} ${sportTitle || ''}`.toLowerCase();
    if (/league_of_legends|\blol\b/.test(hay)) return 'LOL';
    if (/csgo|cs2|counter.?strike/.test(hay)) return 'CS2';
    if (/valorant/.test(hay)) return 'VALORANT';
    if (/dota/.test(hay)) return 'DOTA2';
    if (/rocket.?league|\brl\b/.test(hay)) return 'RL';
    if (/call_of_duty|\bcod\b/.test(hay)) return 'COD';
    return 'ESPORTS';
  }

  async function discoverActiveEsportsKeys() {
    if (Array.isArray(state.esportsCatalogCache)) return state.esportsCatalogCache;
    try {
      const res = await fetch('https://api.the-odds-api.com/v4/sports/');
      if (!res.ok) {
        state.esportsCatalogCache = [];
        return [];
      }
      const list = await res.json();
      const matched = (Array.isArray(list) ? list : [])
        .filter((s) => {
          if (!s || s.active === false || !s.key) return false;
          const hay = `${s.key} ${s.group || ''} ${s.title || ''}`.toLowerCase();
          return /esport|league_of_legends|counter.?strike|csgo|cs2|valorant|dota|call_of_duty/.test(hay);
        })
        .slice(0, 8)
        .map((s) => ({
          oddsKey: s.key,
          title: s.title || s.key,
          leagueKey: mapEsportsSportToLeague(s.key, s.title)
        }));
      state.esportsCatalogCache = matched;
      return matched;
    } catch {
      state.esportsCatalogCache = [];
      return [];
    }
  }

  async function fetchOddsByKey(oddsKey, forceBypass = false) {
    if (!oddsKey) return [];
    const url = `https://api.the-odds-api.com/v4/sports/${oddsKey}/odds/?regions=us_ex,us_dfs&markets=h2h,spreads,totals&oddsFormat=american&includeLinks=true&includeSids=true`;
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

  // --- DIRECT PRIZEPICKS & KALSHI LIVE BOARD PARSERS (0 ODDS API CREDITS) ---

  function probToAmericanOdds(prob01) {
    const p = Math.max(0.02, Math.min(0.98, Number(prob01) || 0.5));
    if (p >= 0.5) return Math.round((-p / (1 - p)) * 100);
    return Math.round(((1 - p) / p) * 100);
  }

  function mapExternalLeagueName(rawName, ticker = '') {
    const raw = String(rawName || '').trim().toUpperCase();
    const t = String(ticker || '').trim().toUpperCase();
    const hay = `${raw} ${t}`;

    if (/KXNBA1Q|\bNBA1Q\b|NBA\s*1Q/.test(hay)) return 'NBA1Q';
    if (/KXNFL1H|\bNFL1H\b|NFL\s*1H/.test(hay)) return 'NFL1H';
    if (/KXNFL1Q|\bNFL1Q\b|NFL\s*1Q/.test(hay)) return 'NFL1Q';
    if (/KXCS2|KXCSGO|\bCS2\b|\bCSGO\b|COUNTER.?STRIKE/.test(hay)) return 'CS2';
    if (/KXVAL|\bVAL\b|VALORANT/.test(hay)) return 'VALORANT';
    if (/KXDOTA|\bDOTA2?\b/.test(hay)) return 'DOTA2';
    if (/KXRL|ROCKET.?LEAGUE|\bRL\b/.test(hay)) return 'RL';
    if (/KXCOD|\bCOD\b|CALL.?OF.?DUTY/.test(hay)) return 'COD';
    if (/KXLOL|\bLOL\b|LEAGUE.?OF.?LEGENDS/.test(hay)) return 'LOL';
    if (/KXTT|KXTABLETENNIS|\bTT\b|TABLE\s*TENNIS|PING\s*PONG/.test(hay)) return 'TT';
    if (/KXBADMINTON|\bBAD\b|BADMINTON/.test(hay)) return 'BAD';
    if (/KXSERIEA|SERIE\s*A/.test(hay)) return 'SERIE_A';
    if (/KXLALIGA|LA\s*LIGA/.test(hay)) return 'LA_LIGA';
    if (/KXBUNDESLIGA|BUNDESLIGA/.test(hay)) return 'BUNDESLIGA';
    if (/KXLIGUE1|LIGUE\s*1/.test(hay)) return 'LIGUE_1';
    if (/KXLIGAMX|LIGA\s*MX/.test(hay)) return 'LIGA_MX';
    if (/KXUCL|\bUCL\b|CHAMPIONS\s*LEAGUE/.test(hay)) return 'UCL';
    if (/KXEPL|\bEPL\b|PREMIER\s*LEAGUE/.test(hay)) return 'EPL';
    if (/KXMLS|\bMLS\b/.test(hay)) return 'MLS';
    if (/KXATP|KXWTA|TENNIS|\bATP\b|\bWTA\b/.test(hay)) return 'TENNIS';
    if (/KXDPWORLD|EURO\s*GOLF|EUROGOLF|DP\s*WORLD/.test(hay)) return 'EUROGOLF';
    if (/KXPGA|\bPGA\b|GOLF/.test(hay)) return 'PGA';
    if (/KXCRICKET|CRICKET|\bIPL\b|\bT20\b/.test(hay)) return 'CRICKET';
    if (/KXNBA|\bNBA\b/.test(hay)) return 'NBA';
    if (/KXWNBA|\bWNBA\b/.test(hay)) return 'WNBA';
    if (/KXNFL|\bNFL\b/.test(hay)) return 'NFL';
    if (/KXNHL|\bNHL\b/.test(hay)) return 'NHL';
    if (/KXMLB|\bMLB\b/.test(hay)) return 'MLB';
    if (/KXNCAAF|\bNCAAF\b|\bCFB\b/.test(hay)) return 'NCAAF';
    if (/KXNCAAB|\bNCAAB\b|\bCBB\b/.test(hay)) return 'NCAAB';
    if (/KXNCAAW|\bNCAAW\b|\bWCBB\b/.test(hay)) return 'NCAAW';
    if (/KXUFC|\bUFC\b|\bMMA\b/.test(hay)) return 'UFC';
    if (/KXBOXING|BOXING/.test(hay)) return 'BOXING';
    if (/ESPORT/.test(hay)) return 'ESPORTS';
    return null;
  }

  function extractKalshiYesProb(mkt) {
    if (!mkt || typeof mkt !== 'object') return null;
    const parseDollar = (v) => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) && n > 0 && n < 1 ? n : null;
    };
    const parseCents = (v) => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) && n > 0 && n < 100 ? n / 100 : null;
    };

    const ask = parseDollar(mkt.yes_ask_dollars) ?? parseCents(mkt.yes_ask);
    const bid = parseDollar(mkt.yes_bid_dollars) ?? parseCents(mkt.yes_bid);
    const last = parseDollar(mkt.last_price_dollars) ?? parseCents(mkt.last_price);

    if (ask !== null && bid !== null) return (ask + bid) / 2;
    return ask ?? last ?? bid ?? null;
  }

  function cleanKalshiSideLabel(mkt) {
    const sub = String(mkt?.yes_sub_title || '').trim();
    if (sub) return sub.replace(/^Reg Time:\s*/i, '').trim();
    const title = String(mkt?.title || '').trim();
    const mWin = title.match(/^Will\s+(.+?)\s+win/i) || title.match(/^(.+?)\s+wins/i);
    if (mWin && mWin[1]) return mWin[1].trim();
    return title.slice(0, 32);
  }

  function ingestKalshiMarketsIntoSlate(kalshiRes, assembled, selectedDate) {
    if (!kalshiRes || !Array.isArray(kalshiRes.markets) || !kalshiRes.markets.length) return 0;

    const byEvent = new Map();
    for (const m of kalshiRes.markets) {
      const evTicker = String(m?.event_ticker || m?.ticker || '').trim();
      if (!evTicker) continue;
      if (!byEvent.has(evTicker)) byEvent.set(evTicker, []);
      byEvent.get(evTicker).push(m);
    }

    const kalshiMeta = BOOK_REGISTRY.kalshi;
    const nowMs = Date.now();
    let addedOrMerged = 0;

    for (const [evTicker, mkts] of byEvent.entries()) {
      const series = String(mkts[0]?.series_ticker || evTicker.split('-')[0] || '').toUpperCase();
      const lgKey = mapExternalLeagueName(series, evTicker);
      if (!lgKey) continue;
      const lgMeta = LEAGUES.find((l) => l.key === lgKey);
      if (!lgMeta) continue;

      const sides = [];
      let tieProb = null;
      for (const m of mkts) {
        const prob = extractKalshiYesProb(m);
        if (prob === null) continue;
        const lbl = cleanKalshiSideLabel(m);
        if (!lbl) continue;
        if (/^tie$|^draw$|neither team|tie is the result/i.test(lbl) || /tie is the result|neither team/i.test(String(m.title || ''))) {
          tieProb = prob;
        } else if (!sides.some((s) => s.label.toLowerCase() === lbl.toLowerCase())) {
          sides.push({ label: lbl, prob, ticker: m.ticker || evTicker });
        }
      }

      if (sides.length < 2) continue;
      // Sort deterministically; if >2 (e.g. tournament outrights like PGA), take top 2 favorites for head-to-head card
      if (sides.length > 2) {
        sides.sort((a, b) => b.prob - a.prob);
      }
      const awaySide = sides[0];
      const homeSide = sides[1];

      const awayMl = probToAmericanOdds(awaySide.prob);
      const homeMl = probToAmericanOdds(homeSide.prob);
      const drawMl = tieProb !== null ? probToAmericanOdds(tieProb) : null;
      const deepLink = `https://kalshi.com/markets/${series.toLowerCase()}/${evTicker.toLowerCase()}`;

      const kalshiOffer = {
        key: 'kalshi',
        name: kalshiMeta.name,
        type: kalshiMeta.type,
        bookMeta: kalshiMeta,
        bookLink: deepLink,
        homeMl,
        awayMl,
        drawMl,
        homeMlLink: deepLink,
        awayMlLink: deepLink,
        spread: '',
        spreadLink: deepLink,
        total: '',
        totalLink: deepLink,
        isThreeWay: THREE_WAY_LEAGUES.has(lgKey)
      };

      // Check if an existing game on this league already matches these two teams
      const existing = assembled.find(
        (g) =>
          g.league === lgKey &&
          ((teamsMatch(g.home.name, homeSide.label) && teamsMatch(g.away.name, awaySide.label)) ||
            (teamsMatch(g.home.name, awaySide.label) && teamsMatch(g.away.name, homeSide.label)))
      );

      if (existing) {
        if (!existing.offers.some((o) => canonicalBookKey(o.key) === 'kalshi')) {
          const flipped = teamsMatch(existing.home.name, awaySide.label) && teamsMatch(existing.away.name, homeSide.label);
          existing.offers.push(
            flipped
              ? { ...kalshiOffer, homeMl: awayMl, awayMl: homeMl }
              : kalshiOffer
          );
          computeGameScore(existing);
          addedOrMerged += 1;
        }
        continue;
      }

      const closeIso = mkts[0]?.expected_expiration_time || mkts[0]?.close_time || '';
      const matchDate = etDateFromIsoUtc(closeIso) || selectedDate;
      const startMs = new Date(closeIso || 0).getTime();
      const isLive = Number.isFinite(startMs) && startMs <= nowMs + 30 * 60 * 1000 && nowMs - startMs < 4 * 3600 * 1000;

      const home = {
        id: `kal-h-${evTicker}`,
        name: cleanTeamTitle(homeSide.label),
        short: cleanTeamTitle(homeSide.label),
        abbr: initialsForName(homeSide.label),
        logo: '',
        record: 'Kalshi',
        split: '',
        overallPct: null,
        splitPct: null,
        l5Pct: null,
        injuryOut: 0,
        injuryDoubtful: 0,
        score: ''
      };
      const away = {
        id: `kal-a-${evTicker}`,
        name: cleanTeamTitle(awaySide.label),
        short: cleanTeamTitle(awaySide.label),
        abbr: initialsForName(awaySide.label),
        logo: '',
        record: 'Kalshi',
        split: '',
        overallPct: null,
        splitPct: null,
        l5Pct: null,
        injuryOut: 0,
        injuryDoubtful: 0,
        score: ''
      };

      const gameObj = {
        id: `kalshi-${lgKey.toLowerCase()}-${evTicker}`,
        espnEventId: evTicker,
        league: lgKey,
        leagueMeta: lgMeta,
        sport: lgMeta.sport,
        espnLeague: null,
        oddsKey: lgMeta.oddsKey || null,
        isMma: false,
        isCombat: Boolean(lgMeta.isCombat),
        isEsports: Boolean(lgMeta.isEsports || ESPORTS_LEAGUES.has(lgKey)),
        isSpecialty: Boolean(lgMeta.isSpecialty || SPECIALTY_LEAGUES.has(lgKey)),
        isPeriod: Boolean(lgMeta.isPeriod || PERIOD_LEAGUES.has(lgKey)),
        date: matchDate,
        exactDateMatch: true,
        tipoffUtc: closeIso,
        venue: `Kalshi · ${series}`,
        broadcast: '',
        statusState: isLive ? 'in' : 'pre',
        statusDetail: isLive ? 'Live' : (formatTipoff(closeIso) || 'Open Market'),
        home,
        away,
        homeB2b: false,
        awayB2b: false,
        offers: [kalshiOffer],
        bestHome: null,
        bestAway: null,
        noVig: { valid: false },
        consensusSpread: '',
        consensusTotal: '',
        homeSignals: scoreTeamSignals(home.name, matchDate, series),
        awaySignals: scoreTeamSignals(away.name, matchDate, series),
        homeLineMove: 0,
        awayLineMove: 0,
        lockedRecord: null,
        gamecastUrl: deepLink,
        boxscoreUrl: lgMeta.stand || deepLink
      };
      computeGameScore(gameObj);
      assembled.push(gameObj);
      addedOrMerged += 1;
    }

    return addedOrMerged;
  }

  function parsePrizePicksProjections(ppRes, assembled, selectedDate) {
    if (!ppRes || !Array.isArray(ppRes.data) || !ppRes.data.length) return [];

    const included = Array.isArray(ppRes.included) ? ppRes.included : [];
    const playersById = new Map();
    const leaguesById = new Map();
    const gamesById = new Map();

    for (const item of included) {
      if (!item || !item.id) continue;
      if (item.type === 'new_player') playersById.set(String(item.id), item.attributes || {});
      else if (item.type === 'league') leaguesById.set(String(item.id), item.attributes || {});
      else if (item.type === 'game') gamesById.set(String(item.id), item.attributes || {});
    }

    const normalized = [];
    const seenPpKeys = new Set();
    const dfsBoardsByKey = new Map();

    for (const proj of ppRes.data) {
      const attrs = proj?.attributes || {};
      const rels = proj?.relationships || {};
      const pId = String(rels?.new_player?.data?.id || '');
      const lId = String(rels?.league?.data?.id || '');
      const gId = String(rels?.game?.data?.id || '');

      const player = playersById.get(pId) || {};
      const leagueObj = leaguesById.get(lId) || {};
      const gameObj = gamesById.get(gId) || {};

      const rawLgName = leagueObj.name || attrs.league || '';
      const lgKey = mapExternalLeagueName(rawLgName);
      if (!lgKey) continue;

      const playerName = String(player.display_name || player.name || attrs.description || 'Player').trim();
      const team = String(player.team || player.team_name || '').trim();
      const position = String(player.position || '').trim();
      const statType = String(attrs.stat_display_name || attrs.stat_type || 'Stat').trim();
      const lineScore = attrs.line_score;
      if (lineScore === null || lineScore === undefined) continue;

      const rawOddsType = String(attrs.odds_type || 'standard').toLowerCase();
      const oddsType = rawOddsType === 'demon' ? 'demon' : rawOddsType === 'goblin' ? 'goblin' : 'standard';
      const isPromo = Boolean(attrs.is_promo || attrs.flash_sale_line_score !== null && attrs.flash_sale_line_score !== undefined);
      const oppDesc = String(attrs.description || gameObj.metadata?.game_info?.teams?.away?.abbreviation || '').trim();
      const matchup = team && oppDesc && oppDesc !== team ? `${team} vs ${oppDesc}` : (team || oppDesc || rawLgName);

      const entry = {
        id: `pp-${proj.id}`,
        league: lgKey,
        rawLeague: rawLgName,
        playerName,
        team,
        position,
        statType,
        lineScore,
        oddsType,
        isPromo,
        startTime: attrs.start_time || '',
        matchup,
        deepLink: BOOK_REGISTRY.prizepicks.web
      };
      const dedupKey = `${lgKey}|${playerName.toLowerCase()}|${statType.toLowerCase()}|${lineScore}|${oddsType}`;
      if (seenPpKeys.has(dedupKey)) continue;
      seenPpKeys.add(dedupKey);
      normalized.push(entry);

      // Group Esports, Specialty & Period projections into DFS board cards if no game exists yet
      if (ESPORTS_LEAGUES.has(lgKey) || SPECIALTY_LEAGUES.has(lgKey) || PERIOD_LEAGUES.has(lgKey)) {
        const bKey = `${lgKey}:${matchup.toUpperCase()}`;
        if (!dfsBoardsByKey.has(bKey)) {
          dfsBoardsByKey.set(bKey, { lgKey, matchup, startTime: attrs.start_time || '', props: [] });
        }
        dfsBoardsByKey.get(bKey).props.push(entry);
      }
    }

    const ppMeta = BOOK_REGISTRY.prizepicks;
    for (const [bKey, grp] of dfsBoardsByKey.entries()) {
      const lgMeta = LEAGUES.find((l) => l.key === grp.lgKey);
      if (!lgMeta) continue;
      const parts = grp.matchup.split(/\s+(?:vs\.?|@)\s+/i).filter(Boolean);
      const awayName = parts[0] || grp.props[0]?.team || grp.props[0]?.playerName || grp.lgKey;
      const homeName = parts[1] || grp.props[1]?.team || `${grp.lgKey} Board`;

      const exists = assembled.some(
        (g) =>
          g.league === grp.lgKey &&
          ((teamsMatch(g.home.name, homeName) && teamsMatch(g.away.name, awayName)) ||
            (teamsMatch(g.home.name, awayName) && teamsMatch(g.away.name, homeName)))
      );
      if (exists) continue;

      const matchDate = etDateFromIsoUtc(grp.startTime) || selectedDate;
      const home = {
        id: `pp-h-${bKey}`,
        name: cleanTeamTitle(homeName),
        short: cleanTeamTitle(homeName),
        abbr: initialsForName(homeName),
        logo: '',
        record: `${grp.props.length} Props`,
        split: '',
        overallPct: null,
        splitPct: null,
        l5Pct: null,
        injuryOut: 0,
        injuryDoubtful: 0,
        score: ''
      };
      const away = {
        id: `pp-a-${bKey}`,
        name: cleanTeamTitle(awayName),
        short: cleanTeamTitle(awayName),
        abbr: initialsForName(awayName),
        logo: '',
        record: 'PrizePicks',
        split: '',
        overallPct: null,
        splitPct: null,
        l5Pct: null,
        injuryOut: 0,
        injuryDoubtful: 0,
        score: ''
      };

      const ppOffer = {
        key: 'prizepicks',
        name: ppMeta.name,
        type: ppMeta.type,
        bookMeta: ppMeta,
        bookLink: ppMeta.web,
        homeMl: -119,
        awayMl: -119,
        drawMl: null,
        homeMlLink: ppMeta.web,
        awayMlLink: ppMeta.web,
        spread: `${grp.props.length} DFS Props`,
        spreadLink: ppMeta.web,
        total: '',
        totalLink: ppMeta.web
      };

      const gameObj = {
        id: `prizepicks-${grp.lgKey.toLowerCase()}-${bKey.replace(/[^a-z0-9]/gi, '').slice(0, 20)}`,
        espnEventId: bKey,
        league: grp.lgKey,
        leagueMeta: lgMeta,
        sport: lgMeta.sport,
        espnLeague: null,
        oddsKey: null,
        isMma: false,
        isCombat: false,
        isEsports: Boolean(lgMeta.isEsports || ESPORTS_LEAGUES.has(grp.lgKey)),
        isSpecialty: Boolean(lgMeta.isSpecialty || SPECIALTY_LEAGUES.has(grp.lgKey)),
        isPeriod: Boolean(lgMeta.isPeriod || PERIOD_LEAGUES.has(grp.lgKey)),
        date: matchDate,
        exactDateMatch: true,
        tipoffUtc: grp.startTime,
        venue: `PrizePicks · ${grp.props.length} Active Props`,
        broadcast: '',
        statusState: 'pre',
        statusDetail: formatTipoff(grp.startTime) || 'DFS Board',
        home,
        away,
        homeB2b: false,
        awayB2b: false,
        offers: [ppOffer],
        bestHome: null,
        bestAway: null,
        noVig: { valid: false },
        consensusSpread: `${grp.props.length} DFS Props`,
        consensusTotal: '',
        homeSignals: scoreTeamSignals(home.name, matchDate, grp.lgKey),
        awaySignals: scoreTeamSignals(away.name, matchDate, grp.lgKey),
        homeLineMove: 0,
        awayLineMove: 0,
        lockedRecord: null,
        gamecastUrl: ppMeta.web,
        boxscoreUrl: lgMeta.stand || ppMeta.web
      };
      computeGameScore(gameObj);
      assembled.push(gameObj);
    }

    return normalized;
  }

  function renderFeedNoticesHtml() {
    if (!Array.isArray(state.feedNotices) || !state.feedNotices.length) return '';
    return `<div class="feed-notice-bar">${state.feedNotices.map((n) => `<span>⚠ ${esc(n)}</span>`).join(' · ')}</div>`;
  }

  function renderPrizePicksTagHtml(p) {
    if (p.oddsType === 'demon') return '<span class="pp-tag pp-tag-demon">DEMON</span>';
    if (p.oddsType === 'goblin') return '<span class="pp-tag pp-tag-goblin">GOBLIN</span>';
    if (p.isPromo) return '<span class="pp-tag pp-tag-goblin">PROMO</span>';
    return '<span class="pp-tag pp-tag-std">STD</span>';
  }

  function hydrateSummaryContextIntoGame(g, summary) {
    if (!g || !summary || g.isCombat || g.isEsports) return;
    let changed = false;

    const matchSide = (tObj) => {
      const tid = String(tObj?.id || '');
      const tabbr = String(tObj?.abbreviation || '').toUpperCase();
      if ((g.home.id && tid === g.home.id) || (g.home.abbr && tabbr === g.home.abbr)) return 'home';
      if ((g.away.id && tid === g.away.id) || (g.away.abbr && tabbr === g.away.abbr)) return 'away';
      return null;
    };

    if (Array.isArray(summary.lastFiveGames)) {
      summary.lastFiveGames.forEach((blk) => {
        const side = matchSide(blk.team);
        if (!side) return;
        const evs = (blk.events || []).slice(0, 5);
        let pts = 0, dec = 0;
        evs.forEach((ev) => {
          const r = String(ev.gameResult || '').toUpperCase();
          if (r === 'W') { pts += 1; dec += 1; }
          else if (r === 'L') { dec += 1; }
          else if (r === 'T' || r === 'D') { pts += 0.5; dec += 1; }
        });
        if (dec > 0) {
          const pct = Math.round((pts / dec) * 10000) / 10000;
          if (g[side].l5Pct !== pct) { g[side].l5Pct = pct; changed = true; }
        }
      });
    }

    if (Array.isArray(summary.injuries)) {
      const counts = { home: { out: 0, doubtful: 0 }, away: { out: 0, doubtful: 0 } };
      summary.injuries.forEach((grp) => {
        const side = matchSide(grp.team);
        if (!side) return;
        (grp.injuries || []).forEach((inj) => {
          const st = String(inj.status || inj.type?.description || '').toLowerCase();
          if (/\b(out|ir|injured reserve|suspend|pup|nfi)\b/.test(st)) counts[side].out += 1;
          else if (st.includes('doubt')) counts[side].doubtful += 1;
        });
      });

      if (g.home.injuryOut !== counts.home.out || g.home.injuryDoubtful !== counts.home.doubtful) {
        g.home.injuryOut = counts.home.out; g.home.injuryDoubtful = counts.home.doubtful; changed = true;
      }
      if (g.away.injuryOut !== counts.away.out || g.away.injuryDoubtful !== counts.away.doubtful) {
        g.away.injuryOut = counts.away.out; g.away.injuryDoubtful = counts.away.doubtful; changed = true;
      }
    }

    if (changed) {
      computeGameScore(g);
      renderCurrentPrimaryView();
    }
  }

  async function fetchGameSummary(g) {
    if (!g || g.league === 'BOXING' || g.isEsports || !g.espnLeague) return null;
    if (state.summaryCache[g.id]) return state.summaryCache[g.id];
    const url = `https://site.api.espn.com/apis/site/v2/sports/${g.sport}/${g.espnLeague}/summary?event=${g.espnEventId}`;
    try {
      if (state._summaryAbort) {
        try { state._summaryAbort.abort(); } catch {}
      }
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      state._summaryAbort = ctrl;
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (!res.ok) return null;
      const data = await res.json();
      if (ctrl && ctrl.signal.aborted) return null;
      state.summaryCache[g.id] = data;
      hydrateSummaryContextIntoGame(g, data);
      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') return null;
      return null;
    }
  }

  function parseRecordPct(recStr) {
    const m = String(recStr || '').match(/^(\d+)-(\d+)(?:-(\d+))?/);
    if (!m) return null;
    const w = Number(m[1]), l = Number(m[2]), t = Number(m[3] || 0);
    const total = w + l + t;
    return total > 0 ? (w + 0.5 * t) / total : null;
  }

  function parseFormString(formStr) {
    const tokens = String(formStr || '').toUpperCase().split('').filter((ch) => ['W', 'L', 'T', 'D'].includes(ch));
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
      const overall = (compTeam.records?.[0]?.summary) || '0-0';
      return {
        id: String(ath.id || compTeam.id || ''),
        name, short, abbr, logo, record: overall, split: '',
        overallPct: parseRecordPct(overall), splitPct: null,
        l5Pct: parseFormString(compTeam.form),
        injuryOut: 0, injuryDoubtful: 0,
        score: compTeam.score ?? ''
      };
    }

    const team = compTeam.team || {};
    const name = cleanTeamTitle(team.displayName || team.name || '');
    const short = cleanTeamTitle(team.shortDisplayName || team.name || name);
    const abbr = String(team.abbreviation || '').toUpperCase();
    const logo = team.logo || (team.logos?.[0]?.href) || '';
    const ha = String(compTeam.homeAway || '').toLowerCase();

    let overall = '', split = '', l5Pct = parseFormString(compTeam.form);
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
      name, short, abbr, logo,
      record: overall || '0-0',
      split,
      overallPct: parseRecordPct(overall),
      splitPct: parseRecordPct(split.replace(/^(Home|Away)\s+/, '')),
      l5Pct,
      injuryOut: 0, injuryDoubtful: 0,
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

  function pickMainSpreadOutcome(outcomes, home, away) {
    if (!Array.isArray(outcomes) || !outcomes.length) return null;
    const hMatched = outcomes.filter((o) => teamsMatch(o.name, home.name));
    const pool = hMatched.length ? hMatched : outcomes;
    let best = pool[0];
    let bestDist = Math.abs((Number(best.price) || -110) - (-110));
    for (const o of pool) {
      const dist = Math.abs((Number(o.price) || -110) - (-110));
      if (dist < bestDist) {
        bestDist = dist;
        best = o;
      }
    }
    return best;
  }

  function buildBookOffers(oddsEv, home, away, league = '') {
    const offers = [];
    const seenCanon = new Set();

    if (oddsEv && Array.isArray(oddsEv.bookmakers)) {
      for (const bm of oddsEv.bookmakers) {
        if (!isSupportedPlatform(bm.key, bm.title)) continue;
        const meta = resolveBookMeta(bm.key, bm.title);
        if (seenCanon.has(meta.key)) continue;

        const bookEventLink = resolveDeepLink(bm.link, meta.web);
        const h2hMkt = (bm.markets || []).find((m) => m.key === 'h2h');
        const spMkt = (bm.markets || []).find((m) => m.key === 'spreads');
        const totMkt = (bm.markets || []).find((m) => m.key === 'totals');

        const h2hLink = resolveDeepLink(h2hMkt?.link, bookEventLink);
        const spLink = resolveDeepLink(spMkt?.link, bookEventLink);
        const totLink = resolveDeepLink(totMkt?.link, bookEventLink);

        let homeMl = null, awayMl = null, drawMl = null;
        let homeMlLink = h2hLink, awayMlLink = h2hLink;

        if (h2hMkt && Array.isArray(h2hMkt.outcomes)) {
          for (const out of h2hMkt.outcomes) {
            if (teamsMatch(out.name, home.name)) {
              homeMl = out.price;
              homeMlLink = resolveDeepLink(out.link, h2hLink);
            } else if (teamsMatch(out.name, away.name)) {
              awayMl = out.price;
              awayMlLink = resolveDeepLink(out.link, h2hLink);
            } else if (/draw|tie/i.test(String(out.name || ''))) {
              drawMl = out.price;
            }
          }
        }

        let spreadText = '', spreadLink = spLink;
        const mainSp = pickMainSpreadOutcome(spMkt?.outcomes, home, away);
        if (mainSp && mainSp.point !== undefined) {
          const pt = Number(mainSp.point);
          const lbl = teamsMatch(mainSp.name, away.name) ? away.abbr : home.abbr;
          spreadText = `${lbl} ${pt > 0 ? '+' + pt : pt} (${fmtMl(mainSp.price)})`;
          spreadLink = resolveDeepLink(mainSp.link, spLink);
        }

        let totalText = '', totalLink = totLink;
        if (totMkt && Array.isArray(totMkt.outcomes)) {
          const ov = totMkt.outcomes.find((o) => String(o.name).toLowerCase() === 'over') || totMkt.outcomes[0];
          if (ov && ov.point !== undefined) {
            totalText = `O/U ${ov.point}`;
            totalLink = resolveDeepLink(ov.link, totLink);
          }
        }

        if (homeMl !== null || awayMl !== null || spreadText || totalText) {
          seenCanon.add(meta.key);
          offers.push({
            key: meta.key,
            name: meta.name,
            type: meta.type,
            bookMeta: meta,
            bookLink: bookEventLink,
            homeMl, awayMl, drawMl,
            homeMlLink, awayMlLink,
            spread: spreadText, spreadLink,
            total: totalText, totalLink
          });
        }
      }
    }

    if (THREE_WAY_LEAGUES.has(String(league || '').toUpperCase())) {
      for (const o of offers) o.isThreeWay = true;
    }

    return offers;
  }

  function getFilteredOffers(g) {
    if (!state.myBooks.length) return g.offers || [];
    const allowed = new Set(state.myBooks);
    return (g.offers || []).filter((o) => allowed.has(canonicalBookKey(o.key)));
  }

  function findBestOffer(offers, side) {
    let best = null;
    for (const off of offers || []) {
      const ml = side === 'home' ? off.homeMl : off.awayMl;
      const link = side === 'home' ? off.homeMlLink : off.awayMlLink;
      if (ml === null || ml === undefined || !Number.isFinite(Number(ml))) continue;
      if (!best || Number(ml) > Number(best.ml)) {
        best = {
          book: off.name,
          bookKey: off.key,
          type: off.type,
          ml: Number(ml),
          link: link || off.bookLink || off.bookMeta?.web || ''
        };
      }
    }
    return best;
  }

  function findBestExchangeOffer(offers, side) {
    return findBestOffer((offers || []).filter((o) => o.type === 'Exchange'), side);
  }

  function findBestDfsOffer(offers, side) {
    return findBestOffer((offers || []).filter((o) => o.type === 'DFS'), side);
  }

  // --- DUAL-MODE PER-SPORT SCORING ---

  function computeGameScore(game) {
    if (!Scoring) return;
    const useGem = Boolean(state.altSignalsEnabled);
    const activeWeights = useGem
      ? (state.altLeagueWeights[game.league] || state.altWeights)
      : (state.coreLeagueWeights[game.league] || state.coreWeights);
    const leagueMap = useGem ? state.altLeagueWeights : state.coreLeagueWeights;
    const globalMap = useGem ? state.altWeights : state.coreWeights;
    const tunables = state.runtimeTunables;

    const homeNonD1 = COLLEGE_LEAGUES.has(game.league) && game.home.overallPct === null && game.away.overallPct !== null && (!game.home.split || !game.home.logo);
    const awayNonD1 = COLLEGE_LEAGUES.has(game.league) && game.away.overallPct === null && game.home.overallPct !== null && (!game.away.split || !game.away.logo);

    const rosFn = Scoring.computeSportRosBreakdown || ((p, t) => ({ score: Scoring.computeRosScore(p, t), profile_key: 'DEFAULT', factors: [], adjustments: {} }));

    const homeRosBd = rosFn(
      {
        league: game.league,
        overallPct: game.home.overallPct,
        splitPct: game.home.splitPct,
        l5Pct: game.home.l5Pct,
        isHome: true,
        isCombat: game.isCombat || game.isEsports,
        isB2b: game.homeB2b,
        isNonD1: homeNonD1,
        injuryOutCount: game.home.injuryOut || 0,
        injuryDoubtfulCount: game.home.injuryDoubtful || 0
      },
      tunables
    );

    const awayRosBd = rosFn(
      {
        league: game.league,
        overallPct: game.away.overallPct,
        splitPct: game.away.splitPct,
        l5Pct: game.away.l5Pct,
        isHome: false,
        isCombat: game.isCombat || game.isEsports,
        isB2b: game.awayB2b,
        isNonD1: awayNonD1,
        injuryOutCount: game.away.injuryOut || 0,
        injuryDoubtfulCount: game.away.injuryDoubtful || 0
      },
      tunables
    );

    const activeOffers = getFilteredOffers(game);
    const bestHome = findBestOffer(activeOffers, 'home');
    const bestAway = findBestOffer(activeOffers, 'away');
    const isThreeWay = THREE_WAY_LEAGUES.has(game.league);
    const drawSample = (activeOffers || []).find((o) => o.drawMl)?.drawMl ?? null;
    const noVig = Scoring.computeNoVigProbabilities(bestHome?.ml, bestAway?.ml, {
      drawML: drawSample,
      isThreeWay
    });

    const h2hProb = noVig.valid ? noVig.homeTwoWayProb : null;
    let homeH2H = 50, awayH2H = 50;
    if (h2hProb !== null) {
      homeH2H = Math.max(36, Math.min(68, 36 + h2hProb * 32));
      awayH2H = Math.max(36, Math.min(68, 36 + (1 - h2hProb) * 32));
    } else {
      const hBase = game.home.overallPct ?? (homeNonD1 ? 0.18 : 0.5);
      const aBase = game.away.overallPct ?? (awayNonD1 ? 0.18 : 0.5);
      const diff = (hBase - aBase) * 14 + ((game.isCombat || game.isEsports) ? 0 : 1.2);
      homeH2H = Math.max(38, Math.min(66, 52 + diff));
      awayH2H = Math.max(38, Math.min(66, 52 - diff));
    }

    let liveShift = 0;
    if (game.statusState === 'in') {
      const diff = Number(game.home.score || 0) - Number(game.away.score || 0);
      const scale = ['NHL', 'MLB', 'EPL', 'MLS'].includes(game.league) ? 4.5 : 1.1;
      liveShift = Math.max(-18, Math.min(18, diff * scale));
    }

    const scored = Scoring.scoreMatchup(
      { gem: game.homeSignals.score, h2h: homeH2H, ros: homeRosBd.score, lineMove: game.homeLineMove || 0 },
      { gem: game.awaySignals.score, h2h: awayH2H, ros: awayRosBd.score, lineMove: game.awayLineMove || 0 },
      {
        league: game.league,
        weights: activeWeights,
        leagueWeights: leagueMap,
        globalWeights: globalMap,
        useGematria: useGem,
        liveShift: game.statusState === 'in' ? liveShift : 0,
        fairHomeProb: h2hProb
      }
    );

    const pickSide = scored.pick;
    const bestPickOffer = pickSide === 'home' ? bestHome : bestAway;

    let fairPickProb01;
    if (noVig.valid && isThreeWay && noVig.drawProb > 0) {
      fairPickProb01 = pickSide === 'home' ? noVig.homeProb : noVig.awayProb;
    } else if (noVig.valid) {
      fairPickProb01 = pickSide === 'home' ? noVig.homeTwoWayProb : noVig.awayTwoWayProb;
    } else {
      fairPickProb01 = scored.pregameConfidence / 100;
    }

    const drawDeduction = isThreeWay && noVig.drawProb > 0 ? (1 - noVig.drawProb) : 1;
    const modelWinProb01 = Math.max(0.05, Math.min(0.95, (scored.pregameConfidence / 100) * drawDeduction));

    const evPct = bestPickOffer
      ? Scoring.computeExchangeEvPct(modelWinProb01, bestPickOffer.ml, bestPickOffer.bookKey)
      : 0;
    const kelly = bestPickOffer
      ? Scoring.computeQuarterKelly(modelWinProb01, bestPickOffer.ml)
      : { units: 0, dollars: 0 };

    const playable = Boolean(bestPickOffer && Scoring.isPlayableOdds(bestPickOffer.ml));
    const apexThreshold = tunables.apex_threshold || 80;
    const isApexValue = Boolean(playable && scored.pregameConfidence >= apexThreshold && evPct > 0);

    game.homeRosBreakdown = homeRosBd;
    game.awayRosBreakdown = awayRosBd;
    game.bestHome = bestHome;
    game.bestAway = bestAway;
    game.noVig = noVig;
    game.scored = scored;
    game.bestPickOffer = bestPickOffer;
    game.evPct = evPct;
    game.kellyUnits = kelly.units;
    game.kellyDollars = kelly.dollars || 0;
    game.fairPickProb = fairPickProb01;
    game.modelWinProb01 = modelWinProb01;
    game.isPlayable = playable;
    game.isApexValue = isApexValue;
  }

  // --- SLATE SYNC (GATED TO ACTIVE us_ex & us_dfs MARKETS INCLUDING ESPORTS) ---

  window.manualRefreshSlate = function () {
    showToast('Syncing live us_ex & us_dfs lines...');
    return window.loadSlate(false, true);
  };

  window.loadSlate = async function (silent = false, explicitForceBypass = false) {
    // Phase 1 Safety Net: Cancel superseded slate syncs so rapid date/refresh taps never race or drop
    if (state.loading && !explicitForceBypass && silent) return;
    if (state._slateAbort) {
      try { state._slateAbort.abort(); } catch {}
    }
    const slateCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    state._slateAbort = slateCtrl;
    const mySlateSeq = (state._slateSeq = (state._slateSeq || 0) + 1);
    state.loading = true;
    const badgeEl = document.getElementById('live-count-badge');
    const feedEl = document.getElementById('games-feed');
    if (badgeEl) badgeEl.textContent = 'Syncing...';
    if (!silent && feedEl && !state.games.length) {
      feedEl.innerHTML = Array.from({ length: 4 }, () =>
        '<div class="skeleton-card" style="height:152px;margin-bottom:12px;border-radius:16px;"></div>'
      ).join('');
    }

    // v29 Turbo Perf: Run council metadata sync in parallel with live scoreboards
    const councilSyncPromise = syncCouncilMetadata().catch(() => {});

    const activeLeagues = LEAGUES.filter((l) => l.key !== 'ALL');
    const espnLeagues = activeLeagues.filter((l) => Boolean(l.espn));
    const yesterdayIso = shiftIsoDate(state.selectedDate, -1);
    const isTodayOrFuture = state.selectedDate >= getTodayEtStr(0);

    const [todayBoards, yesterdayBoards, esportsCatalog] = await Promise.all([
      Promise.all(espnLeagues.map((lg) => fetchEspnScoreboard(lg, state.selectedDate))),
      Promise.all(
        espnLeagues.map((lg) =>
          ['NBA', 'NHL', 'NCAAB', 'NCAAW', 'MLB', 'WNBA'].includes(lg.key)
            ? fetchEspnScoreboard(lg, yesterdayIso)
            : Promise.resolve(null)
        )
      ),
      isTodayOrFuture ? discoverActiveEsportsKeys() : Promise.resolve([])
    ]);

    const yestIds = new Set();
    yesterdayBoards.forEach((sb) => {
      sb?.events?.forEach((ev) => {
        ev.competitions?.forEach((c) => {
          c.competitors?.forEach((t) => {
            const tid = String(t.team?.id || t.id || '');
            if (tid) yestIds.add(tid);
          });
        });
      });
    });
    state.yesterdayTeamIds = yestIds;
    await Promise.race([councilSyncPromise, new Promise((r) => setTimeout(r, 900))]);
    if (mySlateSeq !== state._slateSeq) return;

    const neededOddsKeys = new Set();
    if (isTodayOrFuture) {
      espnLeagues.forEach((lg, idx) => {
        if ((todayBoards[idx]?.events || []).length > 0 && lg.oddsKey) {
          neededOddsKeys.add(lg.oddsKey);
        }
      });
      const boxingMeta = LEAGUES.find((l) => l.key === 'BOXING');
      if (boxingMeta?.oddsKey) neededOddsKeys.add(boxingMeta.oddsKey);
      for (const esp of esportsCatalog || []) {
        if (esp.oddsKey) neededOddsKeys.add(esp.oddsKey);
      }
    }

    const forceBypass = Boolean(explicitForceBypass && global.ALIGNIQ_IS_OWNER);
    const keysToFetch = Array.from(neededOddsKeys);
    const gw = global.AlignIQGateway;
    const [oddsResults, ppProjRes, kalshiMktsRes] = await Promise.all([
      Promise.all(keysToFetch.map((ok) => fetchOddsByKey(ok, forceBypass))),
      isTodayOrFuture && gw?.getPrizePicksProjections
        ? gw.getPrizePicksProjections({ per_page: 250 }, { forceRefresh: forceBypass }).catch(() => ({ ok: false, fallback: true, message: 'PrizePicks proxy unavailable.' }))
        : Promise.resolve(null),
      isTodayOrFuture && gw?.getKalshiMarkets
        ? gw.getKalshiMarkets({ status: 'open', board: 'sports' }, { forceRefresh: forceBypass }).catch(() => ({ ok: false, fallback: true, message: 'Kalshi proxy unavailable.' }))
        : Promise.resolve(null)
    ]);
    keysToFetch.forEach((ok, idx) => {
      state.oddsByKey[ok] = oddsResults[idx] || [];
    });

    const assembled = [];

    // 1. ESPN-backed sports gated to active us_ex/us_dfs markets on live/upcoming slates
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
          const offers = buildBookOffers(oddsEv, home, away, lg.key);

          const uniqueId = isMma ? `${lg.key.toLowerCase()}-${evId}-${comp.id}` : evId;
          const lockedRecord = state.archivedByEventId.get(uniqueId) || state.archivedByEventId.get(evId) || null;

          if (isTodayOrFuture && statusState !== 'post' && offers.length === 0) {
            return;
          }

          const homeSignals = scoreTeamSignals(home.name, state.selectedDate, venue);
          const awaySignals = scoreTeamSignals(away.name, state.selectedDate, venue);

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
            isEsports: false,
            date: state.selectedDate,
            exactDateMatch: true,
            tipoffUtc: comp.date || '',
            venue,
            broadcast: ((comp.broadcasts?.[0]?.names) || []).join(', '),
            statusState,
            statusDetail,
            home,
            away,
            homeB2b: !isCombat && Boolean(home.id && yestIds.has(home.id)),
            awayB2b: !isCombat && Boolean(away.id && yestIds.has(away.id)),
            offers,
            bestHome: null,
            bestAway: null,
            noVig: { valid: false },
            consensusSpread: offers.find((o) => o.spread)?.spread || '',
            consensusTotal: offers.find((o) => o.total)?.total || '',
            homeSignals,
            awaySignals,
            homeLineMove: 0,
            awayLineMove: 0,
            lockedRecord,
            gamecastUrl: `https://www.espn.com/${lg.path.replace('{id}', evId)}`,
            boxscoreUrl: `https://www.espn.com/${lg.box.replace('{id}', evId)}`
          };

          if (state.summaryCache[uniqueId]) {
            hydrateSummaryContextIntoGame(gameObj, state.summaryCache[uniqueId]);
          } else {
            computeGameScore(gameObj);
          }

          assembled.push(gameObj);
        });
      });
    });

    // 2. Boxing (Odds API us_ex + us_dfs)
    const boxingMeta = LEAGUES.find((l) => l.key === 'BOXING');
    if (isTodayOrFuture && boxingMeta) {
      const boxEvents = state.oddsByKey[boxingMeta.oddsKey] || [];
      const nowMs = Date.now();
      boxEvents.slice(0, 25).forEach((ev) => {
        if (!ev?.home_team || !ev?.away_team) return;
        const boutDate = etDateFromIsoUtc(ev.commence_time) || state.selectedDate;
        const exactDateMatch = boutDate === state.selectedDate;
        const startMs = new Date(ev.commence_time || 0).getTime();
        const isLive = Number.isFinite(startMs) && startMs <= nowMs && nowMs - startMs < 4 * 3600 * 1000;

        const home = { id: `box-h-${ev.id}`, name: cleanTeamTitle(ev.home_team), short: cleanTeamTitle(ev.home_team), abbr: initialsForName(ev.home_team), logo: '', record: 'Pro', split: '', overallPct: null, splitPct: null, l5Pct: null, injuryOut: 0, injuryDoubtful: 0, score: '' };
        const away = { id: `box-a-${ev.id}`, name: cleanTeamTitle(ev.away_team), short: cleanTeamTitle(ev.away_team), abbr: initialsForName(ev.away_team), logo: '', record: 'Pro', split: '', overallPct: null, splitPct: null, l5Pct: null, injuryOut: 0, injuryDoubtful: 0, score: '' };
        const offers = buildBookOffers(ev, home, away, 'BOXING');
        if (offers.length === 0) return;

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
          isEsports: false,
          date: boutDate,
          exactDateMatch,
          tipoffUtc: ev.commence_time || '',
          venue: 'Boxing Card',
          broadcast: '',
          statusState: isLive ? 'in' : 'pre',
          statusDetail: isLive ? 'Live' : exactDateMatch ? (formatTipoff(ev.commence_time) || 'Scheduled') : formatDisplayDate(boutDate),
          home, away,
          homeB2b: false, awayB2b: false,
          offers,
          bestHome: null, bestAway: null,
          noVig: { valid: false },
          consensusSpread: offers.find((o) => o.spread)?.spread || '',
          consensusTotal: offers.find((o) => o.total)?.total || '',
          homeSignals: scoreTeamSignals(home.name, boutDate, ''),
          awaySignals: scoreTeamSignals(away.name, boutDate, ''),
          homeLineMove: 0, awayLineMove: 0,
          lockedRecord: null,
          gamecastUrl: 'https://www.espn.com/boxing/',
          boxscoreUrl: 'https://www.espn.com/boxing/'
        };
        computeGameScore(gameObj);
        assembled.push(gameObj);
      });
    }

    // 3. Dynamic Esports on us_ex & us_dfs (#1)
    if (isTodayOrFuture && Array.isArray(esportsCatalog) && esportsCatalog.length) {
      const nowMs = Date.now();
      for (const esp of esportsCatalog) {
        const espEvents = state.oddsByKey[esp.oddsKey] || [];
        const lgMeta = LEAGUES.find((l) => l.key === esp.leagueKey) || LEAGUES.find((l) => l.key === 'ESPORTS');

        espEvents.slice(0, 30).forEach((ev) => {
          if (!ev?.home_team || !ev?.away_team) return;
          const matchDate = etDateFromIsoUtc(ev.commence_time) || state.selectedDate;
          const exactDateMatch = matchDate === state.selectedDate;
          const startMs = new Date(ev.commence_time || 0).getTime();
          const isLive = Number.isFinite(startMs) && startMs <= nowMs && nowMs - startMs < 4 * 3600 * 1000;

          const home = { id: `esp-h-${ev.id}`, name: cleanTeamTitle(ev.home_team), short: cleanTeamTitle(ev.home_team), abbr: initialsForName(ev.home_team), logo: '', record: esp.title, split: '', overallPct: null, splitPct: null, l5Pct: null, injuryOut: 0, injuryDoubtful: 0, score: '' };
          const away = { id: `esp-a-${ev.id}`, name: cleanTeamTitle(ev.away_team), short: cleanTeamTitle(ev.away_team), abbr: initialsForName(ev.away_team), logo: '', record: esp.title, split: '', overallPct: null, splitPct: null, l5Pct: null, injuryOut: 0, injuryDoubtful: 0, score: '' };
          const offers = buildBookOffers(ev, home, away, esp.leagueKey);
          if (offers.length === 0) return;

          const gameObj = {
            id: `esports-${esp.leagueKey.toLowerCase()}-${ev.id}`,
            espnEventId: ev.id,
            league: esp.leagueKey,
            leagueMeta: lgMeta,
            sport: 'esports',
            espnLeague: null,
            oddsKey: esp.oddsKey,
            isMma: false,
            isCombat: false,
            isEsports: true,
            date: matchDate,
            exactDateMatch,
            tipoffUtc: ev.commence_time || '',
            venue: esp.title || 'Esports Series',
            broadcast: '',
            statusState: isLive ? 'in' : 'pre',
            statusDetail: isLive ? 'Live' : exactDateMatch ? (formatTipoff(ev.commence_time) || 'Scheduled') : formatDisplayDate(matchDate),
            home, away,
            homeB2b: false, awayB2b: false,
            offers,
            bestHome: null, bestAway: null,
            noVig: { valid: false },
            consensusSpread: offers.find((o) => o.spread)?.spread || '',
            consensusTotal: offers.find((o) => o.total)?.total || '',
            homeSignals: scoreTeamSignals(home.name, matchDate, esp.title || ''),
            awaySignals: scoreTeamSignals(away.name, matchDate, esp.title || ''),
            homeLineMove: 0, awayLineMove: 0,
            lockedRecord: null,
            gamecastUrl: lgMeta?.stand || 'https://www.espn.com/esports/',
            boxscoreUrl: lgMeta?.stand || 'https://www.espn.com/esports/'
          };
          computeGameScore(gameObj);
          assembled.push(gameObj);
        });
      }
    }

    // 4. Direct 0-credit Kalshi v2 & PrizePicks live boards (Esports, TT, BAD, Global Sports, Period Boards)
    const notices = [];
    if (isTodayOrFuture) {
      state.kalshiStatus = kalshiMktsRes;
      if (kalshiMktsRes?.ok && Array.isArray(kalshiMktsRes.markets) && kalshiMktsRes.markets.length) {
        ingestKalshiMarketsIntoSlate(kalshiMktsRes, assembled, state.selectedDate);
      } else if (kalshiMktsRes && (kalshiMktsRes.fallback || !kalshiMktsRes.ok)) {
        notices.push(kalshiMktsRes.message || 'Kalshi live board temporarily unavailable');
      }

      let resolvedPpRes = ppProjRes;
      // If Cloudflare edge IP was geo-filtered by PrizePicks, try direct residential-IP fetch from browser
      if (resolvedPpRes && (!resolvedPpRes.ok || resolvedPpRes.edge_blocked)) {
        try {
          const directCtrl = typeof AbortController === 'function' ? new AbortController() : null;
          const directTimer = directCtrl ? setTimeout(() => directCtrl.abort(), 4500) : null;
          const directRes = await fetch(
            'https://api.prizepicks.com/projections?per_page=250&single_stat=true&game_mode=pickem',
            { headers: { Accept: 'application/json' }, signal: directCtrl?.signal }
          );
          if (directTimer) clearTimeout(directTimer);
          if (directRes.ok) {
            const directJson = await directRes.json();
            if (directJson && Array.isArray(directJson.data) && directJson.data.length) {
              resolvedPpRes = {
                ok: true,
                fallback: false,
                edge_blocked: false,
                source: 'prizepicks_direct',
                data: directJson.data,
                included: Array.isArray(directJson.included) ? directJson.included : []
              };
            }
          }
        } catch {
          // CORS or geo-filter on client; fall back cleanly to us_dfs + Kalshi without blocking Slate
        }
      }

      state.prizePicksStatus = resolvedPpRes;
      if (resolvedPpRes?.ok && Array.isArray(resolvedPpRes.data) && resolvedPpRes.data.length) {
        state.prizePicksProps = parsePrizePicksProjections(resolvedPpRes, assembled, state.selectedDate);
      } else {
        state.prizePicksProps = [];
      }
    } else {
      state.prizePicksProps = [];
    }

    state.feedNotices = notices;
    if (!silent && notices.length) {
      showToast(notices[0]);
    }

    state.games = assembled;
    if (mySlateSeq !== state._slateSeq) return;
    state.loading = false;
    state.lastSlateSyncedAt = Date.now();
    if (typeof window.updateSlateFreshnessBadge === 'function') {
      window.updateSlateFreshnessBadge();
    }

    const hasSelectedLeague =
      assembled.some((g) => g.league === state.selectedLeague) ||
      state.prizePicksProps.some((p) => p.league === state.selectedLeague);
    if (state.selectedLeague !== 'ALL' && !hasSelectedLeague) {
      state.selectedLeague = 'ALL';
      syncWeightsPanelUI();
    }

    renderSportsBar();
    renderCurrentPrimaryView();

    const todaySlate = assembled.filter((g) => g.exactDateMatch);
    const liveCnt = todaySlate.filter((g) => g.statusState === 'in').length;
    if (badgeEl) {
      badgeEl.textContent = liveCnt > 0 ? `${liveCnt} Live · ${todaySlate.length} Active` : `${todaySlate.length} Markets`;
    }
    const subEl = document.getElementById('feed-sub');
    if (subEl) {
      subEl.textContent = `${formatDisplayDate(state.selectedDate)} · us_ex + us_dfs · ${state.altSignalsEnabled ? 'Alt 3-Pillar' : 'Core 2-Pillar'}`;
    }
  };

  // --- NAVIGATION, SORTING & SEARCH ---

  window.switchPrimaryView = function (viewName) {
    state.primaryView = viewName;
    document.querySelectorAll('.primary-view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
    document.querySelectorAll('.bnav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.id === `bnav-${viewName}`);
    });
    const controlsBar = document.getElementById('slate-controls-bar');
    if (controlsBar) controlsBar.style.display = viewName === 'slate' ? '' : 'none';

    renderSportsBar();
    renderCurrentPrimaryView();
  };

  function renderCurrentPrimaryView() {
    if (state.primaryView === 'ev') renderEvFeed();
    else if (state.primaryView === 'props') renderPropsFeed();
    else if (state.primaryView === 'tracker') renderTrackerView();
    else if (state.primaryView === 'audits') {
      if (global.AlignIQAudits?.renderAuditsView) {
        global.AlignIQAudits.renderAuditsView(document.getElementById('audits-view-body'), { date: state.selectedDate });
      }
    } else renderFeed();
  }

  const SPORT_CATEGORIES = [
    { key: 'ALL', label: 'All Sports', leagues: null },
    { key: 'US_PRO', label: 'US Pro', leagues: new Set(['NBA', 'NFL', 'NHL', 'MLB', 'WNBA', 'NBA1Q', 'NFL1H', 'NFL1Q']) },
    { key: 'COLLEGE', label: 'College', leagues: new Set(['NCAAF', 'NCAAB', 'NCAAW']) },
    { key: 'SOCCER', label: 'Soccer', leagues: new Set(['EPL', 'MLS', 'UCL', 'SERIE_A', 'LA_LIGA', 'BUNDESLIGA', 'LIGUE_1', 'LIGA_MX']) },
    { key: 'COMBAT', label: 'Combat', leagues: new Set(['UFC', 'PFL', 'BOXING', 'BKFC']) },
    { key: 'ESPORTS', label: 'Esports', leagues: new Set(['CS2', 'VALORANT', 'DOTA2', 'RL', 'COD', 'LOL', 'ESPORTS']) },
    { key: 'RACKET_GOLF', label: 'Racket & Golf', leagues: new Set(['TENNIS', 'PGA', 'EUROGOLF', 'CRICKET', 'TT', 'BAD']) },
    { key: 'WATCHLIST', label: '★ Saved', leagues: null }
  ];

  function getWatchlistSet() {
    try {
      const arr = JSON.parse(localStorage.getItem('aligniq_watchlist') || '[]');
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      return new Set();
    }
  }

  function saveWatchlistSet(set) {
    try {
      localStorage.setItem('aligniq_watchlist', JSON.stringify([...set].slice(0, 100)));
    } catch {}
  }

  window.toggleWatchlist = function (gameId) {
    const id = String(gameId || '');
    if (!id) return;
    const set = getWatchlistSet();
    if (set.has(id)) set.delete(id);
    else set.add(id);
    saveWatchlistSet(set);
    renderSportsBar();
    renderCurrentPrimaryView();
  };

  window.selectSportCategory = function (catKey) {
    state.selectedCategory = catKey || 'ALL';
    state.selectedLeague = 'ALL';
    renderSportsBar();
    renderCurrentPrimaryView();
  };

  window.resetAllSlateFilters = function () {
    state.selectedCategory = 'ALL';
    state.selectedLeague = 'ALL';
    state.filterMode = 'all';
    const inp = document.getElementById('search-input');
    if (inp) inp.value = '';
    const clr = document.getElementById('search-clear-btn');
    if (clr) clr.style.display = 'none';
    document.querySelectorAll('.mode-pill').forEach((p) => p.classList.toggle('active', p.id === 'mode-all'));
    renderSportsBar();
    renderCurrentPrimaryView();
  };

  function syncFilterSortButtonUI() {
    const btn = document.getElementById('filter-sort-btn');
    const dot = document.getElementById('filter-sort-dot');
    const lbl = document.getElementById('filter-sort-lbl');
    if (!btn) return;
    const isCustomFilter = !['all', 'ev', 'high', 'live'].includes(state.filterMode || 'all');
    const isCustomSort = (state.sortBy || 'playable') !== 'playable';
    const active = isCustomFilter || isCustomSort;
    btn.classList.toggle('has-active', active);
    if (dot) dot.style.display = active ? '' : 'none';
    if (lbl) {
      const sortShort = { playable: 'Filter & Sort', ev: 'Sort: +EV', conf: 'Sort: Conf', time: 'Sort: Tip' };
      lbl.textContent = isCustomFilter ? 'Filtered' : (sortShort[state.sortBy] || 'Filter & Sort');
    }
  }

  window.openSportsPickerModal = function () {
    const modal = document.getElementById('sports-picker-modal');
    const body = document.getElementById('sports-picker-body');
    if (!modal || !body) return;
    const playableGames = state.games.filter((g) => !(state.myBooks.length && g.statusState !== 'post' && getFilteredOffers(g).length === 0));
    const wlSet = getWatchlistSet();
    const activeCat = state.selectedCategory || 'ALL';

    const catBtns = SPORT_CATEGORIES.map((cat) => {
      const cnt = cat.key === 'ALL'
        ? playableGames.filter((g) => g.exactDateMatch).length
        : cat.key === 'WATCHLIST'
          ? playableGames.filter((g) => wlSet.has(String(g.id))).length
          : playableGames.filter((g) => cat.leagues && cat.leagues.has(g.league)).length;
      return `
        <button type="button" class="sheet-option-btn ${activeCat === cat.key ? 'active' : ''}" onclick="selectSportCategory('${cat.key}');closeModal('sports-picker-modal')">
          <span>${esc(cat.label)}</span>
          <span class="sheet-option-cnt tnum">${cnt}</span>
        </button>`;
    }).join('');

    body.innerHTML = `
      <div class="sheet-section-lbl">Sport Groups</div>
      <div class="sheet-option-grid">${catBtns}</div>
      <button type="button" class="secondary-btn" style="width:100%;height:38px;font-size:12px;" onclick="resetAllSlateFilters();closeModal('sports-picker-modal')">Reset All Filters</button>`;
    modal.classList.add('open');
  };

  window.openFilterSortModal = function () {
    const modal = document.getElementById('filter-sort-modal');
    const body = document.getElementById('filter-sort-body');
    if (!modal || !body) return;

    const filterOpts = [
      { key: 'all', label: 'All Matchups' },
      { key: 'ev', label: '+EV Only' },
      { key: 'apex', label: 'Apex Value' },
      { key: 'high', label: 'Top Locks 70%+' },
      { key: 'live', label: 'Live Now' },
      { key: 'upcoming', label: 'Upcoming' }
    ];
    if (state.altSignalsEnabled) filterOpts.push({ key: 'gem', label: 'High Signal' });

    const sortOpts = [
      { key: 'playable', label: 'Playable Value' },
      { key: 'ev', label: 'Best +EV %' },
      { key: 'conf', label: 'Highest Conf %' },
      { key: 'time', label: 'Tip-Off Time' }
    ];

    body.innerHTML = `
      <div class="sheet-section-lbl">Filter Slate</div>
      <div class="sheet-option-grid">
        ${filterOpts.map((f) => `<button type="button" class="sheet-option-btn ${state.filterMode === f.key ? 'active' : ''}" onclick="setFilterMode('${f.key}');closeModal('filter-sort-modal')"><span>${esc(f.label)}</span></button>`).join('')}
      </div>
      <div class="sheet-section-lbl">Sort By</div>
      <div class="sheet-option-grid">
        ${sortOpts.map((s) => `<button type="button" class="sheet-option-btn ${(state.sortBy || 'playable') === s.key ? 'active' : ''}" onclick="setFeedSort('${s.key}');closeModal('filter-sort-modal')"><span>${esc(s.label)}</span></button>`).join('')}
      </div>
      <button type="button" class="secondary-btn" style="width:100%;height:38px;font-size:12px;" onclick="resetAllSlateFilters();closeModal('filter-sort-modal')">Reset Filters &amp; Sort</button>`;
    modal.classList.add('open');
  };

  function renderSportCategoryBar() {
    syncFilterSortButtonUI();
  }

  function renderSportsBar() {
    const bar = document.getElementById('sports-bar');
    if (!bar) return;

    const isPropsView = state.primaryView === 'props';
    // Match exact Slate/MyBooks filtering so league pills never show ghost counts with 0 visible games
    const playableGames = state.games.filter((g) => {
      if (state.myBooks.length && g.statusState !== 'post' && getFilteredOffers(g).length === 0) {
        return false;
      }
      return true;
    });

    const counts = { ALL: playableGames.filter((g) => g.exactDateMatch).length };
    playableGames.forEach((g) => {
      counts[g.league] = (counts[g.league] || 0) + 1;
    });

    const propCounts = { ALL: (state.prizePicksProps || []).length };
    (state.prizePicksProps || []).forEach((p) => {
      propCounts[p.league] = (propCounts[p.league] || 0) + 1;
    });

    const activeMap = isPropsView ? propCounts : counts;
    const favSet = new Set(window.AlignIQPro?.getPrefs?.().favoriteSports || []);

    renderSportCategoryBar(playableGames);
    const activeCatObj = SPORT_CATEGORIES.find((c) => c.key === (state.selectedCategory || 'ALL'));
    const visibleLeagues = LEAGUES.filter((lg) => {
      if (lg.key === 'ALL') return true;
      if ((activeMap[lg.key] || 0) <= 0) return false;
      if (activeCatObj && activeCatObj.leagues && !activeCatObj.leagues.has(lg.key)) return false;
      return true;
    }).sort((a, b) => {
      if (a.key === 'ALL') return -1;
      if (b.key === 'ALL') return 1;
      const aFav = favSet.has(a.key) ? 1 : 0;
      const bFav = favSet.has(b.key) ? 1 : 0;
      return bFav - aFav;
    });

    // If user switched tabs and the selected league has 0 items in this view, auto-reset to ALL
    if (state.selectedLeague !== 'ALL' && !visibleLeagues.some((lg) => lg.key === state.selectedLeague)) {
      state.selectedLeague = 'ALL';
    }

    const activeCatLabel = (SPORT_CATEGORIES.find((c) => c.key === (state.selectedCategory || 'ALL'))?.label) || 'All Sports';
    const pickerChip = `<button type="button" class="sports-picker-chip" onclick="openSportsPickerModal()"><span>${esc(activeCatLabel)}</span><span class="chev">▾</span></button>`;
    bar.innerHTML = pickerChip + visibleLeagues.map((lg) => {
      const cnt = activeMap[lg.key] || 0;
      const active = state.selectedLeague === lg.key ? 'active' : '';
      return `<button type="button" class="sport-pill ${active}" onclick="selectLeague('${lg.key}')">${esc(lg.label)} <span class="tnum" style="opacity:0.72;">${cnt}</span></button>`;
    }).join('');
  }

  window.selectLeague = function (leagueKey) {
    state.selectedLeague = leagueKey;
    syncWeightsPanelUI();
    renderSportsBar();
    renderCurrentPrimaryView();
  };

  window.setFilterMode = function (mode) {
    state.filterMode = mode;
    document.querySelectorAll('.mode-pill').forEach((p) => p.classList.toggle('active', p.id === `mode-${mode}`));
    syncFilterSortButtonUI();
    renderFeed();
  };

  window.setFeedSort = function (sortKey) {
    state.sortBy = sortKey || 'playable';
    localStorage.setItem(STORAGE_KEYS.SORT, state.sortBy);
    syncFilterSortButtonUI();
    renderFeed();
  };

  window.toggleSearchBar = function () {
    const wrap = document.getElementById('search-wrap');
    const btn = document.getElementById('search-toggle-btn');
    if (!wrap) return;
    const open = wrap.style.display === 'none';
    wrap.style.display = open ? '' : 'none';
    if (btn) btn.classList.toggle('active', open);
    if (open) document.getElementById('search-input')?.focus();
  };

  window.onSearchInput = function () {
    const val = document.getElementById('search-input')?.value || '';
    const clr = document.getElementById('search-clear-btn');
    if (clr) clr.style.display = val ? '' : 'none';
    renderCurrentPrimaryView();
  };

  window.clearSearchInput = function () {
    const inp = document.getElementById('search-input');
    if (inp) inp.value = '';
    const clr = document.getElementById('search-clear-btn');
    if (clr) clr.style.display = 'none';
    renderCurrentPrimaryView();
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
    if (todayBtn) todayBtn.style.display = state.selectedDate === getTodayEtStr(0) ? 'none' : '';
  }

  function getSlateFilteredGames() {
    const query = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
    const activeCat = state.selectedCategory || 'ALL';
    const activeCatObj = SPORT_CATEGORIES.find((c) => c.key === activeCat);
    const wlSet = activeCat === 'WATCHLIST' ? getWatchlistSet() : null;
    return state.games.filter((g) => {
      if (activeCat === 'WATCHLIST' && wlSet && !wlSet.has(String(g.id))) {
        return false;
      }
      if (activeCatObj && activeCatObj.leagues && !activeCatObj.leagues.has(g.league)) {
        return false;
      }
      if (state.selectedLeague === 'ALL') {
        if (activeCat !== 'WATCHLIST' && !g.exactDateMatch) return false;
      } else if (g.league !== state.selectedLeague) {
        return false;
      }
      if (state.myBooks.length && g.statusState !== 'post' && getFilteredOffers(g).length === 0) {
        return false;
      }
      if (query) {
        const hay = `${g.league} ${g.away.name} ${g.home.name} ${g.away.abbr} ${g.home.abbr} ${g.venue}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  // --- MAIN SLATE FEED ---

  window.renderFeed = function () {
    const feed = document.getElementById('games-feed');
    if (!feed) return;

    const baseList = getSlateFilteredGames();
    const filtered = baseList.filter((g) => {
      if (state.filterMode === 'ev') return g.isPlayable && g.evPct > 0;
      if (state.filterMode === 'apex') return g.isApexValue;
      if (state.filterMode === 'high') return (g.scored?.pregameConfidence || 0) >= 70;
      if (state.filterMode === 'live') return g.statusState === 'in';
      if (state.filterMode === 'upcoming') return g.statusState === 'pre';
      if (state.filterMode === 'gem') return Math.max(g.homeSignals.score, g.awaySignals.score) >= 35;
      return true;
    });

    filtered.sort((a, b) => {
      const rank = (g) => (g.statusState === 'in' ? 0 : g.statusState === 'pre' ? 1 : 2);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (state.sortBy === 'ev') return (b.evPct || -999) - (a.evPct || -999);
      if (state.sortBy === 'conf') return (b.scored?.confidence || 50) - (a.scored?.confidence || 50);
      if (state.sortBy === 'time') return String(a.tipoffUtc || '').localeCompare(String(b.tipoffUtc || ''));
      const aScore = (a.isPlayable ? 100 : 0) + (a.evPct > 0 ? a.evPct * 2 : 0) + (a.scored?.confidence || 50) * 0.2;
      const bScore = (b.isPlayable ? 100 : 0) + (b.evPct > 0 ? b.evPct * 2 : 0) + (b.scored?.confidence || 50) * 0.2;
      return bScore - aScore;
    });

    const noticeHtml = renderFeedNoticesHtml();
    if (!filtered.length) {
      feed.innerHTML = `${noticeHtml}<div class="empty-card">No active Exchange (us_ex) or DFS (us_dfs) markets match this filter on ${esc(formatDisplayDate(state.selectedDate))}.</div>`;
      return;
    }

    if (window.AlignIQMedia?.registerMedia) {
      state.games.forEach((gm) => {
        if (gm.home?.logo) window.AlignIQMedia.registerMedia(gm.home.name, gm.home.logo, gm.league);
        if (gm.away?.logo) window.AlignIQMedia.registerMedia(gm.away.name, gm.away.logo, gm.league);
      });
      (state.prizePicksProps || []).forEach((pr) => {
        if (pr.imageUrl && pr.player) window.AlignIQMedia.registerMedia(pr.player, pr.imageUrl, pr.league);
      });
    }
    if (window._aligniqFeedObserver) {
      try { window._aligniqFeedObserver.disconnect(); } catch {}
      window._aligniqFeedObserver = null;
    }

    const CHUNK_SIZE = 24;
    if (filtered.length <= CHUNK_SIZE) {
      feed.innerHTML = noticeHtml + filtered.map(renderGameCardHtml).join('');
      return;
    }

    let renderedCount = CHUNK_SIZE;
    feed.innerHTML =
      noticeHtml +
      filtered.slice(0, renderedCount).map(renderGameCardHtml).join('') +
      `<div id="feed-load-more-sentinel" style="padding:14px 0;text-align:center;">
        <button type="button" class="secondary-btn" id="feed-load-more-btn" style="font-size:12px;padding:8px 18px;">
          Show More Matchups (${filtered.length - renderedCount} remaining)
        </button>
      </div>`;

    const appendNextChunk = () => {
      const sentinel = document.getElementById('feed-load-more-sentinel');
      if (!sentinel) return;
      const nextSlice = filtered.slice(renderedCount, renderedCount + CHUNK_SIZE);
      if (nextSlice.length) {
        sentinel.insertAdjacentHTML('beforebegin', nextSlice.map(renderGameCardHtml).join(''));
        renderedCount += nextSlice.length;
      }
      const remaining = filtered.length - renderedCount;
      if (remaining <= 0) {
        if (window._aligniqFeedObserver) {
          try { window._aligniqFeedObserver.disconnect(); } catch {}
          window._aligniqFeedObserver = null;
        }
        sentinel.remove();
      } else {
        const btn = document.getElementById('feed-load-more-btn');
        if (btn) btn.textContent = `Show More Matchups (${remaining} remaining)`;
      }
    };

    const moreBtn = document.getElementById('feed-load-more-btn');
    if (moreBtn) moreBtn.addEventListener('click', appendNextChunk);

    const sentinelEl = document.getElementById('feed-load-more-sentinel');
    if (sentinelEl && 'IntersectionObserver' in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            appendNextChunk();
          }
        },
        { rootMargin: '600px 0px' }
      );
      obs.observe(sentinelEl);
      window._aligniqFeedObserver = obs;
    }
  };

  function resolveCardPickAndGrade(g) {
    const isFinal = g.statusState === 'post';
    const lr = g.lockedRecord;

    if (isFinal && lr) {
      const pickSide = lr.picked_side === 'home' ? 'home' : 'away';
      const conf = Number(lr.pregame_confidence ?? lr.confidence ?? g.scored?.confidence ?? 55);
      const lockedMl = lr.odds_snapshot?.picked_ml ?? null;
      const lockedBook = lr.odds_snapshot?.source || 'Locked Line';
      const gradeRes = String(lr.result || '').toUpperCase();
      return {
        isFinal: true,
        pickSide,
        confidence: conf,
        pickedTeam: pickSide === 'home' ? g.home : g.away,
        bestLineText: lockedMl ? `${fmtMl(lockedMl)} (${esc(lockedBook)})` : 'Locked Pick',
        bestOfferMl: lockedMl,
        gradeResult: gradeRes,
        finalScoreText: lr.final_score?.display || `${g.away.score} - ${g.home.score}`
      };
    }

    const pickSide = g.scored.pick;
    return {
      isFinal: false,
      pickSide,
      confidence: g.scored.confidence,
      pickedTeam: pickSide === 'home' ? g.home : g.away,
      bestLineText: g.bestPickOffer ? `${fmtMl(g.bestPickOffer.ml)} (${esc(g.bestPickOffer.book)})` : 'Active Market',
      bestOfferMl: g.bestPickOffer?.ml ?? null,
      gradeResult: '',
      finalScoreText: ''
    };
  }

  function renderGameCardHtml(g) {
    const sc = g.scored;
    const card = resolveCardPickAndGrade(g);
    const isLive = g.statusState === 'in';
    const isHigh = card.confidence >= 70;
    const inSlip = state.slip.some((s) => s.id === g.id);

    const statusTag = isLive
      ? `<span class="live-tag">LIVE · ${esc(g.statusDetail)}</span>`
      : card.isFinal
        ? `<span class="final-tag">FINAL${card.finalScoreText ? ' · ' + esc(card.finalScoreText) : ''}</span>`
        : `<span>${esc(g.statusDetail)}</span>`;

    const badges = [];
    if (!card.isFinal && g.isApexValue) badges.push('<span class="edge-chip apex">APEX VALUE</span>');
    if (!card.isFinal && g.isPlayable && g.evPct > 0) badges.push(`<span class="edge-chip pos">+${esc(g.evPct)}% EV</span>`);
    if (!card.isFinal && sc.isUnderdogPick) badges.push('<span class="edge-chip warn">LIVE DOG</span>');
    if (card.isFinal && card.gradeResult) {
      badges.push(`<span class="edge-chip ${card.gradeResult === 'WIN' ? 'pos' : card.gradeResult === 'LOSS' ? 'loss' : ''}">${esc(card.gradeResult)}</span>`);
    }

    const confBoxCls = card.isFinal
      ? (card.gradeResult === 'WIN' ? 'win' : card.gradeResult === 'LOSS' ? 'loss' : '')
      : (isHigh ? 'high' : '');

    const summaryCls = card.isFinal
      ? (card.gradeResult === 'WIN' ? 'win' : card.gradeResult === 'LOSS' ? 'loss' : '')
      : (isHigh ? 'high' : '');

    const teamRow = (team, side, isB2b) => {
      const isPick = card.pickSide === side;
      const bestOff = side === 'home' ? g.bestHome : g.bestAway;
      const showScore = isLive || card.isFinal;
      const cleanName = cleanTeamTitle(team.name);
      const outCnt = Number(team.injuryOut || 0);
      const rowMl = card.isFinal && g.lockedRecord?.odds_snapshot
        ? (side === 'home' ? g.lockedRecord.odds_snapshot.home_ml : g.lockedRecord.odds_snapshot.away_ml)
        : bestOff?.ml;

      return `
        <div
          class="team-row scoutable ${isPick ? 'picked' : ''}"
          onclick="event.stopPropagation(); openGameScouting('${esc(g.id)}', '${side}')">
          <div class="team-left">
            ${(() => {
              const m = window.AlignIQMedia?.getImgAttrs
                ? window.AlignIQMedia.getImgAttrs(team.name, g.league, team.logo)
                : { src: team.logo || '', fallback: '', mediaKey: '' };
              if (m.src) {
                return `<img class="team-logo" src="${esc(m.src)}" data-media-key="${esc(m.mediaKey)}" alt="" loading="lazy" onerror="this.onerror=null;if('${esc(m.fallback)}')this.src='${esc(m.fallback)}';" />`;
              }
              return `<div class="team-logo placeholder">${esc(team.abbr.slice(0, 3))}</div>`;
            })()}
            <div class="team-meta">
              <div class="team-name-line">
                <span class="team-name">${esc(cleanName)}</span>
                ${isB2b ? '<span class="b2b-badge">B2B</span>' : ''}
                ${outCnt > 0 ? `<span class="inj-badge">${outCnt} OUT</span>` : ''}
              </div>
              <div class="team-rec tnum">${esc(team.record)}${team.split ? ' · ' + esc(team.split) : ''}</div>
            </div>
          </div>
          <div class="team-right">
            ${showScore ? `<span class="team-score tnum">${esc(team.score)}</span>` : ''}
            <span class="odds-pill tnum ${isPick ? 'accent' : ''}">${rowMl ? fmtMl(rowMl) : '—'}</span>
          </div>
        </div>`;
    };

    const metaLeft = [g.venue, g.broadcast].filter(Boolean).join(' · ');
    const metaRight = [g.consensusSpread, g.consensusTotal].filter(Boolean).join(' · ');

    return `
      <article class="game-card" onclick="openGameDetail('${esc(g.id)}')">
        <div class="card-top">
          <div class="league-meta">
            <span class="league-pill ${g.isEsports ? 'esports' : ''}">${esc(g.league)}</span>
            ${statusTag}
          </div>
          <div class="card-badges">${badges.join('')}</div>
        </div>

        <div class="card-main">
          <div class="teams-stack">
            ${teamRow(g.away, 'away', g.awayB2b)}
            ${teamRow(g.home, 'home', g.homeB2b)}
          </div>
          <div class="conf-box ${confBoxCls}">
            <span class="conf-num tnum">${esc(card.confidence)}%</span>
            <span class="conf-lbl">CONF</span>
          </div>
        </div>

        ${
          metaLeft || metaRight
            ? `<div class="card-meta-strip">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(metaLeft)}</span>
                <span class="tnum" style="flex-shrink:0;font-weight:700;color:var(--text-muted);">${esc(metaRight)}</span>
              </div>`
            : ''
        }

        <div class="pick-highlight-box">
          <div class="pick-row-top">
            <div class="pick-summary ${summaryCls}">
              Pick: <strong>${esc(card.pickedTeam.short || card.pickedTeam.name)}</strong> · ${card.bestLineText}
            </div>
            <span class="decode-link">Details →</span>
          </div>
          <div class="pick-progress-track">
            <div class="pick-progress-fill ${summaryCls}" style="width:${Math.max(12, Math.min(100, card.confidence))}%;"></div>
          </div>
        </div>

        <div class="card-footer" onclick="event.stopPropagation()">
          <div class="card-actions">
            <button type="button" class="mini-btn" onclick="openGameScouting('${esc(g.id)}', '${card.pickSide}')">${g.isCombat ? 'Fighter' : 'Scouting'}</button>
            <button type="button" class="mini-btn" onclick="openSourceBox('${esc(g.id)}')">Sources</button>
            <button type="button" class="mini-btn ${inSlip ? 'saved' : ''}" onclick="toggleSlipLeg('${esc(g.id)}')">${inSlip ? 'In Slip' : '+ Slip'}</button>
            <button type="button" class="mini-btn watch-star-btn ${getWatchlistSet().has(String(g.id)) ? 'active' : ''}" onclick="toggleWatchlist('${esc(g.id)}')" aria-label="Save to Watchlist" title="Save to Watchlist">${getWatchlistSet().has(String(g.id)) ? '★' : '☆'}</button>
          </div>
          <span class="tnum" style="font-size:10.5px;color:var(--text-muted);font-weight:700;">
            ${!card.isFinal && g.kellyUnits > 0 ? `1/4K ${esc(g.kellyUnits)}u` : `${esc(sc.confidenceTier)}`}
          </span>
        </div>
      </article>`;
  }

  // --- TAB 2: +EV, ARBITRAGE & EXCHANGE vs. DFS DISLOCATIONS ---

  function renderEvFeed() {
    const el = document.getElementById('ev-feed');
    if (!el) return;

    const candidates = getSlateFilteredGames()
      .filter((g) => g.statusState !== 'post' && g.bestPickOffer && Scoring.isPlayableOdds(g.bestPickOffer.ml))
      .map((g) => {
        const side = g.scored.pick;
        const pickedTeam = side === 'home' ? g.home : g.away;
        const offers = getFilteredOffers(g);
        const dfsBest = findBestDfsOffer(offers, side);
        const exBest = findBestExchangeOffer(offers, side);
        const bestAny = g.bestPickOffer;

        let arbPct = null;
        if (g.bestHome && g.bestAway && Scoring.isPlayableOdds(g.bestHome.ml) && Scoring.isPlayableOdds(g.bestAway.ml)) {
          const inv = 1 / Scoring.americanToDecimal(g.bestHome.ml) + 1 / Scoring.americanToDecimal(g.bestAway.ml);
          if (inv < 1) arbPct = Math.round(((1 / inv) - 1) * 1000) / 10;
        }

        const dfsEv = dfsBest ? Scoring.computeExchangeEvPct(g.modelWinProb01, dfsBest.ml, dfsBest.bookKey) : -999;
        const exEv = exBest ? Scoring.computeExchangeEvPct(g.modelWinProb01, exBest.ml, exBest.bookKey) : -999;
        const dislocationCents =
          dfsBest && exBest
            ? Scoring.americanToCents(exBest.ml) - Scoring.americanToCents(dfsBest.ml)
            : null;

        return {
          game: g,
          pickedTeam,
          bestAny,
          dfsBest,
          exBest,
          dfsEv,
          exEv,
          arbPct,
          dislocationCents,
          topEv: Math.max(g.evPct, dfsEv, exEv)
        };
      })
      .filter((item) => item.topEv > 0 || item.arbPct !== null || item.dislocationCents !== null)
      .sort((a, b) => (b.arbPct || 0) - (a.arbPct || 0) || b.topEv - a.topEv);

    if (!candidates.length) {
      el.innerHTML = '<div class="empty-card">No playable +EV or Exchange/DFS dislocations on this slate yet. Check back closer to tipoff.</div>';
      return;
    }

    el.innerHTML = candidates
      .map((c) => {
        const g = c.game;
        const link = safeUrl(c.bestAny?.link);
        const dfsLink = safeUrl(c.dfsBest?.link);
        const exLink = safeUrl(c.exBest?.link);
        const inSlip = state.slip.some((s) => s.id === g.id);
        return `
          <div class="ev-card ${c.arbPct ? 'arb' : ''}">
            <div class="ev-card-head">
              <div style="min-width:0;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="league-pill ${g.isEsports ? 'esports' : ''}">${esc(g.league)}</span>
                  <strong style="font-size:13px;">${esc(c.pickedTeam.name)}</strong>
                  <span class="tnum" style="font-size:11px;color:var(--text-muted);">${esc(g.away.abbr)} @ ${esc(g.home.abbr)}</span>
                </div>
                <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
                  Model <strong class="tnum">${g.scored.confidence}%</strong> · Best: <strong class="tnum" style="color:var(--accent);">${fmtMl(c.bestAny.ml)}</strong> (${esc(c.bestAny.book)})
                </div>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                ${c.arbPct ? `<span class="edge-chip pos tnum">+${c.arbPct}% ARB</span>` : `<span class="edge-chip pos tnum">+${c.topEv}% NET EV</span>`}
                ${c.dislocationCents !== null && Math.abs(c.dislocationCents) >= 2 ? `<span class="edge-chip tnum">${c.dislocationCents > 0 ? '+' : ''}${c.dislocationCents}¢ Spread</span>` : ''}
              </div>
            </div>

            <div class="disloc-grid">
              <div class="disloc-box">
                <span style="font-size:9.5px;font-weight:800;color:var(--text-dim);">DFS / PICK'EM (us_dfs)</span>
                <strong class="tnum" style="font-size:12px;">${c.dfsBest ? `${fmtMl(c.dfsBest.ml)} · ${esc(c.dfsBest.book)}` : '—'}</strong>
                <span class="tnum" style="font-size:10px;color:${c.dfsEv > 0 ? 'var(--accent)' : 'var(--text-muted)'};">${c.dfsBest ? `Net EV ${fmtSigned(c.dfsEv, '%')}` : 'No DFS line'}</span>
              </div>
              <div class="disloc-box">
                <span style="font-size:9.5px;font-weight:800;color:var(--blue);">EXCHANGE (us_ex)</span>
                <strong class="tnum" style="font-size:12px;">${c.exBest ? `${fmtMl(c.exBest.ml)} (${Scoring.americanToCents(c.exBest.ml)}¢) · ${esc(c.exBest.book)}` : '—'}</strong>
                <span class="tnum" style="font-size:10px;color:${c.exEv > 0 ? 'var(--accent)' : 'var(--text-muted)'};">${c.exBest ? `Fee-Adj EV ${fmtSigned(c.exEv, '%')}` : 'No exchange line'}</span>
              </div>
            </div>

            <div class="card-footer">
              <div class="card-actions">
                ${link ? `<a class="mini-btn saved" style="text-decoration:none;" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ''}
                ${exLink && exLink !== link ? `<a class="mini-btn" style="text-decoration:none;" href="${esc(exLink)}" target="_blank" rel="noopener noreferrer">Exchange ↗</a>` : ''}
                ${dfsLink && dfsLink !== link ? `<a class="mini-btn" style="text-decoration:none;" href="${esc(dfsLink)}" target="_blank" rel="noopener noreferrer">DFS ↗</a>` : ''}
                <button type="button" class="mini-btn ${inSlip ? 'saved' : ''}" onclick="toggleSlipLeg('${esc(g.id)}')">${inSlip ? 'In Slip' : '+ Slip'}</button>
              </div>
              <span class="tnum" style="font-size:10.5px;font-weight:800;color:var(--blue);">1/4K ${g.kellyUnits}u</span>
            </div>
          </div>`;
      })
      .join('');
  }

  // --- TAB 3: PLAYER PROPS WITH OUTLIER-STYLE L5/L10 HIT-RATE CHARTS ---

  const PROP_MARKET_DEFS = {
    basketball: [
      { key: 'player_points', label: 'Points', unit: 'PTS' },
      { key: 'player_rebounds', label: 'Rebounds', unit: 'REB' },
      { key: 'player_assists', label: 'Assists', unit: 'AST' }
    ],
    football: [
      { key: 'player_pass_yds', label: 'Pass Yds', unit: 'YDS' },
      { key: 'player_rush_yds', label: 'Rush Yds', unit: 'YDS' },
      { key: 'player_reception_yds', label: 'Rec Yds', unit: 'YDS' }
    ],
    hockey: [
      { key: 'player_shots_on_goal', label: 'Shots on Goal', unit: 'SOG' },
      { key: 'player_points', label: 'Points', unit: 'PTS' }
    ],
    baseball: [
      { key: 'batter_hits', label: 'Hits', unit: 'H' },
      { key: 'pitcher_strikeouts', label: 'Strikeouts', unit: 'K' }
    ]
  };

  function renderPrizePicksPropsSectionHtml() {
    const q = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
    const list = (state.prizePicksProps || []).filter((p) => {
      if (state.selectedLeague !== 'ALL' && p.league !== state.selectedLeague) return false;
      if (q) {
        const hay = `${p.playerName} ${p.team} ${p.league} ${p.statType} ${p.matchup}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (!list.length) return { count: 0, html: '' };

    const cardsHtml = list
      .slice(0, 40)
      .map((p) => {
        const propPick = `${p.playerName} O ${p.lineScore} ${p.statType}${p.oddsType !== 'standard' ? ` (${p.oddsType.toUpperCase()})` : ''}`;
        const inSlip = state.slip.some((s) => s.id === p.id);
        const estMl = p.oddsType === 'demon' ? 145 : p.oddsType === 'goblin' ? -165 : -119;
        return `
          <div class="prop-card">
            <div class="prop-card-head">
              <div style="min-width:0;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="league-pill">${esc(p.league)}</span>
                  <strong style="font-size:13px;">${esc(p.playerName)}</strong>
                  ${renderPrizePicksTagHtml(p)}
                </div>
                <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
                  ${esc(p.matchup)} · <strong>${esc(p.statType)}</strong> · PrizePicks Live
                </div>
              </div>
              <span class="prop-hit-pill mid tnum">${esc(p.lineScore)}</span>
            </div>
            <div class="card-footer">
              <div class="card-actions">
                <button type="button" class="mini-btn ${inSlip ? 'saved' : ''}" onclick="addPropToSlip('${esc(p.id)}','${esc(p.id)}','${esc(p.league)}','${esc(p.matchup)}','${esc(propPick)}',${estMl},'PrizePicks','${esc(p.deepLink)}')">${inSlip ? 'In Slip' : '+ Slip'}</button>
                <a class="mini-btn" style="text-decoration:none;" href="${esc(p.deepLink)}" target="_blank" rel="noopener noreferrer">PrizePicks ↗</a>
              </div>
              <span class="tnum" style="font-size:10.5px;color:var(--text-muted);">${esc(p.startTime ? (formatTipoff(p.startTime) || 'Live Board') : 'Live Board')}</span>
            </div>
          </div>`;
      })
      .join('');

    return {
      count: list.length,
      html: `
        <div class="dossier-card" style="margin-bottom:10px;">
          <div class="dossier-card-title">
            <span>PrizePicks Live Projections (${list.length})</span>
            <span class="status-tag info">0 Credits · Direct Proxy</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">${cardsHtml}</div>
        </div>`
    };
  }

  async function renderPropsFeed() {
    const el = document.getElementById('props-feed');
    const badge = document.getElementById('props-count-badge');
    if (!el) return;

    const noticeHtml = renderFeedNoticesHtml();
    const ppStatus = state.prizePicksStatus;
    const ppStatusBanner =
      ppStatus && !ppStatus.ok && !state.prizePicksProps.length
        ? `<div class="dense-takeaway" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div style="font-size:11px;color:var(--text-muted);line-height:1.4;">
              <strong style="color:var(--text);">PrizePicks Direct Feed:</strong> Edge IP geo-filtered by PrizePicks WAF. Showing live <strong>us_dfs</strong> &amp; <strong>ESPN L5/L10</strong> player prop hit rates below.
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0;">
              <a class="mini-btn" style="text-decoration:none;" href="https://app.prizepicks.com/" target="_blank" rel="noopener noreferrer">Open PrizePicks ↗</a>
              <button type="button" class="mini-btn" onclick="refreshAll(true)">Retry</button>
            </div>
          </div>`
        : '';
    const ppSec = renderPrizePicksPropsSectionHtml();
    const slate = getSlateFilteredGames().filter((g) => !g.isCombat && !g.isEsports && !g.isSpecialty && !g.isPeriod && PROP_MARKET_DEFS[g.sport]);

    if (!slate.length && !ppSec.count) {
      if (badge) badge.textContent = '0 Boards';
      el.innerHTML = `${noticeHtml}${ppStatusBanner}<div class="empty-card">No active us_ex / us_dfs player props or projections on this date.</div>`;
      return;
    }

    if (!slate.length && ppSec.count) {
      if (badge) badge.textContent = `${ppSec.count} Live Props`;
      el.innerHTML = noticeHtml + ppSec.html;
      return;
    }

    el.innerHTML = noticeHtml + ppStatusBanner + ppSec.html + '<div class="empty-card">Building L5/L10 player hit-rate charts from team leaders &amp; game logs...</div>';

    const targets = slate.slice(0, 8);
    const cards = [];

    for (const g of targets) {
      const mDefs = PROP_MARKET_DEFS[g.sport] || [];
      const mDef = mDefs[0];
      if (!mDef || !Scouting?.fetchTeamBundle) continue;

      const [awayB, homeB] = await Promise.all([
        Scouting.fetchTeamBundle(g.league, g.away.id),
        Scouting.fetchTeamBundle(g.league, g.home.id)
      ]);

      const featured = [...(homeB.leaders || []).slice(0, 1), ...(awayB.leaders || []).slice(0, 1)].filter((x) => x.id);
      for (const lead of featured) {
        const cacheKey = `${g.league}:${lead.id}:${mDef.key}`;
        let hitInfo = state.propsCardHits.get(cacheKey);
        if (!hitInfo) {
          const logs = await Scouting.fetchPlayerGameLog(g.league, lead.id, 10);
          const avgLine = Scouting.computePropHitRate(logs, mDef.key, null, 'over', 10).avg;
          const refLine = avgLine !== null ? Math.max(0.5, Math.round(avgLine * 2 - 0.5) / 2) : null;
          const l10 = Scouting.computePropHitRate(logs, mDef.key, refLine, 'over', 10);
          const l5 = Scouting.computePropHitRate(logs, mDef.key, refLine, 'over', 5);
          hitInfo = { l10, l5, mDef };
          state.propsCardHits.set(cacheKey, hitInfo);
        }

        const rate = hitInfo.l10?.ratePct;
        const pillCls = rate >= 70 ? 'hot' : rate >= 50 ? 'mid' : 'cold';
        cards.push({ game: g, player: lead, info: hitInfo, pillCls });
      }
    }

    const totalPropsCnt = ppSec.count + cards.length;
    if (badge) badge.textContent = ppSec.count ? `${ppSec.count} Live · ${cards.length} Charts` : `${cards.length} Hit Charts`;
    if (!cards.length && !ppSec.count) {
      el.innerHTML = `${noticeHtml}<div class="empty-card">No player game-log hit charts available for this filter yet.</div>`;
      return;
    }

    el.innerHTML = noticeHtml + ppSec.html + cards
      .map((c) => {
        const { game: g, player: p, info, pillCls } = c;
        const propId = `prop-${g.id}-${p.id}-${info.mDef.key}`;
        const propPick = `${p.name} O ${info.l10?.line ?? '—'} ${info.mDef.unit}`;
        const inSlip = state.slip.some((s) => s.id === propId);
        return `
          <div class="prop-card" onclick="openGameDetail('${esc(g.id)}', 'props')">
            <div class="prop-card-head">
              <div style="min-width:0;">
                <div style="display:flex;align-items:center;gap:6px;">
                  <span class="league-pill">${esc(g.league)}</span>
                  <strong style="font-size:13px;">${esc(p.name)}</strong>
                  <span style="font-size:10.5px;color:var(--text-dim);">${esc(p.position || '')}</span>
                </div>
                <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
                  ${esc(g.away.abbr)} @ ${esc(g.home.abbr)} · ${esc(info.mDef.label)} · Season Avg <strong class="tnum">${esc(p.displayValue)}</strong>
                </div>
              </div>
              <span class="prop-hit-pill ${pillCls} tnum">
                L10 ${info.l10?.hits ?? 0}/${info.l10?.total ?? 0} (${info.l10?.ratePct ?? 0}%)
              </span>
            </div>

            ${Scouting.renderPropBarChartHTML(info.l10, info.mDef.unit)}

            <div class="card-footer" onclick="event.stopPropagation()">
              <div class="card-actions">
                <button type="button" class="mini-btn ${inSlip ? 'saved' : ''}" onclick="addPropToSlip('${esc(propId)}','${esc(g.id)}','${esc(g.league)}','${esc(`${g.away.abbr} @ ${g.home.abbr}`)}','${esc(propPick)}',-110,'DFS','')">${inSlip ? 'In Slip' : '+ Slip'}</button>
              </div>
              <span class="tnum" style="font-size:10.5px;color:var(--text-muted);">
                L5: <strong>${info.l5?.hits ?? 0}/${info.l5?.total ?? 0}</strong> · Line ${info.l10?.line ?? '—'}
              </span>
            </div>
          </div>`;
      })
      .join('');
  }

  // --- TAB 4: PERSONAL BET TRACKER, MONTHLY P/L CALENDAR & PARLAY TRANSFER BUILDER (#4) ---

  window.switchTrackerTab = function (subTab) {
    state.trackerTab = subTab;
    document.getElementById('trk-tab-bets')?.classList.toggle('active', subTab === 'bets');
    document.getElementById('trk-tab-slip')?.classList.toggle('active', subTab === 'slip');
    renderTrackerView();
  };

  function settleProfitDollars(stake, odds, status) {
    const st = Number(stake || 0);
    if (status === 'WIN') {
      const dec = Scoring.americanToDecimal(odds);
      return Math.round(st * (dec - 1) * 100) / 100;
    }
    if (status === 'LOSS') return -st;
    return 0;
  }

  function autoGradeTrackedBets() {
    if (!state.bets.length || !state.archivedByEventId.size) return;
    let changed = false;
    for (const b of state.bets) {
      if (b.status !== 'OPEN' || !b.eventId) continue;
      const arch = state.archivedByEventId.get(String(b.eventId));
      if (arch && String(arch.status || '').toUpperCase() === 'GRADED') {
        const res = String(arch.result || '').toUpperCase();
        if (res === 'WIN' || res === 'LOSS' || res === 'PUSH') {
          b.status = res;
          b.pnl = settleProfitDollars(b.stake, b.odds, res);
          const clv = toNum(arch.odds_snapshot?.clv_pct, null);
          if (clv !== null) b.clvPct = clv;
          changed = true;
        }
      }
    }
    if (changed) saveBets();
  }

  window.openLogBetModal = function (prefillGameId = null) {
    const modal = document.getElementById('log-bet-modal');
    const body = document.getElementById('log-bet-body');
    if (!modal || !body) return;

    const g = prefillGameId ? state.games.find((x) => x.id === prefillGameId) : null;
    const picked = g ? (g.scored.pick === 'home' ? g.home : g.away) : null;
    const defaultPick = picked ? `${picked.name} ML` : '';
    const defaultOdds = g?.bestPickOffer?.ml ?? -110;
    const defaultBook = g?.bestPickOffer?.book || 'Kalshi';
    const defaultLeague = g?.league || 'NBA';

    body.innerHTML = `
      <div class="form-group">
        <label>Selection / Pick</label>
        <input id="bet-in-pick" class="form-input" placeholder="e.g. Nuggets ML or Nikola Jokic O 24.5 PTS" value="${esc(defaultPick)}" />
      </div>
      <div class="form-grid">
        <div class="form-group">
          <label>League</label>
          <input id="bet-in-league" class="form-input" value="${esc(defaultLeague)}" />
        </div>
        <div class="form-group">
          <label>Exchange / DFS App</label>
          <input id="bet-in-book" class="form-input" value="${esc(defaultBook)}" />
        </div>
        <div class="form-group">
          <label>Odds (American)</label>
          <input id="bet-in-odds" class="form-input" type="number" value="${esc(defaultOdds)}" />
        </div>
        <div class="form-group">
          <label>Stake ($)</label>
          <input id="bet-in-stake" class="form-input" type="number" min="1" step="1" value="25" />
        </div>
      </div>
      <div class="form-group">
        <label>Date (ET)</label>
        <input id="bet-in-date" class="form-input" type="date" value="${esc(state.selectedDate || getTodayEtStr(0))}" />
      </div>
      <button type="button" class="primary-btn" onclick="saveLoggedBet('${esc(g?.id || '')}')">Save to Tracker</button>
    `;
    modal.classList.add('open');
  };

  window.saveLoggedBet = function (eventId = '') {
    const pick = (document.getElementById('bet-in-pick')?.value || '').trim();
    const league = (document.getElementById('bet-in-league')?.value || 'NBA').trim().toUpperCase();
    const book = (document.getElementById('bet-in-book')?.value || 'Exchange').trim();
    const odds = Number(document.getElementById('bet-in-odds')?.value || -110);
    const stake = Math.max(0.01, Number(document.getElementById('bet-in-stake')?.value || 10));
    const date = document.getElementById('bet-in-date')?.value || getTodayEtStr(0);

    if (!pick) {
      showToast('Enter a pick selection first');
      return;
    }

    state.bets.unshift({
      id: `bet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      eventId: eventId || '',
      pick,
      league,
      book,
      odds: Number.isFinite(odds) && odds !== 0 ? Math.round(odds) : -110,
      stake,
      date,
      status: 'OPEN',
      pnl: 0,
      clvPct: null
    });
    saveBets();
    closeModal('log-bet-modal');
    showToast('Bet logged to tracker');
    if (state.primaryView === 'tracker') renderTrackerView();
  };

  window.setBetOutcome = function (betId, outcome) {
    const b = state.bets.find((x) => x.id === betId);
    if (!b) return;
    b.status = outcome;
    b.pnl = settleProfitDollars(b.stake, b.odds, outcome);
    saveBets();
    renderTrackerView();
  };

  window.deleteLoggedBet = function (betId) {
    state.bets = state.bets.filter((x) => x.id !== betId);
    saveBets();
    renderTrackerView();
  };

  window.exportBetsJson = function () {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), bets: state.bets, slip: state.slip }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aligniq-bets-${getTodayEtStr(0)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported bets JSON');
  };

  window.importBetsJsonFile = function (inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const imported = Array.isArray(parsed) ? parsed : (parsed.bets || []);
        if (!Array.isArray(imported)) throw new Error('Invalid format');
        const seen = new Set(state.bets.map((b) => b.id));
        for (const item of imported) {
          if (item && item.pick && !seen.has(item.id)) {
            state.bets.push(item);
            seen.add(item.id);
          }
        }
        saveBets();
        renderTrackerView();
        showToast(`Imported ${imported.length} tracker entries`);
      } catch {
        showToast('Invalid JSON backup file');
      }
    };
    reader.readAsText(file);
  };

  function buildBetCalendarMap() {
    const map = {};
    for (const b of state.bets) {
      if (b.status === 'OPEN') continue;
      const dt = String(b.date || '').slice(0, 10);
      if (!dt) continue;
      if (!map[dt]) map[dt] = { wins: 0, losses: 0, profit: 0 };
      if (b.status === 'WIN') map[dt].wins += 1;
      else if (b.status === 'LOSS') map[dt].losses += 1;
      map[dt].profit += Number(b.pnl || 0);
    }
    return map;
  }

  function renderTrackerView() {
    const el = document.getElementById('tracker-body');
    if (!el) return;

    if (state.trackerTab === 'slip') {
      renderParlayOptimizerTab(el);
      return;
    }

    // Auto-grade open bets against verified history.json final scores
    if (window.AlignIQPro?.autoGradeBets && state.archivedByEventId?.size) {
      const gradedNow = window.AlignIQPro.autoGradeBets(state.bets, state.archivedByEventId);
      if (gradedNow > 0) {
        saveBets();
        showToast(`Auto-graded ${gradedNow} settled bet${gradedNow === 1 ? '' : 's'}!`);
      }
    }

    const settled = state.bets.filter((b) => b.status === 'WIN' || b.status === 'LOSS' || b.status === 'PUSH');
    const wins = settled.filter((b) => b.status === 'WIN').length;
    const losses = settled.filter((b) => b.status === 'LOSS').length;
    const totalPnl = settled.reduce((acc, b) => acc + Number(b.pnl || 0), 0);
    const totalRisked = settled.reduce((acc, b) => acc + Number(b.stake || 0), 0);
    const roiPct = totalRisked > 0 ? (totalPnl / totalRisked) * 100 : 0;
    const clvList = state.bets.map((b) => toNum(b.clvPct, null)).filter((v) => v !== null);
    const avgClv = clvList.length ? clvList.reduce((a, b) => a + b, 0) / clvList.length : null;

    const calMap = buildBetCalendarMap();
    const visibleBets = state.calSelectedDate
      ? state.bets.filter((b) => b.date === state.calSelectedDate)
      : state.bets;

    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const firstDay = new Date(state.calYear, state.calMonth, 1).getDay();
    const daysInMonth = new Date(state.calYear, state.calMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push('<div class="cal-cell empty"></div>');
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${state.calYear}-${String(state.calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const st = calMap[iso];
      const cls = st ? (st.profit > 0.01 ? 'pos' : st.profit < -0.01 ? 'neg' : '') : '';
      const sel = state.calSelectedDate === iso ? 'selected' : '';
      cells.push(`
        <button type="button" class="cal-cell ${cls} ${sel}" onclick="window.toggleTrackerCalDay('${iso}')">
          <span class="cal-day tnum">${day}</span>
          <span class="cal-val tnum">${st ? fmtCurrency(st.profit) : ''}</span>
          <span class="cal-rec tnum">${st ? `${st.wins}-${st.losses}` : ''}</span>
        </button>`);
    }

    el.innerHTML = `
      <div class="metric-grid-4">
        <div class="metric-tile">
          <div class="metric-tile-lbl">Net P/L</div>
          <div class="metric-tile-val tnum" style="color:${totalPnl >= 0 ? 'var(--accent)' : 'var(--danger-ink)'};">${fmtCurrency(totalPnl)}</div>
          <div class="metric-tile-sub">${wins}W–${losses}L settled</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Personal ROI</div>
          <div class="metric-tile-val tnum" style="color:${roiPct >= 0 ? 'var(--accent)' : 'var(--danger-ink)'};">${fmtSigned(roiPct.toFixed(1), '%')}</div>
          <div class="metric-tile-sub">$${totalRisked.toFixed(0)} risked</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Avg CLV</div>
          <div class="metric-tile-val tnum">${avgClv !== null ? fmtSigned(avgClv.toFixed(2), '%') : '—'}</div>
          <div class="metric-tile-sub">${clvList.length} logged</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile-lbl">Open Bets</div>
          <div class="metric-tile-val tnum">${state.bets.filter((b) => b.status === 'OPEN').length}</div>
          <div class="metric-tile-sub">Active slips</div>
        </div>
      </div>

      ${
        settled.length >= 2
          ? `<div class="chart-panel" style="margin-bottom:8px;">
               <div class="dossier-card-title" style="margin-bottom:6px;">
                 <span>Personal Bankroll Curve</span>
                 <span class="tnum" style="font-size:10.5px;color:var(--text-muted);">Start $${Number(window.AlignIQPro?.getPrefs?.().bankroll || 1000).toLocaleString()}</span>
               </div>
               <div class="chart-canvas-wrap" style="height:140px;"><canvas id="tracker-bankroll-chart"></canvas></div>
             </div>`
          : ''
      }
      <div class="cal-card">
        <div class="cal-header">
          <button type="button" class="brief-nav-btn" onclick="window.shiftTrackerCal(-1)">‹</button>
          <strong style="font-size:12.5px;">Monthly P/L · ${monthNames[state.calMonth]} ${state.calYear}</strong>
          <button type="button" class="brief-nav-btn" onclick="window.shiftTrackerCal(1)">›</button>
        </div>
        <div class="cal-weekdays"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div>
        <div class="cal-grid">${cells.join('')}</div>
        ${state.calSelectedDate ? `<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--text-muted);"><span>Filtered: <strong>${esc(state.calSelectedDate)}</strong></span><button type="button" class="mini-btn" onclick="window.toggleTrackerCalDay('')">Show All</button></div>` : ''}
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="mini-btn" onclick="exportBetsJson()">Export JSON</button>
        <label class="mini-btn" style="cursor:pointer;">
          <span>Import JSON</span>
          <input type="file" accept=".json,application/json" style="display:none;" onchange="importBetsJsonFile(this)" />
        </label>
      </div>

      ${
        visibleBets.length
          ? visibleBets
              .map((b) => {
                const tagCls = b.status === 'WIN' ? 'ok' : b.status === 'LOSS' ? 'out' : b.status === 'PUSH' ? 'info' : 'q';
                return `
                  <div class="bet-row">
                    <div class="bet-row-top">
                      <div style="min-width:0;">
                        <strong style="font-size:12.5px;">${esc(b.pick)}</strong>
                        <span class="tnum" style="font-size:11.5px;font-weight:800;color:var(--accent);margin-left:5px;">${fmtMl(b.odds)}</span>
                        <div class="bet-row-meta tnum">${esc(b.league)} · ${esc(b.book)} · Stake $${Number(b.stake).toFixed(2)} · ${esc(b.date)}</div>
                      </div>
                      <span class="status-tag ${tagCls}">${esc(b.status)}${b.status !== 'OPEN' ? ` · ${fmtCurrency(b.pnl)}` : ''}</span>
                    </div>
                    <div class="bet-actions">
                      ${
                        b.status === 'OPEN'
                          ? `<button type="button" class="mini-btn saved" onclick="setBetOutcome('${esc(b.id)}','WIN')">Win</button>
                             <button type="button" class="mini-btn" onclick="setBetOutcome('${esc(b.id)}','LOSS')">Loss</button>
                             <button type="button" class="mini-btn" onclick="setBetOutcome('${esc(b.id)}','PUSH')">Push</button>
                             <button type="button" class="mini-btn" style="color:var(--blue);border-color:rgba(56,189,248,0.4);" onclick="window.openBetHedge('${esc(b.id)}')">Hedge</button>`
                          : ''
                      }
                      <button type="button" class="mini-btn" onclick="deleteLoggedBet('${esc(b.id)}')">Remove</button>
                    </div>
                  </div>`;
              })
              .join('')
          : '<div class="empty-card">No tracked bets yet. Tap <strong>+ Log Bet</strong> above or log directly from any matchup.</div>'
      }`;

    if (settled.length >= 2 && window.AlignIQPro?.mountBankrollChart) {
      window.AlignIQPro.mountBankrollChart('tracker-bankroll-chart', state.bets);
    }
  }

  window.openBetHedge = function (betId) {
    const bet = state.bets.find((b) => String(b.id) === String(betId));
    if (bet && window.AlignIQPro?.openHedgeCalculatorModal) {
      window.AlignIQPro.openHedgeCalculatorModal(bet);
    }
  };

  window.toggleTrackerCalDay = function (iso) {
    state.calSelectedDate = state.calSelectedDate === iso ? '' : iso;
    renderTrackerView();
  };

  window.shiftTrackerCal = function (delta) {
    const d = new Date(state.calYear, state.calMonth + delta, 1);
    state.calYear = d.getFullYear();
    state.calMonth = d.getMonth();
    renderTrackerView();
  };

  // --- PARLAY BUILDER & TARGET EXCHANGE TRANSFER ENGINE (#4) ---

  function buildPlatformSlipMatrix(stake) {
    const platforms = [];
    for (const [bKey, bMeta] of Object.entries(BOOK_REGISTRY)) {
      if (state.myBooks.length && !state.myBooks.includes(bKey)) continue;
      let mult = 1;
      let legsFound = 0;
      const legDetails = [];

      for (const leg of state.slip) {
        const g = state.games.find((x) => x.id === (leg.gameId || leg.id));
        const offer = (g?.offers || []).find((o) => canonicalBookKey(o.key) === bKey);
        let ml = null;
        let legLink = safeUrl(leg.link) || safeUrl(bMeta.web);

        if (offer && !leg.isProp) {
          const isHomeLeg = g && teamsMatch(leg.pick.replace(/\s+ML$/i, ''), g.home.name);
          ml = isHomeLeg ? offer.homeMl : offer.awayMl;
          const exactUrl = safeUrl(isHomeLeg ? offer.homeMlLink : offer.awayMlLink) || safeUrl(offer.bookLink);
          if (exactUrl) legLink = exactUrl;
        } else if (offer && leg.isProp) {
          const exactUrl = safeUrl(offer.bookLink);
          if (exactUrl) legLink = exactUrl;
        }

        const effectiveMl = ml !== null && Number.isFinite(Number(ml)) && Number(ml) !== 0 ? Number(ml) : Number(leg.ml || -110);
        if (ml !== null && Number.isFinite(Number(ml)) && Number(ml) !== 0) {
          legsFound += 1;
        }
        mult *= Scoring.americanToDecimal(effectiveMl);
        legDetails.push({
          ...leg,
          targetMl: effectiveMl,
          pricedOnPlatform: ml !== null && Number.isFinite(Number(ml)) && Number(ml) !== 0,
          targetLink: legLink
        });
      }

      const amOdds = Scoring.decimalToAmerican(mult);
      const payout = Math.round(stake * mult * 100) / 100;
      platforms.push({
        key: bKey,
        meta: bMeta,
        name: bMeta.name,
        type: bMeta.type,
        legsFound,
        amOdds,
        mult: Math.round(mult * 100) / 100,
        payout,
        legDetails,
        primaryLink: legDetails.find((l) => l.pricedOnPlatform && l.targetLink)?.targetLink || safeUrl(bMeta.web)
      });
    }

    platforms.sort((a, b) => b.legsFound - a.legsFound || b.payout - a.payout);
    return platforms;
  }

  function renderParlayOptimizerTab(el) {
    if (!state.slip.length) {
      el.innerHTML = '<div class="empty-card">Add 1+ picks from <strong>Slate</strong>, <strong>+EV</strong>, or <strong>Props</strong> using <strong>+ Slip</strong> to build a parlay and transfer it to your target Exchange or DFS app.</div>';
      return;
    }

    const stake = Math.max(1, Number(document.getElementById('parlay-stake-in')?.value || 25));
    const platforms = buildPlatformSlipMatrix(stake);

    if (!state.targetExchangeKey || !platforms.some((p) => p.key === state.targetExchangeKey)) {
      state.targetExchangeKey = platforms[0]?.key || 'kalshi';
    }
    const selectedPlatform = platforms.find((p) => p.key === state.targetExchangeKey) || platforms[0];

    // Check same-game correlation warning
    const gameCounts = {};
    state.slip.forEach((l) => {
      const gid = l.gameId || l.id;
      gameCounts[gid] = (gameCounts[gid] || 0) + 1;
    });
    const hasSameGame = Object.values(gameCounts).some((c) => c > 1);
    const corrAnalysis = window.AlignIQPro?.analyzeSlipCorrelations
      ? window.AlignIQPro.analyzeSlipCorrelations(state.slip)
      : { html: '' };

    el.innerHTML = `
      ${corrAnalysis.html ? `<div style="margin-bottom:8px;">${corrAnalysis.html}</div>` : ''}
      <div class="dossier-card">
        <div class="dossier-card-title">
          <span>Parlay Stake ($)</span>
          <input id="parlay-stake-in" class="form-input" type="number" min="1" value="${stake}" style="width:92px;height:32px;" oninput="renderTrackerView()" />
        </div>
        ${
          selectedPlatform
            ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                 <div style="font-size:12px;color:var(--accent);font-weight:800;">
                   Target: ${esc(selectedPlatform.name)} · ${fmtMl(selectedPlatform.amOdds)} (${selectedPlatform.mult}x) → $${selectedPlatform.payout.toFixed(2)}
                 </div>
                 <span class="status-tag ok tnum">${selectedPlatform.legsFound}/${state.slip.length} Live Priced</span>
               </div>`
            : ''
        }
        ${hasSameGame ? '<div style="font-size:10.5px;color:var(--amber);">Note: Multiple legs share the same matchup; exchanges may adjust correlated combo payouts.</div>' : ''}
      </div>

      <div class="dossier-card">
        <div class="dossier-card-title"><span>Slip Legs (${state.slip.length})</span></div>
        ${state.slip
          .map(
            (leg, idx) => `
            <div class="injury-row">
              <div>
                <strong>${esc(leg.pick)}</strong> <span class="tnum" style="color:var(--accent);font-weight:800;">${fmtMl(leg.ml)}</span>
                <div style="font-size:10.5px;color:var(--text-muted);">${esc(leg.league)} · ${esc(leg.matchup)} · ${esc(leg.book)}</div>
              </div>
              <button type="button" class="mini-btn" onclick="removeSlipLeg(${idx})">Remove</button>
            </div>`
          )
          .join('')}
      </div>

      <div class="dossier-card">
        <div class="dossier-card-title">
          <span>Tap Target Exchange / DFS App to Transfer</span>
          <span style="font-size:10px;color:var(--text-muted);">us_ex &amp; us_dfs</span>
        </div>
        <div class="target-ex-grid">
          ${platforms
            .slice(0, 8)
            .map((p) => {
              const sel = p.key === state.targetExchangeKey ? 'selected' : '';
              return `
                <button type="button" class="target-ex-card ${sel}" onclick="selectTargetExchange('${esc(p.key)}', ${stake})">
                  <div class="target-ex-top">
                    <span>${esc(p.name)}</span>
                    <span class="status-tag ${p.type === 'Exchange' ? 'info' : 'mod'}">${esc(p.type)}</span>
                  </div>
                  <div class="target-ex-sub tnum">${p.legsFound}/${state.slip.length} legs priced</div>
                  <div class="target-ex-payout tnum">${fmtMl(p.amOdds)} → $${p.payout.toFixed(2)}</div>
                </button>`;
            })
            .join('')}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        <button type="button" class="primary-btn" onclick="openParlayTransferModal('${esc(selectedPlatform?.key || 'kalshi')}', ${stake})">
          Transfer ${state.slip.length}-Leg Slip to ${esc(selectedPlatform?.name || 'Exchange')} ↗
        </button>
        <div style="display:flex;gap:8px;">
          <button type="button" class="secondary-btn" onclick="logSlipAsTrackedBet(${stake}, ${selectedPlatform ? selectedPlatform.amOdds : -110}, '${esc(selectedPlatform?.name || 'Parlay')}')">Log Parlay to Tracker</button>
          <button type="button" class="secondary-btn" style="width:auto;padding:0 14px;" onclick="clearSlip()">Clear</button>
        </div>
      </div>`;
  }

  window.selectTargetExchange = function (bookKey, stake = 25) {
    state.targetExchangeKey = bookKey;
    renderTrackerView();
    window.openParlayTransferModal(bookKey, stake);
  };

  function formatSlipCopyText(platform, stake) {
    const lines = [
      `AlignIQ ${state.slip.length}-Leg Slip — Target: ${platform.name} (${platform.type})`,
      `Stake: $${stake} | Combined: ${fmtMl(platform.amOdds)} (${platform.mult}x) | Est. Return: $${platform.payout.toFixed(2)}`,
      ...platform.legDetails.map((l, i) => `${i + 1}. [${l.league}] ${l.pick} (${fmtMl(l.targetMl)}) — ${l.matchup}`)
    ];
    return lines.join('\n');
  }

  window.copyFormattedParlaySlip = async function (bookKey, stake = 25) {
    const platforms = buildPlatformSlipMatrix(stake);
    const p = platforms.find((x) => x.key === bookKey) || platforms[0];
    if (!p) return;
    const text = formatSlipCopyText(p, stake);
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${state.slip.length}-leg slip for ${p.name}`);
    } catch {
      showToast('Clipboard unavailable — open legs below');
    }
  };

  window.launchParlayTransfer = async function (bookKey, stake = 25) {
    const platforms = buildPlatformSlipMatrix(stake);
    const p = platforms.find((x) => x.key === bookKey) || platforms[0];
    if (!p) return;
    try {
      await navigator.clipboard.writeText(formatSlipCopyText(p, stake));
    } catch {}
    const url = safeUrl(p.primaryLink) || safeUrl(p.meta.web);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      showToast(`Slip copied · Opening ${p.name}`);
    } else {
      showToast(`Slip copied for ${p.name}`);
    }
  };

  window.openParlayTransferModal = function (bookKey, stake = 25) {
    const modal = document.getElementById('transfer-modal');
    const title = document.getElementById('transfer-title');
    const body = document.getElementById('transfer-body');
    if (!modal || !body) return;

    const platforms = buildPlatformSlipMatrix(stake);
    const p = platforms.find((x) => x.key === bookKey) || platforms[0];
    if (!p) return;

    const storeAct = getStoreActionForBook(p.meta, p.primaryLink);
    if (title) title.textContent = `Transfer to ${p.name}`;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div class="dossier-card" style="border-color:var(--accent-border);">
          <div class="dossier-card-title">
            <span>${esc(p.name)} (${esc(p.type)})</span>
            <span class="edge-chip pos tnum">${fmtMl(p.amOdds)} · $${p.payout.toFixed(2)}</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);line-height:1.45;">
            Tapping <strong>Copy &amp; Open</strong> copies your formatted ${state.slip.length}-leg slip and launches ${esc(p.name)}. Use the per-leg deep links below to add each contract/pick in sequence when multi-leg cart injection is restricted by the platform.
          </div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;">
            <button type="button" class="primary-btn" style="flex:1;" onclick="launchParlayTransfer('${esc(p.key)}', ${stake})">Copy Slip &amp; Open ${esc(p.name)} ↗</button>
            <button type="button" class="secondary-btn" style="width:auto;padding:0 12px;" onclick="copyFormattedParlaySlip('${esc(p.key)}', ${stake})">Copy Only</button>
          </div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title"><span>Per-Leg Deep-Link Queue (${p.legDetails.length})</span></div>
          ${p.legDetails
            .map(
              (leg, idx) => `
              <div class="transfer-leg-row">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <span class="transfer-step-num tnum">${idx + 1}</span>
                  <div style="min-width:0;">
                    <div style="font-weight:800;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(leg.pick)}</div>
                    <div class="tnum" style="font-size:10.5px;color:var(--text-muted);">
                      ${esc(leg.league)} · ${esc(leg.matchup)} · ${fmtMl(leg.targetMl)} ${leg.pricedOnPlatform ? '(Live)' : '(Est.)'}
                    </div>
                  </div>
                </div>
                ${
                  safeUrl(leg.targetLink)
                    ? `<a class="mini-btn saved" style="text-decoration:none;flex-shrink:0;" href="${esc(leg.targetLink)}" target="_blank" rel="noopener noreferrer">Open Leg ↗</a>`
                    : `<span class="status-tag info">Manual</span>`
                }
              </div>`
            )
            .join('')}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          ${storeAct ? `<a class="get-app-btn" style="margin-top:0;padding:5px 10px;font-size:11px;" href="${esc(storeAct.url)}" target="_blank" rel="noopener noreferrer">Get ${esc(p.name)} (${esc(storeAct.label)}) ↗</a>` : '<span></span>'}
          <button type="button" class="mini-btn" onclick="closeModal('transfer-modal')">Done</button>
        </div>
      </div>`;

    modal.classList.add('open');
  };

  window.addPropToSlip = function (propId, gameId, league, matchup, pick, ml, book, link) {
    const idx = state.slip.findIndex((s) => s.id === propId);
    if (idx !== -1) {
      state.slip.splice(idx, 1);
      showToast('Removed prop from slip');
    } else {
      state.slip.push({
        id: propId,
        gameId,
        league,
        matchup,
        pick,
        ml: Number(ml) || -110,
        book: book || 'DFS',
        link: link || '',
        isProp: true
      });
      showToast('Added prop to parlay slip');
    }
    saveSlip();
    if (state.primaryView === 'props') renderPropsFeed();
    else if (state.primaryView === 'tracker') renderTrackerView();
  };

  window.toggleSlipLeg = function (gameId) {
    const idx = state.slip.findIndex((s) => s.id === gameId);
    if (idx !== -1) {
      state.slip.splice(idx, 1);
      showToast('Removed from slip');
    } else {
      const g = state.games.find((x) => x.id === gameId);
      if (!g) return;
      const card = resolveCardPickAndGrade(g);
      state.slip.push({
        id: g.id,
        gameId: g.id,
        league: g.league,
        matchup: `${g.away.abbr} ${g.isCombat || g.isEsports ? 'vs' : '@'} ${g.home.abbr}`,
        pick: `${card.pickedTeam.name} ML`,
        ml: card.bestOfferMl ?? -110,
        book: g.bestPickOffer?.book || 'Exchange',
        link: g.bestPickOffer?.link || '',
        isProp: false
      });
      showToast('Saved to parlay slip');
    }
    saveSlip();
    if (state.primaryView === 'slate') renderFeed();
    else if (state.primaryView === 'ev') renderEvFeed();
    else if (state.primaryView === 'tracker') renderTrackerView();
  };

  window.removeSlipLeg = function (idx) {
    state.slip.splice(idx, 1);
    saveSlip();
    renderTrackerView();
  };

  window.clearSlip = function () {
    state.slip = [];
    saveSlip();
    renderTrackerView();
  };

  window.logSlipAsTrackedBet = function (stake, odds, book) {
    if (!state.slip.length) return;
    const label = state.slip.map((l) => `${l.pick} (${fmtMl(l.ml)})`).join(' + ');
    state.bets.unshift({
      id: `parlay-${Date.now()}`,
      eventId: '',
      pick: `${state.slip.length}-Leg Parlay: ${label.slice(0, 75)}`,
      league: state.slip[0]?.league || 'MULTI',
      book,
      odds: Number(odds) || 250,
      stake: Number(stake) || 25,
      date: state.selectedDate || getTodayEtStr(0),
      status: 'OPEN',
      pnl: 0,
      clvPct: null
    });
    saveBets();
    showToast('Parlay logged to My Bets');
    switchTrackerTab('bets');
  };

  // --- MY EXCHANGES & DFS PLATFORMS MODAL ---

  window.openMyBooksModal = function () {
    const modal = document.getElementById('mybooks-modal');
    const body = document.getElementById('mybooks-body');
    if (!modal || !body) return;

    const entries = Object.values(BOOK_REGISTRY);
    body.innerHTML = `
      <div style="font-size:11.5px;color:var(--text-muted);line-height:1.4;">
        Select your active Prediction Exchanges (<code>us_ex</code>) &amp; DFS / Pick'em apps (<code>us_dfs</code>). Leave empty to show all supported platforms.
      </div>
      <div class="book-chip-grid">
        ${entries
          .map((b) => {
            const active = state.myBooks.includes(b.id);
            return `
              <button type="button" class="book-chip ${active ? 'active' : ''}" onclick="window.toggleMyBookSelection('${esc(b.id)}')">
                <span>
                  <strong>${esc(b.name)}</strong>
                  <span class="book-chip-type">${esc(b.type)}</span>
                </span>
                <span style="font-size:12px;font-weight:800;color:${active ? 'var(--accent)' : 'var(--text-dim)'};">${active ? 'ON' : '+'}</span>
              </button>`;
          })
          .join('')}
      </div>
      <div style="display:flex;gap:8px;margin-top:4px;">
        <button type="button" class="primary-btn" onclick="closeModal('mybooks-modal')">Done</button>
        <button type="button" class="secondary-btn" style="width:auto;padding:0 14px;" onclick="window.clearMyBooksSelection()">Reset All</button>
      </div>`;
    modal.classList.add('open');
  };

  window.toggleMyBookSelection = function (bookId) {
    const idx = state.myBooks.indexOf(bookId);
    if (idx !== -1) state.myBooks.splice(idx, 1);
    else state.myBooks.push(bookId);
    saveMyBooks();
    state.games.forEach((g) => computeGameScore(g));
    window.openMyBooksModal();
    renderCurrentPrimaryView();
  };

  window.clearMyBooksSelection = function () {
    state.myBooks = [];
    saveMyBooks();
    state.games.forEach((g) => computeGameScore(g));
    window.openMyBooksModal();
    renderCurrentPrimaryView();
  };

  // --- MATCHUP DETAIL MODAL ---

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
    state.healthTeamFilter = 'ALL';
    state.healthZoneFilter = 'ALL';

    const titleEl = document.getElementById('detail-title');
    if (titleEl) {
      titleEl.textContent = (g.isCombat || g.isEsports) ? `${g.away.name} vs ${g.home.name}` : `${g.away.name} @ ${g.home.name}`;
    }

    const rosBtn = document.getElementById('tab-ros-btn');
    if (rosBtn) rosBtn.textContent = g.isCombat ? 'Weight Cut' : g.isEsports ? 'Readiness' : 'Health';

    const scoutBtn = document.getElementById('tab-scouting-btn');
    if (scoutBtn) scoutBtn.textContent = g.isCombat ? 'Fighters' : 'Scouting';

    document.querySelectorAll('#detail-tabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === state.activeDetailTab);
    });

    const modal = document.getElementById('detail-modal');
    if (modal) modal.classList.add('open');

    fetchGameSummary(g).catch(() => {});
    window.AlignIQScouting?.prefetchGame?.(g);
    renderDetailTab();
  };

  function runViewTransition(fn) {
    try {
      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduced && typeof document.startViewTransition === 'function') {
        document.startViewTransition(() => fn());
        return;
      }
    } catch {}
    fn();
  }

  window.switchTab = function (tabName, btnEl) {
    runViewTransition(() => {
      destroyDetailCharts();
      state.activeDetailTab = tabName;
      document.querySelectorAll('#detail-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
      if (btnEl) btnEl.classList.add('active');
      renderDetailTab();
    });
  };

  async function renderDetailTab() {
    const body = document.getElementById('detail-body');
    const g = state.games.find((item) => item.id === state.selectedGameId);
    if (!body || !g) return;

    destroyDetailCharts();
    const tab = state.activeDetailTab;
    if (tab === 'odds') renderOddsTab(body, g);
    else if (tab === 'value') await renderValueTab(body, g);
    else if (tab === 'props') await renderPropsTab(body, g);
    else if (tab === 'scouting') {
      if (Scouting?.renderScoutingTab) {
        await Scouting.renderScoutingTab(body, g, state.scoutInitialSide);
      } else {
        body.innerHTML = '<div class="empty-card">Scouting module unavailable.</div>';
      }
    } else if (tab === 'trends') await renderModelEdgeTab(body, g);
    else if (tab === 'gem') renderSignalsTab(body, g);
    else if (tab === 'ros') await renderHealthTab(body, g);
    else if (tab === 'news') await renderNewsTab(body, g);
  }

  function renderOddsCellHtml(ml, link, isBest, teamLabel, bookName) {
    if (ml === null || ml === undefined) return '<span style="color:var(--text-dim);">—</span>';
    const cents = `${Scoring.americanToCents(ml)}¢`;
    const href = safeUrl(link);
    if (!href) {
      return `<span class="odds-link-btn ${isBest ? 'best' : ''}"><span>${fmtMl(ml)}</span><span class="odds-link-sub">${cents}</span></span>`;
    }
    return `
      <a class="odds-link-btn ${isBest ? 'best' : ''}" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="Open ${esc(teamLabel)} on ${esc(bookName)}">
        <span>${fmtMl(ml)} ↗</span>
        <span class="odds-link-sub">${cents}</span>
      </a>`;
  }

  function renderOddsTab(body, g) {
    const offers = getFilteredOffers(g);
    const platform = detectClientPlatform();
    const storeHint =
      platform === 'ios'
        ? 'Tap any price to open the Exchange or DFS app · Use App Store to install.'
        : platform === 'android'
          ? 'Tap any price to open the Exchange or DFS app · Use Play Store to install.'
          : 'Tap any contract price, spread, or total to open that Exchange or DFS platform.';

    const bestAwayStr = g.bestAway ? `${fmtMl(g.bestAway.ml)}` : '—';
    const bestHomeStr = g.bestHome ? `${fmtMl(g.bestHome.ml)}` : '—';
    const bestAwayCents = g.bestAway ? `${Math.round(Scoring.americanToImplied(g.bestAway.ml) * 100)}¢` : 'Pending';
    const bestHomeCents = g.bestHome ? `${Math.round(Scoring.americanToImplied(g.bestHome.ml) * 100)}¢` : 'Pending';
    let holdStr = '—';
    if (g.bestHome && g.bestAway) {
      const invSum = 1 / Scoring.americanToDecimal(g.bestHome.ml) + 1 / Scoring.americanToDecimal(g.bestAway.ml);
      holdStr = `${((invSum - 1) * 100).toFixed(2)}%`;
    }
    const pickedSideTeam = g.scored?.pick === 'home' ? g.home : g.away;
    const bestPickStr = g.bestPickOffer
      ? `Best price on our pick (${pickedSideTeam.short || pickedSideTeam.abbr}) is ${fmtMl(g.bestPickOffer.ml)} (${Math.round(Scoring.americanToImplied(g.bestPickOffer.ml) * 100)}¢) on ${g.bestPickOffer.book}.`
      : 'Waiting on live Exchange or DFS moneyline posting.';

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div class="metric-grid-4">
          <div class="metric-tile">
            <div class="metric-tile-lbl">Best ${esc(g.away.abbr)}</div>
            <div class="metric-tile-val tnum">${esc(bestAwayStr)}</div>
            <div class="metric-tile-sub">${esc(bestAwayCents)}${g.bestAway?.book ? ` · ${esc(g.bestAway.book)}` : ''}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Best ${esc(g.home.abbr)}</div>
            <div class="metric-tile-val tnum">${esc(bestHomeStr)}</div>
            <div class="metric-tile-sub">${esc(bestHomeCents)}${g.bestHome?.book ? ` · ${esc(g.bestHome.book)}` : ''}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Market Hold</div>
            <div class="metric-tile-val tnum">${esc(holdStr)}</div>
            <div class="metric-tile-sub">${offers.length} platform${offers.length === 1 ? '' : 's'}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Spread / O-U</div>
            <div class="metric-tile-val tnum" style="font-size:12.5px;">${esc(g.consensusSpread || 'PK')}</div>
            <div class="metric-tile-sub">${esc(g.consensusTotal || 'Total TBD')}</div>
          </div>
        </div>
        <div class="dense-takeaway">
          <div style="font-size:11.5px;color:var(--text);font-weight:700;">${esc(bestPickStr)}</div>
          <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">${esc(storeHint)}</div>
        </div>
        <div class="dossier-card" style="overflow-x:auto;">
          <div class="dossier-card-title">
            <span>Exchanges &amp; DFS (${offers.length})</span>
            <span style="font-size:10px;color:var(--text-muted);">¢ = Contract Price</span>
          </div>
          ${
            offers.length
              ? `<table class="data-table">
                  <thead>
                    <tr>
                      <th>Platform</th>
                      <th style="text-align:right;">${esc(g.away.abbr)}</th>
                      <th style="text-align:right;">${esc(g.home.abbr)}</th>
                      <th style="text-align:right;">Spread / O-U</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${offers
                      .map((o) => {
                        const isBestA = g.bestAway && o.awayMl === g.bestAway.ml;
                        const isBestH = g.bestHome && o.homeMl === g.bestHome.ml;
                        const storeAct = getStoreActionForBook(o.bookMeta, o.bookLink);
                        const spreadHref = safeUrl(o.spreadLink);
                        const totalHref = safeUrl(o.totalLink);
                        return `
                          <tr>
                            <td>
                              <strong>${esc(o.name)}</strong>
                              <div style="font-size:9.5px;color:var(--text-dim);">${esc(o.type)}</div>
                              ${storeAct ? `<a class="get-app-btn" href="${esc(storeAct.url)}" target="_blank" rel="noopener noreferrer">${esc(storeAct.label)} ↗</a>` : ''}
                            </td>
                            <td style="text-align:right;">${renderOddsCellHtml(o.awayMl, o.awayMlLink, isBestA, g.away.short, o.name)}</td>
                            <td style="text-align:right;">${renderOddsCellHtml(o.homeMl, o.homeMlLink, isBestH, g.home.short, o.name)}</td>
                            <td style="text-align:right;">
                              <div class="line-link-stack">
                                ${o.spread ? (spreadHref ? `<a class="line-link-btn" href="${esc(spreadHref)}" target="_blank" rel="noopener noreferrer">${esc(o.spread)} ↗</a>` : `<span class="line-link-btn">${esc(o.spread)}</span>`) : ''}
                                ${o.total ? (totalHref ? `<a class="line-link-btn" href="${esc(totalHref)}" target="_blank" rel="noopener noreferrer">${esc(o.total)} ↗</a>` : `<span class="line-link-btn">${esc(o.total)}</span>`) : ''}
                              </div>
                            </td>
                          </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>`
              : '<div style="color:var(--text-muted);padding:8px 0;">No active Exchange or DFS markets posted for this matchup.</div>'
          }
        </div>
      </div>`;
  }

  async function renderValueTab(body, g) {
    const summary = await fetchGameSummary(g);
    const pred = summary?.predictor;
    const sc = g.scored;
    const pickedTeam = sc.pick === 'home' ? g.home : g.away;

    let arbBanner = '';
    if (g.bestHome && g.bestAway) {
      const decH = Scoring.americanToDecimal(g.bestHome.ml);
      const decA = Scoring.americanToDecimal(g.bestAway.ml);
      const invSum = 1 / decH + 1 / decA;
      const holdPct = ((invSum - 1) * 100).toFixed(2);
      if (invSum < 1 && Scoring.isPlayableOdds(g.bestHome.ml) && Scoring.isPlayableOdds(g.bestAway.ml)) {
        const arbRoi = ((1 / invSum - 1) * 100).toFixed(2);
        arbBanner = `
          <div class="dossier-card" style="border-color:var(--accent-border);background:var(--accent-soft);">
            <div class="dossier-card-title" style="color:var(--accent);">Arbitrage Opportunity (+${arbRoi}% Gross)</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${safeUrl(g.bestAway.link) ? `<a class="arb-leg-link" href="${esc(g.bestAway.link)}" target="_blank" rel="noopener noreferrer">${esc(g.away.abbr)} ${fmtMl(g.bestAway.ml)} (${esc(g.bestAway.book)}) ↗</a>` : ''}
              ${safeUrl(g.bestHome.link) ? `<a class="arb-leg-link" href="${esc(g.bestHome.link)}" target="_blank" rel="noopener noreferrer">${esc(g.home.abbr)} ${fmtMl(g.bestHome.ml)} (${esc(g.bestHome.book)}) ↗</a>` : ''}
            </div>
          </div>`;
      } else {
        arbBanner = `
          <div style="font-size:11px;color:var(--text-muted);padding:0 2px;">
            Best-Line Hold: <strong>${holdPct}%</strong> · No-Vig Fair:
            ${esc(g.away.abbr)} <strong>${g.noVig.valid ? ((g.noVig.isThreeWay ? g.noVig.awayProb : g.noVig.awayTwoWayProb) * 100).toFixed(1) + '%' : '—'}</strong> vs
            ${esc(g.home.abbr)} <strong>${g.noVig.valid ? ((g.noVig.isThreeWay ? g.noVig.homeProb : g.noVig.homeTwoWayProb) * 100).toFixed(1) + '%' : '—'}</strong>
          </div>`;
      }
    }

    const bestBookImp = g.bestPickOffer ? Math.round(Scoring.americanToImplied(g.bestPickOffer.ml) * 1000) / 10 : null;
    const espnPickPct = pred ? Math.round(Number((sc.pick === 'home' ? pred.homeTeam?.gameProjection : pred.awayTeam?.gameProjection) || 0) * 10) / 10 : null;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div class="metric-grid-4">
          <div class="metric-tile">
            <div class="metric-tile-lbl">Model Conf</div>
            <div class="metric-tile-val tnum" style="color:var(--accent);">${esc(sc.confidence)}%</div>
            <div class="metric-tile-sub">${esc(pickedTeam.short || pickedTeam.name)}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Best Line</div>
            <div class="metric-tile-val tnum">${g.bestPickOffer ? fmtMl(g.bestPickOffer.ml) : '—'}</div>
            <div class="metric-tile-sub">${esc(g.bestPickOffer?.book || 'Pending')}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Net EV</div>
            <div class="metric-tile-val tnum" style="color:${g.evPct > 0 ? 'var(--accent)' : 'var(--text)'};">${fmtSigned(g.evPct, '%')}</div>
            <div class="metric-tile-sub">Fee-adjusted</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">1/4 Kelly</div>
            <div class="metric-tile-val tnum" style="color:var(--blue);">${esc(g.kellyUnits)}u</div>
            <div class="metric-tile-sub">$${esc(g.kellyDollars)} / $1k</div>
          </div>
        </div>
        <div class="dense-takeaway">
          <div style="font-size:11.5px;color:var(--text);line-height:1.45;">
            <strong>Plain-English Verdict:</strong> Model gives <strong>${esc(pickedTeam.short || pickedTeam.name)}</strong> a <strong class="tnum" style="color:var(--accent);">${esc(sc.confidence)}%</strong> win probability (${esc(sc.confidenceTier)})${
              bestBookImp !== null
                ? ` vs <strong class="tnum">${bestBookImp}%</strong> implied by the best line (${fmtMl(g.bestPickOffer.ml)} on ${esc(g.bestPickOffer.book)}) — a <strong class="tnum" style="color:${g.evPct > 0 ? 'var(--accent)' : 'var(--text)'};">${fmtSigned(g.evPct, '%')} Net EV</strong>.`
                : '. No posted book line yet — showing pure model probability.'
            }
          </div>
        </div>
        ${arbBanner}
        <button type="button" class="secondary-btn" onclick="openLogBetModal('${esc(g.id)}')">Log This Pick to Tracker</button>
        <div class="chart-panel">
          <div class="dossier-card-title" style="margin-bottom:6px;"><span>Probability Comparison (%)</span></div>
          <div class="chart-canvas-wrap"><canvas id="detail-odds-chart"></canvas></div>
        </div>
      </div>`;

    if (typeof Chart !== 'undefined') {
      const ctx = document.getElementById('detail-odds-chart');
      if (ctx) {
        const ax = chartAxisColors();
        const labels = ['Model Conf'];
        const values = [sc.pregameConfidence];
        const colors = ['#10b981'];
        if (g.fairPickProb != null) {
          labels.push('No-Vig Fair');
          values.push(Math.round(g.fairPickProb * 1000) / 10);
          colors.push('#38bdf8');
        }
        if (bestBookImp !== null) {
          labels.push('Market Implied');
          values.push(bestBookImp);
          colors.push('#f59e0b');
        }
        if (espnPickPct !== null && espnPickPct > 0) {
          labels.push('ESPN Pred');
          values.push(espnPickPct);
          colors.push('#a78bfa');
        }
        state.detailCharts.oddsProb = new Chart(ctx, {
          type: 'bar',
          data: { labels, datasets: [{ data: values, backgroundColor: colors, borderRadius: 6 }] },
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

  async function renderPropsTab(body, g) {
    body.innerHTML = '<div class="empty-card">Loading DFS (us_dfs) &amp; Exchange player props...</div>';
    const summary = await fetchGameSummary(g);
    const leadersHtml = renderEspnLeadersHtml(summary);

    const matchingPp = (state.prizePicksProps || []).filter((p) => {
      if (p.league !== g.league) return false;
      const hay = `${p.team} ${p.matchup} ${p.playerName}`.toLowerCase();
      return (
        teamsMatch(p.team, g.home.name) ||
        teamsMatch(p.team, g.away.name) ||
        hay.includes(g.home.abbr.toLowerCase()) ||
        hay.includes(g.away.abbr.toLowerCase()) ||
        g.isEsports ||
        g.isSpecialty ||
        g.isPeriod
      );
    }).slice(0, 16);

    const ppGameHtml = matchingPp.length
      ? `<div class="dossier-card" style="margin-bottom:10px;">
          <div class="dossier-card-title"><span>PrizePicks Live Props (${matchingPp.length})</span><span class="status-tag info">DFS</span></div>
          <table class="data-table">
            <thead><tr><th>Player</th><th>Stat</th><th style="text-align:right;">Line</th><th style="text-align:right;">Slip</th></tr></thead>
            <tbody>
              ${matchingPp
                .map((p) => {
                  const propPick = `${p.playerName} O ${p.lineScore} ${p.statType}${p.oddsType !== 'standard' ? ` (${p.oddsType.toUpperCase()})` : ''}`;
                  const inSlip = state.slip.some((s) => s.id === p.id);
                  const estMl = p.oddsType === 'demon' ? 145 : p.oddsType === 'goblin' ? -165 : -119;
                  return `<tr>
                    <td><strong>${esc(p.playerName)}</strong> ${renderPrizePicksTagHtml(p)}</td>
                    <td>${esc(p.statType)}</td>
                    <td style="text-align:right;" class="tnum"><strong>${esc(p.lineScore)}</strong></td>
                    <td style="text-align:right;"><button type="button" class="mini-btn ${inSlip ? 'saved' : ''}" onclick="addPropToSlip('${esc(p.id)}','${esc(g.id)}','${esc(g.league)}','${esc(`${g.away.abbr} vs ${g.home.abbr}`)}','${esc(propPick)}',${estMl},'PrizePicks','${esc(p.deepLink)}')">${inSlip ? 'In Slip' : '+ Slip'}</button></td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`
      : '';

    if (g.isCombat || g.isEsports || g.isSpecialty || g.isPeriod) {
      body.innerHTML =
        ppGameHtml ||
        `<div class="dossier-card"><div class="dossier-card-title">${esc(g.league)} Market Props</div><div style="font-size:11.5px;color:var(--text-muted);">Player/map props appear here when posted by supported DFS or exchange platforms. Use Scouting for matchup profiles.</div></div>`;
      return;
    }

    if (state.propsCache[g.id]) {
      body.innerHTML = state.propsCache[g.id] + leadersHtml;
      return;
    }

    let propsHtml = '';
    try {
      const evRes = await fetch(`https://api.the-odds-api.com/v4/sports/${g.oddsKey}/events`);
      const evList = evRes.ok ? await evRes.json() : [];
      const matched = matchOddsEvent(evList, g.home.name, g.away.name);
      if (matched) {
        const mDefs = PROP_MARKET_DEFS[g.sport] || PROP_MARKET_DEFS.basketball;
        const mktStr = mDefs.map((m) => m.key).join(',');
        const pRes = await fetch(`https://api.the-odds-api.com/v4/sports/${g.oddsKey}/events/${matched.id}/odds?regions=us_dfs,us_ex&markets=${mktStr}&oddsFormat=american&includeLinks=true&includeSids=true`);
        const pData = pRes.ok ? await pRes.json() : null;
        const bm = (pData?.bookmakers || []).find((b) => isSupportedPlatform(b.key, b.title)) || pData?.bookmakers?.[0];

        if (bm && Array.isArray(bm.markets) && bm.markets.length) {
          const meta = resolveBookMeta(bm.key, bm.title);
          const fallback = resolveDeepLink(bm.link, meta.web);
          propsHtml = `
            <div style="display:flex;flex-direction:column;gap:9px;margin-bottom:10px;">
              <div style="font-size:11px;color:var(--text-muted);">Source: <strong>${esc(meta.name)}</strong> (${esc(meta.type)}) · Tap prices to open slip</div>
              ${bm.markets
                .map((mkt) => {
                  const lbl = String(mkt.key || '').replace(/^player_|^batter_|^pitcher_/, '').replace(/_/g, ' ').toUpperCase();
                  const mFallback = resolveDeepLink(mkt.link, fallback);
                  const byPlayer = {};
                  for (const o of mkt.outcomes || []) {
                    const pn = o.description || o.name || 'Player';
                    if (!byPlayer[pn]) byPlayer[pn] = { point: o.point, over: null, overLink: '', under: null, underLink: '' };
                    const lnk = resolveDeepLink(o.link, mFallback);
                    if (String(o.name).toLowerCase() === 'under') {
                      byPlayer[pn].under = o.price;
                      byPlayer[pn].underLink = lnk;
                    } else {
                      byPlayer[pn].over = o.price;
                      byPlayer[pn].overLink = lnk;
                    }
                  }
                  return `
                    <div class="dossier-card">
                      <div class="dossier-card-title" style="color:var(--blue);">${esc(lbl)}</div>
                      <table class="data-table">
                        <thead><tr><th>Player</th><th style="text-align:right;">Line</th><th style="text-align:right;">Over</th><th style="text-align:right;">Under</th></tr></thead>
                        <tbody>
                          ${Object.entries(byPlayer)
                            .slice(0, 10)
                            .map(
                              ([pn, v]) => `
                              <tr>
                                <td><strong>${esc(pn)}</strong></td>
                                <td style="text-align:right;" class="tnum">${esc(v.point ?? '—')}</td>
                                <td style="text-align:right;">${v.over !== null ? (v.overLink ? `<a class="line-link-btn" style="color:var(--accent);border-color:var(--accent-border);" href="${esc(v.overLink)}" target="_blank" rel="noopener noreferrer">${fmtMl(v.over)} ↗</a>` : `<strong class="tnum" style="color:var(--accent);">${fmtMl(v.over)}</strong>`) : '—'}</td>
                                <td style="text-align:right;">${v.under !== null ? (v.underLink ? `<a class="line-link-btn" href="${esc(v.underLink)}" target="_blank" rel="noopener noreferrer">${fmtMl(v.under)} ↗</a>` : `<span class="tnum">${fmtMl(v.under)}</span>`) : '—'}</td>
                              </tr>`
                            )
                            .join('')}
                        </tbody>
                      </table>
                    </div>`;
                })
                .join('')}
            </div>`;
        }
      }
    } catch {}

    if (!propsHtml) {
      propsHtml = '<div class="dossier-card" style="margin-bottom:10px;"><div class="dossier-card-title">DFS &amp; Exchange Player Props</div><div style="font-size:11.5px;color:var(--text-muted);">DFS prop lines have not posted yet for this matchup. Season leaders are shown below.</div></div>';
    }

    state.propsCache[g.id] = propsHtml;
    body.innerHTML = ppGameHtml + propsHtml + leadersHtml;
  }

  function renderEspnLeadersHtml(summary) {
    const leaders = Array.isArray(summary?.leaders) ? summary.leaders : [];
    if (!leaders.length) return '';
    return `
      <div class="dossier-card">
        <div class="dossier-card-title"><span>Season Statistical Leaders</span></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;">
          ${leaders
            .map((tb) => {
              const tName = tb.team?.shortDisplayName || tb.team?.displayName || 'Team';
              const cats = (tb.leaders || []).slice(0, 3);
              return `
                <div style="background:var(--bg);border:1px solid var(--border);border-radius:9px;padding:8px;">
                  <div style="font-weight:800;margin-bottom:5px;color:var(--blue);">${esc(tName)}</div>
                  ${cats
                    .map((cat) => {
                      const top = cat.leaders?.[0];
                      if (!top) return '';
                      const pn = top.athlete?.displayName || '';
                      const pos = top.athlete?.position?.abbreviation || '';
                      return `<div style="display:flex;justify-content:space-between;gap:6px;padding:3px 0;font-size:11px;">
                        <span>${esc(pn)} ${pos ? `<span style="color:var(--text-dim);">(${esc(pos)})</span>` : ''}</span>
                        <strong class="tnum">${esc(top.displayValue || '')} ${esc(cat.shortDisplayName || '')}</strong>
                      </div>`;
                    })
                    .join('')}
                </div>`;
            })
            .join('')}
        </div>
      </div>`;
  }

  // --- TRANSPARENT PER-SPORT FACTOR BREAKDOWN IN MODEL EDGE (#2) ---

  async function renderModelEdgeTab(body, g) {
    const sc = g.scored;
    const p = sc.pillars;
    const w = sc.weightsUsed;
    const pickedTeam = sc.pick === 'home' ? g.home : g.away;
    const profile = Scoring?.getSportFactorProfile ? Scoring.getSportFactorProfile(g.league) : null;
    const aBd = g.awayRosBreakdown || { factors: [], adjustments: {} };
    const hBd = g.homeRosBreakdown || { factors: [], adjustments: {} };

    const factorMap = new Map();
    for (const f of aBd.factors || []) {
      factorMap.set(f.key, { label: f.label, weightPct: f.effective_weight_pct, awayVal: f.display_value, homeVal: '—' });
    }
    for (const f of hBd.factors || []) {
      const existing = factorMap.get(f.key);
      if (existing) {
        existing.homeVal = f.display_value;
      } else {
        factorMap.set(f.key, { label: f.label, weightPct: f.effective_weight_pct, awayVal: '—', homeVal: f.display_value });
      }
    }
    const factorRows = Array.from(factorMap.values());

    const noVigAway = g.noVig?.valid
      ? `${((g.noVig.isThreeWay ? g.noVig.awayProb : g.noVig.awayTwoWayProb) * 100).toFixed(1)}%`
      : '—';
    const noVigHome = g.noVig?.valid
      ? `${((g.noVig.isThreeWay ? g.noVig.homeProb : g.noVig.homeTwoWayProb) * 100).toFixed(1)}%`
      : '—';

    const h2hDiff = Math.round(((p.homeWeighted?.h2h || 0) - (p.awayWeighted?.h2h || 0)) * 10) / 10;
    const rosDiff = Math.round(((p.homeWeighted?.ros || 0) - (p.awayWeighted?.ros || 0)) * 10) / 10;
    const dominantPillar = Math.abs(h2hDiff) >= Math.abs(rosDiff) ? `Market (${w.h2h}%)` : `Factors (${w.ros}%)`;
    const dominantTeam = Math.abs(h2hDiff) >= Math.abs(rosDiff)
      ? (h2hDiff >= 0 ? g.home.abbr : g.away.abbr)
      : (rosDiff >= 0 ? g.home.abbr : g.away.abbr);
    const compMargin = Math.round(Math.abs((sc.homeScore || 0) - (sc.awayScore || 0)) * 10) / 10;
    const pillarsAgree = (h2hDiff >= 0 && rosDiff >= 0) || (h2hDiff <= 0 && rosDiff <= 0);

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div class="metric-grid-4">
          <div class="metric-tile">
            <div class="metric-tile-lbl">Model Pick</div>
            <div class="metric-tile-val tnum" style="color:var(--accent);">${esc(sc.confidence)}%</div>
            <div class="metric-tile-sub">${esc(pickedTeam.abbr)} · ${esc(sc.confidenceTier)}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Score Margin</div>
            <div class="metric-tile-val tnum">+${esc(compMargin)}</div>
            <div class="metric-tile-sub">${esc(g.away.abbr)} ${esc(sc.awayScore)} vs ${esc(g.home.abbr)} ${esc(sc.homeScore)}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Top Driver</div>
            <div class="metric-tile-val" style="font-size:12px;color:var(--blue);">${esc(dominantPillar)}</div>
            <div class="metric-tile-sub">Leans ${esc(dominantTeam)}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Consensus</div>
            <div class="metric-tile-val" style="font-size:12px;color:${pillarsAgree ? 'var(--accent)' : 'var(--amber)'};">${pillarsAgree ? 'Unanimous' : 'Split'}</div>
            <div class="metric-tile-sub">${esc(sc.sportProfile || profile?.profile_key || 'DEFAULT')}</div>
          </div>
        </div>

        <div class="dense-takeaway">
          <div style="font-size:11.5px;color:var(--text);line-height:1.45;">
            <strong>Why ${esc(pickedTeam.short || pickedTeam.name)}:</strong> ${pillarsAgree ? 'Both Market Odds and Sport Factors agree' : 'Pillars are split, resolved by weighted margin'} (${w.h2h}% Market / ${w.ros}% Factors${w.gem > 0 ? ` / ${w.gem}% Alt` : ''}).
            No-Vig Fair: <strong class="tnum">${esc(g.away.abbr)} ${noVigAway}</strong> vs <strong class="tnum">${esc(g.home.abbr)} ${noVigHome}</strong>.
          </div>
          <div style="font-size:10.5px;color:var(--text-dim);margin-top:3px;">Gate: ${esc(sc.dogGateReason)}</div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>${esc(g.league)} Outcome-Driving Factors</span>
            <span class="status-tag info">${esc(profile?.matchup_edge_label || 'Sport Tuned')}</span>
          </div>
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>Factor</th><th style="text-align:right;">Wt</th><th style="text-align:right;">${esc(g.away.abbr)}</th><th style="text-align:right;">${esc(g.home.abbr)}</th></tr></thead>
              <tbody>
                ${factorRows
                  .map(
                    (r) => `
                    <tr>
                      <td><strong>${esc(r.label)}</strong></td>
                      <td style="text-align:right;color:var(--blue);" class="tnum">${esc(r.weightPct)}%</td>
                      <td style="text-align:right;" class="tnum">${esc(r.awayVal)}</td>
                      <td style="text-align:right;" class="tnum">${esc(r.homeVal)}</td>
                    </tr>`
                  )
                  .join('')}
                <tr>
                  <td><strong>Venue / Rest / Injury Adj</strong></td>
                  <td style="text-align:right;color:var(--text-dim);" class="tnum">Sit.</td>
                  <td style="text-align:right;" class="tnum">${fmtSigned(Math.round(((aBd.adjustments?.home_bonus || 0) + (aBd.adjustments?.b2b_penalty || 0) + (aBd.adjustments?.injury_penalty || 0)) * 10) / 10)}</td>
                  <td style="text-align:right;" class="tnum">${fmtSigned(Math.round(((hBd.adjustments?.home_bonus || 0) + (hBd.adjustments?.b2b_penalty || 0) + (hBd.adjustments?.injury_penalty || 0)) * 10) / 10)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="chart-panel">
          <div class="dossier-card-title" style="margin-bottom:6px;"><span>Weighted Pillar Attribution</span></div>
          <div class="chart-canvas-wrap"><canvas id="detail-pillar-chart"></canvas></div>
        </div>

        <div class="resource-grid">
          <a class="resource-link" href="${esc(safeUrl(g.gamecastUrl))}" target="_blank" rel="noopener noreferrer"><span>Match Center</span><span>↗</span></a>
          <a class="resource-link" href="${esc(safeUrl(g.leagueMeta?.stand))}" target="_blank" rel="noopener noreferrer"><span>${esc(g.league)} Standings</span><span>↗</span></a>
        </div>
      </div>`;

    if (typeof Chart !== 'undefined') {
      const ctx = document.getElementById('detail-pillar-chart');
      if (ctx) {
        const ax = chartAxisColors();
        const labels = [`Market (${w.h2h}%)`, `Sport Factors (${w.ros}%)`];
        const aData = [p.awayWeighted.h2h, p.awayWeighted.ros];
        const hData = [p.homeWeighted.h2h, p.homeWeighted.ros];
        if (w.gem > 0) {
          labels.push(`Signals (${w.gem}%)`);
          aData.push(p.awayWeighted.gem);
          hData.push(p.homeWeighted.gem);
        }
        state.detailCharts.edgePillars = new Chart(ctx, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              { label: g.away.short || g.away.abbr, data: aData, backgroundColor: '#38bdf8', borderRadius: 5 },
              { label: g.home.short || g.home.abbr, data: hData, backgroundColor: '#10b981', borderRadius: 5 }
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

  // --- AUDITED 4-CIPHER GEMATRIA SIGNALS TAB (#5) ---

  function renderSignalsTab(body, g) {
    const dm = getDateNumerology(g.date);
    const renderTeamCard = (team, sig) => {
      const c = sig.ciphers || {};
      const r = c.roots || {};
      const cells = [
        { label: 'Eng Ordinal', cipherName: 'English Ordinal', val: c.english_ordinal ?? 0, root: r.english_ordinal ?? 0 },
        { label: 'Full Red.', cipherName: 'Full Reduction', val: c.full_reduction ?? 0, root: r.full_reduction ?? 0 },
        { label: 'Rev Ordinal', cipherName: 'Reverse Ordinal', val: c.reverse_ordinal ?? 0, root: r.reverse_ordinal ?? 0 },
        { label: 'Rev Red.', cipherName: 'Reverse Full Reduction', val: c.reverse_full_reduction ?? 0, root: r.reverse_full_reduction ?? 0 }
      ];
      return `
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>${esc(team.name)}</span>
            <span class="edge-chip tnum">${esc(sig.score)} / 100</span>
          </div>
          <div style="font-size:10px;color:var(--text-dim);">Sanitized Letters: <code>${esc(c.clean_text || '')}</code> (${c.letter_count || 0})</div>
          <div class="cipher-grid">
            ${cells
              .map(
                (cell) => `
                <div class="cipher-cell ${sig.hitCiphers?.has(cell.cipherName) ? 'hit' : ''}">
                  <strong class="tnum">${cell.val}</strong>
                  <span>${cell.label}</span>
                  <span class="tnum" style="display:block;font-size:9px;color:var(--blue);">Root ${cell.root}</span>
                </div>`
              )
              .join('')}
          </div>
          <div style="font-size:11px;color:var(--text-muted);line-height:1.45;">
            ${
              (sig.matches || []).length
                ? sig.matches.map((m) => `<strong>${esc(m.cipher)} (${m.value})</strong> → ${esc(m.target)} (+${m.points})`).join('<br />')
                : 'No exact date, life-path, master-number, or venue cipher matches.'
            }
          </div>
        </div>`;
    };

    const aSigScore = g.awaySignals?.score ?? 0;
    const hSigScore = g.homeSignals?.score ?? 0;
    const sigLean = aSigScore === hSigScore ? 'Even' : hSigScore > aSigScore ? `${g.home.abbr} +${hSigScore - aSigScore}` : `${g.away.abbr} +${aSigScore - hSigScore}`;
    const altWt = g.scored?.weightsUsed?.gem || 0;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div class="metric-grid-4">
          <div class="metric-tile">
            <div class="metric-tile-lbl">${esc(g.away.abbr)} Signal</div>
            <div class="metric-tile-val tnum">${esc(aSigScore)}</div>
            <div class="metric-tile-sub">${(g.awaySignals?.matches || []).length} hits</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">${esc(g.home.abbr)} Signal</div>
            <div class="metric-tile-val tnum">${esc(hSigScore)}</div>
            <div class="metric-tile-sub">${(g.homeSignals?.matches || []).length} hits</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Signal Edge</div>
            <div class="metric-tile-val tnum" style="color:var(--blue);font-size:12px;">${esc(sigLean)}</div>
            <div class="metric-tile-sub">4-Cipher Sum</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Model Weight</div>
            <div class="metric-tile-val tnum">${esc(altWt)}%</div>
            <div class="metric-tile-sub">${altWt > 0 ? 'Alt Mode ON' : 'Core Mode (Info)'}</div>
          </div>
        </div>
        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Canonical Date Numerology · ${esc(dm.date)}</span>
            <span class="status-tag info tnum">Life Path ${dm.life_path}</span>
          </div>
          <div class="metric-grid-3">
            <div class="metric-tile"><div class="metric-tile-lbl">Full (M+D+C+YY)</div><div class="metric-tile-val tnum">${dm.full_date_num}</div></div>
            <div class="metric-tile"><div class="metric-tile-lbl">Short (M+D+YY)</div><div class="metric-tile-val tnum">${dm.short_date_num}</div></div>
            <div class="metric-tile"><div class="metric-tile-lbl">Digit Sum</div><div class="metric-tile-val tnum">${dm.digit_sum} / ${dm.short_digit_sum}</div></div>
          </div>
          <div style="font-size:10.5px;color:var(--text-muted);" class="tnum">
            Day of Year: <strong>${dm.day_of_year}</strong> · Days Remaining: <strong>${dm.days_remaining}</strong> · Master Numbers Preserved: <strong>11, 22, 33</strong>
          </div>
        </div>
        ${renderTeamCard(g.away, g.awaySignals)}
        ${renderTeamCard(g.home, g.homeSignals)}
      </div>`;
  }

  function extractEspnInjuries(summary, g) {
    const rawGroups = Array.isArray(summary?.injuries) ? summary.injuries : [];
    const list = [];
    rawGroups.forEach((grp) => {
      const tObj = grp.team || {};
      const tid = String(tObj.id || '');
      const tabbr = String(tObj.abbreviation || '').toUpperCase();
      const side = tid === g.home.id || tabbr === g.home.abbr ? 'home' : tid === g.away.id || tabbr === g.away.abbr ? 'away' : 'other';
      const teamLabel = side === 'home' ? g.home.short : side === 'away' ? g.away.short : tObj.displayName || '';
      (grp.injuries || []).forEach((inj) => {
        const ath = inj.athlete || {};
        const detail = String(inj.shortComment || inj.longComment || inj.details?.detail || inj.details?.type || 'Injury report').trim();
        const combined = `${detail} ${inj.details?.type || ''} ${inj.details?.location || ''}`;
        const zone = BODY_ZONES.find((z) => z.re.test(combined)) || { id: 'other', label: 'General / Undisclosed' };
        list.push({
          side,
          teamLabel,
          name: ath.displayName || ath.shortName || 'Player',
          pos: ath.position?.abbreviation || '',
          status: String(inj.status || inj.type?.description || 'Questionable').trim(),
          detail,
          zoneId: zone.id,
          zoneLabel: zone.label
        });
      });
    });
    return list;
  }

  function renderBodyMapSvg(injuries) {
    const counts = {};
    injuries.forEach((i) => { counts[i.zoneId] = (counts[i.zoneId] || 0) + 1; });
    const markers = BODY_ZONES.map((z) => {
      const cnt = counts[z.id] || 0;
      const active = state.healthZoneFilter === z.id;
      const fill = cnt > 0 ? (active ? '#10b981' : '#ef4444') : '#334155';
      const r = cnt > 0 ? 8 : 5;
      return `
        <g style="cursor:pointer;" onclick="setHealthZoneFilter('${z.id}')">
          ${cnt > 0 ? `<circle cx="${z.cx}" cy="${z.cy}" r="${r + 4}" fill="${fill}" opacity="0.24" />` : ''}
          <circle cx="${z.cx}" cy="${z.cy}" r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="1.3" />
          ${cnt > 0 ? `<text x="${z.cx}" y="${z.cy + 3.5}" text-anchor="middle" fill="#ffffff" font-size="9" font-weight="900">${cnt}</text>` : ''}
        </g>`;
    }).join('');

    return `
      <svg viewBox="0 0 140 205" style="width:124px;height:184px;flex-shrink:0;" aria-label="Injury body map">
        <g fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-width="1.5" stroke-linejoin="round">
          <circle cx="70" cy="24" r="14" />
          <path d="M52,44 L88,44 L96,102 L86,106 L82,66 L82,118 L58,118 L58,66 L54,106 L44,102 Z" />
          <path d="M58,118 L68,118 L65,190 L53,190 Z" />
          <path d="M72,118 L82,118 L87,190 L75,190 Z" />
        </g>
        ${markers}
      </svg>`;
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
    if (g.isCombat || g.isEsports) {
      body.innerHTML = `
        <div class="dossier-card" style="font-size:12px;">
          <div class="dossier-card-title"><span>${esc(g.league)} Matchup Readiness</span></div>
          <div class="injury-row"><div><strong>${esc(g.away.name)}</strong><div style="font-size:10.5px;color:var(--text-muted);">${esc(g.away.record)}</div></div><span class="status-tag ok">Active</span></div>
          <div class="injury-row"><div><strong>${esc(g.home.name)}</strong><div style="font-size:10.5px;color:var(--text-muted);">${esc(g.home.record)}</div></div><span class="status-tag ok">Active</span></div>
        </div>`;
      return;
    }

    body.innerHTML = '<div class="empty-card">Loading injury reports &amp; body map...</div>';
    const summary = await fetchGameSummary(g);
    const allInj = extractEspnInjuries(summary, g).sort((a, b) => {
      const rank = (s) => (/out|ir|suspend/i.test(s) ? 0 : /doubt/i.test(s) ? 1 : /quest|gtd|day-to-day/i.test(s) ? 2 : 3);
      return rank(a.status) - rank(b.status);
    });
    const awayOut = allInj.filter((i) => i.side === 'away' && /out|ir|suspend|doubt/i.test(i.status)).length;
    const homeOut = allInj.filter((i) => i.side === 'home' && /out|ir|suspend|doubt/i.test(i.status)).length;
    const teamInj = state.healthTeamFilter === 'ALL' ? allInj : allInj.filter((i) => i.side === state.healthTeamFilter);
    const visInj = state.healthZoneFilter === 'ALL' ? teamInj : teamInj.filter((i) => i.zoneId === state.healthZoneFilter);
    const prof = Scoring?.getSportFactorProfile ? Scoring.getSportFactorProfile(g.league) : state.runtimeTunables;
    const restVerdict = g.awayB2b && !g.homeB2b
      ? `${g.home.abbr} Rest Edge`
      : g.homeB2b && !g.awayB2b
        ? `${g.away.abbr} Rest Edge`
        : g.homeB2b && g.awayB2b
          ? 'Both on B2B'
          : 'Both Rested';
    const healthEdgeStr = awayOut === homeOut
      ? 'Even availability impact.'
      : awayOut > homeOut
        ? `${g.home.abbr} healthier (${awayOut} vs ${homeOut} key absences).`
        : `${g.away.abbr} healthier (${homeOut} vs ${awayOut} key absences).`;

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div class="metric-grid-4">
          <div class="metric-tile">
            <div class="metric-tile-lbl">${esc(g.away.abbr)} Out/IR</div>
            <div class="metric-tile-val tnum" style="color:${awayOut > 0 ? 'var(--red)' : 'var(--accent)'};">${awayOut}</div>
            <div class="metric-tile-sub">${g.awayB2b ? `B2B (-${prof.b2b_penalty})` : 'Rested'}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">${esc(g.home.abbr)} Out/IR</div>
            <div class="metric-tile-val tnum" style="color:${homeOut > 0 ? 'var(--red)' : 'var(--accent)'};">${homeOut}</div>
            <div class="metric-tile-sub">${g.homeB2b ? `B2B (-${prof.b2b_penalty})` : 'Rested'}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Rest Edge</div>
            <div class="metric-tile-val" style="font-size:11.5px;color:var(--blue);">${esc(restVerdict)}</div>
            <div class="metric-tile-sub">Schedule spot</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Total Listed</div>
            <div class="metric-tile-val tnum">${allInj.length}</div>
            <div class="metric-tile-sub">Active report</div>
          </div>
        </div>
        <div class="dense-takeaway">
          <div style="font-size:11.5px;color:var(--text);"><strong>Health Takeaway:</strong> ${esc(healthEdgeStr)}</div>
        </div>
        <div class="dossier-card">
          <div class="dossier-card-title"><span>Rest &amp; Split Context</span></div>
          <div class="metric-grid-4" style="grid-template-columns:1fr 1fr;">
            <div class="metric-tile">
              <div class="metric-tile-lbl">${esc(g.away.abbr)} (Away)</div>
              <div class="metric-tile-val tnum" style="font-size:13px;">${esc(g.away.record)}</div>
              <div class="metric-tile-sub">${esc(g.away.split || 'Road')} · ${g.awayB2b ? `B2B (-${prof.b2b_penalty})` : 'Rested'}</div>
            </div>
            <div class="metric-tile">
              <div class="metric-tile-lbl">${esc(g.home.abbr)} (Home)</div>
              <div class="metric-tile-val tnum" style="font-size:13px;">${esc(g.home.record)}</div>
              <div class="metric-tile-sub">${esc(g.home.split || 'Home')} · ${g.homeB2b ? `B2B (-${prof.b2b_penalty})` : 'Rested'}</div>
            </div>
          </div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title">
            <span>Injury Body Map (${teamInj.length})</span>
            <div style="display:flex;gap:4px;">
              <button type="button" class="mini-btn ${state.healthTeamFilter === 'ALL' ? 'saved' : ''}" style="height:24px;font-size:10px;" onclick="setHealthTeamFilter('ALL')">Both</button>
              <button type="button" class="mini-btn ${state.healthTeamFilter === 'away' ? 'saved' : ''}" style="height:24px;font-size:10px;" onclick="setHealthTeamFilter('away')">${esc(g.away.abbr)}</button>
              <button type="button" class="mini-btn ${state.healthTeamFilter === 'home' ? 'saved' : ''}" style="height:24px;font-size:10px;" onclick="setHealthTeamFilter('home')">${esc(g.home.abbr)}</button>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            ${renderBodyMapSvg(teamInj)}
            <div style="flex:1;min-width:165px;display:flex;flex-direction:column;gap:5px;">
              <div style="font-size:11px;color:var(--text-muted);">Tap a highlighted zone to filter affected players.</div>
              ${state.healthZoneFilter !== 'ALL' ? `<button type="button" class="mini-btn saved" style="width:fit-content;" onclick="setHealthZoneFilter('ALL')">Clear Zone ×</button>` : ''}
              <a class="resource-link" href="${esc(safeUrl(g.leagueMeta?.stand))}" target="_blank" rel="noopener noreferrer">${esc(g.league)} Standings &amp; Splits ↗</a>
            </div>
          </div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title"><span>Reported Injuries (${visInj.length})</span></div>
          ${
            visInj.length
              ? visInj
                  .slice(0, 14)
                  .map((inj) => {
                    const cls = /out|ir|suspend|doubt/i.test(inj.status) ? 'out' : /quest|day-to-day|gtd/i.test(inj.status) ? 'q' : 'ok';
                    return `
                      <div class="injury-row">
                        <div>
                          <strong>${esc(inj.name)}</strong>
                          <span style="font-size:10px;color:var(--blue);font-weight:700;"> · ${esc(inj.teamLabel)} ${inj.pos ? `(${esc(inj.pos)})` : ''}</span>
                          <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">${esc(inj.zoneLabel)} — ${esc(inj.detail)}</div>
                        </div>
                        <span class="status-tag ${cls}">${esc(inj.status)}</span>
                      </div>`;
                  })
                  .join('')
              : '<div style="font-size:11.5px;color:var(--text-muted);">No injuries reported on this filter.</div>'
          }
        </div>
      </div>`;
  }

  async function renderNewsTab(body, g) {
    body.innerHTML = '<div class="empty-card">Loading matchup context &amp; wire stories...</div>';
    const summary = await fetchGameSummary(g);

    const teamTokens = [
      g.away.short, g.away.name, g.home.short, g.home.name
    ]
      .map((s) => String(s || '').toLowerCase().trim())
      .filter((s) => s.length >= 4);

    const matchesMatchup = (text) => {
      const low = String(text || '').toLowerCase();
      return teamTokens.some((tok) => low.includes(tok));
    };

    const rawArts = [];
    if (summary?.article?.headline) {
      rawArts.push({
        headline: summary.article.headline,
        description: summary.article.description || '',
        url: summary.article.links?.web?.href || g.gamecastUrl
      });
    }
    for (const art of summary?.news?.articles || []) {
      if (art?.headline && !rawArts.some((x) => x.headline === art.headline)) {
        rawArts.push({
          headline: art.headline,
          description: art.description || '',
          url: art.links?.web?.href || g.gamecastUrl
        });
      }
    }

    const filteredArts = rawArts.filter((a) => matchesMatchup(`${a.headline} ${a.description}`));
    const qNews = encodeURIComponent(`${g.away.name} ${g.home.name} ${g.league}`);

    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div class="metric-grid-4">
          <div class="metric-tile">
            <div class="metric-tile-lbl">Status / Tip</div>
            <div class="metric-tile-val" style="font-size:12px;">${esc(g.statusDetail || 'Scheduled')}</div>
            <div class="metric-tile-sub">${esc(g.date)}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">${esc(g.away.abbr)} Record</div>
            <div class="metric-tile-val tnum" style="font-size:12.5px;">${esc(g.away.record || '—')}</div>
            <div class="metric-tile-sub">${esc(g.away.split || 'Road')}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">${esc(g.home.abbr)} Record</div>
            <div class="metric-tile-val tnum" style="font-size:12.5px;">${esc(g.home.record || '—')}</div>
            <div class="metric-tile-sub">${esc(g.home.split || 'Home')}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-tile-lbl">Market Line</div>
            <div class="metric-tile-val tnum" style="font-size:12px;">${esc(g.consensusSpread || 'PK')}</div>
            <div class="metric-tile-sub">${esc(g.consensusTotal || 'Total TBD')}</div>
          </div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title"><span>Venue, Broadcast &amp; Situational Context</span></div>
          <div class="dense-grid-2">
            <div><span style="color:var(--text-dim);">Venue / Series:</span> <strong>${esc(g.venue || 'TBD')}</strong></div>
            <div><span style="color:var(--text-dim);">Broadcast:</span> <strong>${esc(g.broadcast || 'Local / Stream')}</strong></div>
            <div><span style="color:var(--text-dim);">${esc(g.away.abbr)} Rest:</span> <strong>${g.awayB2b ? 'Back-to-Back' : 'Rested'}</strong></div>
            <div><span style="color:var(--text-dim);">${esc(g.home.abbr)} Rest:</span> <strong>${g.homeB2b ? 'Back-to-Back' : 'Rested'}</strong></div>
          </div>
        </div>

        <div class="dossier-card">
          <div class="dossier-card-title"><span>Team Coverage (${filteredArts.length})</span></div>
          ${
            filteredArts.length
              ? filteredArts
                  .slice(0, 5)
                  .map(
                    (a) => `
                    <a href="${esc(safeUrl(a.url) || g.gamecastUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;background:var(--bg);border:1px solid var(--border);border-radius:9px;padding:9px;color:var(--text);">
                      <div style="font-weight:800;font-size:12px;color:var(--blue);">${esc(a.headline)} ↗</div>
                      ${a.description ? `<div style="font-size:11px;color:var(--text-muted);margin-top:3px;">${esc(a.description)}</div>` : ''}
                    </a>`
                  )
                  .join('')
              : '<div style="font-size:11.5px;color:var(--text-muted);">No team-specific wire stories posted for this matchup yet.</div>'
          }
        </div>

        <div class="resource-grid">
          <a class="resource-link" href="${esc(safeUrl(g.gamecastUrl))}" target="_blank" rel="noopener noreferrer"><span>Match Center</span><span>↗</span></a>
          <a class="resource-link" href="${esc(safeUrl(g.boxscoreUrl))}" target="_blank" rel="noopener noreferrer"><span>Boxscore</span><span>↗</span></a>
          <a class="resource-link" href="${esc(safeUrl(g.leagueMeta?.stand))}" target="_blank" rel="noopener noreferrer"><span>Standings</span><span>↗</span></a>
          <a class="resource-link" href="https://news.google.com/search?q=${qNews}" target="_blank" rel="noopener noreferrer"><span>Team News</span><span>↗</span></a>
        </div>
      </div>`;
  }

  // --- SOURCES, SHARE, CALCULATORS, NUMEROLOGY, SCANNER & SETTINGS ---

  window.openSourceBox = function (gameId) {
    const g = state.games.find((item) => item.id === gameId);
    const pop = document.getElementById('source-popover');
    const title = document.getElementById('source-box-title');
    const list = document.getElementById('source-box-list');
    if (!g || !pop || !list) return;
    const qNews = encodeURIComponent(`${g.away.name} ${g.home.name} ${g.league}`);
    if (title) title.textContent = `${g.away.abbr} ${g.isCombat || g.isEsports ? 'vs' : '@'} ${g.home.abbr} · Sources`;
    list.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:7px;padding:12px;font-size:12px;">
        <a href="${esc(safeUrl(g.gamecastUrl))}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">Match Center ↗</a>
        <a href="${esc(safeUrl(g.boxscoreUrl))}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">Boxscore / Stats ↗</a>
        <a href="${esc(safeUrl(g.leagueMeta?.stand))}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">${esc(g.league)} Standings ↗</a>
        <a href="https://news.google.com/search?q=${qNews}" target="_blank" rel="noopener noreferrer" class="drawer-item" style="text-decoration:none;">Team News Search ↗</a>
      </div>`;
    pop.classList.add('open');
  };

  window.closeSourceBox = function () {
    document.getElementById('source-popover')?.classList.remove('open');
  };

  window.shareSelectedGame = async function () {
    const g = state.games.find((item) => item.id === state.selectedGameId);
    if (!g) return;
    const card = resolveCardPickAndGrade(g);
    if (window.AlignIQPro?.shareMatchupCard) {
      const ok = await window.AlignIQPro.shareMatchupCard(g, card);
      if (ok) return;
    }
    const text = `AlignIQ (${g.league}): ${g.away.name} ${g.isCombat || g.isEsports ? 'vs' : '@'} ${g.home.name} — Pick: ${card.pickedTeam.name} (${card.confidence}% CONF)`;
    if (navigator.share) {
      try { await navigator.share({ title: 'AlignIQ Projection', text, url: g.gamecastUrl }); return; } catch {}
    }
    try { await navigator.clipboard.writeText(text); showToast('Copied projection'); } catch {}
  };

  window.openToolsModal = function (tab = 'calc') {
    state.activeToolsTab = tab;
    document.getElementById('tools-modal')?.classList.add('open');
    ['calc', 'conv', 'slip'].forEach((t) => {
      document.getElementById(`tool-tab-${t}`)?.classList.toggle('active', t === tab);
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
        body.innerHTML = '<div class="empty-card">Tap <strong>+ Slip</strong> on any card to add legs.</div>';
        return;
      }
      const dec = state.slip.reduce((acc, l) => acc * Scoring.americanToDecimal(l.ml), 1);
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:8px;font-size:12px;">
          ${state.slip.map((l, i) => `<div class="injury-row"><div><strong>${esc(l.pick)}</strong> <span class="tnum">${fmtMl(l.ml)}</span><div style="font-size:10.5px;color:var(--text-muted);">${esc(l.matchup)}</div></div><button type="button" class="mini-btn" onclick="removeSlipLeg(${i})">×</button></div>`).join('')}
          <div class="dossier-card" style="flex-direction:row;justify-content:space-between;align-items:center;">
            <span>Combined (${state.slip.length} legs): <strong class="tnum" style="color:var(--accent);">${fmtMl(Scoring.decimalToAmerican(dec))}</strong></span>
            <button type="button" class="mini-btn saved" onclick="closeModal('tools-modal'); switchPrimaryView('tracker'); switchTrackerTab('slip');">Transfer Slip →</button>
          </div>
        </div>`;
      return;
    }

    if (state.activeToolsTab === 'calc') {
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <div class="dossier-card">
            <div class="dossier-card-title"><span>+EV &amp; Quarter-Kelly</span></div>
            <div class="form-grid">
              <div class="form-group"><label>Win Prob %</label><input id="calc-prob" class="form-input" type="number" value="58" oninput="runEvCalc()" /></div>
              <div class="form-group"><label>American Odds</label><input id="calc-odds" class="form-input" type="number" value="-110" oninput="runEvCalc()" /></div>
            </div>
            <div id="calc-ev-out" class="tnum" style="font-weight:800;color:var(--accent);"></div>
          </div>
          <div class="dossier-card">
            <div class="dossier-card-title"><span>2-Way Arbitrage ($100 Total)</span></div>
            <div class="form-grid">
              <div class="form-group"><label>Side A</label><input id="arb-a" class="form-input" type="number" value="+115" oninput="runArbCalc()" /></div>
              <div class="form-group"><label>Side B</label><input id="arb-b" class="form-input" type="number" value="-105" oninput="runArbCalc()" /></div>
            </div>
            <div id="calc-arb-out" class="tnum" style="font-weight:800;"></div>
          </div>
        </div>`;
      window.runEvCalc();
      window.runArbCalc();
      return;
    }

    body.innerHTML = `
      <div class="dossier-card" style="font-size:12px;">
        <div class="dossier-card-title"><span>American Odds ↔ Contract Cents</span></div>
        <div class="form-grid">
          <div class="form-group"><label>American Odds</label><input id="conv-am" class="form-input" type="number" value="-150" oninput="syncFromAmerican()" /></div>
          <div class="form-group"><label>Contract (¢)</label><input id="conv-cents" class="form-input" type="number" value="60" oninput="syncFromCents()" /></div>
        </div>
        <div id="conv-out" class="tnum" style="color:var(--text-muted);"></div>
      </div>`;
    window.syncFromAmerican();
  }

  window.runEvCalc = function () {
    const prob = Number(document.getElementById('calc-prob')?.value || 50) / 100;
    const odds = Number(document.getElementById('calc-odds')?.value || -110);
    const out = document.getElementById('calc-ev-out');
    if (!out) return;
    const ev = Scoring.computeEvPct(prob, odds);
    const k = Scoring.computeQuarterKelly(prob, odds);
    out.textContent = `EV: ${fmtSigned(ev, '%')} · 1/4 Kelly: ${k.units}u ($${k.dollars} / $1k)`;
  };

  window.runArbCalc = function () {
    const a = Number(document.getElementById('arb-a')?.value || 0);
    const b = Number(document.getElementById('arb-b')?.value || 0);
    const out = document.getElementById('calc-arb-out');
    if (!out || !a || !b) return;
    const inv = 1 / Scoring.americanToDecimal(a) + 1 / Scoring.americanToDecimal(b);
    const roi = ((1 / inv - 1) * 100).toFixed(2);
    const sA = ((1 / Scoring.americanToDecimal(a) / inv) * 100).toFixed(2);
    out.style.color = inv < 1 ? 'var(--accent)' : 'var(--text-muted)';
    out.textContent = inv < 1 ? `Arb +${roi}%: $${sA} A / $${(100 - Number(sA)).toFixed(2)} B` : `No Arb (${roi}% hold)`;
  };

  window.syncFromAmerican = function () {
    const am = Number(document.getElementById('conv-am')?.value || -110);
    const c = Scoring.americanToCents(am);
    const cEl = document.getElementById('conv-cents');
    const out = document.getElementById('conv-out');
    if (cEl) cEl.value = c;
    if (out) out.textContent = `${fmtMl(am)} = ${c}¢ implied contract price.`;
  };

  window.syncFromCents = function () {
    const c = Math.max(1, Math.min(99, Number(document.getElementById('conv-cents')?.value || 50)));
    const am = Scoring.decimalToAmerican(100 / c);
    const amEl = document.getElementById('conv-am');
    const out = document.getElementById('conv-out');
    if (amEl) amEl.value = am;
    if (out) out.textContent = `${c}¢ = ${fmtMl(am)} American odds.`;
  };

  window.openDateMathModal = function () {
    const modal = document.getElementById('dm-modal');
    const body = document.getElementById('dm-modal-body');
    if (!modal || !body) return;
    const dm = getDateNumerology(state.selectedDate);
    const pillsEl = document.getElementById('dm-pills');
    if (pillsEl) {
      pillsEl.innerHTML = [dm.full_date_num, dm.short_date_num, dm.life_path]
        .map((t) => `<span class="mini-pill tnum">${t}</span>`)
        .join('');
    }
    body.innerHTML = `
      <div class="dossier-card" style="font-size:12px;">
        <div class="dossier-card-title"><span>Canonical Date Numerology · ${esc(dm.date)}</span><span class="tnum" style="color:var(--blue);">Life Path ${dm.life_path}</span></div>
        <div class="metric-grid-3">
          <div class="metric-tile"><div class="metric-tile-lbl">Full (M+D+C+YY)</div><div class="metric-tile-val tnum">${dm.full_date_num}</div></div>
          <div class="metric-tile"><div class="metric-tile-lbl">Short (M+D+YY)</div><div class="metric-tile-val tnum">${dm.short_date_num}</div></div>
          <div class="metric-tile"><div class="metric-tile-lbl">Digit Sum</div><div class="metric-tile-val tnum">${dm.digit_sum}</div></div>
        </div>
        <div class="tnum" style="font-size:11px;color:var(--text-muted);">
          Short Digit Sum: <strong>${dm.short_digit_sum}</strong> · Day of Year: <strong>${dm.day_of_year}</strong> · Days Remaining: <strong>${dm.days_remaining}</strong>
        </div>
      </div>`;
    modal.classList.add('open');
  };

  window.openScanModal = function () {
    document.getElementById('scan-modal')?.classList.add('open');
  };

  window.runCustomScan = function () {
    const away = document.getElementById('sc-away')?.value.trim() || 'Side A';
    const home = document.getElementById('sc-home')?.value.trim() || 'Side B';
    const aPct = parseRecordPct(document.getElementById('sc-away-rec')?.value) ?? 0.5;
    const hPct = parseRecordPct(document.getElementById('sc-home-rec')?.value) ?? 0.5;
    const venue = document.getElementById('sc-venue')?.value.trim() || '';
    const extra = [document.getElementById('sc-artist')?.value.trim(), document.getElementById('sc-song')?.value.trim(), document.getElementById('sc-extra')?.value.trim()].filter(Boolean).join(' ');

    const aSig = scoreTeamSignals(`${away} ${extra}`, state.selectedDate, venue);
    const hSig = scoreTeamSignals(`${home} ${extra}`, state.selectedDate, venue);

    const scored = Scoring.scoreMatchup(
      { gem: hSig.score, h2h: 50 + (hPct - aPct) * 16, ros: 25 + hPct * 55 },
      { gem: aSig.score, h2h: 50 + (aPct - hPct) * 16, ros: 25 + aPct * 55 },
      { useGematria: state.altSignalsEnabled, weights: state.altSignalsEnabled ? state.altWeights : state.coreWeights }
    );

    const winner = scored.pick === 'home' ? home : away;
    const out = document.getElementById('scan-result');
    if (out) {
      out.innerHTML = `<div class="dossier-card" style="border-color:var(--accent-border);font-size:12px;"><strong style="color:var(--accent);">${esc(winner)} · ${esc(scored.pregameConfidence)}% CONF</strong></div>`;
    }
  };

  window.openSettingsModal = function (tab = 'theme') {
    state.activeSettingsTab = tab;
    document.getElementById('settings-modal')?.classList.add('open');
    ['theme', 'help'].forEach((t) => document.getElementById(`set-tab-${t}`)?.classList.toggle('active', t === tab));
    renderSettingsTab();
  };

  window.switchSettingsTab = function (tab, btnEl) {
    state.activeSettingsTab = tab;
    document.querySelectorAll('#settings-modal .tab-btn').forEach((b) => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    renderSettingsTab();
  };

  function applySavedTheme() {
    const theme = localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
    const accent = localStorage.getItem(STORAGE_KEYS.ACCENT) || 'default';
    document.documentElement.setAttribute('data-theme', theme);
    if (accent === 'cb') document.documentElement.setAttribute('data-accent', 'cb');
    else document.documentElement.removeAttribute('data-accent');
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f1f5f9' : theme === 'oled' ? '#000000' : '#06090f');
  }

  window.setAppTheme = function (theme) {
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
    applySavedTheme();
    renderSettingsTab();
    renderCurrentPrimaryView();
  };

  window.setAccentMode = function (accent) {
    localStorage.setItem(STORAGE_KEYS.ACCENT, accent);
    applySavedTheme();
    renderSettingsTab();
    renderCurrentPrimaryView();
  };

  window.getHelpAnswer = function (q) {
    const t = String(q || '').toLowerCase();
    if (/ev|arb|exchange|kalshi|novig|dfs|prizepicks/.test(t)) return 'The +EV tab highlights fee-adjusted positive expected value and Exchange (us_ex) vs. DFS (us_dfs) dislocations on playable odds.';
    if (/prop|hit|l5|l10/.test(t)) return 'The Props tab plots recent game logs against reference lines so you can spot L5/L10 hit streaks and add them directly to your Parlay Slip.';
    if (/track|bet|parlay|transfer|calendar|json/.test(t)) return 'The Tracker tab lets you build multi-leg parlays, tap your target Exchange or DFS app to transfer legs over, log bets locally, view your monthly P/L calendar, and export/import JSON backups.';
    if (/esport|lol|cs2|valorant|dota/.test(t)) return 'Active Esports markets posted on supported us_ex and us_dfs platforms surface automatically in the league bar with their own dedicated scoring profile.';
    if (/signal|gematria|weight/.test(t)) return 'Core 2-Pillar sport-specific weights run by default. Toggle Alternative Signals Lab in the menu to switch to audited 4-cipher Gematria + Date Numerology 3-pillar weights.';
    return 'Use Slate for active us_ex/us_dfs matchups (including Esports), +EV for market edges, Props for hit charts, Tracker for parlay transfers & P/L, and Audits for verified dossiers.';
  };

  function renderSettingsTab() {
    const body = document.getElementById('settings-body');
    if (!body) return;
    if (state.activeSettingsTab === 'theme') {
      const curTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
      const curAccent = localStorage.getItem(STORAGE_KEYS.ACCENT) || 'default';
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <div style="display:flex;gap:8px;">
            <button type="button" class="icon-btn ${curTheme === 'dark' ? 'accent' : ''}" onclick="setAppTheme('dark')" style="flex:1;height:40px;">Dark</button>
            <button type="button" class="icon-btn ${curTheme === 'oled' ? 'accent' : ''}" onclick="setAppTheme('oled')" style="flex:1;height:40px;">OLED Black</button>
            <button type="button" class="icon-btn ${curTheme === 'light' ? 'accent' : ''}" onclick="setAppTheme('light')" style="flex:1;height:40px;">Light</button>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="icon-btn ${curAccent === 'default' ? 'accent' : ''}" onclick="setAccentMode('default')" style="flex:1;height:40px;">Standard Accent</button>
            <button type="button" class="icon-btn ${curAccent === 'cb' ? 'accent' : ''}" onclick="setAccentMode('cb')" style="flex:1;height:40px;">Colorblind Safe</button>
          </div>
        </div>`;
      return;
    }

    const ua = navigator.userAgent || '';
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isAndroid = /Android/i.test(ua);
    const installTip = isIos
      ? '<strong>iPhone / iPad Install:</strong> Tap the Safari <strong>Share</strong> icon (bottom bar) → <strong>Add to Home Screen</strong> for full-screen native mode.'
      : isAndroid
        ? '<strong>Android Install:</strong> Tap Chrome menu (<strong>⋮</strong>) → <strong>Install App</strong> or <strong>Add to Home Screen</strong> for instant native launch.'
        : '<strong>Install as App:</strong> Click the install icon in your browser address bar or open AlignIQ on your phone and add to Home Screen.';

    const topics = [
      { label: 'How +EV Works', q: 'ev' },
      { label: 'Props & Line Slider', q: 'prop' },
      { label: 'Esports Daily Maps', q: 'esport' },
      { label: 'Parlay Transfers', q: 'parlay' },
      { label: 'Signals & Weights', q: 'signal' }
    ];

    body.innerHTML = `
      <div class="help-center-wrap">
        <div class="help-install-banner">${installTip}</div>

        <div class="help-quick-actions">
          <button type="button" class="icon-btn accent" style="flex:1;height:36px;font-size:11.5px;" onclick="closeModal('settings-modal');window.AlignIQPro?.openOnboarding?.()">30-Sec App Tour</button>
          <button type="button" class="icon-btn" style="flex:1;height:36px;font-size:11.5px;" onclick="closeModal('settings-modal');window.AlignIQPro?.openGlossary?.()">Quant Glossary</button>
        </div>

        <div class="help-chip-row">
          ${topics.map((t) => `<button type="button" class="help-topic-chip" onclick="document.getElementById('help-q-input').value='${t.label}';askHelpBox('${t.q}')">${esc(t.label)}</button>`).join('')}
        </div>

        <div style="display:flex;gap:6px;">
          <input id="help-q-input" class="form-input" placeholder="Search any feature, metric, or tab..." onkeydown="if(event.key==='Enter') askHelpBox()" />
          <button type="button" class="primary-btn" style="width:auto;padding:0 14px;" onclick="askHelpBox()">Ask</button>
        </div>
        <div id="help-a-box" class="dossier-card" style="line-height:1.45;color:var(--text);font-size:12px;">${esc(window.getHelpAnswer(''))}</div>

        <details class="help-acc" open>
          <summary>Reading Matchup Cards (CONF %, +EV%, 1/4 Kelly)</summary>
          <p><strong>CONF %</strong> is AlignIQ's calibrated win probability (ELITE 75%+, HIGH 70–74%, MODERATE 60–69%, LEAN 50–59%). <strong>+EV%</strong> measures edge against the current Exchange or DFS price. <strong>1/4 Kelly</strong> converts that edge into disciplined unit sizing capped at 5%.</p>
        </details>
        <details class="help-acc">
          <summary>Deep Interactive Analytics Studio (Teams, Players, Fighters &amp; Esports)</summary>
          <p>Open any matchup → <strong>Scouting</strong> to inspect Offense vs. Defense diverging battle bars, tempo heatmaps, interactive sport-specific Player Zone maps (Field, Court, Rink, Pitch, Strike Zone, Tennis, Golf, Cricket, Racket), Fighter Strike Maps, and Esports Daily Tactical Maps.</p>
        </details>
        <details class="help-acc">
          <summary>Props, Live Line Adjuster &amp; ★ Saved Watchlist</summary>
          <p>Tap any player to adjust the prop line in real time with the <strong>Alt Line Slider</strong> and watch L10 hit rates recalculate instantly. Tap <strong>☆</strong> on any matchup card to pin games to your <strong>★ Saved</strong> category bar.</p>
        </details>
        <details class="help-acc">
          <summary>Verified Audits &amp; Read-Only Council Governance</summary>
          <p>Every pre-game pick is locked before tipoff and archived in the <strong>Audits</strong> tab with Closing Line Value (CLV), Factor Attribution post-mortems, and walk-forward backtests managed by the 12-Agent Council.</p>
        </details>
      </div>`;
  }

  window.askHelpBox = function (overrideQ) {
    const q = overrideQ !== undefined ? overrideQ : (document.getElementById('help-q-input')?.value || '');
    const box = document.getElementById('help-a-box');
    if (box) box.textContent = window.getHelpAnswer(q);
  };

  window.closeModal = function (id) {
    if (id === 'detail-modal') {
      destroyDetailCharts();
      if (window.AlignIQStudio?.destroyCharts) window.AlignIQStudio.destroyCharts();
    }
    document.getElementById(id)?.classList.remove('open');
  };

  window.closeModalOnBg = function (event, id) {
    if (event && event.target && event.target.id === id) window.closeModal(id);
  };

  // --- BOOTSTRAP ---
  applySavedTheme();
  syncSlipBadges();
  syncMyBooksIndicator();
  syncAltSignalsUI();
  syncDateControls();
  const sortSel = document.getElementById('feed-sort');
  if (sortSel) sortSel.value = state.sortBy;

  const startApp = () => {
    const dm = getDateNumerology(state.selectedDate);
    const pillsEl = document.getElementById('dm-pills');
    if (pillsEl) {
      pillsEl.innerHTML = [dm.full_date_num, dm.short_date_num, dm.life_path]
        .map((t) => `<span class="mini-pill tnum">${t}</span>`)
        .join('');
    }
    window.loadSlate(true, false);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApp);
  } else {
    startApp();
  }

  // === PHASE 2: NATIVE-FEEL MOBILE BOOTSTRAP (v32) ===
  (function initNativeMobilePolish() {
    if (typeof window === 'undefined' || window._aligniqPhase2Init) return;
    window._aligniqPhase2Init = true;

    // 1. Enable reliable :active press states on iOS WebKit
    try {
      document.addEventListener('touchstart', () => {}, { passive: true });
    } catch {}

    // 2. Track iOS/Android on-screen keyboard height into --keyboard-inset
    if (window.visualViewport) {
      const syncKb = () => {
        try {
          const inset = Math.max(0, Math.round(window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop));
          document.documentElement.style.setProperty('--keyboard-inset', `${inset > 60 ? inset : 0}px`);
        } catch {}
      };
      window.visualViewport.addEventListener('resize', syncKb, { passive: true });
      window.visualViewport.addEventListener('scroll', syncKb, { passive: true });
    }

    // 3. Live "Updated Xm ago" freshness pill (ticks only while visible)
    window.updateSlateFreshnessBadge = function () {
      const ts = state.lastSlateSyncedAt;
      if (!ts) return;
      const badge = document.getElementById('live-count-badge');
      if (!badge || !badge.parentElement) return;
      let pill = document.getElementById('slate-freshness-pill');
      if (!pill) {
        pill = document.createElement('span');
        pill.id = 'slate-freshness-pill';
        pill.className = 'freshness-pill';
        badge.insertAdjacentElement('afterend', pill);
      }
      const ageSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      let label = 'Updated just now';
      if (ageSec >= 3600) label = `Updated ${Math.floor(ageSec / 3600)}h ago`;
      else if (ageSec >= 60) label = `Updated ${Math.floor(ageSec / 60)}m ago`;
      else if (ageSec >= 15) label = `Updated ${ageSec}s ago`;
      pill.textContent = label;
      pill.classList.toggle('stale', ageSec >= 600);
    };

    setInterval(() => {
      if (document.visibilityState === 'visible' && state.lastSlateSyncedAt) {
        window.updateSlateFreshnessBadge();
      }
    }, 30000);

    // 4. Visibility-aware resume: zero background battery drain; silent refresh only if >15m stale
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (state.lastSlateSyncedAt) {
        window.updateSlateFreshnessBadge();
        const staleMs = Date.now() - state.lastSlateSyncedAt;
        if (staleMs > 15 * 60 * 1000 && !state.loading && typeof window.loadSlate === 'function') {
          window.loadSlate(true, false);
        }
      }
    });
  })();

})(window);