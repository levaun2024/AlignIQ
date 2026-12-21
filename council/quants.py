# council/quants.py — Dr. Priya Nair (LEAD QUANT)
# 60-day live calibration, Closing Line Value (CLV%) telemetry, factor attribution, Apex cohort tracking,
# +EV/ROI & Quarter-Kelly tracking, dual-mode (Core 2-Pillar + Alt-Signals 3-Pillar) large-scale walk-forward
# weight tuning, per-sport factor profile persistence, and the leakage-free 500+ game ESPN historical backtest engine.
from __future__ import annotations

import math
import re
from typing import Any, Dict, List, Optional, Set, Tuple

import scoring_engine as se
from council.data_worker import (
    _compute_pillar_inputs,
    _extract_espn_odds,
    _extract_team_identity,
    _strip_internal_team_fields,
)
from council.registry import (
    ALGO_CONFIG_FILE,
    BACKTEST_REPORT_FILE,
    LEAGUE_CONFIG,
    OWNER_APPROVALS_FILE,
    espn_scoreboard_url,
    espn_urls_for_game,
    et_date_str,
    fetch_json,
    get_agent_meta,
    is_raw_id_or_placeholder,
    iso_utc,
    load_json,
    now_et,
    parse_iso_date,
    save_json,
)

# Multi-sport league priority for balanced 500+ game backtests (0 Odds API credits)
BACKTEST_LEAGUES: Tuple[str, ...] = (
    "NBA",
    "NHL",
    "NCAAB",
    "NCAAW",
    "NFL",
    "NCAAF",
    "EPL",
    "MLS",
)

DEFAULT_BACKTEST_TARGET_GAMES: int = 560
MIN_BACKTEST_REQUIRED_GAMES: int = 500
MAX_BACKTEST_LOOKBACK_DAYS: int = 50
BACKTEST_REFRESH_DAYS: int = 7
MAX_WEIGHT_STEP_PCT: int = 10

# Large-Scale Walk-Forward Guardrails (prevents single-game / short-streak weight shifts)
MIN_WALK_FORWARD_GAMES: int = 60
MIN_WALK_FORWARD_HOLDOUT: int = 21
MIN_HOLDOUT_BRIER_GAIN: float = 0.0030
MIN_HOLDOUT_ROI_FLOOR: float = 0.0
MIN_TIER_MONOTONICITY_SAMPLE: int = 3
MONTHLY_WIN_RATE_TARGET_PCT: float = 95.0


# --- ALGO CONFIG & CEO APPROVAL APPLICATION (DUAL-MODE + SPORT PROFILES + APPROVED/MODIFIED) ---


def _coerce_core_2pillar(vec: Dict[str, Any], fallback: Dict[str, int]) -> Dict[str, int]:
    """Ensure Core 2-Pillar weight vector sums to 100 with gem == 0."""
    gem = max(0, int(round(se.to_num(vec.get("gem"), fallback["gem"]) or 0)))
    h2h = max(0, int(round(se.to_num(vec.get("h2h"), fallback["h2h"]) or fallback["h2h"])))
    ros = max(0, int(round(se.to_num(vec.get("ros"), fallback["ros"]) or fallback["ros"])))
    if gem > 0 or (h2h + ros) != 100:
        base = h2h + ros
        if base <= 0:
            return dict(fallback)
        new_h2h = int(se.js_round((h2h / base) * 100.0))
        return {"gem": 0, "h2h": new_h2h, "ros": 100 - new_h2h}
    return {"gem": 0, "h2h": h2h, "ros": ros}


def _coerce_alt_3pillar(vec: Dict[str, Any], fallback: Dict[str, int]) -> Dict[str, int]:
    """Ensure Alternative Signals 3-Pillar weight vector sums to 100 with sport-tuned gem."""
    gem = int(round(se.clamp(se.to_num(vec.get("gem"), fallback["gem"]), 2, 20)))
    h2h = int(round(se.clamp(se.to_num(vec.get("h2h"), fallback["h2h"]), 45, 78)))
    ros = 100 - gem - h2h
    if ros < 15 or ros > 45:
        return dict(fallback)
    return {"gem": gem, "h2h": h2h, "ros": ros}


def _default_sport_factor_profiles() -> Dict[str, Dict[str, Any]]:
    """Build serializable per-sport factor profiles from canonical scoring_engine definitions."""
    grouped_leagues: Dict[str, List[str]] = {}
    for lg, prof_key in se.LEAGUE_TO_PROFILE.items():
        grouped_leagues.setdefault(prof_key, []).append(lg)

    profiles: Dict[str, Dict[str, Any]] = {}
    for prof_key, spec in se.SPORT_FACTOR_PROFILES.items():
        if prof_key == "DEFAULT":
            continue
        profiles[prof_key] = {
            "leagues": grouped_leagues.get(prof_key, []),
            "weights": dict(spec["weights"]),
            "margin_scale": float(spec["margin_scale"]),
            "home_bonus": float(spec["home_bonus"]),
            "b2b_penalty": float(spec["b2b_penalty"]),
            "injury_out_penalty": float(spec["injury_out_penalty"]),
            "injury_cap": float(spec["injury_cap"]),
            "neutral_venue": bool(spec["neutral_venue"]),
            "matchup_edge_label": str(spec["matchup_edge_label"]),
        }
    return profiles


def load_or_init_algo_config() -> Dict[str, Any]:
    raw = load_json(ALGO_CONFIG_FILE, default={})
    if not isinstance(raw, dict):
        raw = {}

    schema_str = str(raw.get("schema_version") or "")
    is_v22_plus = schema_str.startswith("2.2") or schema_str.startswith("2.3")

    # 1. Core 2-Pillar weights (0% Gematria) — preserves all leagues including Esports & Tennis
    stored_lw = raw.get("league_weights") if isinstance(raw.get("league_weights"), dict) else {}
    league_weights: Dict[str, Dict[str, int]] = {}
    for lg, defaults in se.LEAGUE_WEIGHTS.items():
        custom = stored_lw.get(lg) if (is_v22_plus and isinstance(stored_lw.get(lg), dict)) else {}
        league_weights[lg] = _coerce_core_2pillar(custom, defaults) if custom else dict(defaults)

    base_w = raw.get("weights") if (is_v22_plus and isinstance(raw.get("weights"), dict)) else {}
    global_weights = _coerce_core_2pillar(base_w, se.DEFAULT_WEIGHTS) if base_w else dict(se.DEFAULT_WEIGHTS)

    # 2. Alternative Signals 3-Pillar weights (sport-tuned Gematria when toggled ON)
    stored_alt_lw = (
        raw.get("alt_league_weights")
        if isinstance(raw.get("alt_league_weights"), dict)
        else (stored_lw if not is_v22_plus else {})
    )
    alt_league_weights: Dict[str, Dict[str, int]] = {}
    for lg, defaults in se.ALT_LEAGUE_WEIGHTS.items():
        custom = stored_alt_lw.get(lg) if isinstance(stored_alt_lw.get(lg), dict) else {}
        alt_league_weights[lg] = _coerce_alt_3pillar(custom, defaults) if custom else dict(defaults)

    raw_alt_w = raw.get("alt_weights") if isinstance(raw.get("alt_weights"), dict) else {}
    alt_weights = _coerce_alt_3pillar(raw_alt_w, se.ALT_DEFAULT_WEIGHTS) if raw_alt_w else dict(se.ALT_DEFAULT_WEIGHTS)

    # 3. Per-sport outcome-driving factor profiles (merged over canonical defaults)
    default_profiles = _default_sport_factor_profiles()
    stored_profiles = raw.get("sport_factor_profiles") if isinstance(raw.get("sport_factor_profiles"), dict) else {}
    sport_factor_profiles: Dict[str, Dict[str, Any]] = {}
    for p_key, p_def in default_profiles.items():
        custom_p = stored_profiles.get(p_key) if isinstance(stored_profiles.get(p_key), dict) else {}
        merged_p = {**p_def, **custom_p}
        if isinstance(custom_p.get("weights"), dict):
            merged_p["weights"] = {**p_def["weights"], **custom_p["weights"]}
        sport_factor_profiles[p_key] = merged_p

    runtime_tunables = se.get_runtime_tunables(raw.get("runtime_tunables"))
    raw_ui = raw.get("ui_overrides") if isinstance(raw.get("ui_overrides"), dict) else {}
    ui_overrides = {
        "default_filter": str(raw_ui.get("default_filter") or "all"),
        "owner_auto_bypass_cache": bool(raw_ui.get("owner_auto_bypass_cache", False)),
        "alt_signals_enabled_default": bool(raw_ui.get("alt_signals_enabled_default", False)),
    }

    applied_ids = raw.get("applied_approval_ids")
    if not isinstance(applied_ids, list):
        applied_ids = []

    changelog = raw.get("weight_changelog")
    if not isinstance(changelog, list):
        changelog = []

    return {
        "schema_version": "2.3.0",
        "engine_version": se.ENGINE_VERSION,
        "updated_at": raw.get("updated_at") or iso_utc(),
        "weights": global_weights,
        "league_weights": league_weights,
        "alt_weights": alt_weights,
        "alt_league_weights": alt_league_weights,
        "sport_factor_profiles": sport_factor_profiles,
        "runtime_tunables": runtime_tunables,
        "ui_overrides": ui_overrides,
        "applied_approval_ids": applied_ids,
        "weight_changelog": changelog[:80],
    }


def _validate_weight_vec(vec: Any) -> Optional[Dict[str, int]]:
    if not isinstance(vec, dict):
        return None
    gem = int(round(se.to_num(vec.get("gem"), -1) or -1))
    h2h = int(round(se.to_num(vec.get("h2h"), -1) or -1))
    ros = int(round(se.to_num(vec.get("ros"), -1) or -1))
    if gem < 0 or h2h < 0 or ros < 0 or (gem + h2h + ros) != 100:
        return None
    return {"gem": gem, "h2h": h2h, "ros": ros}


def apply_ceo_weight_approvals(algo_config: Dict[str, Any]) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Apply CEO-approved or CEO-modified proposals from owner_approvals.json (supports Core 2-Pillar & Alt 3-Pillar)."""
    approvals = load_json(OWNER_APPROVALS_FILE, default={})
    if not isinstance(approvals, dict):
        return algo_config, []

    decisions = approvals.get("decisions")
    if not isinstance(decisions, dict):
        return algo_config, []

    applied_set = set(algo_config.get("applied_approval_ids") or [])
    newly_applied: List[Dict[str, Any]] = []

    for pid, entry in decisions.items():
        if not isinstance(entry, dict):
            continue
        if pid in applied_set:
            continue

        decision = str(entry.get("decision") or "").upper()
        if decision not in ("APPROVED", "MODIFIED"):
            continue

        patch = entry.get("parameter_patch") if isinstance(entry.get("parameter_patch"), dict) else {}
        changed_anything = False
        league = str(patch.get("league") or entry.get("league") or "GLOBAL").upper()
        weight_mode = str(patch.get("weight_mode") or entry.get("weight_mode") or "").lower()

        # 1. Apply primary or alt weight vector update
        raw_weights = patch.get("weights") if isinstance(patch.get("weights"), dict) else entry.get("proposed_weights")
        new_vec = _validate_weight_vec(raw_weights)
        prev_vec = None

        if new_vec is not None:
            is_alt_target = (weight_mode == "alt_signals_3pillar") or (weight_mode != "core_2pillar" and new_vec["gem"] > 0)
            if is_alt_target:
                algo_config.setdefault("alt_league_weights", dict(se.ALT_LEAGUE_WEIGHTS))
                algo_config.setdefault("alt_weights", dict(se.ALT_DEFAULT_WEIGHTS))
                if league == "GLOBAL":
                    prev_vec = dict(algo_config["alt_weights"])
                    algo_config["alt_weights"] = new_vec
                else:
                    prev_vec = dict(algo_config["alt_league_weights"].get(league, se.ALT_DEFAULT_WEIGHTS))
                    algo_config["alt_league_weights"][league] = new_vec
            else:
                if league == "GLOBAL":
                    prev_vec = dict(algo_config["weights"])
                    algo_config["weights"] = new_vec
                else:
                    prev_vec = dict(algo_config["league_weights"].get(league, se.DEFAULT_WEIGHTS))
                    algo_config["league_weights"][league] = new_vec
            changed_anything = True

        # Optional explicit alt_weights patch alongside core weights
        raw_alt = patch.get("alt_weights") if isinstance(patch.get("alt_weights"), dict) else None
        alt_vec = _validate_weight_vec(raw_alt)
        if alt_vec is not None:
            algo_config.setdefault("alt_league_weights", dict(se.ALT_LEAGUE_WEIGHTS))
            if league == "GLOBAL":
                algo_config["alt_weights"] = alt_vec
            else:
                algo_config["alt_league_weights"][league] = alt_vec
            changed_anything = True

        # 2. Apply runtime_tunables patch
        raw_tunables = patch.get("runtime_tunables") if isinstance(patch.get("runtime_tunables"), dict) else None
        if raw_tunables:
            merged_tunables = {**(algo_config.get("runtime_tunables") or {}), **raw_tunables}
            algo_config["runtime_tunables"] = se.get_runtime_tunables(merged_tunables)
            changed_anything = True

        # 3. Apply UI overrides patch
        raw_ui = patch.get("ui_overrides") if isinstance(patch.get("ui_overrides"), dict) else None
        if raw_ui:
            algo_config["ui_overrides"] = {**(algo_config.get("ui_overrides") or {}), **raw_ui}
            changed_anything = True

        if not changed_anything:
            continue

        change_record = {
            "proposal_id": pid,
            "decision": decision,
            "league": league,
            "weight_mode": weight_mode or ("alt_signals_3pillar" if (new_vec and new_vec["gem"] > 0) else "core_2pillar"),
            "previous_weights": prev_vec,
            "new_weights": new_vec,
            "parameter_patch": patch or None,
            "note": str(entry.get("note") or ""),
            "approved_by": entry.get("decided_by") or "CEO",
            "applied_at": iso_utc(),
        }
        algo_config["applied_approval_ids"].append(pid)
        algo_config["weight_changelog"].insert(0, change_record)
        algo_config["weight_changelog"] = algo_config["weight_changelog"][:80]
        algo_config["updated_at"] = iso_utc()
        newly_applied.append(change_record)

    return algo_config, newly_applied


# --- CORE QUANTITATIVE EVALUATION ENGINE ---


def _derive_effective_ml(
    picked_ml: Optional[int],
    fair_pick_prob: Optional[float],
) -> Tuple[int, str]:
    """
    Resolve effective pricing odds for +EV and Quarter-Kelly sizing:
      1. Real posted closing/locked moneyline if available
      2. Vig-adjusted sportsbook moneyline derived from spread/fair probability (~4.5% hold)
      3. Standard -110 line fallback (matching flat 1u pricing)
    """
    if picked_ml is not None and picked_ml != 0:
        return int(picked_ml), "closing_ml"
    if fair_pick_prob is not None and 0.05 <= fair_pick_prob <= 0.95:
        vig_prob = min(0.96, max(0.04, fair_pick_prob * 1.0225))
        return int(se.decimal_to_american(1.0 / vig_prob)), "spread_derived_ml"
    return -110, "standard_110"


def _unit_profit_for_result(result: str, american_ml: Optional[float]) -> float:
    """Return profit in units for a 1-unit risk wager (uses locked ML or -110 standard line)."""
    if result == "PUSH":
        return 0.0
    if result == "LOSS":
        return -1.0
    if result == "WIN":
        ml = se.to_num(american_ml, None)
        if ml is None or ml == 0.0:
            ml = -110.0
        return round(se.american_to_profit_100(ml) / 100.0, 4)
    return 0.0


def evaluate_dataset(
    games: List[Dict[str, Any]],
    *,
    label: str = "live_archive",
    apex_threshold: float = 80.0,
) -> Dict[str, Any]:
    """Compute boardroom-grade calibration, CLV%, ROI, factor attribution, Apex cohort, and equity curves."""
    graded = [
        g
        for g in games
        if isinstance(g, dict)
        and str(g.get("status") or "").upper() == "GRADED"
        and str(g.get("result") or "").upper() in ("WIN", "LOSS", "PUSH")
    ]

    wins = losses = pushes = 0
    brier_sum = 0.0
    log_loss_sum = 0.0
    flat_profit_units = 0.0
    flat_staked_units = 0.0
    priced_profit_units = 0.0
    priced_staked_units = 0.0
    priced_wins = priced_losses = 0
    kelly_profit_units = 0.0
    kelly_staked_units = 0.0
    kelly_bets = 0

    clv_values: List[float] = []
    clv_pos = {"wins": 0, "losses": 0, "profit": 0.0}
    clv_neg = {"wins": 0, "losses": 0, "profit": 0.0}

    tiers: Dict[str, Dict[str, Any]] = {
        "LEAN":     {"range": "50-59%", "wins": 0, "losses": 0, "conf_sum": 0.0, "profit": 0.0},
        "MODERATE": {"range": "60-69%", "wins": 0, "losses": 0, "conf_sum": 0.0, "profit": 0.0},
        "HIGH":     {"range": "70-74%", "wins": 0, "losses": 0, "conf_sum": 0.0, "profit": 0.0},
        "ELITE":    {"range": "75%+",   "wins": 0, "losses": 0, "conf_sum": 0.0, "profit": 0.0},
    }

    apex_all = {"wins": 0, "losses": 0, "profit": 0.0}
    apex_unanimous = {"wins": 0, "losses": 0, "profit": 0.0}

    pillars_perf: Dict[str, Dict[str, int]] = {
        "gem": {"wins": 0, "losses": 0, "even": 0},
        "h2h": {"wins": 0, "losses": 0, "even": 0},
        "ros": {"wins": 0, "losses": 0, "even": 0},
    }
    consensus_all_agree = {"wins": 0, "losses": 0}
    consensus_split = {"wins": 0, "losses": 0}

    ev_positive = {"wins": 0, "losses": 0, "profit": 0.0, "staked": 0.0}
    ev_negative = {"wins": 0, "losses": 0, "profit": 0.0, "staked": 0.0}

    underdog_picks = {"wins": 0, "losses": 0, "profit": 0.0}
    favorite_picks = {"wins": 0, "losses": 0, "profit": 0.0}
    dog_gate = {"triggered": 0, "saved_losses": 0, "missed_upsets": 0}

    by_league: Dict[str, Dict[str, Any]] = {}
    by_date: Dict[str, Dict[str, Any]] = {}

    chronological = sorted(
        graded,
        key=lambda g: (str(g.get("date") or ""), str(g.get("tipoff_utc") or ""), str(g.get("event_id") or "")),
    )

    for rec in chronological:
        res = str(rec.get("result") or "").upper()
        if res == "PUSH":
            pushes += 1
            continue

        is_win = res == "WIN"
        if is_win:
            wins += 1
        else:
            losses += 1

        conf = float(se.to_num(rec.get("pregame_confidence", rec.get("confidence")), 55.0) or 55.0)
        prob = se.clamp(conf / 100.0, 0.01, 0.99)
        actual = 1.0 if is_win else 0.0

        brier = (prob - actual) ** 2
        ll = -(actual * math.log(prob) + (1.0 - actual) * math.log(1.0 - prob))
        brier_sum += brier
        log_loss_sum += ll

        odds_snap = rec.get("odds_snapshot") if isinstance(rec.get("odds_snapshot"), dict) else {}
        picked_ml = se.to_num(odds_snap.get("picked_ml"), None)
        effective_ml = se.to_num(odds_snap.get("effective_ml"), None)
        has_real_ml = picked_ml is not None and picked_ml != 0.0
        pricing_ml = picked_ml if has_real_ml else (effective_ml if (effective_ml and effective_ml != 0.0) else -110.0)

        profit_1u = _unit_profit_for_result(res, pricing_ml)
        flat_profit_units += profit_1u
        flat_staked_units += 1.0

        if has_real_ml:
            priced_profit_units += profit_1u
            priced_staked_units += 1.0
            if is_win:
                priced_wins += 1
            else:
                priced_losses += 1

        clv_val = se.to_num(odds_snap.get("clv_pct"), None)
        if clv_val is not None:
            clv_values.append(float(clv_val))
            c_bucket = clv_pos if clv_val > 0 else clv_neg
            c_bucket["wins" if is_win else "losses"] += 1
            c_bucket["profit"] += profit_1u

        raw_q_units = odds_snap.get("quarter_kelly_units")
        if raw_q_units is None:
            q_units = se.compute_quarter_kelly(prob, pricing_ml)["units"]
        else:
            q_units = float(se.to_num(raw_q_units, 0.0) or 0.0)

        if q_units > 0.0:
            kelly_bets += 1
            kelly_staked_units += q_units
            kelly_profit_units += profit_1u * q_units

        tier_key = str(rec.get("confidence_tier") or se.classify_confidence_tier(conf)).upper()
        if tier_key not in tiers:
            tier_key = se.classify_confidence_tier(conf)
        tiers[tier_key]["wins" if is_win else "losses"] += 1
        tiers[tier_key]["conf_sum"] += conf
        tiers[tier_key]["profit"] += profit_1u

        final_score = rec.get("final_score") if isinstance(rec.get("final_score"), dict) else {}
        winner_side = str(final_score.get("winner_side") or "").lower()
        if winner_side not in ("home", "away"):
            picked_side = str(rec.get("picked_side") or "home").lower()
            winner_side = picked_side if is_win else ("away" if picked_side == "home" else "home")

        leans = rec.get("pillar_leans") if isinstance(rec.get("pillar_leans"), dict) else {}
        active_keys = [k for k in ("h2h", "ros", "gem") if str(leans.get(k) or "even").lower() != "off"]
        directional_sides: Set[str] = set()
        for p_key in ("gem", "h2h", "ros"):
            lean = str(leans.get(p_key) or "even").lower()
            if lean in ("home", "away"):
                directional_sides.add(lean)
                if lean == winner_side:
                    pillars_perf[p_key]["wins"] += 1
                else:
                    pillars_perf[p_key]["losses"] += 1
            elif lean != "off":
                pillars_perf[p_key]["even"] += 1

        is_unanimous = (
            len(active_keys) >= 2
            and len(directional_sides) == 1
            and all(str(leans.get(k) or "even").lower() in ("home", "away") for k in active_keys)
        )
        if is_unanimous:
            consensus_all_agree["wins" if is_win else "losses"] += 1
        else:
            consensus_split["wins" if is_win else "losses"] += 1

        if conf >= apex_threshold:
            apex_all["wins" if is_win else "losses"] += 1
            apex_all["profit"] += profit_1u
            if is_unanimous:
                apex_unanimous["wins" if is_win else "losses"] += 1
                apex_unanimous["profit"] += profit_1u

        ev_val = se.to_num(odds_snap.get("ev_pct"), None)
        edge_val = se.to_num(odds_snap.get("edge_pct"), None)
        signal_edge = ev_val if ev_val is not None else edge_val
        if signal_edge is not None:
            bucket = ev_positive if signal_edge > 0 else ev_negative
            bucket["wins" if is_win else "losses"] += 1
            bucket["profit"] += profit_1u
            bucket["staked"] += 1.0

        if rec.get("is_underdog_pick"):
            underdog_picks["wins" if is_win else "losses"] += 1
            underdog_picks["profit"] += profit_1u
        else:
            favorite_picks["wins" if is_win else "losses"] += 1
            favorite_picks["profit"] += profit_1u

        if rec.get("dog_gate_triggered"):
            dog_gate["triggered"] += 1
            if is_win:
                dog_gate["saved_losses"] += 1
            else:
                dog_gate["missed_upsets"] += 1

        lg = str(rec.get("league") or "OTHER").upper()
        if lg not in by_league:
            by_league[lg] = {"wins": 0, "losses": 0, "profit": 0.0, "brier_sum": 0.0}
        by_league[lg]["wins" if is_win else "losses"] += 1
        by_league[lg]["profit"] += profit_1u
        by_league[lg]["brier_sum"] += brier

        d_key = str(rec.get("date") or "unknown")
        if d_key not in by_date:
            by_date[d_key] = {"date": d_key, "wins": 0, "losses": 0, "profit": 0.0}
        by_date[d_key]["wins" if is_win else "losses"] += 1
        by_date[d_key]["profit"] += profit_1u

    decided = wins + losses
    win_rate = round((wins / decided) * 100.0, 2) if decided > 0 else 0.0
    brier_score = round(brier_sum / decided, 4) if decided > 0 else None
    log_loss = round(log_loss_sum / decided, 4) if decided > 0 else None
    flat_roi = round((flat_profit_units / flat_staked_units) * 100.0, 2) if flat_staked_units > 0 else 0.0
    priced_roi = round((priced_profit_units / priced_staked_units) * 100.0, 2) if priced_staked_units > 0 else 0.0
    kelly_roi = round((kelly_profit_units / kelly_staked_units) * 100.0, 2) if kelly_staked_units > 0 else 0.0

    calibration_tiers: List[Dict[str, Any]] = []
    for t_name in ("LEAN", "MODERATE", "HIGH", "ELITE"):
        tb = tiers[t_name]
        n = tb["wins"] + tb["losses"]
        actual_pct = round((tb["wins"] / n) * 100.0, 1) if n > 0 else 0.0
        avg_pred = round(tb["conf_sum"] / n, 1) if n > 0 else 0.0
        calibration_tiers.append(
            {
                "tier": t_name,
                "range": tb["range"],
                "games": n,
                "wins": tb["wins"],
                "losses": tb["losses"],
                "win_rate_pct": actual_pct,
                "avg_predicted_conf_pct": avg_pred,
                "calibration_error_pct": round(actual_pct - avg_pred, 1) if n > 0 else 0.0,
                "profit_units": round(tb["profit"], 2),
                "roi_pct": round((tb["profit"] / n) * 100.0, 2) if n > 0 else 0.0,
            }
        )

    pillar_labels = {
        "gem": "Pattern Signals (Alt Lab)",
        "h2h": "Market Odds & Consensus Line",
        "ros": "Sport-Tuned Form, Rest, Injuries & Matchup",
    }
    factor_attribution: Dict[str, Any] = {}
    for p_key, p_stats in pillars_perf.items():
        p_decided = p_stats["wins"] + p_stats["losses"]
        factor_attribution[p_key] = {
            "label": pillar_labels[p_key],
            "directional_games": p_decided,
            "even_games": p_stats["even"],
            "wins": p_stats["wins"],
            "losses": p_stats["losses"],
            "accuracy_pct": round((p_stats["wins"] / p_decided) * 100.0, 2) if p_decided > 0 else 0.0,
        }

    league_breakdown: List[Dict[str, Any]] = []
    for lg, ls in sorted(by_league.items(), key=lambda kv: kv[1]["wins"] + kv[1]["losses"], reverse=True):
        n = ls["wins"] + ls["losses"]
        league_breakdown.append(
            {
                "league": lg,
                "games": n,
                "wins": ls["wins"],
                "losses": ls["losses"],
                "win_rate_pct": round((ls["wins"] / n) * 100.0, 2) if n > 0 else 0.0,
                "profit_units": round(ls["profit"], 2),
                "roi_pct": round((ls["profit"] / n) * 100.0, 2) if n > 0 else 0.0,
                "brier_score": round(ls["brier_sum"] / n, 4) if n > 0 else None,
            }
        )

    daily_trend: List[Dict[str, Any]] = []
    cum_units = 0.0
    cum_wins = 0
    cum_decided = 0
    for d_key in sorted(by_date.keys()):
        row = by_date[d_key]
        d_dec = row["wins"] + row["losses"]
        cum_units += row["profit"]
        cum_wins += row["wins"]
        cum_decided += d_dec
        daily_trend.append(
            {
                "date": d_key,
                "games": d_dec,
                "wins": row["wins"],
                "losses": row["losses"],
                "daily_profit_units": round(row["profit"], 2),
                "cumulative_profit_units": round(cum_units, 2),
                "cumulative_win_rate_pct": round((cum_wins / cum_decided) * 100.0, 2) if cum_decided > 0 else 0.0,
            }
        )

    def _cohort_summary(c: Dict[str, Any]) -> Dict[str, Any]:
        n = c["wins"] + c["losses"]
        return {
            "games": n,
            "wins": c["wins"],
            "losses": c["losses"],
            "win_rate_pct": round((c["wins"] / n) * 100.0, 2) if n > 0 else 0.0,
            "profit_units": round(c.get("profit", 0.0), 2),
            "roi_pct": round((c.get("profit", 0.0) / n) * 100.0, 2) if n > 0 else 0.0,
        }

    apex_summary = _cohort_summary(apex_all)
    apex_summary["threshold"] = int(round(apex_threshold))
    apex_summary["unanimous_3pillar"] = _cohort_summary(apex_unanimous)

    clv_n = len(clv_values)
    pos_clv_n = sum(1 for v in clv_values if v > 0)
    clv_summary = {
        "tracked_games": clv_n,
        "avg_clv_pct": round(sum(clv_values) / clv_n, 2) if clv_n > 0 else None,
        "positive_clv_games": pos_clv_n,
        "positive_clv_rate_pct": round((pos_clv_n / clv_n) * 100.0, 1) if clv_n > 0 else None,
        "positive_clv_cohort": _cohort_summary(clv_pos),
        "non_positive_clv_cohort": _cohort_summary(clv_neg),
    }

    gate_triggered = dog_gate["triggered"]
    gate_save_rate = round((dog_gate["saved_losses"] / gate_triggered) * 100.0, 1) if gate_triggered > 0 else 0.0
    priced_decided = priced_wins + priced_losses

    return {
        "dataset": label,
        "sample_size": decided,
        "record": f"{wins}-{losses}" + (f"-{pushes}" if pushes else ""),
        "wins": wins,
        "losses": losses,
        "pushes": pushes,
        "win_rate_pct": win_rate,
        "brier_score": brier_score,
        "log_loss": log_loss,
        "flat_1u": {
            "staked_units": round(flat_staked_units, 2),
            "profit_units": round(flat_profit_units, 2),
            "roi_pct": flat_roi,
        },
        "priced_ml_only": {
            "games": priced_decided,
            "coverage_pct": round((priced_decided / decided) * 100.0, 1) if decided > 0 else 0.0,
            "record": f"{priced_wins}-{priced_losses}",
            "profit_units": round(priced_profit_units, 2),
            "roi_pct": priced_roi,
        },
        "quarter_kelly": {
            "bets_sized": kelly_bets,
            "staked_units": round(kelly_staked_units, 2),
            "profit_units": round(kelly_profit_units, 2),
            "roi_pct": kelly_roi,
        },
        "clv_summary": clv_summary,
        "calibration_tiers": calibration_tiers,
        "apex_cohort": apex_summary,
        "factor_attribution": factor_attribution,
        "pillar_consensus": {
            "all_three_agree": _cohort_summary(consensus_all_agree),
            "split_pillars": _cohort_summary(consensus_split),
        },
        "ev_cohorts": {
            "positive_edge": _cohort_summary(ev_positive),
            "non_positive_edge": _cohort_summary(ev_negative),
        },
        "market_role_split": {
            "favorites": _cohort_summary(favorite_picks),
            "underdogs": _cohort_summary(underdog_picks),
        },
        "underdog_gate_audit": {
            "triggered": gate_triggered,
            "saved_losses": dog_gate["saved_losses"],
            "missed_upsets": dog_gate["missed_upsets"],
            "save_rate_pct": gate_save_rate,
        },
        "by_league": league_breakdown,
        "daily_trend": daily_trend,
    }


# --- DUAL-MODE LARGE-SCALE WALK-FORWARD WEIGHT OPTIMIZER (CORE 2-PILLAR & ALT 3-PILLAR) ---


def _compute_league_factor_attribution(lg_games: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Analyze which weighting pillars determined Wins vs Losses and track gap to 95% monthly win-rate target."""
    wins = losses = 0
    h2h_right_win = ros_right_win = 0
    h2h_misled_loss = ros_misled_loss = 0
    h2h_called_winner_on_loss = ros_called_winner_on_loss = 0
    tiers: Dict[str, Dict[str, int]] = {
        "ELITE": {"w": 0, "l": 0},
        "HIGH": {"w": 0, "l": 0},
        "MODERATE": {"w": 0, "l": 0},
        "LEAN": {"w": 0, "l": 0},
    }

    for g in lg_games:
        res = str(g.get("result") or "").upper()
        if res not in ("WIN", "LOSS"):
            continue
        is_win = res == "WIN"
        if is_win:
            wins += 1
        else:
            losses += 1

        tier = str(g.get("confidence_tier") or "MODERATE").upper()
        if tier in tiers:
            tiers[tier]["w" if is_win else "l"] += 1

        picked = str(g.get("picked_side") or "").lower()
        winner = str((g.get("final_score") or {}).get("winner_side") or "").lower()
        if winner not in ("home", "away"):
            winner = picked if is_win else ("away" if picked == "home" else "home")

        leans = g.get("pillar_leans") if isinstance(g.get("pillar_leans"), dict) else {}
        h2h_lean = str(leans.get("h2h") or "").lower()
        ros_lean = str(leans.get("ros") or "").lower()

        if is_win:
            if h2h_lean == winner:
                h2h_right_win += 1
            if ros_lean == winner:
                ros_right_win += 1
        else:
            if h2h_lean == picked:
                h2h_misled_loss += 1
            elif h2h_lean == winner:
                h2h_called_winner_on_loss += 1
            if ros_lean == picked:
                ros_misled_loss += 1
            elif ros_lean == winner:
                ros_called_winner_on_loss += 1

    decided = wins + losses
    wr = round((wins / decided) * 100.0, 2) if decided > 0 else 0.0
    elite_n = tiers["ELITE"]["w"] + tiers["ELITE"]["l"]
    elite_wr = round((tiers["ELITE"]["w"] / elite_n) * 100.0, 2) if elite_n > 0 else None

    h2h_misled_pct = round((h2h_misled_loss / losses) * 100.0, 1) if losses > 0 else 0.0
    ros_misled_pct = round((ros_misled_loss / losses) * 100.0, 1) if losses > 0 else 0.0
    h2h_correct_loss_pct = round((h2h_called_winner_on_loss / losses) * 100.0, 1) if losses > 0 else 0.0
    ros_correct_loss_pct = round((ros_called_winner_on_loss / losses) * 100.0, 1) if losses > 0 else 0.0

    dominant_loss_driver = "Balanced"
    if losses >= 3:
        if h2h_misled_pct >= ros_misled_pct + 10.0:
            dominant_loss_driver = "Market Odds"
        elif ros_misled_pct >= h2h_misled_pct + 10.0:
            dominant_loss_driver = "Form & Rest"

    return {
        "decided": decided,
        "wins": wins,
        "losses": losses,
        "win_rate_pct": wr,
        "monthly_target_pct": MONTHLY_WIN_RATE_TARGET_PCT,
        "gap_to_target_pct": round(max(0.0, MONTHLY_WIN_RATE_TARGET_PCT - wr), 2),
        "elite_win_rate_pct": elite_wr,
        "market_right_on_wins_pct": round((h2h_right_win / wins) * 100.0, 1) if wins > 0 else 0.0,
        "form_right_on_wins_pct": round((ros_right_win / wins) * 100.0, 1) if wins > 0 else 0.0,
        "market_misled_on_losses_pct": h2h_misled_pct,
        "form_misled_on_losses_pct": ros_misled_pct,
        "market_called_winner_on_losses_pct": h2h_correct_loss_pct,
        "form_called_winner_on_losses_pct": ros_correct_loss_pct,
        "dominant_loss_driver": dominant_loss_driver,
    }


def _rescore_subset(
    games: List[Dict[str, Any]],
    league: str,
    weights: Dict[str, int],
    *,
    use_gematria: bool,
) -> Dict[str, Any]:
    """Re-score games using a candidate weight vector and return Brier, win rate, ROI, and tier monotonicity."""
    wins = losses = 0
    brier_sum = 0.0
    profit = 0.0
    tier_counts: Dict[str, Dict[str, int]] = {
        "MODERATE": {"wins": 0, "losses": 0},
        "HIGH":     {"wins": 0, "losses": 0},
        "ELITE":    {"wins": 0, "losses": 0},
    }

    for g in games:
        pillars = g.get("pillars") if isinstance(g.get("pillars"), dict) else {}
        h_p = pillars.get("home") if isinstance(pillars.get("home"), dict) else None
        a_p = pillars.get("away") if isinstance(pillars.get("away"), dict) else None
        if not h_p or not a_p:
            continue

        final_score = g.get("final_score") if isinstance(g.get("final_score"), dict) else {}
        winner_side = str(final_score.get("winner_side") or "").lower()
        if winner_side not in ("home", "away"):
            continue

        odds_snap = g.get("odds_snapshot") if isinstance(g.get("odds_snapshot"), dict) else {}
        home_in = {
            "gem": h_p.get("raw_gem", 0),
            "h2h": h_p.get("raw_h2h", 50),
            "ros": h_p.get("raw_ros", 50),
            "line_move": h_p.get("line_move", 0),
        }
        away_in = {
            "gem": a_p.get("raw_gem", 0),
            "h2h": a_p.get("raw_h2h", 50),
            "ros": a_p.get("raw_ros", 50),
            "line_move": a_p.get("line_move", 0),
        }

        scored = se.score_matchup(
            home_in,
            away_in,
            weights=weights,
            league=league,
            use_gematria=use_gematria,
            fair_home_prob=odds_snap.get("fair_home_prob"),
        )
        pick = scored["pick"]
        is_win = pick == winner_side
        if is_win:
            wins += 1
        else:
            losses += 1

        tier_key = str(scored.get("confidence_tier") or "").upper()
        if tier_key in tier_counts:
            tier_counts[tier_key]["wins" if is_win else "losses"] += 1

        prob = se.clamp(scored["pregame_confidence"] / 100.0, 0.01, 0.99)
        brier_sum += (prob - (1.0 if is_win else 0.0)) ** 2

        pick_ml = odds_snap.get("home_ml") if pick == "home" else odds_snap.get("away_ml")
        profit += _unit_profit_for_result("WIN" if is_win else "LOSS", pick_ml)

    n = wins + losses
    if n == 0:
        return {"games": 0, "brier": 1.0, "win_rate": 0.0, "roi": 0.0, "tier_monotonic": True}

    populated_rates: List[float] = []
    for t_name in ("MODERATE", "HIGH", "ELITE"):
        tc = tier_counts[t_name]
        tn = tc["wins"] + tc["losses"]
        if tn >= MIN_TIER_MONOTONICITY_SAMPLE:
            populated_rates.append(tc["wins"] / tn)

    tier_monotonic = all(
        populated_rates[i] <= populated_rates[i + 1] + 1e-9
        for i in range(len(populated_rates) - 1)
    )

    return {
        "games": n,
        "brier": round(brier_sum / n, 5),
        "win_rate": round((wins / n) * 100.0, 2),
        "roi": round((profit / n) * 100.0, 2),
        "tier_monotonic": tier_monotonic,
    }


def _evaluate_mode_walk_forward(
    by_league: Dict[str, List[Dict[str, Any]]],
    league_weights_map: Dict[str, Dict[str, int]],
    *,
    use_gematria: bool,
    period_tag: str,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Run large-scale 65/35 chronological walk-forward tuning for Core 2-Pillar or Alt-Signals 3-Pillar mode."""
    proposals: List[Dict[str, Any]] = []
    watchlist: List[Dict[str, Any]] = []
    mode_key = "alt_signals_3pillar" if use_gematria else "core_2pillar"
    mode_label = "Alt-Signals 3-Pillar" if use_gematria else "Core 2-Pillar"
    builtin_table = se.ALT_LEAGUE_WEIGHTS if use_gematria else se.LEAGUE_WEIGHTS
    builtin_default = se.ALT_DEFAULT_WEIGHTS if use_gematria else se.DEFAULT_WEIGHTS

    for lg, lg_games in sorted(by_league.items()):
        chron = sorted(lg_games, key=lambda x: (str(x.get("date") or ""), str(x.get("event_id") or "")))
        cur_w = dict(league_weights_map.get(lg, builtin_table.get(lg, builtin_default)))
        factor_attr = _compute_league_factor_attribution(chron)

        if len(chron) < MIN_WALK_FORWARD_GAMES:
            if len(chron) >= 8:
                watchlist.append(
                    {
                        "league": lg,
                        "weight_mode": mode_key,
                        "sample_games": len(chron),
                        "holdout_games": 0,
                        "current_weights": cur_w,
                        "candidate_weights": cur_w,
                        "baseline_brier": None,
                        "candidate_brier": None,
                        "brier_improvement": 0.0,
                        "roi_lift_pct": 0.0,
                        "win_rate_lift_pct": 0.0,
                        "triggered_proposal": False,
                        "status": "GATHERING_SAMPLE",
                        "note": f"Need {MIN_WALK_FORWARD_GAMES - len(chron)} more decided {lg} games (min {MIN_WALK_FORWARD_GAMES}) before {mode_label} tuning activates.",
                    }
                )
            continue

        split_idx = int(len(chron) * 0.65)
        train_set = chron[:split_idx]
        holdout_set = chron[split_idx:]
        if len(holdout_set) < MIN_WALK_FORWARD_HOLDOUT:
            continue

        base_train = _rescore_subset(train_set, lg, cur_w, use_gematria=use_gematria)
        base_holdout = _rescore_subset(holdout_set, lg, cur_w, use_gematria=use_gematria)

        best_cand = None
        best_train_brier = base_train["brier"]
        closest_cand = None
        closest_train_brier = 999.0

        candidate_vecs: List[Dict[str, int]] = []
        if not use_gematria:
            for d_h2h in range(-MAX_WEIGHT_STEP_PCT, MAX_WEIGHT_STEP_PCT + 1, 2):
                if d_h2h == 0:
                    continue
                c_h2h = cur_w["h2h"] + d_h2h
                c_ros = 100 - c_h2h
                if 45 <= c_h2h <= 78 and 22 <= c_ros <= 55:
                    candidate_vecs.append({"gem": 0, "h2h": c_h2h, "ros": c_ros})
        else:
            for d_gem in range(-MAX_WEIGHT_STEP_PCT, MAX_WEIGHT_STEP_PCT + 1, 2):
                c_gem = cur_w["gem"] + d_gem
                if c_gem < 2 or c_gem > 16:
                    continue
                for d_h2h in range(-MAX_WEIGHT_STEP_PCT, MAX_WEIGHT_STEP_PCT + 1, 2):
                    c_h2h = cur_w["h2h"] + d_h2h
                    c_ros = 100 - c_gem - c_h2h
                    if c_h2h < 45 or c_h2h > 75 or c_ros < 18 or c_ros > 45:
                        continue
                    if abs(c_ros - cur_w["ros"]) > MAX_WEIGHT_STEP_PCT:
                        continue
                    if c_gem == cur_w["gem"] and c_h2h == cur_w["h2h"] and c_ros == cur_w["ros"]:
                        continue
                    candidate_vecs.append({"gem": c_gem, "h2h": c_h2h, "ros": c_ros})

        for cand_w in candidate_vecs:
            res_tr = _rescore_subset(train_set, lg, cand_w, use_gematria=use_gematria)
            if res_tr["brier"] < closest_train_brier:
                closest_train_brier = res_tr["brier"]
                closest_cand = (cand_w, res_tr)
            if res_tr["brier"] < best_train_brier - 0.0010:
                best_train_brier = res_tr["brier"]
                best_cand = (cand_w, res_tr)

        chosen = best_cand or closest_cand
        if not chosen:
            continue

        cand_w, _ = chosen
        cand_holdout = _rescore_subset(holdout_set, lg, cand_w, use_gematria=use_gematria)

        brier_gain = round(base_holdout["brier"] - cand_holdout["brier"], 5)
        roi_gain = round(cand_holdout["roi"] - base_holdout["roi"], 2)
        wr_gain = round(cand_holdout["win_rate"] - base_holdout["win_rate"], 2)
        mono_ok = bool(cand_holdout.get("tier_monotonic", True))

        triggered = bool(
            best_cand
            and brier_gain >= MIN_HOLDOUT_BRIER_GAIN
            and cand_holdout["roi"] >= MIN_HOLDOUT_ROI_FLOOR
            and roi_gain >= 0.0
            and mono_ok
        )

        cur_str = f"{cur_w['gem']}/{cur_w['h2h']}/{cur_w['ros']}" if use_gematria else f"{cur_w['h2h']}/{cur_w['ros']}"
        cand_str = f"{cand_w['gem']}/{cand_w['h2h']}/{cand_w['ros']}" if use_gematria else f"{cand_w['h2h']}/{cand_w['ros']}"

        watchlist.append(
            {
                "league": lg,
                "weight_mode": mode_key,
                "sample_games": len(chron),
                "holdout_games": len(holdout_set),
                "current_weights": cur_w,
                "candidate_weights": cand_w,
                "baseline_brier": base_holdout["brier"],
                "candidate_brier": cand_holdout["brier"],
                "brier_improvement": brier_gain,
                "roi_lift_pct": roi_gain,
                "win_rate_lift_pct": wr_gain,
                "tier_monotonic": mono_ok,
                "factor_postmortem": factor_attr,
                "target_95_gap_pct": factor_attr["gap_to_target_pct"],
                "triggered_proposal": triggered,
                "status": "PROPOSED_TO_CEO" if triggered else "HOLDING_CURRENT",
                "note": (
                    f"{mode_label} cleared large-scale holdout gate (Brier {brier_gain:+.4f} >= +{MIN_HOLDOUT_BRIER_GAIN:.4f}, "
                    f"Holdout ROI {cand_holdout['roi']:+.2f}%, Tier Monotonicity PASS) — queued in CEO Gate."
                    if triggered
                    else f"Current {cur_str} held ({mode_label}); closest {cand_str} yielded holdout Brier {brier_gain:+.4f} & ROI {roi_gain:+.2f}%."
                ),
            }
        )

        if triggered:
            prefix = "weight-alt" if use_gematria else "weight-core"
            proposals.append(
                {
                    "proposal_id": f"{prefix}-{lg}-{period_tag}",
                    "category": "WEIGHT_TUNING",
                    "lane": "Algorithm Shift",
                    "execution_type": "AGENT_AUTO",
                    "owner_agent": "Dr. Priya Nair (LEAD QUANT)",
                    "league": lg,
                    "weight_mode": mode_key,
                    "title": f"Rebalance {lg} {mode_label} Weights ({cur_str} -> {cand_str})",
                    "current_weights": cur_w,
                    "proposed_weights": cand_w,
                    "parameter_patch": {"league": lg, "weight_mode": mode_key, "weights": cand_w},
                    "sample_games": len(chron),
                    "train_games": len(train_set),
                    "holdout_games": len(holdout_set),
                    "holdout_proof": {
                        "baseline_brier": base_holdout["brier"],
                        "proposed_brier": cand_holdout["brier"],
                        "brier_improvement": brier_gain,
                        "baseline_win_rate_pct": base_holdout["win_rate"],
                        "proposed_win_rate_pct": cand_holdout["win_rate"],
                        "baseline_roi_pct": base_holdout["roi"],
                        "proposed_roi_pct": cand_holdout["roi"],
                        "roi_lift_pct": roi_gain,
                        "tier_monotonic": mono_ok,
                    },
                    "factor_postmortem": factor_attr,
                    "monthly_target_95": {
                        "target_win_rate_pct": MONTHLY_WIN_RATE_TARGET_PCT,
                        "current_win_rate_pct": factor_attr["win_rate_pct"],
                        "holdout_projected_win_rate_pct": cand_holdout["win_rate"],
                        "gap_to_target_pct": factor_attr["gap_to_target_pct"],
                    },
                    "rationale": (
                        f"Validated across {len(chron)} {lg} games ({len(holdout_set)} out-of-sample holdout) in {mode_label} mode toward the {MONTHLY_WIN_RATE_TARGET_PCT:.0f}% monthly win-rate target. "
                        f"Factor Post-Mortem ({factor_attr['wins']}-{factor_attr['losses']}): On losses, Market Odds misled {factor_attr['market_misled_on_losses_pct']}% vs Form & Rest {factor_attr['form_misled_on_losses_pct']}% (dominant miss driver: {factor_attr['dominant_loss_driver']}). "
                        f"Improves holdout Brier by {brier_gain:+.4f}, holdout WR {base_holdout['win_rate']:.1f}% -> {cand_holdout['win_rate']:.1f}% (ROI {cand_holdout['roi']:+.2f}%), "
                        f"preserves tier monotonicity, and stays within the +/-{MAX_WEIGHT_STEP_PCT}% governance guardrail."
                    ),
                    "status": "PENDING_CEO_APPROVAL",
                }
            )

    watchlist.sort(
        key=lambda w: (
            1 if w["triggered_proposal"] else 0,
            1 if w["sample_games"] >= MIN_WALK_FORWARD_GAMES else 0,
            float(w["brier_improvement"] or 0.0),
        ),
        reverse=True,
    )
    return proposals, watchlist


def evaluate_walk_forward_candidates(
    live_games: List[Dict[str, Any]],
    backtest_games: List[Dict[str, Any]],
    algo_config: Dict[str, Any],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Dual-mode large-scale walk-forward weight optimizer (65% chronological train / 35% holdout).
    Returns (all_triggered_proposals, core_2pillar_watchlist, alt_3pillar_watchlist).
    """
    period_tag = now_et().strftime("%Y-%m")

    merged_by_id: Dict[str, Dict[str, Any]] = {}
    for g in backtest_games:
        eid = str(g.get("event_id") or "")
        if eid and g.get("status") == "GRADED":
            merged_by_id[eid] = g
    for g in live_games:
        eid = str(g.get("event_id") or "")
        if eid and g.get("status") == "GRADED":
            merged_by_id[eid] = g

    by_league: Dict[str, List[Dict[str, Any]]] = {}
    for g in merged_by_id.values():
        lg = str(g.get("league") or "").upper()
        if lg in LEAGUE_CONFIG or lg in se.LEAGUE_WEIGHTS:
            by_league.setdefault(lg, []).append(g)

    core_proposals, core_watchlist = _evaluate_mode_walk_forward(
        by_league,
        algo_config.get("league_weights") or {},
        use_gematria=False,
        period_tag=period_tag,
    )
    alt_proposals, alt_watchlist = _evaluate_mode_walk_forward(
        by_league,
        algo_config.get("alt_league_weights") or {},
        use_gematria=True,
        period_tag=period_tag,
    )

    return core_proposals + alt_proposals, core_watchlist, alt_watchlist


def generate_walk_forward_proposals(
    live_games: List[Dict[str, Any]],
    backtest_games: List[Dict[str, Any]],
    algo_config: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """Backwards-compatible wrapper returning only triggered CEO Gate weight proposals."""
    proposals, _, _ = evaluate_walk_forward_candidates(live_games, backtest_games, algo_config)
    return proposals


# --- LEAKAGE-FREE 500+ GAME ESPN HISTORICAL BACKTEST ENGINE (0 ODDS API CREDITS) ---


def _adjust_record_for_pregame_leakage(
    record_str: str,
    won_this_game: Optional[bool],
) -> Optional[float]:
    """Strip the game's own outcome from current scoreboard W-L so historical backtests avoid lookahead leakage."""
    m = re.match(r"^\s*(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?", str(record_str or ""))
    if not m:
        return None
    w = int(m.group(1))
    l = int(m.group(2))
    t = int(m.group(3) or 0)
    if w == 0 and l == 0 and t == 0:
        return None
    if won_this_game is True and w > 0:
        w -= 1
    elif won_this_game is False and l > 0:
        l -= 1
    total = w + l + t
    if total <= 0:
        return 0.5
    return (w + 0.5 * t) / total


def _should_refresh_backtest(existing: Any, force: bool) -> bool:
    if force:
        return True
    if not isinstance(existing, dict):
        return True
    if existing.get("engine_version") != se.ENGINE_VERSION:
        return True
    sample = int(se.to_num(existing.get("summary", {}).get("sample_size"), 0) or 0)
    if sample < MIN_BACKTEST_REQUIRED_GAMES:
        return True
    full_archive = existing.get("scored_games_archive")
    if not isinstance(full_archive, list) or len(full_archive) < MIN_BACKTEST_REQUIRED_GAMES:
        return True
    kelly_staked = float(se.to_num(existing.get("summary", {}).get("quarter_kelly", {}).get("staked_units"), 0.0) or 0.0)
    if kelly_staked <= 0.0:
        return True
    gen_at = parse_iso_date(str(existing.get("generated_at") or ""))
    if not gen_at:
        return True
    age_days = (now_et().replace(tzinfo=None) - gen_at).days
    return age_days >= BACKTEST_REFRESH_DAYS


def run_historical_backtest(
    algo_config: Dict[str, Any],
    *,
    target_games: int = DEFAULT_BACKTEST_TARGET_GAMES,
    max_lookback_days: int = MAX_BACKTEST_LOOKBACK_DAYS,
    force_refresh: bool = False,
    save_to_disk: bool = True,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """
    Pull 500+ completed matches from ESPN historical scoreboards (0 Odds API credits),
    strip post-game record leakage, apply non-D1 exhibition priors & 3-way soccer no-vig math,
    score through Core 2-Pillar per-sport weights, and persist the full compact archive.
    """
    existing = load_json(BACKTEST_REPORT_FILE, default=None)
    if not _should_refresh_backtest(existing, force_refresh):
        cached_records = existing.get("scored_games_archive") or existing.get("scored_games_sample") or []
        return existing, cached_records

    league_weights = algo_config.get("league_weights") or {}
    global_weights = algo_config.get("weights") or None
    runtime_tunables = se.get_runtime_tunables(algo_config.get("runtime_tunables"))

    sb_cache: Dict[Tuple[str, str], Optional[Dict[str, Any]]] = {}
    http_requests = 0
    max_http_requests = 175

    def get_sb(lg: str, d_str: str) -> Optional[Dict[str, Any]]:
        nonlocal http_requests
        key = (lg, d_str)
        if key in sb_cache:
            return sb_cache[key]
        if http_requests >= max_http_requests:
            sb_cache[key] = None
            return None
        url = espn_scoreboard_url(lg, d_str.replace("-", ""))
        if not url:
            sb_cache[key] = None
            return None
        http_requests += 1
        data, err = fetch_json(url, timeout=10, retries=1)
        sb_cache[key] = data if (not err and isinstance(data, dict)) else None
        return sb_cache[key]

    def get_team_ids_on_date(lg: str, d_str: str) -> Set[str]:
        if lg not in ("NBA", "NHL", "NCAAB", "NCAAW"):
            return set()
        sb = get_sb(lg, d_str)
        if not sb:
            return set()
        ids: Set[str] = set()
        for ev in sb.get("events") or []:
            for comp in ev.get("competitions") or []:
                for c in comp.get("competitors") or []:
                    tid = str((c.get("team") or {}).get("id") or c.get("id") or "").strip()
                    if tid:
                        ids.add(tid)
        return ids

    records: List[Dict[str, Any]] = []
    seen_ids: Set[str] = set()
    dates_scanned: List[str] = []
    pricing_mode_counts: Dict[str, int] = {"closing_ml": 0, "spread_derived_ml": 0, "standard_110": 0}

    for offset in range(1, max_lookback_days + 1):
        if len(records) >= target_games or http_requests >= max_http_requests:
            break

        d_str = et_date_str(-offset)
        prev_d_str = et_date_str(-(offset + 1))
        dates_scanned.append(d_str)

        for league in BACKTEST_LEAGUES:
            if len(records) >= target_games or http_requests >= max_http_requests:
                break

            sb = get_sb(league, d_str)
            if not sb:
                continue

            events = sb.get("events") or []
            if not events:
                continue

            b2b_ids = get_team_ids_on_date(league, prev_d_str)

            for ev in events:
                if len(records) >= target_games:
                    break
                if not isinstance(ev, dict):
                    continue
                ev_id = str(ev.get("id") or "").strip()
                if not ev_id or ev_id in seen_ids:
                    continue

                comps = ev.get("competitions") or []
                if not comps or not isinstance(comps[0], dict):
                    continue
                comp = comps[0]

                status_type = (comp.get("status") or {}).get("type") or {}
                completed = bool(status_type.get("completed")) or str(status_type.get("state") or "").lower() == "post"
                if not completed:
                    continue

                competitors = comp.get("competitors") or []
                if len(competitors) < 2:
                    continue

                home_c = next((c for c in competitors if str(c.get("homeAway")).lower() == "home"), competitors[0])
                away_c = next((c for c in competitors if str(c.get("homeAway")).lower() == "away"), competitors[1])

                h_score_raw = se.to_num(home_c.get("score"), None)
                a_score_raw = se.to_num(away_c.get("score"), None)
                if h_score_raw is None or a_score_raw is None:
                    continue
                h_pts, a_pts = int(round(h_score_raw)), int(round(a_score_raw))

                home_id = _extract_team_identity(home_c, is_mma=False)
                away_id = _extract_team_identity(away_c, is_mma=False)
                if is_raw_id_or_placeholder(home_id["name"]) or is_raw_id_or_placeholder(away_id["name"]):
                    continue

                home_won = True if h_pts > a_pts else (False if h_pts < a_pts else None)
                away_won = True if a_pts > h_pts else (False if a_pts < h_pts else None)
                adj_h_ov = _adjust_record_for_pregame_leakage(home_id["record"], home_won)
                adj_a_ov = _adjust_record_for_pregame_leakage(away_id["record"], away_won)
                home_id["_overall_pct"] = adj_h_ov
                away_id["_overall_pct"] = adj_a_ov

                venue = str((comp.get("venue") or {}).get("fullName") or "").strip()
                home_b2b = bool(home_id["id"] and home_id["id"] in b2b_ids)
                away_b2b = bool(away_id["id"] and away_id["id"] in b2b_ids)

                odds = _extract_espn_odds(comp, home_id["abbr"], away_id["abbr"], league=league)
                home_in, away_in, _ = _compute_pillar_inputs(
                    home_id,
                    away_id,
                    odds,
                    d_str,
                    venue,
                    home_b2b,
                    away_b2b,
                    league=league,
                    is_combat=False,
                    runtime_tunables=runtime_tunables,
                )

                scored = se.score_matchup(
                    home_in,
                    away_in,
                    league=league,
                    league_weights=league_weights,
                    global_weights=global_weights,
                    use_gematria=False,
                    fair_home_prob=odds.get("fair_home_two_way_prob"),
                )

                picked_side = scored["pick"]
                picked_team = home_id if picked_side == "home" else away_id
                opp_team = away_id if picked_side == "home" else home_id
                picked_ml = odds["home_ml"] if picked_side == "home" else odds["away_ml"]

                draw_prob = float(odds.get("fair_draw_prob") or 0.0)
                if odds.get("is_three_way") and draw_prob > 0.0:
                    fair_pick_prob = odds["fair_home_prob"] if picked_side == "home" else odds["fair_away_prob"]
                    model_prob_01 = se.clamp((scored["pregame_confidence"] / 100.0) * (1.0 - draw_prob), 0.05, 0.95)
                else:
                    fair_home = odds.get("fair_home_prob")
                    fair_pick_prob = (
                        (fair_home if picked_side == "home" else (1.0 - fair_home))
                        if fair_home is not None
                        else None
                    )
                    model_prob_01 = scored["pregame_confidence"] / 100.0

                effective_ml, pricing_mode = _derive_effective_ml(picked_ml, fair_pick_prob)
                pricing_mode_counts[pricing_mode] = pricing_mode_counts.get(pricing_mode, 0) + 1

                winner_side = "tie" if h_pts == a_pts else ("home" if h_pts > a_pts else "away")
                winner_name = (
                    "Draw"
                    if winner_side == "tie"
                    else (home_id["name"] if winner_side == "home" else away_id["name"])
                )
                if winner_side == "tie":
                    result = "PUSH"
                elif winner_side == picked_side:
                    result = "WIN"
                else:
                    result = "LOSS"

                ev_pct = se.compute_ev_pct(model_prob_01, effective_ml)
                kelly = se.compute_quarter_kelly(model_prob_01, effective_ml)
                urls = espn_urls_for_game(league, ev_id)

                seen_ids.add(ev_id)
                records.append(
                    {
                        "event_id": ev_id,
                        "league": league,
                        "sport_profile": scored.get("sport_profile"),
                        "date": d_str,
                        "tipoff_utc": str(comp.get("date") or ""),
                        "matchup": f"{away_id['name']} @ {home_id['name']}",
                        "away_team": _strip_internal_team_fields(away_id),
                        "home_team": _strip_internal_team_fields(home_id),
                        "picked_side": picked_side,
                        "picked_team_name": picked_team["name"],
                        "opponent_team_name": opp_team["name"],
                        "confidence": scored["confidence"],
                        "pregame_confidence": scored["pregame_confidence"],
                        "confidence_tier": scored["confidence_tier"],
                        "score_margin": scored["score_margin"],
                        "is_underdog_pick": scored["is_underdog_pick"],
                        "dog_gate_triggered": scored["dog_gate_triggered"],
                        "dog_gate_reason": scored["dog_gate_reason"],
                        "model_mode": scored["mode"],
                        "weights_at_pick": scored["weights_used"],
                        "pillars": scored["pillars"],
                        "pillar_leans": scored["pillar_leans"],
                        "odds_snapshot": {
                            "source": odds["source"],
                            "spread": odds["spread"],
                            "home_ml": odds["home_ml"],
                            "away_ml": odds["away_ml"],
                            "draw_ml": odds["draw_ml"],
                            "picked_ml": picked_ml,
                            "effective_ml": effective_ml,
                            "pricing_mode": pricing_mode,
                            "is_three_way": odds["is_three_way"],
                            "fair_home_prob": odds["fair_home_prob"],
                            "fair_pick_prob_pct": se.round_to(fair_pick_prob * 100.0, 1) if fair_pick_prob is not None else None,
                            "edge_pct": scored["edge_pct"],
                            "ev_pct": ev_pct,
                            "quarter_kelly_units": kelly["units"],
                        },
                        "status": "GRADED",
                        "result": result,
                        "final_score": {
                            "away": a_pts,
                            "home": h_pts,
                            "display": f"{a_pts} - {h_pts}",
                            "winner_side": winner_side,
                            "winner_name": winner_name,
                        },
                        "sources": {
                            "espn_gamecast": urls["gamecast"],
                            "espn_boxscore": urls["boxscore"],
                        },
                    }
                )

    summary = evaluate_dataset(
        records,
        label="historical_backtest_500plus",
        apex_threshold=float(runtime_tunables.get("apex_threshold", 80)),
    )
    date_min = min((r["date"] for r in records), default="")
    date_max = max((r["date"] for r in records), default="")

    chron_desc = sorted(records, key=lambda r: (r["date"], r["event_id"]), reverse=True)
    recent_sample = chron_desc[:80]

    compact_archive = [
        {
            "event_id": r["event_id"],
            "league": r["league"],
            "sport_profile": r.get("sport_profile"),
            "date": r["date"],
            "status": r["status"],
            "result": r["result"],
            "pregame_confidence": r["pregame_confidence"],
            "confidence_tier": r["confidence_tier"],
            "picked_side": r["picked_side"],
            "final_score": r["final_score"],
            "pillars": r["pillars"],
            "odds_snapshot": {
                "home_ml": r["odds_snapshot"].get("home_ml"),
                "away_ml": r["odds_snapshot"].get("away_ml"),
                "fair_home_prob": r["odds_snapshot"].get("fair_home_prob"),
            },
        }
        for r in chron_desc
    ]

    backtest_report = {
        "schema_version": "2.5.0",
        "engine_version": se.ENGINE_VERSION,
        "generated_at": iso_utc(),
        "agent": {
            "id": "lead_quant",
            "name": "Dr. Priya Nair",
            "badge": "LEAD QUANT",
        },
        "methodology": {
            "source": "ESPN Historical Scoreboards & Consensus Lines (Post-Game Record Leakage Stripped · Core 2-Pillar · Per-Sport Factor Profiles · Non-D1 Prior · 3-Way Soccer)",
            "odds_api_credits_used": 0,
            "leagues_tested": list(BACKTEST_LEAGUES),
            "date_range": {"start": date_min, "end": date_max},
            "days_scanned": len(dates_scanned),
            "http_requests": http_requests,
            "target_min_games": MIN_BACKTEST_REQUIRED_GAMES,
            "met_500_threshold": summary["sample_size"] >= MIN_BACKTEST_REQUIRED_GAMES,
            "pricing_basis": pricing_mode_counts,
            "isolation_note": "Strictly isolated from live pre-game history.json archive; full compact archive retained for dual-mode walk-forward optimizer.",
        },
        "summary": summary,
        "scored_games_sample": recent_sample,
        "scored_games_archive": compact_archive,
    }

    if save_to_disk:
        save_json(BACKTEST_REPORT_FILE, backtest_report)

    return backtest_report, records


# --- ORCHESTRATOR ENTRY POINT ---


def run_quant_layer(
    history_doc: Dict[str, Any],
    *,
    force_backtest: bool = False,
    save_to_disk: bool = True,
) -> Dict[str, Any]:
    """Execute Dr. Priya Nair (Lead Quant) pipeline: CEO approvals -> 60d live eval -> 500+ backtest -> dual-mode walk-forward."""
    meta = get_agent_meta("lead_quant")
    algo_config = load_or_init_algo_config()
    algo_config, applied_approvals = apply_ceo_weight_approvals(algo_config)
    tunables = se.get_runtime_tunables(algo_config.get("runtime_tunables"))

    if save_to_disk:
        save_json(ALGO_CONFIG_FILE, algo_config)

    live_games = history_doc.get("games") if isinstance(history_doc, dict) else []
    live_eval = evaluate_dataset(
        live_games,
        label="live_60d_pregame_locked",
        apex_threshold=float(tunables.get("apex_threshold", 80)),
    )

    backtest_report, backtest_records = run_historical_backtest(
        algo_config,
        force_refresh=force_backtest,
        save_to_disk=save_to_disk,
    )

    proposals, core_watchlist, alt_watchlist = evaluate_walk_forward_candidates(
        live_games, backtest_records, algo_config
    )

    bt_summary = backtest_report.get("summary") or {}
    bt_met = bool((backtest_report.get("methodology") or {}).get("met_500_threshold"))

    highlights: List[str] = []
    if live_eval["sample_size"] > 0:
        clv_txt = ""
        avg_clv = (live_eval.get("clv_summary") or {}).get("avg_clv_pct")
        if avg_clv is not None:
            clv_txt = f", Avg CLV {avg_clv:+.2f}%"
        highlights.append(
            f"Live pre-game archive: {live_eval['record']} ({live_eval['win_rate_pct']}% win rate, "
            f"Brier {live_eval['brier_score']}, Flat ROI {live_eval['flat_1u']['roi_pct']:+.2f}%, "
            f"1/4 Kelly ROI {live_eval['quarter_kelly']['roi_pct']:+.2f}%{clv_txt})."
        )
    else:
        highlights.append(
            "Live pre-game archive initialized cleanly; new locked picks grade automatically as games go final."
        )

    highlights.append(
        f"500+ Game Historical Backtest (Core 2-Pillar): {bt_summary.get('sample_size', 0)} matches tested "
        f"({bt_summary.get('record', '0-0')}, {bt_summary.get('win_rate_pct', 0)}% win rate, "
        f"Brier {bt_summary.get('brier_score')}, Flat ROI {bt_summary.get('flat_1u', {}).get('roi_pct', 0):+.2f}%, "
        f"1/4 Kelly ROI {bt_summary.get('quarter_kelly', {}).get('roi_pct', 0):+.2f}%) at 0 Odds API credits."
    )

    apex_bt = bt_summary.get("apex_cohort") or {}
    if apex_bt.get("games", 0) > 0:
        highlights.append(
            f"Apex {apex_bt.get('threshold', 80)}%+ Conviction Cohort (Backtest): {apex_bt.get('wins', 0)}-{apex_bt.get('losses', 0)} "
            f"({apex_bt.get('win_rate_pct', 0)}% win rate, {apex_bt.get('roi_pct', 0):+.2f}% ROI)."
        )

    if applied_approvals:
        highlights.append(
            f"Applied {len(applied_approvals)} CEO-approved/modified update(s) to algo_config.json."
        )
    if proposals:
        highlights.append(
            f"Prepared {len(proposals)} large-scale holdout-verified walk-forward weight proposal(s) for CEO Gate review."
        )
    elif core_watchlist:
        highlights.append(
            f"Large-scale walk-forward audit scanned {len(core_watchlist)} league(s) across Core 2-Pillar & Alt-Signals 3-Pillar (min {MIN_WALK_FORWARD_GAMES} games / +{MIN_HOLDOUT_BRIER_GAIN:.4f} Brier); current weights held strong."
        )

    quant_report = {
        "agent": {"id": meta["id"], "name": meta["name"], "badge": meta["badge"]},
        "status": "PASS" if bt_met else "WARN",
        "executed_at": iso_utc(),
        "engine_version": se.ENGINE_VERSION,
        "live_60d": live_eval,
        "backtest_500plus": {
            "generated_at": backtest_report.get("generated_at"),
            "methodology": backtest_report.get("methodology"),
            "summary": bt_summary,
        },
        "active_weights": {
            "global": algo_config["weights"],
            "by_league": algo_config["league_weights"],
            "alt_global": algo_config["alt_weights"],
            "alt_by_league": algo_config["alt_league_weights"],
            "sport_factor_profiles": algo_config.get("sport_factor_profiles", {}),
            "runtime_tunables": algo_config["runtime_tunables"],
        },
        "applied_ceo_approvals": applied_approvals,
        "proposals": proposals,
        "algorithm_shift_watchlist": core_watchlist,
        "alt_algorithm_shift_watchlist": alt_watchlist,
        "highlights": highlights,
        "handoff_to": ["Claire Mercer (QA CRITIC)", "Sora Takahashi (PRODUCT & UX)"],
    }

    return {
        "quant_report": quant_report,
        "algo_config": algo_config,
        "backtest_report": backtest_report,
        "proposals": proposals,
    }


if __name__ == "__main__":
    out = run_quant_layer({"games": []}, force_backtest=True, save_to_disk=False)
    print("Quant Status:", out["quant_report"]["status"])
    for h in out["quant_report"]["highlights"]:
        print(" -", h)
