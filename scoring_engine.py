# scoring_engine.py — AlignIQ Canonical Quantitative Scoring Engine (v2.1)
# Single source of truth for backend grading, 500+ game backtests, CEO runtime overrides, and calibration.
# Mirrored 1-to-1 with scoring_engine.js for zero frontend/backend drift.

import math
from typing import Any, Dict, Optional

ENGINE_VERSION: str = "aligniq-v2.1"

DEFAULT_WEIGHTS: Dict[str, int] = {
    "gem": 10,
    "h2h": 60,
    "ros": 30,
}

DEFAULT_RUNTIME_TUNABLES: Dict[str, Any] = {
    "l5_weight": 0.20,
    "injury_out_penalty": 2.5,
    "injury_cap": 10.0,
    "b2b_penalty": 6.5,
    "apex_threshold": 85,
}

LEAGUE_WEIGHTS: Dict[str, Dict[str, int]] = {
    "NBA":    {"gem": 10, "h2h": 60, "ros": 30},
    "NFL":    {"gem": 10, "h2h": 60, "ros": 30},
    "MLB":    {"gem": 10, "h2h": 60, "ros": 30},
    "WNBA":   {"gem": 10, "h2h": 60, "ros": 30},
    "UFC":    {"gem": 10, "h2h": 60, "ros": 30},
    "PFL":    {"gem": 10, "h2h": 60, "ros": 30},
    "BOXING": {"gem": 10, "h2h": 60, "ros": 30},
    "BKFC":   {"gem": 10, "h2h": 60, "ros": 30},
    "NHL":    {"gem": 10, "h2h": 55, "ros": 35},
    "EPL":    {"gem": 10, "h2h": 55, "ros": 35},
    "MLS":    {"gem": 10, "h2h": 55, "ros": 35},
    "UCL":    {"gem": 10, "h2h": 55, "ros": 35},
    "NCAAF":  {"gem": 8,  "h2h": 68, "ros": 24},
    "NCAAB":  {"gem": 8,  "h2h": 68, "ros": 24},
    "NCAAW":  {"gem": 8,  "h2h": 68, "ros": 24},
}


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


def get_league_weights(
    league: Optional[str] = None,
    overrides: Optional[Dict[str, Any]] = None,
    league_overrides: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, float]:
    key = str(league or "").upper()
    base = (
        (league_overrides.get(key) if isinstance(league_overrides, dict) else None)
        or LEAGUE_WEIGHTS.get(key)
        or DEFAULT_WEIGHTS
    )
    merged = {**base, **(overrides or {})}
    return {
        "gem": max(0.0, float(to_num(merged.get("gem"), DEFAULT_WEIGHTS["gem"]))),
        "h2h": max(0.0, float(to_num(merged.get("h2h"), DEFAULT_WEIGHTS["h2h"]))),
        "ros": max(0.0, float(to_num(merged.get("ros"), DEFAULT_WEIGHTS["ros"]))),
    }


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
                    75.0,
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

    base_pct = clamp(overall_raw, 0.0, 1.0) if overall_raw is not None else 0.5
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


# --- ODDS, NO-VIG, +EV & KELLY UTILITIES ---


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


def compute_no_vig_probabilities(home_ml: Any, away_ml: Any) -> Dict[str, Any]:
    h = to_num(home_ml, None)
    a = to_num(away_ml, None)
    if h is None or a is None or h == 0.0 or a == 0.0:
        return {"home_prob": 0.5, "away_prob": 0.5, "vig_pct": 0.0, "valid": False}
    ih = american_to_implied(h)
    ia = american_to_implied(a)
    overround = ih + ia
    if overround <= 0.0:
        return {"home_prob": 0.5, "away_prob": 0.5, "vig_pct": 0.0, "valid": False}
    return {
        "home_prob": round_to(ih / overround, 4),
        "away_prob": round_to(ia / overround, 4),
        "vig_pct": round_to((overround - 1.0) * 100.0, 2),
        "valid": True,
    }


def compute_ev_pct(fair_prob_01: Any, american_odds: Any) -> float:
    p = to_num(fair_prob_01, None)
    o = to_num(american_odds, None)
    if p is None or p <= 0.0 or p >= 1.0 or o is None or o == 0.0:
        return 0.0
    return round_to(((p * american_to_decimal(o)) - 1.0) * 100.0, 2)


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
    live_shift: float = 0.0,
    fair_home_prob: Optional[float] = None,
) -> Dict[str, Any]:
    h = home or {}
    a = away or {}

    w = get_league_weights(league, weights, league_weights)
    total_weight = (w["gem"] + w["h2h"] + w["ros"]) or 100.0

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

    # Underdog Agreement Gate: prevents unverified longshot flips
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
        both_agree = (dog_ros > fav_ros) and (dog_gem > fav_gem)
        strong_form_edge = (dog_ros - fav_ros) >= 22.0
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
            dog_gate_reason = (
                f"Longshot blocked: underdog market score ({dog_h2h:g}) below 44 threshold; favorite held."
                if not close_market
                else "Underdog blocked: lacked dual-pillar agreement, >=22 form gap, or >=3% sharp steam."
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
            "gem": pillar_lean(h_gem, a_gem, 2.0),
            "h2h": pillar_lean(h_h2h, a_h2h, 2.0),
            "ros": pillar_lean(h_ros, a_ros, 2.0),
        },
    }


def run_self_test() -> None:
    """Quick QA sanity check confirming null safety, ROS tunables, gating, and odds math."""
    # 1. Null-safe sparse input & PFL league weight resolution
    sparse = score_matchup({"gem": None, "h2h": None, "ros": None}, {"gem": 10, "h2h": 50, "ros": 50}, league="PFL")
    assert 50 <= sparse["pregame_confidence"] <= 96
    assert sparse["weights_used"] == {"gem": 10.0, "h2h": 60.0, "ros": 30.0}

    # 2. Canonical ROS composite: combat home suppression + capped injury deduction
    combat_home = compute_ros_score({"overall_pct": 0.6, "is_home": True, "is_combat": True})
    combat_away = compute_ros_score({"overall_pct": 0.6, "is_home": False, "is_combat": True})
    assert combat_home == combat_away

    injured_ros = compute_ros_score({"overall_pct": 0.6, "injury_out_count": 6})
    uninjured_ros = compute_ros_score({"overall_pct": 0.6, "injury_out_count": 0})
    assert round_to(uninjured_ros - injured_ros, 1) == DEFAULT_RUNTIME_TUNABLES["injury_cap"]

    # 3. Longshot underdog blocked by Underdog Agreement Gate
    gated = score_matchup(
        {"gem": 100, "h2h": 43, "ros": 95},
        {"gem": 0, "h2h": 45, "ros": 20},
        league="NBA",
    )
    assert gated["dog_gate_triggered"] is True
    assert gated["pick"] == "away"

    # 4. Live close-market underdog approved with dual agreement
    live_dog = score_matchup(
        {"gem": 80, "h2h": 47, "ros": 78},
        {"gem": 15, "h2h": 53, "ros": 52},
        league="NBA",
    )
    assert live_dog["dog_gate_triggered"] is False
    assert live_dog["is_underdog_pick"] is True
    assert live_dog["pick"] == "home"

    # 5. No-vig & +EV math check
    nv = compute_no_vig_probabilities(-110, -110)
    assert nv["valid"] is True and nv["home_prob"] == 0.5
    assert compute_ev_pct(0.55, -110) > 0.0


if __name__ == "__main__":
    run_self_test()
    print(f"{ENGINE_VERSION} self-test passed.")