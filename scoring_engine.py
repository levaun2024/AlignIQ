# scoring_engine.py — AlignIQ Canonical Quantitative Scoring Engine (v2.2)
# Single source of truth for backend grading, 500+ game backtests, dual-mode per-sport weights,
# 3-way soccer no-vig math, fee-adjusted exchange EV, and CEO runtime overrides.
# Mirrored 1-to-1 with scoring_engine.js for zero frontend/backend drift.

import math
from typing import Any, Dict, Optional

ENGINE_VERSION: str = "aligniq-v2.2"

# --- CORE 2-PILLAR WEIGHTS (DEFAULT COMMERCIAL MODE — 0% GEMATRIA) ---
DEFAULT_WEIGHTS: Dict[str, int] = {
    "gem": 0,
    "h2h": 64,
    "ros": 36,
}

LEAGUE_WEIGHTS: Dict[str, Dict[str, int]] = {
    "NBA":    {"gem": 0, "h2h": 62, "ros": 38},
    "NFL":    {"gem": 0, "h2h": 66, "ros": 34},
    "MLB":    {"gem": 0, "h2h": 64, "ros": 36},
    "WNBA":   {"gem": 0, "h2h": 64, "ros": 36},
    "UFC":    {"gem": 0, "h2h": 68, "ros": 32},
    "PFL":    {"gem": 0, "h2h": 68, "ros": 32},
    "BOXING": {"gem": 0, "h2h": 72, "ros": 28},
    "BKFC":   {"gem": 0, "h2h": 68, "ros": 32},
    "NHL":    {"gem": 0, "h2h": 58, "ros": 42},
    "EPL":    {"gem": 0, "h2h": 60, "ros": 40},
    "MLS":    {"gem": 0, "h2h": 60, "ros": 40},
    "UCL":    {"gem": 0, "h2h": 60, "ros": 40},
    "NCAAF":  {"gem": 0, "h2h": 68, "ros": 32},
    "NCAAB":  {"gem": 0, "h2h": 64, "ros": 36},
    "NCAAW":  {"gem": 0, "h2h": 62, "ros": 38},
}

# --- ALTERNATIVE SIGNALS 3-PILLAR WEIGHTS (WHEN GEMATRIA LAB IS TOGGLED ON) ---
ALT_DEFAULT_WEIGHTS: Dict[str, int] = {
    "gem": 6,
    "h2h": 60,
    "ros": 34,
}

ALT_LEAGUE_WEIGHTS: Dict[str, Dict[str, int]] = {
    "NBA":    {"gem": 8, "h2h": 58, "ros": 34},
    "NFL":    {"gem": 6, "h2h": 62, "ros": 32},
    "MLB":    {"gem": 6, "h2h": 60, "ros": 34},
    "WNBA":   {"gem": 6, "h2h": 60, "ros": 34},
    "UFC":    {"gem": 8, "h2h": 62, "ros": 30},
    "PFL":    {"gem": 8, "h2h": 62, "ros": 30},
    "BOXING": {"gem": 6, "h2h": 68, "ros": 26},
    "BKFC":   {"gem": 6, "h2h": 64, "ros": 30},
    "NHL":    {"gem": 6, "h2h": 55, "ros": 39},
    "EPL":    {"gem": 6, "h2h": 56, "ros": 38},
    "MLS":    {"gem": 6, "h2h": 56, "ros": 38},
    "UCL":    {"gem": 6, "h2h": 56, "ros": 38},
    "NCAAF":  {"gem": 4, "h2h": 64, "ros": 32},
    "NCAAB":  {"gem": 6, "h2h": 64, "ros": 30},
    "NCAAW":  {"gem": 4, "h2h": 62, "ros": 34},
}

DEFAULT_RUNTIME_TUNABLES: Dict[str, Any] = {
    "l5_weight": 0.25,
    "injury_out_penalty": 3.0,
    "injury_cap": 12.0,
    "b2b_penalty": 6.5,
    "apex_threshold": 80,
}

THREE_WAY_LEAGUES = frozenset({"EPL", "MLS", "UCL", "SOCCER"})


def to_num(val: Any, fallback: Optional[float] = 0.0) -> Optional[float]:
    """Null-safe numeric coercion matching scoring_engine.js."""
    if val is None or isinstance(val, bool):
        return fallback
    if isinstance(val, str) and val.strip() == "":
        return fallback
    try:
        n = float(val)
    except (TypeError, ValueError):
        return fallback
    return n if math.isfinite(n) else fallback


def js_round(val: float) -> int:
    """Match JavaScript Math.round (half toward +Infinity) for exact parity."""
    return int(math.floor(float(val) + 0.5))


def clamp(val: Any, low: float = 0.0, high: float = 100.0) -> float:
    n = to_num(val, low)
    if n is None:
        return low
    return max(low, min(high, n))


def round_to(val: Any, decimals: int = 2) -> float:
    n = to_num(val, 0.0)
    if n is None:
        n = 0.0
    p = 10 ** decimals
    return math.floor(n * p + 0.5) / p


def _strip_gem_proportionally(vec: Dict[str, float]) -> Dict[str, float]:
    """Redistribute any residual Gematria weight proportionally into H2H and ROS for Core 2-Pillar mode."""
    gem = max(0.0, float(vec.get("gem", 0.0)))
    h2h = max(0.0, float(vec.get("h2h", 64.0)))
    ros = max(0.0, float(vec.get("ros", 36.0)))
    if gem <= 0.0:
        total = h2h + ros
        if total <= 0.0:
            return {"gem": 0.0, "h2h": 64.0, "ros": 36.0}
        return {
            "gem": 0.0,
            "h2h": float(js_round((h2h / total) * 100.0)),
            "ros": float(100 - js_round((h2h / total) * 100.0)),
        }
    base_sum = h2h + ros
    if base_sum <= 0.0:
        return {"gem": 0.0, "h2h": 64.0, "ros": 36.0}
    new_h2h = js_round((h2h / base_sum) * 100.0)
    return {"gem": 0.0, "h2h": float(new_h2h), "ros": float(100 - new_h2h)}


def get_league_weights(
    league: Optional[str] = None,
    overrides: Optional[Dict[str, Any]] = None,
    league_overrides: Optional[Dict[str, Dict[str, Any]]] = None,
    *,
    use_gematria: bool = False,
    global_fallback: Optional[Dict[str, Any]] = None,
) -> Dict[str, float]:
    """
    Resolve active pillar weights with strict per-league precedence:
      1. Explicit `overrides` (used by walk-forward optimizer or interactive CEO simulator)
      2. `league_overrides[league]` (Council-approved per-sport weights from algo_config.json)
      3. Built-in per-league table (`ALT_LEAGUE_WEIGHTS` if use_gematria else `LEAGUE_WEIGHTS`)
      4. `global_fallback` (global config weights only when league is unknown)
      5. Built-in global defaults (`ALT_DEFAULT_WEIGHTS` if use_gematria else `DEFAULT_WEIGHTS`)
    """
    key = str(league or "").upper()
    builtin_table = ALT_LEAGUE_WEIGHTS if use_gematria else LEAGUE_WEIGHTS
    builtin_default = ALT_DEFAULT_WEIGHTS if use_gematria else DEFAULT_WEIGHTS

    if isinstance(overrides, dict) and overrides:
        src = overrides
        explicit = True
    else:
        explicit = False
        custom_lg = (
            league_overrides.get(key)
            if (isinstance(league_overrides, dict) and key and isinstance(league_overrides.get(key), dict))
            else None
        )
        if custom_lg:
            src = custom_lg
        elif key in builtin_table:
            src = builtin_table[key]
        elif isinstance(global_fallback, dict) and global_fallback:
            src = global_fallback
        else:
            src = builtin_default

    resolved = {
        "gem": max(0.0, float(to_num(src.get("gem"), builtin_default["gem"]))),
        "h2h": max(0.0, float(to_num(src.get("h2h"), builtin_default["h2h"]))),
        "ros": max(0.0, float(to_num(src.get("ros"), builtin_default["ros"]))),
    }

    if not use_gematria and not explicit and resolved["gem"] > 0.0:
        return _strip_gem_proportionally(resolved)

    return resolved


def get_runtime_tunables(overrides: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Resolve bounded runtime tunables matching scoring_engine.js 1-to-1."""
    src = overrides if isinstance(overrides, dict) else {}
    return {
        "l5_weight": round_to(
            clamp(to_num(src.get("l5_weight", src.get("l5Weight")), DEFAULT_RUNTIME_TUNABLES["l5_weight"]), 0.0, 0.45),
            4,
        ),
        "injury_out_penalty": round_to(
            clamp(
                to_num(src.get("injury_out_penalty", src.get("injuryOutPenalty")), DEFAULT_RUNTIME_TUNABLES["injury_out_penalty"]),
                0.0,
                6.0,
            ),
            4,
        ),
        "injury_cap": round_to(
            clamp(to_num(src.get("injury_cap", src.get("injuryCap")), DEFAULT_RUNTIME_TUNABLES["injury_cap"]), 0.0, 20.0),
            4,
        ),
        "b2b_penalty": round_to(
            clamp(to_num(src.get("b2b_penalty", src.get("b2bPenalty")), DEFAULT_RUNTIME_TUNABLES["b2b_penalty"]), 0.0, 15.0),
            4,
        ),
        "apex_threshold": int(
            js_round(
                clamp(
                    to_num(src.get("apex_threshold", src.get("apexThreshold")), DEFAULT_RUNTIME_TUNABLES["apex_threshold"]),
                    70.0,
                    95.0,
                )
            )
        ),
    }


# --- CANONICAL FORM, REST, L5 MOMENTUM & INJURY COMPOSITE (ROS) ---


def compute_ros_score(
    params: Optional[Dict[str, Any]],
    tunable_overrides: Optional[Dict[str, Any]] = None,
) -> float:
    """Compute Form, Rest, L5 Momentum & Capped Injury ROS pillar score (10-95), matching JS 1-to-1."""
    p = params if isinstance(params, dict) else {}
    t = get_runtime_tunables(tunable_overrides)

    overall_raw = to_num(p.get("overall_pct", p.get("overallPct")), None)
    split_raw = to_num(p.get("split_pct", p.get("splitPct")), None)
    l5_raw = to_num(p.get("l5_pct", p.get("l5Pct")), None)
    net_margin = to_num(p.get("net_margin", p.get("netMargin")), None)
    margin_scale = max(0.5, float(to_num(p.get("margin_scale", p.get("marginScale")), 12.0) or 12.0))
    is_non_d1 = bool(p.get("is_non_d1", p.get("isNonD1", False)))

    # Non-D1 exhibition teams with 0-0 ESPN records get a realistic 0.18 prior instead of 0.50
    if overall_raw is not None:
        base_pct = clamp(overall_raw, 0.0, 1.0)
    else:
        base_pct = 0.18 if is_non_d1 else 0.50

    season_blend = (
        base_pct * 0.65 + clamp(split_raw, 0.0, 1.0) * 0.35
        if split_raw is not None
        else base_pct
    )

    l5_w = float(t["l5_weight"])
    form_pct = (
        season_blend * (1.0 - l5_w) + clamp(l5_raw, 0.0, 1.0) * l5_w
        if l5_raw is not None
        else season_blend
    )

    score = 22.0 + form_pct * 58.0

    if net_margin is not None:
        score += clamp((float(net_margin) / margin_scale) * 5.0, -5.0, 5.0)

    is_home = bool(p.get("is_home", p.get("isHome", False)))
    is_combat = bool(p.get("is_combat", p.get("isCombat", False)))
    is_b2b = bool(p.get("is_b2b", p.get("isB2b", False)))

    if is_home and not is_combat:
        score += 3.0
    if is_b2b:
        score -= float(t["b2b_penalty"])

    out_cnt = max(0.0, float(to_num(p.get("injury_out_count", p.get("injuryOutCount")), 0.0) or 0.0))
    doubt_cnt = max(0.0, float(to_num(p.get("injury_doubtful_count", p.get("injuryDoubtfulCount")), 0.0) or 0.0))
    inj_pen = float(t["injury_out_penalty"])
    raw_inj = out_cnt * inj_pen + doubt_cnt * (inj_pen * 0.4)
    score -= min(float(t["injury_cap"]), raw_inj)

    return round_to(clamp(score, 10.0, 95.0), 1)


# --- ODDS, 2-WAY/3-WAY NO-VIG, FEE-ADJUSTED +EV & KELLY UTILITIES ---


def american_to_decimal(odds: Any) -> float:
    o = to_num(odds, 0.0) or 0.0
    if o == 0.0:
        return 2.0
    return (1.0 + o / 100.0) if o > 0 else (1.0 + 100.0 / abs(o))


def american_to_implied(odds: Any) -> float:
    o = to_num(odds, 0.0) or 0.0
    if o == 0.0:
        return 0.5
    return (100.0 / (o + 100.0)) if o > 0 else (abs(o) / (abs(o) + 100.0))


def american_to_cents(odds: Any) -> int:
    return js_round(american_to_implied(odds) * 100.0)


def american_to_profit_100(odds: Any) -> float:
    o = to_num(odds, 0.0) or 0.0
    if o == 0.0:
        return 0.0
    return o if o > 0 else (10000.0 / abs(o))


def decimal_to_american(dec: Any) -> int:
    d = to_num(dec, 0.0) or 0.0
    if d <= 1.01:
        return -10000
    return js_round((d - 1.0) * 100.0) if d >= 2.0 else js_round(-100.0 / (d - 1.0))


def is_playable_odds(american_odds: Any, min_ml: float = -350.0, max_ml: float = 350.0) -> bool:
    """Return True if odds fall inside a realistic playable value range (excludes -5000 blowouts)."""
    o = to_num(american_odds, None)
    if o is None or o == 0.0:
        return False
    return float(min_ml) <= o <= float(max_ml)


def compute_no_vig_probabilities(
    home_ml: Any,
    away_ml: Any,
    draw_ml: Any = None,
    *,
    is_three_way: bool = False,
) -> Dict[str, Any]:
    """
    Compute proportional No-Vig fair probabilities for both 2-way and 3-way (soccer) markets.
    If a 3-way soccer feed omits the Draw moneyline (so ih + ia < 0.94), infers a standard
    4.5% book hold draw leg rather than producing negative vig and inflated fair probabilities.
    """
    h = to_num(home_ml, None)
    a = to_num(away_ml, None)
    d = to_num(draw_ml, None)
    if h is None or a is None or h == 0.0 or a == 0.0:
        return {
            "home_prob": 0.5,
            "away_prob": 0.5,
            "draw_prob": 0.0,
            "home_two_way_prob": 0.5,
            "away_two_way_prob": 0.5,
            "vig_pct": 0.0,
            "is_three_way": False,
            "valid": False,
        }

    ih = american_to_implied(h)
    ia = american_to_implied(a)
    two_way_sum = ih + ia
    if two_way_sum <= 0.0:
        return {
            "home_prob": 0.5,
            "away_prob": 0.5,
            "draw_prob": 0.0,
            "home_two_way_prob": 0.5,
            "away_two_way_prob": 0.5,
            "vig_pct": 0.0,
            "is_three_way": False,
            "valid": False,
        }

    home_two_way = round_to(ih / two_way_sum, 4)
    away_two_way = round_to(ia / two_way_sum, 4)

    # Explicit 3-way market with Draw odds
    if d is not None and d != 0.0:
        idraw = american_to_implied(d)
        overround = ih + ia + idraw
        return {
            "home_prob": round_to(ih / overround, 4),
            "away_prob": round_to(ia / overround, 4),
            "draw_prob": round_to(idraw / overround, 4),
            "home_two_way_prob": home_two_way,
            "away_two_way_prob": away_two_way,
            "vig_pct": round_to((overround - 1.0) * 100.0, 2),
            "is_three_way": True,
            "valid": True,
        }

    # Implicit 3-way soccer guard when ESPN omits the Draw leg (ih + ia << 1.0)
    if is_three_way or two_way_sum < 0.94:
        assumed_overround = max(1.045, two_way_sum + 0.05)
        inferred_draw_imp = max(0.0, assumed_overround - two_way_sum)
        return {
            "home_prob": round_to(ih / assumed_overround, 4),
            "away_prob": round_to(ia / assumed_overround, 4),
            "draw_prob": round_to(inferred_draw_imp / assumed_overround, 4),
            "home_two_way_prob": home_two_way,
            "away_two_way_prob": away_two_way,
            "vig_pct": round_to((assumed_overround - 1.0) * 100.0, 2),
            "is_three_way": True,
            "valid": True,
        }

    return {
        "home_prob": home_two_way,
        "away_prob": away_two_way,
        "draw_prob": 0.0,
        "home_two_way_prob": home_two_way,
        "away_two_way_prob": away_two_way,
        "vig_pct": round_to((two_way_sum - 1.0) * 100.0, 2),
        "is_three_way": False,
        "valid": True,
    }


def compute_ev_pct(fair_prob_01: Any, american_odds: Any) -> float:
    p = to_num(fair_prob_01, None)
    o = to_num(american_odds, None)
    if p is None or p <= 0.0 or p >= 1.0 or o is None or o == 0.0:
        return 0.0
    return round_to(((p * american_to_decimal(o)) - 1.0) * 100.0, 2)


def compute_exchange_fee_drag(american_odds: Any, book_key: str = "") -> float:
    """
    Estimate per-dollar fee drag on prediction/peer exchanges (fraction of stake):
      - Kalshi: ~0.07 * P * (1 - P) taker fee per $1 contract (converted to stake ratio)
      - BetOpenly / Novig / Polymarket US: ~1.0% effective profit/spread fee on net winnings
      - Traditional US Sportsbooks: 0.0 (vig already priced into odds)
    """
    k = str(book_key or "").lower().strip()
    o = to_num(american_odds, None)
    if o is None or o == 0.0:
        return 0.0
    if "kalshi" in k:
        c = american_to_implied(o)
        # Taker fee per $1 contract is 0.07 * c * (1 - c); relative to stake c that is 0.07 * (1 - c)
        return round_to(min(0.035, 0.07 * (1.0 - c)), 4)
    if any(ex in k for ex in ("betopenly", "novig", "polymarket", "prophetx")):
        return 0.01
    return 0.0


def compute_exchange_ev_pct(
    fair_prob_01: Any,
    american_odds: Any,
    book_key: str = "",
) -> float:
    """Fee-adjusted +EV% for both US sportsbooks and prediction/peer exchanges."""
    p = to_num(fair_prob_01, None)
    o = to_num(american_odds, None)
    if p is None or p <= 0.0 or p >= 1.0 or o is None or o == 0.0:
        return 0.0
    dec = american_to_decimal(o)
    fee_drag = compute_exchange_fee_drag(o, book_key)
    k = str(book_key or "").lower().strip()
    if "kalshi" in k:
        # Upfront contract taker fee reduces EV directly by fee_drag * 100
        net_ev = (p * dec - 1.0) - fee_drag
    else:
        # Profit-fee exchanges take a small % on net winning payout (dec - 1)
        net_profit_mult = (dec - 1.0) * (1.0 - fee_drag)
        net_ev = p * net_profit_mult - (1.0 - p)
    return round_to(net_ev * 100.0, 2)


def compute_quarter_kelly(
    fair_prob_01: Any,
    american_odds: Any,
    bankroll: Any = 1000.0,
) -> Dict[str, float]:
    p = to_num(fair_prob_01, None)
    o = to_num(american_odds, None)
    br = max(0.0, float(to_num(bankroll, 1000.0) or 1000.0))
    if p is None or p <= 0.0 or p >= 1.0 or o is None or o == 0.0:
        return {"full_kelly_pct": 0.0, "quarter_kelly_pct": 0.0, "units": 0.0, "dollars": 0.0}
    b = (o / 100.0) if o > 0 else (100.0 / abs(o))
    full_kelly = ((b * p) - (1.0 - p)) / b
    if full_kelly <= 0.0:
        return {"full_kelly_pct": 0.0, "quarter_kelly_pct": 0.0, "units": 0.0, "dollars": 0.0}
    q_kelly = min(0.05, full_kelly * 0.25)
    return {
        "full_kelly_pct": round_to(full_kelly * 100.0, 2),
        "quarter_kelly_pct": round_to(q_kelly * 100.0, 2),
        "units": round_to(q_kelly * 100.0, 2),
        "dollars": round_to(br * q_kelly, 2),
    }


# --- PILLAR NORMALIZATION ---


def normalize_h2h(raw_h2h: Any) -> float:
    """Stretch compressed market/H2H score (36-68) onto a full 0-100 scale."""
    val = to_num(raw_h2h, 50.0)
    return clamp(((float(val) - 36.0) / 32.0) * 100.0, 0.0, 100.0)


def scale_gematria(raw_gem: Any) -> float:
    """Soft-scale Gematria signals so low-volume hits cannot hijack heavy favorites."""
    val = to_num(raw_gem, 0.0)
    return clamp(float(val) * 0.85, 0.0, 100.0)


def scale_ros(raw_ros: Any) -> float:
    return clamp(to_num(raw_ros, 50.0), 0.0, 100.0)


def classify_confidence_tier(conf: Any) -> str:
    c = to_num(conf, 50.0) or 50.0
    if c >= 75.0:
        return "ELITE"
    if c >= 70.0:
        return "HIGH"
    if c >= 60.0:
        return "MODERATE"
    return "LEAN"


def pillar_lean(home_val: Any, away_val: Any, tolerance: float = 1.5) -> str:
    diff = (to_num(home_val, 0.0) or 0.0) - (to_num(away_val, 0.0) or 0.0)
    if abs(diff) < tolerance:
        return "even"
    return "home" if diff > 0 else "away"


# --- CORE MATCHUP SCORER ---


def score_matchup(
    home: Optional[Dict[str, Any]],
    away: Optional[Dict[str, Any]],
    weights: Optional[Dict[str, Any]] = None,
    *,
    league: Optional[str] = None,
    league_weights: Optional[Dict[str, Dict[str, Any]]] = None,
    global_weights: Optional[Dict[str, Any]] = None,
    use_gematria: bool = False,
    live_shift: float = 0.0,
    fair_home_prob: Optional[float] = None,
) -> Dict[str, Any]:
    h = home or {}
    a = away or {}

    w = get_league_weights(
        league,
        overrides=weights,
        league_overrides=league_weights,
        use_gematria=use_gematria,
        global_fallback=global_weights,
    )
    total_weight = (w["gem"] + w["h2h"] + w["ros"]) or 100.0
    gem_active = w["gem"] > 0.0

    raw_home_gem = clamp(to_num(h.get("gem"), 0.0), 0.0, 100.0)
    raw_away_gem = clamp(to_num(a.get("gem"), 0.0), 0.0, 100.0)
    raw_home_h2h = clamp(to_num(h.get("h2h"), 50.0), 0.0, 100.0)
    raw_away_h2h = clamp(to_num(a.get("h2h"), 50.0), 0.0, 100.0)
    raw_home_ros = scale_ros(h.get("ros"))
    raw_away_ros = scale_ros(a.get("ros"))
    home_line_move = float(to_num(h.get("line_move", h.get("lineMove")), 0.0) or 0.0)
    away_line_move = float(to_num(a.get("line_move", a.get("lineMove")), 0.0) or 0.0)

    h_gem = round_to(scale_gematria(raw_home_gem), 2)
    a_gem = round_to(scale_gematria(raw_away_gem), 2)
    h_h2h = round_to(
        clamp(normalize_h2h(raw_home_h2h) + (3.0 if home_line_move >= 3.0 else 0.0), 0.0, 100.0),
        2,
    )
    a_h2h = round_to(
        clamp(normalize_h2h(raw_away_h2h) + (3.0 if away_line_move >= 3.0 else 0.0), 0.0, 100.0),
        2,
    )
    h_ros = round_to(raw_home_ros, 2)
    a_ros = round_to(raw_away_ros, 2)

    home_weighted = {
        "gem": round_to((h_gem * w["gem"]) / total_weight, 2),
        "h2h": round_to((h_h2h * w["h2h"]) / total_weight, 2),
        "ros": round_to((h_ros * w["ros"]) / total_weight, 2),
    }
    away_weighted = {
        "gem": round_to((a_gem * w["gem"]) / total_weight, 2),
        "h2h": round_to((a_h2h * w["h2h"]) / total_weight, 2),
        "ros": round_to((a_ros * w["ros"]) / total_weight, 2),
    }

    home_score = round_to(
        (h_gem * w["gem"] + h_h2h * w["h2h"] + h_ros * w["ros"]) / total_weight,
        2,
    )
    away_score = round_to(
        (a_gem * w["gem"] + a_h2h * w["h2h"] + a_ros * w["ros"]) / total_weight,
        2,
    )

    pick = "home" if home_score >= away_score else "away"
    market_dog = (
        None
        if raw_home_h2h == raw_away_h2h
        else ("home" if raw_home_h2h < raw_away_h2h else "away")
    )

    # Underdog Agreement Gate: prevents unverified longshot flips in both 2-Pillar and 3-Pillar modes
    dog_gate_triggered = False
    dog_gate_reason = "Market favorite aligned across weighted pillars."

    if market_dog and pick == market_dog:
        dog_h2h = raw_home_h2h if pick == "home" else raw_away_h2h
        dog_ros = raw_home_ros if pick == "home" else raw_away_ros
        fav_ros = raw_away_ros if pick == "home" else raw_home_ros
        dog_gem = raw_home_gem if pick == "home" else raw_away_gem
        fav_gem = raw_away_gem if pick == "home" else raw_home_gem
        dog_move = home_line_move if pick == "home" else away_line_move

        close_market = dog_h2h >= 44.0
        form_threshold = 22.0 if gem_active else 18.0
        both_agree = gem_active and (dog_ros > fav_ros) and (dog_gem > fav_gem)
        strong_form_edge = (dog_ros - fav_ros) >= form_threshold
        sharp_steam = dog_move >= 3.0

        if close_market and (both_agree or strong_form_edge or sharp_steam):
            triggers = []
            if both_agree:
                triggers.append("form + signal agreement")
            if strong_form_edge:
                triggers.append(f"+{round_to(dog_ros - fav_ros, 1)} form/rest edge")
            if sharp_steam:
                triggers.append(f"+{dog_move:g}% sharp steam")
            dog_gate_reason = (
                f"Live underdog approved: close market ({dog_h2h:g}) with {', '.join(triggers)}."
            )
        else:
            pick = "away" if pick == "home" else "home"
            dog_gate_triggered = True
            if not close_market:
                dog_gate_reason = (
                    f"Longshot blocked: underdog market score ({dog_h2h:g}) below 44 threshold; favorite held."
                )
            elif gem_active:
                dog_gate_reason = (
                    "Underdog blocked: lacked dual-pillar agreement, >=22 form gap, or >=3% sharp steam."
                )
            else:
                dog_gate_reason = (
                    "Underdog blocked: lacked >=18 form/rest edge or >=3% sharp steam."
                )

    pick_score = home_score if pick == "home" else away_score
    opp_score = away_score if pick == "home" else home_score
    score_margin = round_to(pick_score - opp_score, 2)
    confidence_diff = round_to(abs(home_score - away_score), 2)

    # Unified canonical pre-game confidence (50-96%), identical in Python & JS
    pregame_confidence = int(clamp(js_round(50.0 + max(0.0, score_margin) * 0.5), 50, 96))
    shift = float(to_num(live_shift, 0.0) or 0.0)
    confidence = (
        int(clamp(js_round(pregame_confidence + shift), 5, 99))
        if shift != 0.0
        else pregame_confidence
    )

    fair_home = to_num(fair_home_prob, None)
    fair_pick_prob_pct = (
        round_to((fair_home if pick == "home" else (1.0 - fair_home)) * 100.0, 1)
        if fair_home is not None
        else None
    )
    edge_pct = (
        round_to(pregame_confidence - fair_pick_prob_pct, 1)
        if fair_pick_prob_pct is not None
        else None
    )

    return {
        "engine_version": ENGINE_VERSION,
        "mode": "alt_signals_3pillar" if gem_active else "core_2pillar",
        "pick": pick,
        "home_score": home_score,
        "away_score": away_score,
        "pick_score": pick_score,
        "opp_score": opp_score,
        "score_margin": score_margin,
        "confidence_diff": confidence_diff,
        "pregame_confidence": pregame_confidence,
        "confidence": confidence,
        "confidence_tier": classify_confidence_tier(pregame_confidence),
        "fair_pick_prob_pct": fair_pick_prob_pct,
        "edge_pct": edge_pct,
        "is_underdog_pick": bool(market_dog and pick == market_dog),
        "dog_gate_triggered": dog_gate_triggered,
        "dog_gate_reason": dog_gate_reason,
        "weights_used": w,
        "pillars": {
            "home": {
                "raw_gem": raw_home_gem,
                "scaled_gem": h_gem,
                "raw_h2h": raw_home_h2h,
                "norm_h2h": h_h2h,
                "raw_ros": raw_home_ros,
                "line_move": home_line_move,
            },
            "away": {
                "raw_gem": raw_away_gem,
                "scaled_gem": a_gem,
                "raw_h2h": raw_away_h2h,
                "norm_h2h": a_h2h,
                "raw_ros": raw_away_ros,
                "line_move": away_line_move,
            },
            "home_weighted": home_weighted,
            "away_weighted": away_weighted,
        },
        "pillar_leans": {
            "gem": pillar_lean(h_gem, a_gem, 2.0) if gem_active else "off",
            "h2h": pillar_lean(h_h2h, a_h2h, 2.0),
            "ros": pillar_lean(h_ros, a_ros, 2.0),
        },
    }


def run_self_test() -> None:
    """QA parity self-test confirming dual-mode weights, league precedence, 3-way soccer no-vig, ROS, and gating."""
    # 1. Core 2-Pillar league precedence (global_weights must NOT overwrite league_weights)
    nhl_core = score_matchup(
        {"gem": 90, "h2h": 54, "ros": 62},
        {"gem": 10, "h2h": 46, "ros": 48},
        league="NHL",
        league_weights={"NHL": {"gem": 0, "h2h": 58, "ros": 42}},
        global_weights={"gem": 0, "h2h": 64, "ros": 36},
        use_gematria=False,
    )
    assert nhl_core["weights_used"] == {"gem": 0.0, "h2h": 58.0, "ros": 42.0}
    assert nhl_core["mode"] == "core_2pillar"
    assert nhl_core["pillar_leans"]["gem"] == "off"

    # 2. Alt-Signals 3-Pillar mode resolves sport-tuned Gematria weights cleanly
    ncaaw_alt = score_matchup(
        {"gem": 60, "h2h": 54, "ros": 70},
        {"gem": 18, "h2h": 46, "ros": 50},
        league="NCAAW",
        league_weights=ALT_LEAGUE_WEIGHTS,
        use_gematria=True,
    )
    assert ncaaw_alt["weights_used"] == {"gem": 4.0, "h2h": 62.0, "ros": 34.0}
    assert ncaaw_alt["mode"] == "alt_signals_3pillar"

    # 3. Canonical ROS: combat home suppression, capped injury deduction, and non-D1 exhibition prior
    combat_home = compute_ros_score({"overall_pct": 0.6, "is_home": True, "is_combat": True})
    combat_away = compute_ros_score({"overall_pct": 0.6, "is_home": False, "is_combat": True})
    assert combat_home == combat_away

    injured_ros = compute_ros_score({"overall_pct": 0.6, "injury_out_count": 6})
    uninjured_ros = compute_ros_score({"overall_pct": 0.6, "injury_out_count": 0})
    assert round_to(uninjured_ros - injured_ros, 1) == DEFAULT_RUNTIME_TUNABLES["injury_cap"]

    non_d1_ros = compute_ros_score({"overall_pct": None, "is_non_d1": True})
    d1_str_ros = compute_ros_score({"overall_pct": 0.30, "is_home": True})
    assert non_d1_ros < d1_str_ros

    # 4. Underdog Agreement Gate blocks longshot and approves live close-market dog
    gated = score_matchup(
        {"gem": 100, "h2h": 43, "ros": 95},
        {"gem": 0, "h2h": 45, "ros": 20},
        league="NBA",
        use_gematria=False,
    )
    assert gated["dog_gate_triggered"] is True
    assert gated["pick"] == "away"

    live_dog = score_matchup(
        {"gem": 80, "h2h": 47, "ros": 78},
        {"gem": 15, "h2h": 53, "ros": 52},
        league="NBA",
        use_gematria=True,
    )
    assert live_dog["dog_gate_triggered"] is False
    assert live_dog["is_underdog_pick"] is True
    assert live_dog["pick"] == "home"

    # 5. 2-way & 3-way soccer No-Vig math (never negative vig)
    nv2 = compute_no_vig_probabilities(-110, -110)
    assert nv2["valid"] is True and nv2["home_prob"] == 0.5 and nv2["vig_pct"] > 0.0

    nv3_explicit = compute_no_vig_probabilities(-115, 265, 270)
    assert nv3_explicit["is_three_way"] is True and nv3_explicit["vig_pct"] > 0.0
    assert abs((nv3_explicit["home_prob"] + nv3_explicit["away_prob"] + nv3_explicit["draw_prob"]) - 1.0) < 0.01

    nv3_inferred = compute_no_vig_probabilities(-115, 265, is_three_way=True)
    assert nv3_inferred["is_three_way"] is True and nv3_inferred["vig_pct"] > 0.0
    assert nv3_inferred["home_prob"] < 0.55

    # 6. Fee-adjusted exchange EV & playable odds guardrail
    gross_ev = compute_ev_pct(0.58, -110)
    kalshi_ev = compute_exchange_ev_pct(0.58, -110, "kalshi")
    assert gross_ev > kalshi_ev
    assert is_playable_odds(-145) is True and is_playable_odds(-49900) is False


if __name__ == "__main__":
    run_self_test()
    print(f"{ENGINE_VERSION} self-test passed.")