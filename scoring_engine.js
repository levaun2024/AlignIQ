// scoring_engine.js — AlignIQ Canonical Quantitative Scoring Engine (v2.2)
// Single source of truth for frontend projections, live cards, dual-mode per-sport weights,
// 3-way soccer no-vig math, fee-adjusted exchange EV, and CEO runtime overrides.
// Mirrored 1-to-1 with scoring_engine.py for zero frontend/backend drift.

(function (global) {
  'use strict';

  const ENGINE_VERSION = 'aligniq-v2.2';

  // --- CORE 2-PILLAR WEIGHTS (DEFAULT COMMERCIAL MODE — 0% GEMATRIA) ---
  const DEFAULT_WEIGHTS = Object.freeze({
    gem: 0,
    h2h: 64,
    ros: 36
  });

  const LEAGUE_WEIGHTS = Object.freeze({
    NBA:    Object.freeze({ gem: 0, h2h: 62, ros: 38 }),
    NFL:    Object.freeze({ gem: 0, h2h: 66, ros: 34 }),
    MLB:    Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    WNBA:   Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    UFC:    Object.freeze({ gem: 0, h2h: 68, ros: 32 }),
    PFL:    Object.freeze({ gem: 0, h2h: 68, ros: 32 }),
    BOXING: Object.freeze({ gem: 0, h2h: 72, ros: 28 }),
    BKFC:   Object.freeze({ gem: 0, h2h: 68, ros: 32 }),
    NHL:    Object.freeze({ gem: 0, h2h: 58, ros: 42 }),
    EPL:    Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    MLS:    Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    UCL:    Object.freeze({ gem: 0, h2h: 60, ros: 40 }),
    NCAAF:  Object.freeze({ gem: 0, h2h: 68, ros: 32 }),
    NCAAB:  Object.freeze({ gem: 0, h2h: 64, ros: 36 }),
    NCAAW:  Object.freeze({ gem: 0, h2h: 62, ros: 38 })
  });

  // --- ALTERNATIVE SIGNALS 3-PILLAR WEIGHTS (WHEN GEMATRIA LAB IS TOGGLED ON) ---
  const ALT_DEFAULT_WEIGHTS = Object.freeze({
    gem: 6,
    h2h: 60,
    ros: 34
  });

  const ALT_LEAGUE_WEIGHTS = Object.freeze({
    NBA:    Object.freeze({ gem: 8, h2h: 58, ros: 34 }),
    NFL:    Object.freeze({ gem: 6, h2h: 62, ros: 32 }),
    MLB:    Object.freeze({ gem: 6, h2h: 60, ros: 34 }),
    WNBA:   Object.freeze({ gem: 6, h2h: 60, ros: 34 }),
    UFC:    Object.freeze({ gem: 8, h2h: 62, ros: 30 }),
    PFL:    Object.freeze({ gem: 8, h2h: 62, ros: 30 }),
    BOXING: Object.freeze({ gem: 6, h2h: 68, ros: 26 }),
    BKFC:   Object.freeze({ gem: 6, h2h: 64, ros: 30 }),
    NHL:    Object.freeze({ gem: 6, h2h: 55, ros: 39 }),
    EPL:    Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    MLS:    Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    UCL:    Object.freeze({ gem: 6, h2h: 56, ros: 38 }),
    NCAAF:  Object.freeze({ gem: 4, h2h: 64, ros: 32 }),
    NCAAB:  Object.freeze({ gem: 6, h2h: 64, ros: 30 }),
    NCAAW:  Object.freeze({ gem: 4, h2h: 62, ros: 34 })
  });

  const DEFAULT_RUNTIME_TUNABLES = Object.freeze({
    l5_weight: 0.25,
    injury_out_penalty: 3.0,
    injury_cap: 12.0,
    b2b_penalty: 6.5,
    apex_threshold: 80
  });

  const THREE_WAY_LEAGUES = new Set(['EPL', 'MLS', 'UCL', 'SOCCER']);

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

  function stripGemProportionally(vec) {
    const gem = Math.max(0, toNum(vec?.gem, 0));
    const h2h = Math.max(0, toNum(vec?.h2h, 64));
    const ros = Math.max(0, toNum(vec?.ros, 36));
    const baseSum = h2h + ros;
    if (baseSum <= 0) return { gem: 0, h2h: 64, ros: 36 };
    const newH2H = Math.round((h2h / baseSum) * 100);
    if (gem <= 0) {
      return { gem: 0, h2h: newH2H, ros: 100 - newH2H };
    }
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

  // --- CANONICAL FORM, REST, L5 MOMENTUM & INJURY COMPOSITE (ROS) ---

  function computeRosScore(params, tunableOverrides) {
    const p = params && typeof params === 'object' ? params : {};
    const t = getRuntimeTunables(tunableOverrides);

    const overallRaw = toNum(p.overallPct ?? p.overall_pct, null);
    const splitRaw = toNum(p.splitPct ?? p.split_pct, null);
    const l5Raw = toNum(p.l5Pct ?? p.l5_pct, null);
    const netMargin = toNum(p.netMargin ?? p.net_margin, null);
    const marginScale = Math.max(0.5, toNum(p.marginScale ?? p.margin_scale, 12.0));
    const isNonD1 = Boolean(p.isNonD1 ?? p.is_non_d1);

    // Non-D1 exhibition teams with 0-0 ESPN records get a realistic 0.18 prior instead of 0.50
    const basePct =
      overallRaw !== null
        ? clamp(overallRaw, 0, 1)
        : isNonD1
          ? 0.18
          : 0.50;

    const seasonBlend = splitRaw !== null
      ? basePct * 0.65 + clamp(splitRaw, 0, 1) * 0.35
      : basePct;

    const formPct = l5Raw !== null
      ? seasonBlend * (1 - t.l5_weight) + clamp(l5Raw, 0, 1) * t.l5_weight
      : seasonBlend;

    let score = 22.0 + formPct * 58.0;

    if (netMargin !== null) {
      score += clamp((netMargin / marginScale) * 5.0, -5.0, 5.0);
    }

    const isHome = Boolean(p.isHome ?? p.is_home);
    const isCombat = Boolean(p.isCombat ?? p.is_combat);
    const isB2b = Boolean(p.isB2b ?? p.is_b2b);

    if (isHome && !isCombat) score += 3.0;
    if (isB2b) score -= t.b2b_penalty;

    const outCnt = Math.max(0, toNum(p.injuryOutCount ?? p.injury_out_count, 0));
    const doubtCnt = Math.max(0, toNum(p.injuryDoubtfulCount ?? p.injury_doubtful_count, 0));
    const rawInj = outCnt * t.injury_out_penalty + doubtCnt * (t.injury_out_penalty * 0.4);
    score -= Math.min(t.injury_cap, rawInj);

    return roundTo(clamp(score, 10.0, 95.0), 1);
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

    // Explicit 3-way market with Draw odds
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

    // Implicit 3-way soccer guard when Draw leg is missing (ih + ia << 1.0)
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
    if (['betopenly', 'novig', 'polymarket', 'prophetx'].some((ex) => k.includes(ex))) {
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

    // Underdog Agreement Gate: prevents unverified longshot flips in both 2-Pillar & 3-Pillar modes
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

    // Unified canonical pre-game confidence (50-96%), identical in Python & JS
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
    THREE_WAY_LEAGUES,
    toNum,
    clamp,
    roundTo,
    getLeagueWeights,
    getRuntimeTunables,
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