// scoring_engine.js — AlignIQ Canonical Quantitative Scoring Engine (v2.3)
// Single source of truth for frontend projections, live cards, dual-mode per-sport weights,
// per-sport outcome-driving factor profiles, audited 4-cipher Gematria + Date Numerology,
// 3-way soccer no-vig math, fee-adjusted exchange EV, and Esports support.
// Mirrored 1-to-1 with scoring_engine.py for zero frontend/backend drift.

(function (global) {
  'use strict';

  const ENGINE_VERSION = 'aligniq-v2.3';

  // --- CORE 2-PILLAR WEIGHTS (DEFAULT COMMERCIAL MODE — 0% GEMATRIA) ---
  const DEFAULT_WEIGHTS = Object.freeze({
    gem: 0,
    h2h: 64,
    ros: 36
  });

  const LEAGUE_WEIGHTS = Object.freeze({
    NBA:      Object.freeze({ gem: 0, h2h: 62, ros: 38 }),
    NFL:      Object.freeze({ gem: 0, h2h: 66, ros: 34 }),
    MLB:      Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    WNBA:     Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    UFC:      Object.freeze({ gem: 0, h2h: 68, ros: 32 }),
    PFL:      Object.freeze({ gem: 0, h2h: 68, ros: 32 }),
    BOXING:   Object.freeze({ gem: 0, h2h: 72, ros: 28 }),
    BKFC:     Object.freeze({ gem: 0, h2h: 68, ros: 32 }),
    NHL:      Object.freeze({ gem: 0, h2h: 58, ros: 42 }),
    EPL:      Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    MLS:      Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    UCL:      Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    NCAAF:    Object.freeze({ gem: 0, h2h: 68, ros: 32 }),
    NCAAB:    Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    NCAAW:    Object.freeze({ gem: 0, h2h: 62, ros: 38 }),
    TENNIS:   Object.freeze({ gem: 0, h2h: 66, ros: 34 }),
    ESPORTS:  Object.freeze({ gem: 0, h2h: 62, ros: 38 }),
    LOL:      Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    CS2:      Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    VALORANT: Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    DOTA2:    Object.freeze({ gem: 0, h2h: 62, ros: 38 }),
    COD:        Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    RL:         Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    TT:         Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    BAD:        Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    SERIE_A:    Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    LA_LIGA:    Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    BUNDESLIGA: Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    LIGUE_1:    Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    LIGA_MX:    Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    PGA:        Object.freeze({ gem: 0, h2h: 62, ros: 38 }),
    EUROGOLF:   Object.freeze({ gem: 0, h2h: 62, ros: 38 }),
    CRICKET:    Object.freeze({ gem: 0, h2h: 62, ros: 38 }),
    NBA1Q:      Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    NFL1H:      Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    NFL1Q:      Object.freeze({ gem: 0, h2h: 62, ros: 38 })
  });

  // --- ALTERNATIVE SIGNALS 3-PILLAR WEIGHTS (WHEN GEMATRIA LAB IS TOGGLED ON) ---
  const ALT_DEFAULT_WEIGHTS = Object.freeze({
    gem: 6,
    h2h: 60,
    ros: 34
  });

  const ALT_LEAGUE_WEIGHTS = Object.freeze({
    NBA:      Object.freeze({ gem: 8, h2h: 58, ros: 34 }),
    NFL:      Object.freeze({ gem: 6, h2h: 62, ros: 32 }),
    MLB:      Object.freeze({ gem: 6, h2h: 60, ros: 34 }),
    WNBA:     Object.freeze({ gem: 6, h2h: 60, ros: 34 }),
    UFC:      Object.freeze({ gem: 8, h2h: 62, ros: 30 }),
    PFL:      Object.freeze({ gem: 8, h2h: 62, ros: 30 }),
    BOXING:   Object.freeze({ gem: 6, h2h: 68, ros: 26 }),
    BKFC:     Object.freeze({ gem: 6, h2h: 64, ros: 30 }),
    NHL:      Object.freeze({ gem: 6, h2h: 55, ros: 39 }),
    EPL:      Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    MLS:      Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    UCL:      Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    NCAAF:    Object.freeze({ gem: 4, h2h: 64, ros: 32 }),
    NCAAB:    Object.freeze({ gem: 6, h2h: 64, ros: 30 }),
    NCAAW:    Object.freeze({ gem: 4, h2h: 62, ros: 34 }),
    TENNIS:   Object.freeze({ gem: 4, h2h: 64, ros: 32 }),
    ESPORTS:  Object.freeze({ gem: 4, h2h: 60, ros: 36 }),
    LOL:      Object.freeze({ gem: 4, h2h: 62, ros: 34 }),
    CS2:      Object.freeze({ gem: 4, h2h: 58, ros: 38 }),
    VALORANT: Object.freeze({ gem: 4, h2h: 58, ros: 38 }),
    DOTA2:    Object.freeze({ gem: 4, h2h: 60, ros: 36 }),
    COD:        Object.freeze({ gem: 4, h2h: 58, ros: 38 }),
    RL:         Object.freeze({ gem: 4, h2h: 58, ros: 38 }),
    TT:         Object.freeze({ gem: 4, h2h: 62, ros: 34 }),
    BAD:        Object.freeze({ gem: 4, h2h: 62, ros: 34 }),
    SERIE_A:    Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    LA_LIGA:    Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    BUNDESLIGA: Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    LIGUE_1:    Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    LIGA_MX:    Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    PGA:        Object.freeze({ gem: 4, h2h: 60, ros: 36 }),
    EUROGOLF:   Object.freeze({ gem: 4, h2h: 60, ros: 36 }),
    CRICKET:    Object.freeze({ gem: 4, h2h: 60, ros: 36 }),
    NBA1Q:      Object.freeze({ gem: 6, h2h: 58, ros: 36 }),
    NFL1H:      Object.freeze({ gem: 6, h2h: 60, ros: 34 }),
    NFL1Q:      Object.freeze({ gem: 6, h2h: 58, ros: 36 })
  });

  const DEFAULT_RUNTIME_TUNABLES = Object.freeze({
    l5_weight: 0.25,
    injury_out_penalty: 3.0,
    injury_cap: 12.0,
    b2b_penalty: 6.5,
    apex_threshold: 80
  });

  // --- PER-SPORT OUTCOME-DRIVING FACTOR PROFILES (ROS / FUNDAMENTALS PILLAR) ---
  const SPORT_FACTOR_PROFILES = Object.freeze({
    DEFAULT: Object.freeze({
      profile_key: 'DEFAULT',
      weights: Object.freeze({ season_eff: 0.45, split: 0.25, l5: 0.20, margin: 0.10, matchup_edge: 0.0 }),
      margin_scale: 12.0,
      home_bonus: 3.0,
      b2b_penalty: 6.5,
      injury_out_penalty: 3.0,
      injury_cap: 12.0,
      neutral_venue: false,
      matchup_edge_label: 'Matchup Context Edge'
    }),
    BASKETBALL_PRO: Object.freeze({
      profile_key: 'BASKETBALL_PRO',
      weights: Object.freeze({ season_eff: 0.28, split: 0.16, l5: 0.22, margin: 0.20, matchup_edge: 0.14 }),
      margin_scale: 10.0,
      home_bonus: 3.2,
      b2b_penalty: 7.5,
      injury_out_penalty: 3.8,
      injury_cap: 14.0,
      neutral_venue: false,
      matchup_edge_label: 'Pace & Lineup Matchup'
    }),
    BASKETBALL_COLLEGE: Object.freeze({
      profile_key: 'BASKETBALL_COLLEGE',
      weights: Object.freeze({ season_eff: 0.32, split: 0.18, l5: 0.18, margin: 0.22, matchup_edge: 0.10 }),
      margin_scale: 14.0,
      home_bonus: 4.0,
      b2b_penalty: 4.5,
      injury_out_penalty: 3.0,
      injury_cap: 11.0,
      neutral_venue: false,
      matchup_edge_label: 'Tempo & Rotation Depth'
    }),
    FOOTBALL: Object.freeze({
      profile_key: 'FOOTBALL',
      weights: Object.freeze({ season_eff: 0.26, split: 0.12, l5: 0.16, margin: 0.26, matchup_edge: 0.20 }),
      margin_scale: 12.0,
      home_bonus: 2.6,
      b2b_penalty: 5.0,
      injury_out_penalty: 4.2,
      injury_cap: 16.0,
      neutral_venue: false,
      matchup_edge_label: 'QB, Trenches & Weather Edge'
    }),
    BASEBALL: Object.freeze({
      profile_key: 'BASEBALL',
      weights: Object.freeze({ season_eff: 0.22, split: 0.14, l5: 0.16, margin: 0.18, matchup_edge: 0.30 }),
      margin_scale: 2.5,
      home_bonus: 2.2,
      b2b_penalty: 3.5,
      injury_out_penalty: 2.5,
      injury_cap: 10.0,
      neutral_venue: false,
      matchup_edge_label: 'Starting Pitcher & Bullpen Edge'
    }),
    HOCKEY: Object.freeze({
      profile_key: 'HOCKEY',
      weights: Object.freeze({ season_eff: 0.22, split: 0.14, l5: 0.18, margin: 0.20, matchup_edge: 0.26 }),
      margin_scale: 1.8,
      home_bonus: 2.5,
      b2b_penalty: 7.0,
      injury_out_penalty: 3.0,
      injury_cap: 12.0,
      neutral_venue: false,
      matchup_edge_label: 'Goalie & Special Teams (PP/PK)'
    }),
    COMBAT: Object.freeze({
      profile_key: 'COMBAT',
      weights: Object.freeze({ season_eff: 0.24, split: 0.0, l5: 0.26, margin: 0.14, matchup_edge: 0.36 }),
      margin_scale: 10.0,
      home_bonus: 0.0,
      b2b_penalty: 4.0,
      injury_out_penalty: 3.0,
      injury_cap: 10.0,
      neutral_venue: true,
      matchup_edge_label: 'Fight IQ, Reach/Age & Weight Cut'
    }),
    SOCCER: Object.freeze({
      profile_key: 'SOCCER',
      weights: Object.freeze({ season_eff: 0.26, split: 0.24, l5: 0.18, margin: 0.20, matchup_edge: 0.12 }),
      margin_scale: 1.5,
      home_bonus: 4.2,
      b2b_penalty: 5.5,
      injury_out_penalty: 2.8,
      injury_cap: 11.0,
      neutral_venue: false,
      matchup_edge_label: 'xG & Fixture Congestion Edge'
    }),
    TENNIS: Object.freeze({
      profile_key: 'TENNIS',
      weights: Object.freeze({ season_eff: 0.24, split: 0.0, l5: 0.24, margin: 0.18, matchup_edge: 0.34 }),
      margin_scale: 6.0,
      home_bonus: 0.0,
      b2b_penalty: 6.0,
      injury_out_penalty: 3.5,
      injury_cap: 10.0,
      neutral_venue: true,
      matchup_edge_label: 'Surface Form & H2H Edge'
    }),
    ESPORTS: Object.freeze({
      profile_key: 'ESPORTS',
      weights: Object.freeze({ season_eff: 0.20, split: 0.0, l5: 0.28, margin: 0.20, matchup_edge: 0.32 }),
      margin_scale: 4.0,
      home_bonus: 0.0,
      b2b_penalty: 4.0,
      injury_out_penalty: 3.5,
      injury_cap: 12.0,
      neutral_venue: true,
      matchup_edge_label: 'Map Pool, Patch Form & H2H Edge'
    }),
    GOLF: Object.freeze({
      profile_key: 'GOLF',
      weights: Object.freeze({ season_eff: 0.24, split: 0.0, l5: 0.26, margin: 0.16, matchup_edge: 0.34 }),
      margin_scale: 6.0,
      home_bonus: 0.0,
      b2b_penalty: 3.5,
      injury_out_penalty: 3.0,
      injury_cap: 10.0,
      neutral_venue: true,
      matchup_edge_label: 'Course Fit, Strokes Gained & Form'
    }),
    CRICKET: Object.freeze({
      profile_key: 'CRICKET',
      weights: Object.freeze({ season_eff: 0.26, split: 0.14, l5: 0.22, margin: 0.16, matchup_edge: 0.22 }),
      margin_scale: 10.0,
      home_bonus: 2.4,
      b2b_penalty: 4.0,
      injury_out_penalty: 3.0,
      injury_cap: 10.0,
      neutral_venue: false,
      matchup_edge_label: 'Pitch, Toss & Batting/Bowling Depth'
    })
  });

  const LEAGUE_TO_PROFILE = Object.freeze({
    NBA: 'BASKETBALL_PRO',
    WNBA: 'BASKETBALL_PRO',
    NCAAB: 'BASKETBALL_COLLEGE',
    NCAAW: 'BASKETBALL_COLLEGE',
    NFL: 'FOOTBALL',
    NCAAF: 'FOOTBALL',
    MLB: 'BASEBALL',
    NHL: 'HOCKEY',
    UFC: 'COMBAT',
    PFL: 'COMBAT',
    BOXING: 'COMBAT',
    BKFC: 'COMBAT',
    EPL: 'SOCCER',
    MLS: 'SOCCER',
    UCL: 'SOCCER',
    SOCCER: 'SOCCER',
    TENNIS: 'TENNIS',
    ESPORTS: 'ESPORTS',
    LOL: 'ESPORTS',
    CS2: 'ESPORTS',
    VALORANT: 'ESPORTS',
    DOTA2: 'ESPORTS',
    COD: 'ESPORTS',
    RL: 'ESPORTS',
    TT: 'TENNIS',
    BAD: 'TENNIS',
    SERIE_A: 'SOCCER',
    LA_LIGA: 'SOCCER',
    BUNDESLIGA: 'SOCCER',
    LIGUE_1: 'SOCCER',
    LIGA_MX: 'SOCCER',
    PGA: 'GOLF',
    EUROGOLF: 'GOLF',
    CRICKET: 'CRICKET',
    NBA1Q: 'BASKETBALL_PRO',
    NFL1H: 'FOOTBALL',
    NFL1Q: 'FOOTBALL'
  });

  const THREE_WAY_LEAGUES = new Set(['EPL', 'MLS', 'UCL', 'SOCCER', 'SERIE_A', 'LA_LIGA', 'BUNDESLIGA', 'LIGUE_1', 'LIGA_MX']);
  const ESPORTS_LEAGUES = new Set(['ESPORTS', 'LOL', 'CS2', 'VALORANT', 'DOTA2', 'COD', 'RL']);
  const MASTER_NUMBERS = new Set([11, 22, 33]);

  function toNum(val, fallback) {
    if (val === null || val === undefined || val === '' || typeof val === 'boolean') return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(val, min = 0, max = 100) {
    const n = toNum(val, min);
    return Math.max(min, Math.min(max, n));
  }

  function roundTo(val, decimals = 2) {
    const p = Math.pow(10, decimals);
    return Math.round(toNum(val, 0) * p) / p;
  }

  function getSportFactorProfile(league) {
    const lg = String(league || '').toUpperCase().trim();
    const profKey = LEAGUE_TO_PROFILE[lg] || 'DEFAULT';
    const base = SPORT_FACTOR_PROFILES[profKey] || SPORT_FACTOR_PROFILES.DEFAULT;
    return {
      profile_key: base.profile_key,
      weights: { ...base.weights },
      margin_scale: base.margin_scale,
      home_bonus: base.home_bonus,
      b2b_penalty: base.b2b_penalty,
      injury_out_penalty: base.injury_out_penalty,
      injury_cap: base.injury_cap,
      neutral_venue: base.neutral_venue,
      matchup_edge_label: base.matchup_edge_label
    };
  }

  function stripGemProportionally(vec) {
    const h2h = Math.max(0, toNum(vec?.h2h, 64));
    const ros = Math.max(0, toNum(vec?.ros, 36));
    const baseSum = h2h + ros;
    if (baseSum <= 0) return { gem: 0, h2h: 64, ros: 36 };
    const newH2H = Math.round((h2h / baseSum) * 100);
    return { gem: 0, h2h: newH2H, ros: 100 - newH2H };
  }

  function getLeagueWeights(league, overrides, leagueOverrides, extraOpts) {
    const opts = extraOpts && typeof extraOpts === 'object' ? extraOpts : {};
    const useGematria = Boolean(opts.useGematria ?? opts.use_gematria ?? false);
    const globalFallback = opts.globalFallback ?? opts.global_fallback ?? null;

    const key = String(league || '').toUpperCase();
    const builtinTable = useGematria ? ALT_LEAGUE_WEIGHTS : LEAGUE_WEIGHTS;
    const builtinDefault = useGematria ? ALT_DEFAULT_WEIGHTS : DEFAULT_WEIGHTS;

    let src = null;
    let explicit = false;

    if (overrides && typeof overrides === 'object' && Object.keys(overrides).length > 0) {
      src = overrides;
      explicit = true;
    } else {
      const customLg =
        leagueOverrides && key && leagueOverrides[key] && typeof leagueOverrides[key] === 'object'
          ? leagueOverrides[key]
          : null;
      if (customLg) {
        src = customLg;
      } else if (key && builtinTable[key]) {
        src = builtinTable[key];
      } else if (globalFallback && typeof globalFallback === 'object' && Object.keys(globalFallback).length > 0) {
        src = globalFallback;
      } else {
        src = builtinDefault;
      }
    }

    const resolved = {
      gem: Math.max(0, toNum(src.gem, builtinDefault.gem)),
      h2h: Math.max(0, toNum(src.h2h, builtinDefault.h2h)),
      ros: Math.max(0, toNum(src.ros, builtinDefault.ros))
    };

    if (!useGematria && !explicit && resolved.gem > 0) {
      return stripGemProportionally(resolved);
    }

    return resolved;
  }

  function getRuntimeTunables(overrides) {
    const src = overrides && typeof overrides === 'object' ? overrides : {};
    return {
      l5_weight: roundTo(clamp(toNum(src.l5_weight ?? src.l5Weight, DEFAULT_RUNTIME_TUNABLES.l5_weight), 0, 0.45), 4),
      injury_out_penalty: roundTo(
        clamp(toNum(src.injury_out_penalty ?? src.injuryOutPenalty, DEFAULT_RUNTIME_TUNABLES.injury_out_penalty), 0, 6),
        4
      ),
      injury_cap: roundTo(clamp(toNum(src.injury_cap ?? src.injuryCap, DEFAULT_RUNTIME_TUNABLES.injury_cap), 0, 20), 4),
      b2b_penalty: roundTo(
        clamp(toNum(src.b2b_penalty ?? src.b2bPenalty, DEFAULT_RUNTIME_TUNABLES.b2b_penalty), 0, 15),
        4
      ),
      apex_threshold: Math.round(
        clamp(toNum(src.apex_threshold ?? src.apexThreshold, DEFAULT_RUNTIME_TUNABLES.apex_threshold), 70, 95)
      )
    };
  }

  // --- CANONICAL 4-CIPHER GEMATRIA & DATE NUMEROLOGY ENGINE (ACTUAL RULES) ---

  function cleanGematriaText(text) {
    return String(text || '').toUpperCase().replace(/[^A-Z]/g, '');
  }

  function reduceToRoot(num, keepMasters = true) {
    let val = Math.abs(Math.round(toNum(num, 0)));
    while (val > 9) {
      if (keepMasters && MASTER_NUMBERS.has(val)) break;
      val = String(val)
        .split('')
        .reduce((acc, ch) => acc + Number(ch), 0);
    }
    return val;
  }

  function computeGematriaCiphers(text) {
    const clean = cleanGematriaText(text);
    let engOrd = 0;
    let fullRed = 0;
    let revOrd = 0;
    let revRed = 0;

    for (let i = 0; i < clean.length; i += 1) {
      const o = clean.charCodeAt(i) - 64;
      const r = 27 - o;
      engOrd += o;
      fullRed += ((o - 1) % 9) + 1;
      revOrd += r;
      revRed += ((r - 1) % 9) + 1;
    }

    return {
      clean_text: clean,
      letter_count: clean.length,
      english_ordinal: engOrd,
      full_reduction: fullRed,
      reverse_ordinal: revOrd,
      reverse_full_reduction: revRed,
      roots: {
        english_ordinal: reduceToRoot(engOrd, true),
        full_reduction: reduceToRoot(fullRed, true),
        reverse_ordinal: reduceToRoot(revOrd, true),
        reverse_full_reduction: reduceToRoot(revRed, true)
      }
    };
  }

  function isLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  }

  function computeDateNumerology(dateStr) {
    const m = String(dateStr || '').match(/^\s*(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) {
      return {
        valid: false,
        date: String(dateStr || ''),
        full_date_num: 0,
        short_date_num: 0,
        digit_sum: 0,
        short_digit_sum: 0,
        life_path: 0,
        day_of_year: 0,
        days_remaining: 0
      };
    }

    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const century = Math.floor(year / 100);
    const shortYear = year % 100;

    const fullDateNum = month + day + century + shortYear;
    const shortDateNum = month + day + shortYear;
    const digitSum = `${month}${day}${year}`
      .split('')
      .reduce((acc, ch) => acc + Number(ch), 0);
    const shortYearPad = String(shortYear).padStart(2, '0');
    const shortDigitSum = `${month}${day}${shortYearPad}`
      .split('')
      .reduce((acc, ch) => acc + Number(ch), 0);
    const lifePath = reduceToRoot(digitSum, true);

    const monthDays = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const clampedMonth = Math.max(1, Math.min(12, month));
    let dayOfYear = day;
    for (let i = 0; i < clampedMonth - 1; i += 1) dayOfYear += monthDays[i];
    const totalDays = isLeapYear(year) ? 366 : 365;
    const daysRemaining = Math.max(0, totalDays - dayOfYear);

    return {
      valid: true,
      date: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      full_date_num: fullDateNum,
      short_date_num: shortDateNum,
      digit_sum: digitSum,
      short_digit_sum: shortDigitSum,
      life_path: lifePath,
      day_of_year: dayOfYear,
      days_remaining: daysRemaining
    };
  }

  function computeGematriaAlignment(name, dateStr, venueName = '') {
    const ciphers = computeGematriaCiphers(name);
    const dateNum = computeDateNumerology(dateStr);
    const venueClean = String(venueName || '').trim();
    const venueCiphers = venueClean ? computeGematriaCiphers(venueClean) : null;

    if (!ciphers.clean_text || !dateNum.valid) {
      return {
        name: String(name || ''),
        ciphers,
        date_numerology: dateNum,
        matches: [],
        score: 0
      };
    }

    const cipherPairs = [
      ['English Ordinal', ciphers.english_ordinal],
      ['Full Reduction', ciphers.full_reduction],
      ['Reverse Ordinal', ciphers.reverse_ordinal],
      ['Reverse Full Reduction', ciphers.reverse_full_reduction]
    ];

    const dateTargets = [
      ['Full Date Numerology', dateNum.full_date_num, 26],
      ['Short Date Numerology', dateNum.short_date_num, 24],
      ['Date Digit Sum', dateNum.digit_sum, 20],
      ['Short Date Digit Sum', dateNum.short_digit_sum, 18],
      ['Day of Year', dateNum.day_of_year, 22],
      ['Days Remaining', dateNum.days_remaining, 18]
    ];

    const matches = [];
    let score = 0;

    for (const [cLabel, cVal] of cipherPairs) {
      for (const [dLabel, dVal, pts] of dateTargets) {
        if (cVal > 0 && cVal === dVal) {
          score += pts;
          matches.push({
            type: 'DATE_EXACT',
            cipher: cLabel,
            value: cVal,
            target: dLabel,
            points: pts
          });
        }
      }
    }

    const lp = dateNum.life_path;
    let rootHits = 0;
    const rootPairs = [
      ['english_ordinal', 'English Ordinal'],
      ['full_reduction', 'Full Reduction'],
      ['reverse_ordinal', 'Reverse Ordinal'],
      ['reverse_full_reduction', 'Reverse Full Reduction']
    ];
    for (const [cKey, cLabel] of rootPairs) {
      const rVal = ciphers.roots[cKey];
      if (lp > 0 && rVal === lp && rootHits < 2) {
        const pts = MASTER_NUMBERS.has(lp) ? 10 : 7;
        score += pts;
        rootHits += 1;
        matches.push({
          type: 'LIFE_PATH_ROOT',
          cipher: cLabel,
          value: rVal,
          target: `Date Life Path (${lp})`,
          points: pts
        });
      }
    }

    for (const [cLabel, cVal] of cipherPairs) {
      if (MASTER_NUMBERS.has(cVal)) {
        score += 12;
        matches.push({
          type: 'MASTER_NUMBER',
          cipher: cLabel,
          value: cVal,
          target: `Master Number ${cVal}`,
          points: 12
        });
      }
    }

    if (venueCiphers && venueCiphers.clean_text) {
      const venueVals = new Set([
        venueCiphers.english_ordinal,
        venueCiphers.full_reduction,
        venueCiphers.reverse_ordinal,
        venueCiphers.reverse_full_reduction
      ]);
      let venueHits = 0;
      for (const [cLabel, cVal] of cipherPairs) {
        if (cVal > 0 && venueVals.has(cVal) && venueHits < 2) {
          score += 14;
          venueHits += 1;
          matches.push({
            type: 'VENUE_ECHO',
            cipher: cLabel,
            value: cVal,
            target: `Venue (${venueClean})`,
            points: 14
          });
        }
      }
    }

    return {
      name: String(name || ''),
      ciphers,
      date_numerology: dateNum,
      matches,
      score: roundTo(clamp(score, 0, 100), 1)
    };
  }

  // --- PER-SPORT OUTCOME-DRIVING FUNDAMENTAL / ROS COMPOSITE ---

  function computeSportRosBreakdown(params, tunableOverrides) {
    const p = params && typeof params === 'object' ? params : {};
    const leagueRaw = p.league;
    const hasLeague = Boolean(String(leagueRaw || '').trim());
    const profile = getSportFactorProfile(hasLeague ? leagueRaw : null);

    const explicitT = tunableOverrides && typeof tunableOverrides === 'object' ? tunableOverrides : {};
    const t = getRuntimeTunables(explicitT);

    const hasL5Override = 'l5_weight' in explicitT || 'l5Weight' in explicitT;
    const hasB2bOverride = 'b2b_penalty' in explicitT || 'b2bPenalty' in explicitT;
    const hasInjOverride = 'injury_out_penalty' in explicitT || 'injuryOutPenalty' in explicitT;
    const hasCapOverride = 'injury_cap' in explicitT || 'injuryCap' in explicitT;

    const b2bPen = (hasB2bOverride || !hasLeague) ? t.b2b_penalty : profile.b2b_penalty;
    const injPen = (hasInjOverride || !hasLeague) ? t.injury_out_penalty : profile.injury_out_penalty;
    const injCap = (hasCapOverride || !hasLeague) ? t.injury_cap : profile.injury_cap;

    const overallRaw = toNum(p.overallPct ?? p.overall_pct, null);
    const splitRaw = toNum(p.splitPct ?? p.split_pct, null);
    const l5Raw = toNum(p.l5Pct ?? p.l5_pct, null);
    const netMargin = toNum(p.netMargin ?? p.net_margin, null);
    const matchupEdgeRaw = toNum(p.matchupEdge ?? p.matchup_edge, null);
    const marginScale = Math.max(
      0.5,
      toNum(p.marginScale ?? p.margin_scale, profile.margin_scale) || profile.margin_scale
    );
    const isNonD1 = Boolean(p.isNonD1 ?? p.is_non_d1);
    const isHome = Boolean(p.isHome ?? p.is_home);
    const isCombat = Boolean(p.isCombat ?? p.is_combat) || profile.neutral_venue;
    const isB2b = Boolean(p.isB2b ?? p.is_b2b);

    const basePct = overallRaw !== null ? clamp(overallRaw, 0, 1) : (isNonD1 ? 0.18 : 0.50);

    const wMap = { ...profile.weights };
    if (hasL5Override && !hasLeague) {
      wMap.l5 = t.l5_weight;
    }

    const activeFactors = [];
    function addFactor(key, label, weight, norm01, displayVal) {
      if (weight > 0 && norm01 !== null) {
        activeFactors.push({
          key,
          label,
          base_weight: roundTo(weight, 4),
          norm_01: roundTo(clamp(norm01, 0, 1), 4),
          display_value: displayVal
        });
      }
    }

    addFactor('season_eff', 'Season Efficiency / Record', wMap.season_eff, basePct, `${roundTo(basePct * 100, 1)}%`);
    if (splitRaw !== null) {
      const sVal = clamp(splitRaw, 0, 1);
      addFactor('split', 'Home / Away Split', wMap.split, sVal, `${roundTo(sVal * 100, 1)}%`);
    }
    if (l5Raw !== null) {
      const l5Val = clamp(l5Raw, 0, 1);
      addFactor('l5', 'Recent Form (L5)', wMap.l5, l5Val, `${roundTo(l5Val * 100, 1)}%`);
    }
    if (netMargin !== null) {
      const mNorm = clamp(0.5 + (netMargin / marginScale) * 0.5, 0, 1);
      const sign = netMargin >= 0 ? '+' : '';
      addFactor('margin', 'Scoring / Margin Differential', wMap.margin, mNorm, `${sign}${roundTo(netMargin, 1)}`);
    }
    if (matchupEdgeRaw !== null) {
      const meNorm = clamp(matchupEdgeRaw / 100, 0, 1);
      addFactor('matchup_edge', profile.matchup_edge_label, wMap.matchup_edge, meNorm, `${roundTo(meNorm * 100, 1)}`);
    }

    const weightSum = activeFactors.reduce((acc, f) => acc + f.base_weight, 0) || 1;
    let composite01 = 0;
    for (const f of activeFactors) {
      const effW = f.base_weight / weightSum;
      f.effective_weight_pct = roundTo(effW * 100, 1);
      f.contribution_pts = roundTo(effW * f.norm_01 * 58, 2);
      composite01 += effW * f.norm_01;
    }

    let score = 22.0 + composite01 * 58.0;

    const homeAdj = (isHome && !isCombat) ? profile.home_bonus : 0.0;
    const b2bAdj = isB2b ? -b2bPen : 0.0;

    const outCnt = Math.max(0, toNum(p.injuryOutCount ?? p.injury_out_count, 0));
    const doubtCnt = Math.max(0, toNum(p.injuryDoubtfulCount ?? p.injury_doubtful_count, 0));
    const rawInj = outCnt * injPen + doubtCnt * (injPen * 0.4);
    const injAdj = -Math.min(injCap, rawInj);

    score += homeAdj + b2bAdj + injAdj;
    const finalScore = roundTo(clamp(score, 10.0, 95.0), 1);

    return {
      score: finalScore,
      profile_key: profile.profile_key,
      league: String(leagueRaw || 'DEFAULT').toUpperCase(),
      factors: activeFactors,
      adjustments: {
        home_bonus: roundTo(homeAdj, 2),
        b2b_penalty: roundTo(b2bAdj, 2),
        injury_penalty: roundTo(injAdj, 2)
      }
    };
  }

  function computeRosScore(params, tunableOverrides) {
    return computeSportRosBreakdown(params, tunableOverrides).score;
  }

  // --- ODDS, 2-WAY/3-WAY NO-VIG, FEE-ADJUSTED +EV & KELLY UTILITIES ---

  function americanToDecimal(odds) {
    const o = toNum(odds, 0);
    if (!o) return 2.0;
    return o > 0 ? 1 + o / 100 : 1 + 100 / Math.abs(o);
  }

  function americanToImplied(odds) {
    const o = toNum(odds, 0);
    if (!o) return 0.5;
    return o > 0 ? 100 / (o + 100) : Math.abs(o) / (Math.abs(o) + 100);
  }

  function americanToCents(odds) {
    return Math.round(americanToImplied(odds) * 100);
  }

  function americanToProfit100(odds) {
    const o = toNum(odds, 0);
    if (!o) return 0;
    return o > 0 ? o : 10000 / Math.abs(o);
  }

  function decimalToAmerican(dec) {
    const d = toNum(dec, 0);
    if (d <= 1.01) return -10000;
    return d >= 2 ? Math.round((d - 1) * 100) : Math.round(-100 / (d - 1));
  }

  function isPlayableOdds(americanOdds, minMl = -350, maxMl = 350) {
    const o = toNum(americanOdds, NaN);
    if (!Number.isFinite(o) || o === 0) return false;
    return o >= minMl && o <= maxMl;
  }

  function computeNoVigProbabilities(homeML, awayML, drawMLOrOpts = null, maybeOpts = null) {
    const h = toNum(homeML, NaN);
    const a = toNum(awayML, NaN);

    let d = NaN;
    let isThreeWay = false;
    if (drawMLOrOpts && typeof drawMLOrOpts === 'object') {
      d = toNum(drawMLOrOpts.drawML ?? drawMLOrOpts.draw_ml, NaN);
      isThreeWay = Boolean(drawMLOrOpts.isThreeWay ?? drawMLOrOpts.is_three_way);
    } else {
      d = toNum(drawMLOrOpts, NaN);
      if (maybeOpts && typeof maybeOpts === 'object') {
        isThreeWay = Boolean(maybeOpts.isThreeWay ?? maybeOpts.is_three_way);
      }
    }

    if (!Number.isFinite(h) || !Number.isFinite(a) || h === 0 || a === 0) {
      return {
        homeProb: 0.5,
        awayProb: 0.5,
        drawProb: 0,
        homeTwoWayProb: 0.5,
        awayTwoWayProb: 0.5,
        vigPct: 0,
        isThreeWay: false,
        valid: false
      };
    }

    const ih = americanToImplied(h);
    const ia = americanToImplied(a);
    const twoWaySum = ih + ia;
    if (twoWaySum <= 0) {
      return {
        homeProb: 0.5,
        awayProb: 0.5,
        drawProb: 0,
        homeTwoWayProb: 0.5,
        awayTwoWayProb: 0.5,
        vigPct: 0,
        isThreeWay: false,
        valid: false
      };
    }

    const homeTwoWay = roundTo(ih / twoWaySum, 4);
    const awayTwoWay = roundTo(ia / twoWaySum, 4);

    if (Number.isFinite(d) && d !== 0) {
      const idraw = americanToImplied(d);
      const overround = ih + ia + idraw;
      return {
        homeProb: roundTo(ih / overround, 4),
        awayProb: roundTo(ia / overround, 4),
        drawProb: roundTo(idraw / overround, 4),
        homeTwoWayProb: homeTwoWay,
        awayTwoWayProb: awayTwoWay,
        vigPct: roundTo((overround - 1) * 100, 2),
        isThreeWay: true,
        valid: true
      };
    }

    if (isThreeWay || twoWaySum < 0.94) {
      const assumedOverround = Math.max(1.045, twoWaySum + 0.05);
      const inferredDrawImp = Math.max(0, assumedOverround - twoWaySum);
      return {
        homeProb: roundTo(ih / assumedOverround, 4),
        awayProb: roundTo(ia / assumedOverround, 4),
        drawProb: roundTo(inferredDrawImp / assumedOverround, 4),
        homeTwoWayProb: homeTwoWay,
        awayTwoWayProb: awayTwoWay,
        vigPct: roundTo((assumedOverround - 1) * 100, 2),
        isThreeWay: true,
        valid: true
      };
    }

    return {
      homeProb: homeTwoWay,
      awayProb: awayTwoWay,
      drawProb: 0,
      homeTwoWayProb: homeTwoWay,
      awayTwoWayProb: awayTwoWay,
      vigPct: roundTo((twoWaySum - 1) * 100, 2),
      isThreeWay: false,
      valid: true
    };
  }

  function computeEvPct(fairProb01, americanOdds) {
    const p = toNum(fairProb01, NaN);
    const o = toNum(americanOdds, NaN);
    if (!Number.isFinite(p) || p <= 0 || p >= 1 || !Number.isFinite(o) || o === 0) return 0;
    return roundTo(((p * americanToDecimal(o)) - 1) * 100, 2);
  }

  function computeExchangeFeeDrag(americanOdds, bookKey = '') {
    const k = String(bookKey || '').toLowerCase().trim();
    const o = toNum(americanOdds, NaN);
    if (!Number.isFinite(o) || o === 0) return 0;
    if (k.includes('kalshi')) {
      const c = americanToImplied(o);
      return roundTo(Math.min(0.035, 0.07 * (1 - c)), 4);
    }
    if (['betopenly', 'novig', 'polymarket', 'prophetx', 'limitless'].some((ex) => k.includes(ex))) {
      return 0.01;
    }
    return 0;
  }

  function computeExchangeEvPct(fairProb01, americanOdds, bookKey = '') {
    const p = toNum(fairProb01, NaN);
    const o = toNum(americanOdds, NaN);
    if (!Number.isFinite(p) || p <= 0 || p >= 1 || !Number.isFinite(o) || o === 0) return 0;
    const dec = americanToDecimal(o);
    const feeDrag = computeExchangeFeeDrag(o, bookKey);
    const k = String(bookKey || '').toLowerCase().trim();
    let netEv;
    if (k.includes('kalshi')) {
      netEv = (p * dec - 1) - feeDrag;
    } else {
      const netProfitMult = (dec - 1) * (1 - feeDrag);
      netEv = p * netProfitMult - (1 - p);
    }
    return roundTo(netEv * 100, 2);
  }

  function computeQuarterKelly(fairProb01, americanOdds, bankroll = 1000) {
    const p = toNum(fairProb01, NaN);
    const o = toNum(americanOdds, NaN);
    const br = Math.max(0, toNum(bankroll, 1000));
    if (!Number.isFinite(p) || p <= 0 || p >= 1 || !Number.isFinite(o) || o === 0) {
      return { fullKellyPct: 0, quarterKellyPct: 0, units: 0, dollars: 0 };
    }
    const b = o > 0 ? o / 100 : 100 / Math.abs(o);
    const fullKelly = ((b * p) - (1 - p)) / b;
    if (fullKelly <= 0) {
      return { fullKellyPct: 0, quarterKellyPct: 0, units: 0, dollars: 0 };
    }
    const qKelly = Math.min(0.05, fullKelly * 0.25);
    return {
      fullKellyPct: roundTo(fullKelly * 100, 2),
      quarterKellyPct: roundTo(qKelly * 100, 2),
      units: roundTo(qKelly * 100, 2),
      dollars: roundTo(br * qKelly, 2)
    };
  }

  // --- PILLAR NORMALIZATION ---

  function normalizeH2H(rawH2H) {
    const val = toNum(rawH2H, 50);
    return clamp(((val - 36) / 32) * 100, 0, 100);
  }

  function scaleGematria(rawGem) {
    const val = toNum(rawGem, 0);
    return clamp(val * 0.85, 0, 100);
  }

  function scaleRos(rawRos) {
    return clamp(toNum(rawRos, 50), 0, 100);
  }

  function classifyConfidenceTier(conf) {
    const c = toNum(conf, 50);
    if (c >= 75) return 'ELITE';
    if (c >= 70) return 'HIGH';
    if (c >= 60) return 'MODERATE';
    return 'LEAN';
  }

  function pillarLean(homeVal, awayVal, tolerance = 1.5) {
    const diff = toNum(homeVal, 0) - toNum(awayVal, 0);
    if (Math.abs(diff) < tolerance) return 'even';
    return diff > 0 ? 'home' : 'away';
  }

  // --- CORE MATCHUP SCORER ---

  function scoreMatchup(home, away, optionsOrWeights) {
    const h = home || {};
    const a = away || {};

    const isLegacyWeights =
      optionsOrWeights &&
      typeof optionsOrWeights === 'object' &&
      ('gem' in optionsOrWeights || 'h2h' in optionsOrWeights || 'ros' in optionsOrWeights) &&
      !('weights' in optionsOrWeights) &&
      !('league' in optionsOrWeights) &&
      !('useGematria' in optionsOrWeights);

    const opts = isLegacyWeights ? { weights: optionsOrWeights } : (optionsOrWeights || {});
    const useGematria = Boolean(opts.useGematria ?? opts.use_gematria ?? false);

    const w = getLeagueWeights(
      opts.league,
      opts.weights,
      opts.leagueWeights ?? opts.league_weights,
      {
        useGematria,
        globalFallback: opts.globalWeights ?? opts.global_weights
      }
    );
    const totalWeight = (w.gem + w.h2h + w.ros) || 100;
    const gemActive = w.gem > 0;

    const rawHomeGem = clamp(toNum(h.gem, 0), 0, 100);
    const rawAwayGem = clamp(toNum(a.gem, 0), 0, 100);
    const rawHomeH2H = clamp(toNum(h.h2h, 50), 0, 100);
    const rawAwayH2H = clamp(toNum(a.h2h, 50), 0, 100);
    const rawHomeRos = scaleRos(h.ros);
    const rawAwayRos = scaleRos(a.ros);
    const homeLineMove = toNum(h.lineMove ?? h.line_move, 0);
    const awayLineMove = toNum(a.lineMove ?? a.line_move, 0);

    const hGem = roundTo(scaleGematria(rawHomeGem), 2);
    const aGem = roundTo(scaleGematria(rawAwayGem), 2);
    const hH2H = roundTo(clamp(normalizeH2H(rawHomeH2H) + (homeLineMove >= 3 ? 3 : 0), 0, 100), 2);
    const aH2H = roundTo(clamp(normalizeH2H(rawAwayH2H) + (awayLineMove >= 3 ? 3 : 0), 0, 100), 2);
    const hRos = roundTo(rawHomeRos, 2);
    const aRos = roundTo(rawAwayRos, 2);

    const homeWeighted = {
      gem: roundTo((hGem * w.gem) / totalWeight, 2),
      h2h: roundTo((hH2H * w.h2h) / totalWeight, 2),
      ros: roundTo((hRos * w.ros) / totalWeight, 2)
    };
    const awayWeighted = {
      gem: roundTo((aGem * w.gem) / totalWeight, 2),
      h2h: roundTo((aH2H * w.h2h) / totalWeight, 2),
      ros: roundTo((aRos * w.ros) / totalWeight, 2)
    };

    const homeScore = roundTo((hGem * w.gem + hH2H * w.h2h + hRos * w.ros) / totalWeight, 2);
    const awayScore = roundTo((aGem * w.gem + aH2H * w.h2h + aRos * w.ros) / totalWeight, 2);

    let pick = homeScore >= awayScore ? 'home' : 'away';
    const marketDog =
      rawHomeH2H === rawAwayH2H ? null : (rawHomeH2H < rawAwayH2H ? 'home' : 'away');

    let dogGateTriggered = false;
    let dogGateReason = 'Market favorite aligned across weighted pillars.';

    if (marketDog && pick === marketDog) {
      const dogH2H = pick === 'home' ? rawHomeH2H : rawAwayH2H;
      const dogRos = pick === 'home' ? rawHomeRos : rawAwayRos;
      const favRos = pick === 'home' ? rawAwayRos : rawHomeRos;
      const dogGem = pick === 'home' ? rawHomeGem : rawAwayGem;
      const favGem = pick === 'home' ? rawAwayGem : rawHomeGem;
      const dogMove = pick === 'home' ? homeLineMove : awayLineMove;

      const closeMarket = dogH2H >= 44;
      const formThreshold = gemActive ? 22 : 18;
      const bothAgree = gemActive && dogRos > favRos && dogGem > favGem;
      const strongFormEdge = (dogRos - favRos) >= formThreshold;
      const sharpSteam = dogMove >= 3;

      if (closeMarket && (bothAgree || strongFormEdge || sharpSteam)) {
        const triggers = [];
        if (bothAgree) triggers.push('form + signal agreement');
        if (strongFormEdge) triggers.push(`+${roundTo(dogRos - favRos, 1)} form/rest edge`);
        if (sharpSteam) triggers.push(`+${dogMove}% sharp steam`);
        dogGateReason = `Live underdog approved: close market (${dogH2H}) with ${triggers.join(', ')}.`;
      } else {
        pick = pick === 'home' ? 'away' : 'home';
        dogGateTriggered = true;
        if (!closeMarket) {
          dogGateReason = `Longshot blocked: underdog market score (${dogH2H}) below 44 threshold; favorite held.`;
        } else if (gemActive) {
          dogGateReason = 'Underdog blocked: lacked dual-pillar agreement, >=22 form gap, or >=3% sharp steam.';
        } else {
          dogGateReason = 'Underdog blocked: lacked >=18 form/rest edge or >=3% sharp steam.';
        }
      }
    }

    const pickScore = pick === 'home' ? homeScore : awayScore;
    const oppScore = pick === 'home' ? awayScore : homeScore;
    const scoreMargin = roundTo(pickScore - oppScore, 2);
    const confidenceDiff = roundTo(Math.abs(homeScore - awayScore), 2);

    const pregameConfidence = clamp(Math.round(50 + Math.max(0, scoreMargin) * 0.5), 50, 96);
    const liveShift = toNum(opts.liveShift ?? opts.live_shift, 0);
    const confidence = liveShift !== 0
      ? clamp(Math.round(pregameConfidence + liveShift), 5, 99)
      : pregameConfidence;

    const fairHomeProb = toNum(opts.fairHomeProb ?? opts.fair_home_prob, null);
    const fairPickProbPct = fairHomeProb !== null
      ? roundTo((pick === 'home' ? fairHomeProb : (1 - fairHomeProb)) * 100, 1)
      : null;
    const edgePct = fairPickProbPct !== null
      ? roundTo(pregameConfidence - fairPickProbPct, 1)
      : null;

    return {
      engineVersion: ENGINE_VERSION,
      mode: gemActive ? 'alt_signals_3pillar' : 'core_2pillar',
      sportProfile: getSportFactorProfile(opts.league).profile_key,
      pick,
      homeScore,
      awayScore,
      pickScore,
      oppScore,
      scoreMargin,
      confidenceDiff,
      pregameConfidence,
      confidence,
      confidenceTier: classifyConfidenceTier(pregameConfidence),
      fairPickProbPct,
      edgePct,
      isUnderdogPick: Boolean(marketDog && pick === marketDog),
      dogGateTriggered,
      dogGateReason,
      weightsUsed: w,
      pillars: {
        home: {
          rawGem: rawHomeGem,
          scaledGem: hGem,
          rawH2H: rawHomeH2H,
          normH2H: hH2H,
          rawRos: rawHomeRos,
          lineMove: homeLineMove
        },
        away: {
          rawGem: rawAwayGem,
          scaledGem: aGem,
          rawH2H: rawAwayH2H,
          normH2H: aH2H,
          rawRos: rawAwayRos,
          lineMove: awayLineMove
        },
        homeWeighted,
        awayWeighted
      },
      pillarLeans: {
        gem: gemActive ? pillarLean(hGem, aGem, 2) : 'off',
        h2h: pillarLean(hH2H, aH2H, 2),
        ros: pillarLean(hRos, aRos, 2)
      }
    };
  }

  global.ALIGNIQ_WEIGHTS = { ...DEFAULT_WEIGHTS };
  global.AlignIQScoring = Object.freeze({
    ENGINE_VERSION,
    DEFAULT_WEIGHTS,
    LEAGUE_WEIGHTS,
    ALT_DEFAULT_WEIGHTS,
    ALT_LEAGUE_WEIGHTS,
    DEFAULT_RUNTIME_TUNABLES,
    SPORT_FACTOR_PROFILES,
    LEAGUE_TO_PROFILE,
    THREE_WAY_LEAGUES,
    ESPORTS_LEAGUES,
    MASTER_NUMBERS,
    toNum,
    clamp,
    roundTo,
    getSportFactorProfile,
    getLeagueWeights,
    getRuntimeTunables,
    cleanGematriaText,
    reduceToRoot,
    computeGematriaCiphers,
    computeDateNumerology,
    computeGematriaAlignment,
    computeSportRosBreakdown,
    computeRosScore,
    americanToDecimal,
    americanToImplied,
    americanToCents,
    americanToProfit100,
    decimalToAmerican,
    isPlayableOdds,
    computeNoVigProbabilities,
    computeEvPct,
    computeExchangeFeeDrag,
    computeExchangeEvPct,
    computeQuarterKelly,
    normalizeH2H,
    scaleGematria,
    scaleRos,
    classifyConfidenceTier,
    scoreMatchup
  });
})(typeof window !== 'undefined' ? window : globalThis);