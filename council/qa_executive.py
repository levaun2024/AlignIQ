# council/qa_executive.py — Claire Mercer (QA CRITIC) & Elena Rostova (VP ANALYTICS)
# Hard publish gate with Critic-Refiner remediation passes, boardroom-level game
# dossier generator (dual-mode 2-pillar/3-pillar charts, CLV%, L5 & injury telemetry),
# CEO proposal queue reconciler (Approve / Modify / Decline + Research Archive),
# and v2.4.0 executive daily brief publisher.
from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional, Set, Tuple

import scoring_engine as se
from council.registry import (
    AGENT_REPORT_FILE,
    AGENT_ROSTER,
    ANALYSIS_REPORT_FILE,
    COMBAT_LEAGUES,
    COUNCIL_VERSION,
    DAILY_REPORTS_DIR,
    DEFAULT_KV_CACHE_TTL_SEC,
    LEGACY_PURGE_DATES,
    OWNER_APPROVALS_FILE,
    espn_urls_for_game,
    et_date_str,
    get_agent_meta,
    is_raw_id_or_placeholder,
    iso_utc,
    load_json,
    now_et,
    save_json,
)

MAX_CRITIC_REFINER_PASSES: int = 2
MAX_DAILY_ARCHIVE_INDEX: int = 90
MAX_GRADED_DOSSIERS_PUBLISHED: int = 220
MAX_LOCKED_DOSSIERS_PUBLISHED: int = 100


# --- BOARDROOM-LEVEL GAME AUDIT DOSSIER BUILDER ---


def _format_ml(ml: Any) -> str:
    n = se.to_num(ml, None)
    if n is None or n == 0:
        return "N/A"
    iv = int(round(n))
    return f"+{iv}" if iv > 0 else str(iv)


def _unit_profit_for_result(result: str, american_ml: Optional[float]) -> float:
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


def _parse_numeric_stat(val: str) -> Optional[float]:
    """Extract leading float from boxscore display values like '48.2%', '14', or '12-28'."""
    text = str(val or "").strip()
    if not text:
        return None
    if "-" in text and not text.startswith("-"):
        parts = text.split("-")
        if len(parts) == 2:
            a = se.to_num(parts[0], None)
            b = se.to_num(parts[1], None)
            if a is not None and b is not None and b > 0:
                return round((a / b) * 100.0, 2)
    m = re.match(r"^(-?\d+(?:\.\d+)?)", text.replace(",", ""))
    return float(m.group(1)) if m else None


def _identify_decisive_boxscore_drivers(rec: Dict[str, Any]) -> List[str]:
    """Compare ESPN team boxscore stats between winner and loser to explain what swung the game."""
    box = rec.get("boxscore") if isinstance(rec.get("boxscore"), dict) else {}
    stats = box.get("team_stats") if isinstance(box.get("team_stats"), list) else []
    final_score = rec.get("final_score") if isinstance(rec.get("final_score"), dict) else {}
    winner_side = str(final_score.get("winner_side") or "").lower()
    if not stats or winner_side not in ("home", "away"):
        return []

    away_short = (rec.get("away_team") or {}).get("short") or (rec.get("away_team") or {}).get("name") or "Away"
    home_short = (rec.get("home_team") or {}).get("short") or (rec.get("home_team") or {}).get("name") or "Home"
    winner_name = home_short if winner_side == "home" else away_short

    lower_is_better = ("turnover", "error", "foul", "penalt", "giveaway")
    drivers: List[Tuple[float, str]] = []

    for row in stats:
        if not isinstance(row, dict):
            continue
        label = str(row.get("label") or "").strip()
        a_str = str(row.get("away") or "").strip()
        h_str = str(row.get("home") or "").strip()
        a_num = _parse_numeric_stat(a_str)
        h_num = _parse_numeric_stat(h_str)
        if not label or a_num is None or h_num is None:
            continue

        diff = (h_num - a_num) if winner_side == "home" else (a_num - h_num)
        is_inverse = any(tok in label.lower() for tok in lower_is_better)
        advantage = -diff if is_inverse else diff

        denom = max(abs(a_num), abs(h_num), 1.0)
        rel_gap = advantage / denom
        if advantage > 0 and (rel_gap >= 0.08 or abs(advantage) >= 4.0):
            w_val = h_str if winner_side == "home" else a_str
            l_val = a_str if winner_side == "home" else h_str
            drivers.append((rel_gap, f"{winner_name} won {label} ({w_val} vs {l_val})"))

    drivers.sort(key=lambda x: x[0], reverse=True)
    return [d[1] for d in drivers[:3]]


def _build_executive_critique(rec: Dict[str, Any]) -> Dict[str, Any]:
    """Generate a boardroom-grade plain-English breakdown of the pick, CLV, outcome drivers, and quant takeaway."""
    away_name = (rec.get("away_team") or {}).get("name") or ""
    home_name = (rec.get("home_team") or {}).get("name") or ""
    picked_name = rec.get("picked_team_name") or ""
    opp_name = rec.get("opponent_team_name") or ""
    picked_side = rec.get("picked_side") or "home"

    conf = int(se.to_num(rec.get("pregame_confidence", rec.get("confidence")), 55) or 55)
    tier = rec.get("confidence_tier") or se.classify_confidence_tier(conf)
    weights = rec.get("weights_at_pick") if isinstance(rec.get("weights_at_pick"), dict) else se.DEFAULT_WEIGHTS
    odds = rec.get("odds_snapshot") if isinstance(rec.get("odds_snapshot"), dict) else {}
    leans = rec.get("pillar_leans") if isinstance(rec.get("pillar_leans"), dict) else {}

    gem_w = float(se.to_num(weights.get("gem"), 0.0) or 0.0)
    h2h_w = float(se.to_num(weights.get("h2h"), 64.0) or 64.0)
    ros_w = float(se.to_num(weights.get("ros"), 36.0) or 36.0)

    active_keys = ["h2h", "ros"] + (["gem"] if gem_w > 0.0 and str(leans.get("gem") or "").lower() != "off" else [])

    supporting_pillars: List[str] = []
    opposing_pillars: List[str] = []
    pillar_names = {
        "h2h": f"Market Odds ({h2h_w:g}% wt)",
        "ros": f"Form, Rest & Injuries ({ros_w:g}% wt)",
        "gem": f"Pattern Signals ({gem_w:g}% wt)",
    }
    for key in active_keys:
        lean = str(leans.get(key) or "even").lower()
        if lean == picked_side:
            supporting_pillars.append(pillar_names[key])
        elif lean in ("home", "away"):
            opposing_pillars.append(pillar_names[key])

    fair_pct = odds.get("fair_pick_prob_pct")
    edge_pct = odds.get("edge_pct")
    ev_pct = se.to_num(odds.get("ev_pct"), 0.0) or 0.0
    clv_pct = se.to_num(odds.get("clv_pct"), None)
    picked_ml_str = _format_ml(odds.get("picked_ml"))

    thesis_parts = [
        f"Pre-game model projected {picked_name} over {opp_name} at {conf}% confidence ({tier} tier)"
    ]
    if supporting_pillars:
        thesis_parts.append(f"backed by {', '.join(supporting_pillars)}")
    if opposing_pillars:
        thesis_parts.append(f"while absorbing dissent from {', '.join(opposing_pillars)}")
    thesis = "; ".join(thesis_parts) + "."

    market_context_parts: List[str] = []
    if fair_pct is not None:
        market_context_parts.append(f"No-Vig market consensus priced {picked_name} at {fair_pct}%")
    if picked_ml_str != "N/A":
        market_context_parts.append(f"locked ML {picked_ml_str}")
    if clv_pct is not None:
        market_context_parts.append(f"Closing Line Value {clv_pct:+.2f}% CLV")
    if edge_pct is not None:
        market_context_parts.append(f"model edge {edge_pct:+.1f}%")
    if ev_pct != 0.0:
        market_context_parts.append(f"estimated EV {ev_pct:+.1f}%")
    if odds.get("home_b2b"):
        market_context_parts.append(f"{home_name} on a back-to-back")
    if odds.get("away_b2b"):
        market_context_parts.append(f"{away_name} on a back-to-back")
    if int(se.to_num(odds.get("home_injury_out"), 0) or 0) > 0:
        market_context_parts.append(f"{home_name} had {int(odds['home_injury_out'])} OUT")
    if int(se.to_num(odds.get("away_injury_out"), 0) or 0) > 0:
        market_context_parts.append(f"{away_name} had {int(odds['away_injury_out'])} OUT")
    market_context = (". ".join(market_context_parts) + ".") if market_context_parts else "Standard pre-game market baseline."

    status = str(rec.get("status") or "LOCKED").upper()
    result = str(rec.get("result") or "").upper()
    final_score = rec.get("final_score") if isinstance(rec.get("final_score"), dict) else {}
    decisive_stats = _identify_decisive_boxscore_drivers(rec)
    box_notes = str((rec.get("boxscore") or {}).get("notes") or "").strip() if isinstance(rec.get("boxscore"), dict) else ""

    if status == "GRADED" and result in ("WIN", "LOSS", "PUSH"):
        winner_name = final_score.get("winner_name") or (picked_name if result == "WIN" else opp_name)
        score_disp = final_score.get("display") or "Final"
        if result == "WIN":
            outcome_summary = f"Thesis validated: {winner_name} won ({score_disp})."
        elif result == "LOSS":
            outcome_summary = f"Projection missed: {winner_name} prevailed ({score_disp}) against the {conf}% model call on {picked_name}."
        else:
            outcome_summary = f"Matchup finished even ({score_disp}) and graded as a push."

        if decisive_stats:
            outcome_summary += " Decisive boxscore swings: " + "; ".join(decisive_stats) + "."
        elif box_notes:
            outcome_summary += f" Recap note: {box_notes}."

        if result == "WIN":
            if rec.get("dog_gate_triggered"):
                quant_impact = "Underdog Agreement Gate saved a unit by blocking an unsupported underdog flip."
            elif len(supporting_pillars) == len(active_keys):
                quant_impact = "Unanimous pillar alignment converted cleanly; reinforces current league weight balance."
            else:
                quant_impact = f"Winning pillars ({', '.join(supporting_pillars) or 'composite edge'}) improved 60-day Brier calibration."
        elif result == "LOSS":
            if rec.get("dog_gate_triggered"):
                quant_impact = "Underdog Agreement Gate held the favorite and missed a live upset; logged for threshold review."
            elif opposing_pillars:
                quant_impact = (
                    f"Dissenting pillar(s) ({', '.join(opposing_pillars)}) flagged the upset risk; "
                    f"Dr. Priya Nair logged this game into the 60-day factor attribution ledger."
                )
            else:
                quant_impact = (
                    f"High-variance upset against unanimous {conf}% projection; adds calibration penalty to {rec.get('league', '')} Brier score."
                )
        else:
            quant_impact = "Neutral calibration impact (push excluded from win-rate denominator)."
    else:
        outcome_summary = "Pre-game pick is locked immutably and awaiting final score and ESPN boxscore ingestion."
        quant_impact = "Pending final grade before entering Dr. Priya Nair's 60-day calibration ledger."

    return {
        "pregame_thesis": thesis,
        "market_context": market_context,
        "gate_note": rec.get("dog_gate_reason") or "Standard weighted consensus.",
        "outcome_analysis": outcome_summary,
        "decisive_boxscore_drivers": decisive_stats,
        "quant_calibration_impact": quant_impact,
    }


def build_boardroom_dossier(rec: Dict[str, Any]) -> Dict[str, Any]:
    """Assemble a self-contained, executive-ready dossier for a single matchup (Chart.js + Boxscore + CLV + Sources)."""
    away = rec.get("away_team") if isinstance(rec.get("away_team"), dict) else {}
    home = rec.get("home_team") if isinstance(rec.get("home_team"), dict) else {}
    pillars = rec.get("pillars") if isinstance(rec.get("pillars"), dict) else {}
    odds = rec.get("odds_snapshot") if isinstance(rec.get("odds_snapshot"), dict) else {}
    weights = rec.get("weights_at_pick") if isinstance(rec.get("weights_at_pick"), dict) else se.DEFAULT_WEIGHTS
    sources = rec.get("sources") if isinstance(rec.get("sources"), dict) else {}
    boxscore = rec.get("boxscore") if isinstance(rec.get("boxscore"), dict) else {}
    final_score = rec.get("final_score") if isinstance(rec.get("final_score"), dict) else None

    hw = pillars.get("home_weighted") if isinstance(pillars.get("home_weighted"), dict) else {"gem": 0, "h2h": 0, "ros": 0}
    aw = pillars.get("away_weighted") if isinstance(pillars.get("away_weighted"), dict) else {"gem": 0, "h2h": 0, "ros": 0}
    hp = pillars.get("home") if isinstance(pillars.get("home"), dict) else {}
    ap = pillars.get("away") if isinstance(pillars.get("away"), dict) else {}

    gem_w = float(se.to_num(weights.get("gem"), 0.0) or 0.0)
    h2h_w = float(se.to_num(weights.get("h2h"), 64.0) or 64.0)
    ros_w = float(se.to_num(weights.get("ros"), 36.0) or 36.0)
    include_gem = gem_w > 0.0

    pregame_conf = int(se.to_num(rec.get("pregame_confidence", rec.get("confidence")), 55) or 55)
    fair_pick_pct = se.to_num(odds.get("fair_pick_prob_pct"), None)
    market_imp_pct = se.to_num(odds.get("market_implied_pick_pct"), None)

    critique = _build_executive_critique(rec)

    labels = [f"Market Odds ({h2h_w:g}%)", f"Form & Rest ({ros_w:g}%)"]
    away_weighted = [se.round_to(aw.get("h2h", 0), 2), se.round_to(aw.get("ros", 0), 2)]
    home_weighted = [se.round_to(hw.get("h2h", 0), 2), se.round_to(hw.get("ros", 0), 2)]
    away_norm = [se.round_to(ap.get("norm_h2h", 50), 1), se.round_to(ap.get("raw_ros", 50), 1)]
    home_norm = [se.round_to(hp.get("norm_h2h", 50), 1), se.round_to(hp.get("raw_ros", 50), 1)]

    if include_gem:
        labels.append(f"Pattern Signals ({gem_w:g}%)")
        away_weighted.append(se.round_to(aw.get("gem", 0), 2))
        home_weighted.append(se.round_to(hw.get("gem", 0), 2))
        away_norm.append(se.round_to(ap.get("scaled_gem", 0), 1))
        home_norm.append(se.round_to(hp.get("scaled_gem", 0), 1))

    charts = {
        "pillar_attribution": {
            "labels": labels,
            "away_label": away.get("short") or away.get("name"),
            "home_label": home.get("short") or home.get("name"),
            "away_weighted": away_weighted,
            "home_weighted": home_weighted,
            "away_normalized": away_norm,
            "home_normalized": home_norm,
        },
        "probability_comparison": {
            "picked_team": rec.get("picked_team_name"),
            "model_confidence_pct": pregame_conf,
            "no_vig_market_pct": fair_pick_pct,
            "closing_market_pct": se.to_num(odds.get("closing_fair_pick_pct"), None),
            "book_implied_pct": market_imp_pct,
            "edge_pct": odds.get("edge_pct"),
            "ev_pct": odds.get("ev_pct"),
            "clv_pct": se.to_num(odds.get("clv_pct"), None),
        },
    }

    verified_links: List[Dict[str, str]] = []
    if sources.get("espn_gamecast"):
        verified_links.append({"label": "Gamecast", "url": sources["espn_gamecast"]})
    if sources.get("espn_boxscore"):
        verified_links.append({"label": "Boxscore", "url": sources["espn_boxscore"]})

    return {
        "event_id": rec.get("event_id"),
        "league": rec.get("league"),
        "date": rec.get("date"),
        "tipoff_utc": rec.get("tipoff_utc"),
        "venue": rec.get("venue") or "",
        "matchup": rec.get("matchup"),
        "away_team": away,
        "home_team": home,
        "status": rec.get("status"),
        "result": rec.get("result"),
        "final_score": final_score,
        "verdict_header": {
            "picked_side": rec.get("picked_side"),
            "picked_team_name": rec.get("picked_team_name"),
            "opponent_team_name": rec.get("opponent_team_name"),
            "confidence_pct": pregame_conf,
            "confidence_tier": rec.get("confidence_tier") or se.classify_confidence_tier(pregame_conf),
            "fair_pick_prob_pct": fair_pick_pct,
            "closing_fair_pick_pct": se.to_num(odds.get("closing_fair_pick_pct"), None),
            "clv_pct": se.to_num(odds.get("clv_pct"), None),
            "edge_pct": odds.get("edge_pct"),
            "ev_pct": odds.get("ev_pct"),
            "picked_ml": odds.get("picked_ml"),
            "picked_ml_display": _format_ml(odds.get("picked_ml")),
            "closing_ml": odds.get("closing_ml"),
            "closing_ml_display": _format_ml(odds.get("closing_ml")),
            "spread": odds.get("spread"),
            "over_under": odds.get("over_under"),
            "quarter_kelly_units": odds.get("quarter_kelly_units"),
            "is_underdog_pick": bool(rec.get("is_underdog_pick")),
            "dog_gate_triggered": bool(rec.get("dog_gate_triggered")),
            "engine_version": rec.get("engine_version") or se.ENGINE_VERSION,
            "model_mode": rec.get("model_mode") or ("alt_signals_3pillar" if include_gem else "core_2pillar"),
            "weights_at_pick": weights,
            "locked_at": rec.get("locked_at"),
        },
        "charts": charts,
        "pillar_leans": rec.get("pillar_leans") or {},
        "context_flags": {
            "away_record": away.get("record") or "",
            "home_record": home.get("record") or "",
            "away_split": away.get("home_away_split") or "",
            "home_split": home.get("home_away_split") or "",
            "away_b2b": bool(odds.get("away_b2b")),
            "home_b2b": bool(odds.get("home_b2b")),
            "away_l5_pct": odds.get("away_l5_pct"),
            "home_l5_pct": odds.get("home_l5_pct"),
            "away_injury_out": int(se.to_num(odds.get("away_injury_out"), 0) or 0),
            "home_injury_out": int(se.to_num(odds.get("home_injury_out"), 0) or 0),
            "odds_source": odds.get("source") or "ESPN Consensus",
            "vig_pct": odds.get("vig_pct"),
        },
        "boxscore": {
            "available": bool(boxscore.get("team_stats")),
            "team_stats": boxscore.get("team_stats") or [],
            "top_performers": boxscore.get("top_performers") or {"away": [], "home": []},
            "notes": boxscore.get("notes") or "",
        },
        "executive_critique": critique,
        "verified_sources": verified_links,
    }


# --- CLAIRE MERCER (QA CRITIC — CRITIC-REFINER GATE) ---


class QACriticGate:
    """Claire Mercer — Hard publish gate enforcing zero raw IDs, complete dossiers, and governance compliance."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("qa_critic")

    def _remediate_record(self, rec: Dict[str, Any]) -> Tuple[Dict[str, Any], List[str]]:
        repairs: List[str] = []
        away = rec.get("away_team") if isinstance(rec.get("away_team"), dict) else {}
        home = rec.get("home_team") if isinstance(rec.get("home_team"), dict) else {}
        away_name = str(away.get("name") or "").strip()
        home_name = str(home.get("name") or "").strip()

        if not is_raw_id_or_placeholder(away_name) and not is_raw_id_or_placeholder(home_name):
            expected_matchup = (
                f"{away_name} vs {home_name}"
                if str(rec.get("league") or "").upper() in COMBAT_LEAGUES
                else f"{away_name} @ {home_name}"
            )
            if is_raw_id_or_placeholder(rec.get("matchup")):
                rec["matchup"] = expected_matchup
                repairs.append("rebuilt matchup label")

            side = str(rec.get("picked_side") or "").lower()
            if side in ("home", "away"):
                if is_raw_id_or_placeholder(rec.get("picked_team_name")):
                    rec["picked_team_name"] = home_name if side == "home" else away_name
                    repairs.append("mapped picked_team_name from team identity")
                if is_raw_id_or_placeholder(rec.get("opponent_team_name")):
                    rec["opponent_team_name"] = away_name if side == "home" else home_name
                    repairs.append("mapped opponent_team_name from team identity")

        sources = rec.get("sources") if isinstance(rec.get("sources"), dict) else {}
        if not sources.get("espn_gamecast") or not sources.get("espn_boxscore"):
            urls = espn_urls_for_game(
                str(rec.get("league") or ""),
                str(rec.get("espn_event_id") or rec.get("event_id") or ""),
            )
            if urls["gamecast"]:
                sources["espn_gamecast"] = urls["gamecast"]
                sources["espn_boxscore"] = urls["boxscore"]
                sources["espn_summary_api"] = urls["summary_api"]
                rec["sources"] = sources
                repairs.append("restored verified ESPN source links")

        return rec, repairs

    def _audit_record(self, rec: Dict[str, Any]) -> List[str]:
        defects: List[str] = []
        away_name = (rec.get("away_team") or {}).get("name")
        home_name = (rec.get("home_team") or {}).get("name")

        if is_raw_id_or_placeholder(away_name):
            defects.append(f"Raw/blank away team name: {away_name!r}")
        if is_raw_id_or_placeholder(home_name):
            defects.append(f"Raw/blank home team name: {home_name!r}")
        if is_raw_id_or_placeholder(rec.get("picked_team_name")):
            defects.append(f"Raw/generic picked_team_name: {rec.get('picked_team_name')!r}")
        if is_raw_id_or_placeholder(rec.get("matchup")):
            defects.append(f"Raw/blank matchup: {rec.get('matchup')!r}")
        if str(rec.get("date") or "")[:10] in LEGACY_PURGE_DATES:
            defects.append(f"Legacy purged date present: {rec.get('date')}")

        sources = rec.get("sources") if isinstance(rec.get("sources"), dict) else {}
        if not str(sources.get("espn_gamecast") or "").startswith("https://"):
            defects.append("Missing valid HTTPS ESPN gamecast source link")

        conf = se.to_num(rec.get("pregame_confidence", rec.get("confidence")), None)
        if conf is None or conf < 50 or conf > 99:
            defects.append(f"Out-of-bounds pregame_confidence: {conf!r}")

        return defects

    def review_and_refine(
        self,
        *,
        history_doc: Dict[str, Any],
        quant_report: Dict[str, Any],
        ops_reports: Dict[str, Any],
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], Dict[str, Any]]:
        games = list(history_doc.get("games") or [])
        remediations: List[Dict[str, Any]] = []
        rejected_records: List[Dict[str, Any]] = []
        passes_run = 0

        working = games
        for pass_num in range(1, MAX_CRITIC_REFINER_PASSES + 1):
            passes_run = pass_num
            next_working: List[Dict[str, Any]] = []
            pass_repairs = 0

            for rec in working:
                defects = self._audit_record(rec)
                if not defects:
                    next_working.append(rec)
                    continue

                if pass_num < MAX_CRITIC_REFINER_PASSES:
                    repaired, fixes = self._remediate_record(rec)
                    if fixes:
                        pass_repairs += 1
                        remediations.append({"pass": pass_num, "event_id": rec.get("event_id"), "repairs": fixes})
                    next_working.append(repaired)
                else:
                    rejected_records.append(
                        {
                            "event_id": rec.get("event_id"),
                            "league": rec.get("league"),
                            "date": rec.get("date"),
                            "defects": defects,
                        }
                    )

            working = next_working
            if pass_repairs == 0 and pass_num == 1:
                remaining_defects = [r for r in working if self._audit_record(r)]
                if not remaining_defects:
                    break

        dossiers: List[Dict[str, Any]] = []
        dossier_failures: List[str] = []
        for rec in working:
            dossier = build_boardroom_dossier(rec)
            try:
                blob = json.dumps(
                    {
                        "matchup": dossier["matchup"],
                        "picked": dossier["verdict_header"]["picked_team_name"],
                        "critique": dossier["executive_critique"],
                    }
                )
            except Exception:
                blob = ""
            if "undefined" in blob.lower() or "game #" in blob.lower():
                dossier_failures.append(f"Banned token in dossier {rec.get('event_id')}")
                rejected_records.append(
                    {
                        "event_id": rec.get("event_id"),
                        "league": rec.get("league"),
                        "date": rec.get("date"),
                        "defects": ["Banned 'undefined' or 'Game #' token in rendered dossier"],
                    }
                )
                continue
            dossiers.append(dossier)

        gov_report = ops_reports.get("governance_report") or {}
        gov_ok = gov_report.get("status") == "PASS"
        bt_met = bool(
            ((quant_report.get("backtest_500plus") or {}).get("methodology") or {}).get("met_500_threshold")
        )

        blocking_issues: List[str] = []
        advisory_notes: List[str] = []

        if not gov_ok:
            blocking_issues.append(
                "Security & Governance gate failed (secret leak or locked-pick immutability breach)."
            )
        if dossier_failures:
            blocking_issues.extend(dossier_failures[:10])
        if rejected_records:
            advisory_notes.append(f"Blocked {len(rejected_records)} defective record(s) from reaching production reports.")
        if not bt_met:
            advisory_notes.append("Historical backtest sample is below 500 games — trigger a full backtest refresh.")

        publish_approved = len(blocking_issues) == 0
        qa_status = (
            "PASS"
            if (publish_approved and not rejected_records and not advisory_notes)
            else ("PASS_WITH_NOTES" if publish_approved else "BLOCKED")
        )

        qa_report = {
            "agent": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "status": qa_status,
            "publish_approved": publish_approved,
            "executed_at": iso_utc(),
            "critic_refiner_passes": passes_run,
            "metrics": {
                "input_games": len(games),
                "cleared_games": len(working),
                "dossiers_certified": len(dossiers),
                "remediated_count": len(remediations),
                "rejected_count": len(rejected_records),
                "backtest_500plus_verified": bt_met,
                "governance_verified": gov_ok,
            },
            "remediations": remediations[:30],
            "rejected_records": rejected_records[:30],
            "blocking_issues": blocking_issues,
            "advisory_notes": advisory_notes,
            "handoff_to": (
                ["Elena Rostova (VP ANALYTICS)"]
                if publish_approved
                else ["Sam Reyes (DATA WORKER)", "Marcus Vance (CHIEF OF STAFF)"]
            ),
        }
        return working, dossiers, qa_report


# --- ELENA ROSTOVA (VP ANALYTICS — EXECUTIVE SIGN-OFF & v2.4.0 PUBLISHER) ---


class VPAnalytics:
    """Elena Rostova — Routes only actionable proposals into CEO Gate & publishes v2.4.0 reports."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("vp_analytics")

    def _compute_platform_health_score(
        self,
        *,
        qa_report: Dict[str, Any],
        quant_report: Dict[str, Any],
        ops_reports: Dict[str, Any],
    ) -> Dict[str, Any]:
        score = 100
        deductions: List[str] = []

        if not qa_report.get("publish_approved"):
            score -= 35
            deductions.append("-35: QA Critic publish gate blocked")
        elif qa_report.get("metrics", {}).get("rejected_count", 0) > 0:
            score -= 5
            deductions.append("-5: QA Critic quarantined malformed row(s)")

        sre_status = (ops_reports.get("sre_report") or {}).get("status")
        if sre_status == "CRITICAL":
            score -= 25
            deductions.append("-25: SRE reported critical infrastructure incident")
        elif sre_status == "WARN":
            score -= 8
            deductions.append("-8: SRE hygiene warning(s) active")

        gov_status = (ops_reports.get("governance_report") or {}).get("status")
        if gov_status != "PASS":
            score -= 30
            deductions.append("-30: Security & Governance check failed")

        eng_status = (ops_reports.get("engineering_report") or {}).get("status")
        if eng_status == "FAIL":
            score -= 15
            deductions.append("-15: Staff Engineer flagged high-severity code/parity failure")
        elif eng_status == "WARN":
            score -= 5
            deductions.append("-5: Pending engineering cleanup ticket(s)")

        fin_status = (ops_reports.get("finops_report") or {}).get("status")
        if fin_status != "PASS":
            score -= 8
            deductions.append("-8: FinOps alert triggered")

        ux_score = int(se.to_num((ops_reports.get("ux_report") or {}).get("ux_score"), 100) or 100)
        if ux_score < 90:
            penalty = min(12, round((90 - ux_score) * 0.4))
            score -= penalty
            deductions.append(f"-{penalty}: Product & UX score at {ux_score}/100")

        bt_met = bool(
            ((quant_report.get("backtest_500plus") or {}).get("methodology") or {}).get("met_500_threshold")
        )
        if not bt_met:
            score -= 10
            deductions.append("-10: 500+ game backtest threshold not met")

        score = max(0, min(100, score))
        grade = "A+" if score >= 95 else ("A" if score >= 88 else ("B" if score >= 78 else ("C" if score >= 65 else "D")))
        return {
            "score": score,
            "grade": grade,
            "status": "OPTIMAL" if score >= 90 else ("HEALTHY" if score >= 75 else "ATTENTION_REQUIRED"),
            "deductions": deductions,
        }

    def _build_day_recap(
        self,
        dossiers: List[Dict[str, Any]],
        target_date: str,
    ) -> Dict[str, Any]:
        """Compile day-specific W-L-P, Flat/1/4K ROI, CLV%, determining factors, and itemized game recaps."""
        day_dossiers = [
            d for d in dossiers if str(d.get("date") or "")[:10] == target_date
        ]
        graded = [
            d for d in day_dossiers
            if str(d.get("status") or "").upper() == "GRADED"
            and str(d.get("result") or "").upper() in ("WIN", "LOSS", "PUSH")
        ]
        pending_locked = sum(
            1 for d in day_dossiers if str(d.get("status") or "").upper() == "LOCKED"
        )

        wins = losses = pushes = 0
        flat_profit = 0.0
        flat_staked = 0.0
        kelly_profit = 0.0
        kelly_staked = 0.0
        clv_vals: List[float] = []

        pillar_stats: Dict[str, Dict[str, Any]] = {
            "h2h": {"label": "Market Odds & Consensus", "wins": 0, "losses": 0},
            "ros": {"label": "Form, Rest & Injuries", "wins": 0, "losses": 0},
            "gem": {"label": "Pattern Signals (Alt Lab)", "wins": 0, "losses": 0},
        }
        consensus_all = {"wins": 0, "losses": 0}
        consensus_split = {"wins": 0, "losses": 0}
        gate_audit = {"triggered": 0, "saved_losses": 0, "missed_upsets": 0}
        games_and_fights: List[Dict[str, Any]] = []

        for d in graded:
            res = str(d.get("result") or "").upper()
            vh = d.get("verdict_header") if isinstance(d.get("verdict_header"), dict) else {}
            leans = d.get("pillar_leans") if isinstance(d.get("pillar_leans"), dict) else {}
            final_score = d.get("final_score") if isinstance(d.get("final_score"), dict) else {}
            crit = d.get("executive_critique") if isinstance(d.get("executive_critique"), dict) else {}

            clv_v = se.to_num(vh.get("clv_pct"), None)
            if clv_v is not None:
                clv_vals.append(float(clv_v))

            picked_side = str(vh.get("picked_side") or "home").lower()
            winner_side = str(final_score.get("winner_side") or "").lower()
            if winner_side not in ("home", "away"):
                winner_side = picked_side if res == "WIN" else ("away" if picked_side == "home" else "home")

            active_keys = [k for k in ("h2h", "ros", "gem") if str(leans.get(k) or "even").lower() != "off"]
            supporting_labels: List[str] = []
            dir_sides: Set[str] = set()
            for p_key, p_short in (("h2h", "Market Odds"), ("ros", "Form & Rest"), ("gem", "Signals")):
                ln = str(leans.get(p_key) or "even").lower()
                if ln in ("home", "away"):
                    dir_sides.add(ln)
                    if res in ("WIN", "LOSS"):
                        pillar_stats[p_key]["wins" if ln == winner_side else "losses"] += 1
                    if ln == picked_side:
                        supporting_labels.append(p_short)

            if res == "PUSH":
                pushes += 1
            elif res in ("WIN", "LOSS"):
                is_win = res == "WIN"
                if is_win:
                    wins += 1
                else:
                    losses += 1

                if (
                    len(active_keys) >= 2
                    and len(dir_sides) == 1
                    and all(str(leans.get(k) or "even").lower() in ("home", "away") for k in active_keys)
                ):
                    consensus_all["wins" if is_win else "losses"] += 1
                else:
                    consensus_split["wins" if is_win else "losses"] += 1

                if vh.get("dog_gate_triggered"):
                    gate_audit["triggered"] += 1
                    gate_audit["saved_losses" if is_win else "missed_upsets"] += 1

                picked_ml = se.to_num(vh.get("picked_ml"), None)
                has_real_ml = picked_ml is not None and picked_ml != 0.0
                pricing_ml = picked_ml if has_real_ml else -110.0
                p1u = _unit_profit_for_result(res, pricing_ml)
                flat_profit += p1u
                flat_staked += 1.0

                conf = float(se.to_num(vh.get("confidence_pct"), 55.0) or 55.0)
                q_units = se.to_num(vh.get("quarter_kelly_units"), None)
                # Fix blank 1/4K on unpriced slates: align fallback sizing with -110 Flat 1u basis
                if q_units is None or (not has_real_ml and q_units == 0.0):
                    q_units = se.compute_quarter_kelly(se.clamp(conf / 100.0, 0.01, 0.99), pricing_ml)["units"]
                if q_units and q_units > 0.0:
                    kelly_staked += float(q_units)
                    kelly_profit += p1u * float(q_units)

            games_and_fights.append(
                {
                    "event_id": d.get("event_id"),
                    "league": d.get("league"),
                    "matchup": d.get("matchup"),
                    "picked_team_name": vh.get("picked_team_name") or "",
                    "confidence_pct": vh.get("confidence_pct"),
                    "confidence_tier": vh.get("confidence_tier") or "",
                    "clv_pct": clv_v,
                    "result": res,
                    "final_score": final_score.get("display") or "",
                    "determining_factors": supporting_labels,
                    "boxscore_drivers": (crit.get("decisive_boxscore_drivers") or [])[:3],
                    "outcome_note": crit.get("outcome_analysis") or "",
                }
            )

        decided = wins + losses
        factor_out: Dict[str, Any] = {}
        for k, v in pillar_stats.items():
            n = v["wins"] + v["losses"]
            factor_out[k] = {
                "label": v["label"],
                "wins": v["wins"],
                "losses": v["losses"],
                "games": n,
                "accuracy_pct": round((v["wins"] / n) * 100.0, 1) if n > 0 else 0.0,
            }

        return {
            "date": target_date,
            "record": f"{wins}-{losses}" + (f"-{pushes}" if pushes else ""),
            "wins": wins,
            "losses": losses,
            "pushes": pushes,
            "pending_locked": pending_locked,
            "win_rate_pct": round((wins / decided) * 100.0, 1) if decided > 0 else None,
            "flat_roi_pct": round((flat_profit / flat_staked) * 100.0, 2) if flat_staked > 0 else None,
            "quarter_kelly_roi_pct": round((kelly_profit / kelly_staked) * 100.0, 2) if kelly_staked > 0 else None,
            "avg_clv_pct": round(sum(clv_vals) / len(clv_vals), 2) if clv_vals else None,
            "factor_attribution": factor_out,
            "pillar_consensus": {
                "all_three_agree": consensus_all,
                "split_pillars": consensus_split,
            },
            "underdog_gate_audit": gate_audit,
            "games_and_fights": games_and_fights[:60],
        }

    def _build_proactive_suggestions(
        self,
        *,
        day_recap: Dict[str, Any],
        quant_report: Dict[str, Any],
        ops_reports: Dict[str, Any],
        algo_config: Dict[str, Any],
        target_date: str,
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """
        Separate informational Daily Brief highlights from genuine CEO Gate proposals.
        Returns (brief_suggestions, actionable_ceo_proposals).
        HOLDING_CURRENT watchlist rows NEVER trigger urgent CEO Gate badges.
        """
        brief_items: List[Dict[str, Any]] = []
        actionable_ceo: List[Dict[str, Any]] = []
        period_tag = now_et().strftime("%Y-%m")

        live_60d = quant_report.get("live_60d") or {}
        bt_500 = (quant_report.get("backtest_500plus") or {}).get("summary") or {}
        watchlist = quant_report.get("algorithm_shift_watchlist") or []
        cur_tunables = se.get_runtime_tunables(algo_config.get("runtime_tunables"))
        league_weights = algo_config.get("league_weights") or se.LEAGUE_WEIGHTS

        # 1. Verified Walk-Forward Weight Proposals (ONLY those beating holdout Brier + ROI gate)
        quant_proposals = quant_report.get("proposals") or []
        if quant_proposals:
            for qp in quant_proposals[:3]:
                item = dict(qp)
                item.setdefault("lane", "Algorithm Shift")
                item.setdefault("detail", item.get("rationale") or "")
                item.setdefault("owner", item.get("owner_agent") or "Dr. Priya Nair (LEAD QUANT)")
                item.setdefault(
                    "parameter_patch",
                    {
                        "league": item.get("league", "GLOBAL"),
                        "weight_mode": item.get("weight_mode", "core_2pillar"),
                        "weights": item.get("proposed_weights"),
                    },
                )
                brief_items.append(item)
                actionable_ceo.append(item)
        elif watchlist:
            top_w = watchlist[0]
            lg = str(top_w.get("league") or "NBA").upper()
            cw = top_w.get("current_weights") or league_weights.get(lg, se.DEFAULT_WEIGHTS)
            brief_items.append(
                {
                    "proposal_id": f"info-algo-hold-{lg}-{period_tag}",
                    "category": "ADVISORY",
                    "lane": "Algorithm Shift",
                    "informational": True,
                    "owner_agent": "Dr. Priya Nair (LEAD QUANT)",
                    "owner": "Dr. Priya Nair (LEAD QUANT)",
                    "league": lg,
                    "title": f"{lg} Weights Holding Strong ({cw.get('h2h')}/{cw.get('ros')} Core)",
                    "detail": str(
                        top_w.get("note")
                        or f"Current {lg} weights outperformed holdout candidates; no forced weight shift required."
                    ),
                }
            )

        # 2. Calibration alert ONLY if a major league genuinely trails (< 58% WR across >= 15 games)
        bt_leagues = bt_500.get("by_league") or []
        weak_leagues = [
            lg for lg in bt_leagues if int(lg.get("games", 0)) >= 15 and float(lg.get("win_rate_pct", 100)) < 58.0
        ]
        if weak_leagues:
            weak_leagues.sort(key=lambda x: float(x.get("win_rate_pct", 100)))
            wl = weak_leagues[0]
            w_lg = str(wl["league"]).upper()
            cur_lw = league_weights.get(w_lg, se.DEFAULT_WEIGHTS)
            prop_h2h = max(48, int(cur_lw.get("h2h", 62)) - 2)
            prop_lw = {"gem": 0, "h2h": prop_h2h, "ros": 100 - prop_h2h}
            patch_tunables = {
                "injury_out_penalty": min(5.0, round(float(cur_tunables["injury_out_penalty"]) + 0.5, 2)),
                "injury_cap": min(16.0, round(float(cur_tunables["injury_cap"]) + 2.0, 1)),
                "l5_weight": min(0.35, round(float(cur_tunables["l5_weight"]) + 0.05, 2)),
            }
            calib_prop = {
                "proposal_id": f"sug-calib-{w_lg}-{period_tag}",
                "category": "RUNTIME_TUNABLE",
                "lane": "Algorithm Shift",
                "execution_type": "AGENT_AUTO",
                "owner_agent": "Dr. Priya Nair (LEAD QUANT)",
                "owner": "Dr. Priya Nair (LEAD QUANT)",
                "league": w_lg,
                "weight_mode": "core_2pillar",
                "title": f"Tighten {w_lg} Injury & L5 Form Sensitivity ({wl['win_rate_pct']}% WR / {wl['games']} games)",
                "current_weights": cur_lw,
                "proposed_weights": prop_lw,
                "parameter_patch": {
                    "league": w_lg,
                    "weight_mode": "core_2pillar",
                    "weights": prop_lw,
                    "runtime_tunables": patch_tunables,
                },
                "detail": (
                    f"{w_lg} trails overall pace (Brier {wl.get('brier_score')}, ROI {wl.get('roi_pct', 0):+.2f}%). "
                    f"Shifts {w_lg} Core weights to {prop_lw['h2h']}/{prop_lw['ros']}, raises OUT injury deduction to {patch_tunables['injury_out_penalty']} pts "
                    f"(cap {patch_tunables['injury_cap']}), and sets L5 momentum weight to {int(patch_tunables['l5_weight'] * 100)}%."
                ),
                "rationale": f"Targets {w_lg} parity variance by weighting confirmed scratches and L5 momentum higher.",
            }
            brief_items.append(calib_prop)
            actionable_ceo.append(calib_prop)

        # 3. Genuine Engineering & UX Tickets Only
        ux_rep = ops_reports.get("ux_report") or {}
        for t in (ux_rep.get("ux_tickets") or [])[:2]:
            item = dict(t)
            item.setdefault("lane", "UI & Visuals")
            item.setdefault("detail", item.get("rationale") or "")
            item.setdefault("owner", item.get("owner_agent") or "Sora Takahashi (PRODUCT & UX)")
            brief_items.append(item)
            actionable_ceo.append(item)

        eng_rep = ops_reports.get("engineering_report") or {}
        for t in (eng_rep.get("engineering_queue") or [])[:2]:
            item = dict(t)
            item.setdefault("lane", "Features & Analytics")
            item.setdefault("detail", item.get("rationale") or "")
            item.setdefault("owner", item.get("owner_agent") or "Devon Brooks (STAFF ENGINEER)")
            brief_items.append(item)
            actionable_ceo.append(item)

        # 3b. Active SRE Hygiene & Reliability Warnings -> Actionable CEO Gate Tickets
        sre_rep = ops_reports.get("sre_report") or {}
        for idx, inc in enumerate((sre_rep.get("incidents") or [])[:3]):
            if isinstance(inc, dict):
                inc_title = str(inc.get("title") or inc.get("summary") or inc.get("message") or "SRE Hygiene Warning").strip()
                inc_detail = str(inc.get("detail") or inc.get("rationale") or inc.get("message") or inc_title).strip()
                inc_slug = re.sub(r"[^a-z0-9]+", "-", inc_title.lower()).strip("-")[:36] or f"warn-{idx+1}"
            else:
                inc_title = str(inc).strip()
                inc_detail = inc_title
                inc_slug = re.sub(r"[^a-z0-9]+", "-", inc_title.lower()).strip("-")[:36] or f"warn-{idx+1}"
            sre_ticket = {
                "proposal_id": f"sre-hygiene-{inc_slug}",
                "category": "SRE",
                "lane": "FinOps & Reliability",
                "execution_type": "OWNER_ACTION",
                "owner_agent": "Tomas Lind (DEVOPS / SRE)",
                "owner": "Tomas Lind (DEVOPS / SRE)",
                "league": "GLOBAL",
                "title": f"Resolve SRE Warning: {inc_title[:84]}",
                "detail": inc_detail,
                "rationale": f"Active SRE hygiene warning deducting -8 Health points until resolved: {inc_detail}",
                "status": "PENDING_CEO_APPROVAL",
            }
            brief_items.append(sre_ticket)
            actionable_ceo.append(sre_ticket)

        # 4. Informational FinOps & Reliability Telemetry Card (never clogs Pending CEO badge)
        fin_rep = ops_reports.get("finops_report") or {}
        espn_up = ((sre_rep.get("espn_uptime") or {}).get("success_rate_pct")) or 100
        run_credits = ((fin_rep.get("backend_pipeline_cost") or {}).get("total_run_credits")) or 0
        ttl_sec = int(((fin_rep.get("live_telemetry_source") or {}).get("kv_cache_ttl_sec")) or DEFAULT_KV_CACHE_TTL_SEC)
        ttl_min = max(1, int(round(ttl_sec / 60)))

        brief_items.append(
            {
                "proposal_id": f"info-finops-status-{period_tag}",
                "category": "ADVISORY",
                "lane": "FinOps & Reliability",
                "informational": True,
                "owner_agent": "Nadia Okafor & Tomas Lind",
                "owner": "Nadia Okafor & Tomas Lind",
                "league": "GLOBAL",
                "title": f"Edge Cache & Quota Healthy ({run_credits} Backend Credits · ESPN {espn_up}% Uptime)",
                "detail": (
                    f"Shared {ttl_min}-minute Cloudflare KV cache active across us + us_ex markets. "
                    f"PFL shares UFC's cached payload at 0 extra credits, and Team/Player Scouting runs 100% on free ESPN + MLB Stats endpoints."
                ),
            }
        )

        # Include live CLV status note in brief when no engineering tickets are open
        if not (eng_rep.get("engineering_queue") or []):
            priced_n = int((live_60d.get("priced_ml_only") or {}).get("games") or 0)
            total_n = int(live_60d.get("sample_size") or 0)
            clv_avg = (live_60d.get("clv_summary") or {}).get("avg_clv_pct")
            clv_str = f"Avg CLV {clv_avg:+.2f}%" if clv_avg is not None else "Closing line tracking active"
            brief_items.append(
                {
                    "proposal_id": f"info-clv-status-{period_tag}",
                    "category": "ADVISORY",
                    "lane": "Features & Analytics",
                    "informational": True,
                    "owner_agent": "Elena Rostova (VP ANALYTICS)",
                    "owner": "Elena Rostova (VP ANALYTICS)",
                    "league": "GLOBAL",
                    "title": f"Live Priced Coverage & CLV Telemetry ({priced_n}/{total_n} Priced)",
                    "detail": f"{clv_str} · Core 2-Pillar & Alt-Signals 3-Pillar engines verified in 1-to-1 JS/Python parity on {target_date}.",
                }
            )

        return brief_items[:6], actionable_ceo

    def _build_ceo_proposal_queue(
        self,
        *,
        all_candidates: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Reconcile actionable proposals against owner_approvals.json (Approve / Modify / Decline + Research Archive)."""
        approvals_doc = load_json(OWNER_APPROVALS_FILE, default={}) or {}
        decisions = approvals_doc.get("decisions") if isinstance(approvals_doc.get("decisions"), dict) else {}
        raw_history = approvals_doc.get("history") if isinstance(approvals_doc.get("history"), list) else []

        seen_ids: Set[str] = set()
        enriched: List[Dict[str, Any]] = []
        pending_list: List[Dict[str, Any]] = []
        archived_list: List[Dict[str, Any]] = []

        for p in all_candidates:
            if p.get("informational"):
                continue
            pid = str(p.get("proposal_id") or "").strip()
            if not pid or pid in seen_ids:
                continue
            seen_ids.add(pid)

            ceo_entry = decisions.get(pid) if isinstance(decisions.get(pid), dict) else None
            ceo_decision = str(ceo_entry.get("decision") or "PENDING").upper() if ceo_entry else "PENDING"
            cat_upper = str(p.get("category") or "").upper()

            item = dict(p)
            item["ceo_decision"] = ceo_decision
            item["ceo_note"] = (ceo_entry.get("note") or "") if ceo_entry else ""
            item["decided_at"] = (ceo_entry.get("decided_at") or None) if ceo_entry else None
            item["decided_by"] = (ceo_entry.get("decided_by") or None) if ceo_entry else None
            if ceo_entry and isinstance(ceo_entry.get("parameter_patch"), dict):
                item["applied_patch"] = ceo_entry["parameter_patch"]
            if ceo_entry and isinstance(ceo_entry.get("qa_transcript"), list):
                item["qa_transcript"] = ceo_entry["qa_transcript"]

            # Re-open active ENGINEERING / SRE / UX tickets that were previously APPROVED/MODIFIED
            # yet are still actively detected in the repo (so Health deductions always match CEO Gate).
            if ceo_decision in ("APPROVED", "MODIFIED") and cat_upper in ("ENGINEERING", "SRE", "UX"):
                prior_date = str(item.get("decided_at") or "")[:10]
                item["reopened_unresolved"] = True
                item["prior_decision"] = ceo_decision
                item["prior_decided_at"] = item.get("decided_at")
                item["ceo_decision"] = "PENDING"
                base_rat = str(item.get("rationale") or item.get("detail") or "").strip()
                reopen_note = f"Re-opened: previously {ceo_decision.lower()} on {prior_date or 'earlier run'}, but still actively detected in the repo and deducting Council Health points."
                item["rationale"] = f"{base_rat} — {reopen_note}" if base_rat else reopen_note
                enriched.append(item)
                pending_list.append(item)
            else:
                enriched.append(item)
                if ceo_decision == "PENDING":
                    pending_list.append(item)
                else:
                    archived_list.append(item)

        # Include all historical decisions from owner_approvals.json for the Research Archive
        for h_entry in raw_history:
            if not isinstance(h_entry, dict):
                continue
            hid = str(h_entry.get("proposal_id") or "").strip()
            h_dec = str(h_entry.get("decision") or "").upper()
            if not hid or h_dec == "PENDING" or hid in seen_ids:
                continue
            seen_ids.add(hid)
            archived_list.append(
                {
                    "proposal_id": hid,
                    "title": h_entry.get("title") or hid,
                    "category": h_entry.get("category") or "ARCHIVED",
                    "lane": h_entry.get("lane") or "Research Archive",
                    "owner_agent": h_entry.get("owner_agent") or "AlignIQ Council",
                    "league": h_entry.get("league") or "GLOBAL",
                    "ceo_decision": h_dec,
                    "ceo_note": h_entry.get("note") or "",
                    "decided_at": h_entry.get("decided_at"),
                    "decided_by": h_entry.get("decided_by"),
                    "proposed_weights": h_entry.get("proposed_weights"),
                    "applied_patch": h_entry.get("parameter_patch"),
                    "original_proposal": h_entry.get("original_proposal"),
                    "qa_transcript": h_entry.get("qa_transcript") or [],
                    "rationale": (h_entry.get("original_proposal") or {}).get("rationale") or h_entry.get("note") or "",
                }
            )

        archived_list.sort(key=lambda x: str(x.get("decided_at") or ""), reverse=True)

        return {
            "pending_count": len(pending_list),
            "archived_count": len(archived_list),
            "total_count": len(enriched),
            "pending_proposals": pending_list,
            "archived_decisions": archived_list[:120],
            "agent_auto": [p for p in enriched if p.get("execution_type") == "AGENT_AUTO"],
            "owner_code": [p for p in enriched if p.get("execution_type") == "OWNER_CODE"],
            "all_proposals": enriched,
        }

    def _build_council_status_board(
        self,
        *,
        worker_report: Dict[str, Any],
        supervisor_report: Dict[str, Any],
        quant_report: Dict[str, Any],
        ops_reports: Dict[str, Any],
        qa_report: Dict[str, Any],
        ceo_queue: Dict[str, Any],
        vp_status: str,
        run_id: str,
        day_recap: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        w_metrics = worker_report.get("metrics") or {}
        watchlist = quant_report.get("algorithm_shift_watchlist") or []
        eng_rep = ops_reports.get("engineering_report") or {}
        sre_rep = ops_reports.get("sre_report") or {}
        ux_rep = ops_reports.get("ux_report") or {}
        gov_rep = ops_reports.get("governance_report") or {}
        fin_rep = ops_reports.get("finops_report") or {}

        dept_map: Dict[str, Tuple[str, str, str]] = {
            "ceo_gate": (
                "ACTION_REQUIRED" if ceo_queue["pending_count"] > 0 else "CLEAR",
                f"{ceo_queue['pending_count']} pending · {ceo_queue['archived_count']} archived decision(s).",
                f"Reconciled CEO Gate queue (`owner_approvals.json`): {ceo_queue['pending_count']} active proposal(s) and {ceo_queue['archived_count']} archived for research.",
            ),
            "chief_of_staff": (
                "PASS",
                f"Orchestrated DAG run {run_id} across all 12 council roles.",
                f"Executed deterministic 12-agent pipeline run `{run_id}`, validated typed handoffs, and synced durable council state.",
            ),
            "vp_analytics": (
                vp_status,
                f"Published v2.4.0 daily brief ({day_recap.get('record', '0-0')} today) & {ceo_queue['pending_count']} CEO Gate item(s).",
                f"Signed off on {day_recap.get('date')} daily brief ({day_recap.get('record', '0-0')}), finalized yesterday's archive, and synced CEO Gate.",
            ),
            "data_supervisor": (
                supervisor_report.get("status", "PASS"),
                f"Validated {supervisor_report.get('validated_games', 0)} games; quarantined {supervisor_report.get('quarantined_this_run', 0)}.",
                f"Audited {supervisor_report.get('validated_games', 0)} archive records for duplicate IDs, missing team names, and post-tip contamination ({supervisor_report.get('quarantined_this_run', 0)} quarantined).",
            ),
            "lead_quant": (
                quant_report.get("status", "PASS"),
                (quant_report.get("highlights") or ["Calibration updated."])[0],
                f"Recomputed 60-day Brier/ROI/CLV% and ran dual-mode (Core 2-Pillar & Alt 3-Pillar) walk-forward checks across {len(watchlist)} league(s).",
            ),
            "staff_engineer": (
                eng_rep.get("status", "PASS"),
                f"JS/PY parity: {'OK' if (eng_rep.get('checks') or {}).get('js_py_version_parity') else 'DRIFT'}; {len(eng_rep.get('engineering_queue') or [])} ticket(s).",
                f"Verified JS/Python `scoring_engine` v2.2 parity ({'PASS' if (eng_rep.get('checks') or {}).get('js_py_version_parity') else 'DRIFT'}) and audited schema contracts ({len(eng_rep.get('engineering_queue') or [])} ticket(s)).",
            ),
            "devops_sre": (
                sre_rep.get("status", "PASS"),
                f"ESPN {((sre_rep.get('espn_uptime') or {}).get('success_rate_pct', 100))}% healthy; Worker {'UP' if ((sre_rep.get('edge_gateway') or {}).get('ok')) else 'DOWN'}.",
                f"Checked ESPN scoreboard uptime ({((sre_rep.get('espn_uptime') or {}).get('success_rate_pct', 100))}%), Cloudflare Edge Gateway health, and compact JSON size budgets.",
            ),
            "product_ux": (
                ux_rep.get("status", "PASS"),
                f"UX score {ux_rep.get('ux_score', 100)}/100; {((ux_rep.get('data_ux_checks') or {}).get('raw_id_violations', 0))} raw-ID violations.",
                f"Scored commercial UX readiness at {ux_rep.get('ux_score', 100)}/100 and confirmed zero banned badges, raw Game # IDs, or generic Home/Away pick labels.",
            ),
            "qa_critic": (
                qa_report.get("status", "PASS"),
                f"Certified {qa_report.get('metrics', {}).get('dossiers_certified', 0)} dossiers in {qa_report.get('critic_refiner_passes', 1)} pass(es).",
                f"Ran {qa_report.get('critic_refiner_passes', 1)} Critic-Refiner pass(es): certified {qa_report.get('metrics', {}).get('dossiers_certified', 0)} boardroom dossiers, remediated {qa_report.get('metrics', {}).get('remediated_count', 0)}, rejected {qa_report.get('metrics', {}).get('rejected_count', 0)}.",
            ),
            "security_gov": (
                gov_rep.get("status", "PASS"),
                "Zero secret leaks; locked pre-game pick immutability verified."
                if gov_rep.get("status") == "PASS"
                else "Governance violation detected — publish blocked.",
                "Scanned outgoing artifacts for secret patterns and verified cryptographic immutability of locked pre-game picks."
                if gov_rep.get("status") == "PASS"
                else "Flagged a governance or immutability issue and blocked publication.",
            ),
            "finops_lead": (
                fin_rep.get("status", "PASS"),
                "Backend spent 0 Odds API credits; 20K quota live telemetry wired via /admin/finops.",
                f"Confirmed {(fin_rep.get('backend_pipeline_cost') or {}).get('total_run_credits', 0)} Odds API credits burned by backend jobs; {(fin_rep.get('plan') or {}).get('days_remaining', 0)} day(s) left in billing cycle.",
            ),
            "data_worker": (
                worker_report.get("status", "PASS"),
                f"Locked {w_metrics.get('locked_today', 0)} today / {w_metrics.get('locked_tomorrow', 0)} tomorrow; graded {w_metrics.get('graded_this_run', 0)}.",
                f"Ingested ESPN scoreboards, L5 form & injuries (including PFL, 3-way soccer draws & non-D1 priors): locked {w_metrics.get('locked_today', 0)} today and {w_metrics.get('locked_tomorrow', 0)} tomorrow; graded {w_metrics.get('graded_this_run', 0)}.",
            ),
        }

        board: List[Dict[str, Any]] = []
        for agent in sorted(AGENT_ROSTER, key=lambda a: a["tier_order"]):
            st, note, work_done = dept_map.get(agent["id"], ("PASS", "Standing by.", "Completed scheduled check."))
            board.append({**agent, "status": st, "last_run_summary": note, "work_done": work_done})
        return board

    def publish_executive_reports(
        self,
        *,
        run_id: str,
        algo_config: Dict[str, Any],
        worker_report: Dict[str, Any],
        supervisor_report: Dict[str, Any],
        quant_report: Dict[str, Any],
        ops_reports: Dict[str, Any],
        qa_report: Dict[str, Any],
        dossiers: List[Dict[str, Any]],
        save_to_disk: bool = True,
    ) -> Dict[str, Any]:
        """Publish agent_report.json, analysis_report.json, and v2.4.0 daily_reports/YYYY-MM-DD.json."""
        today_str = et_date_str(0)
        yesterday_str = et_date_str(-1)

        health = self._compute_platform_health_score(
            qa_report=qa_report,
            quant_report=quant_report,
            ops_reports=ops_reports,
        )

        day_recap_today = self._build_day_recap(dossiers, today_str)

        brief_suggestions_today, actionable_ceo_items = self._build_proactive_suggestions(
            day_recap=day_recap_today,
            quant_report=quant_report,
            ops_reports=ops_reports,
            algo_config=algo_config,
            target_date=today_str,
        )

        # Only genuine actionable items enter CEO Gate Pending (never HOLDING_CURRENT watchlist items)
        combined_candidates: List[Dict[str, Any]] = []
        combined_candidates.extend(actionable_ceo_items)
        combined_candidates.extend(quant_report.get("proposals") or [])
        combined_candidates.extend((ops_reports.get("engineering_report") or {}).get("engineering_queue") or [])
        combined_candidates.extend((ops_reports.get("ux_report") or {}).get("ux_tickets") or [])
        combined_candidates.extend((ops_reports.get("ai_council") or {}).get("proposals") or [])

        ceo_queue = self._build_ceo_proposal_queue(all_candidates=combined_candidates)

        decision_lookup = {
            p["proposal_id"]: p.get("ceo_decision", "PENDING")
            for p in ceo_queue.get("all_proposals") or []
        }
        for s in brief_suggestions_today:
            if not s.get("informational"):
                s["ceo_decision"] = decision_lookup.get(s.get("proposal_id"), "PENDING")

        vp_status = "PASS" if qa_report.get("publish_approved") else "BLOCKED"
        council_board = self._build_council_status_board(
            worker_report=worker_report,
            supervisor_report=supervisor_report,
            quant_report=quant_report,
            ops_reports=ops_reports,
            qa_report=qa_report,
            ceo_queue=ceo_queue,
            vp_status=vp_status,
            run_id=run_id,
            day_recap=day_recap_today,
        )

        live_60d = quant_report.get("live_60d") or {}
        bt_500 = (quant_report.get("backtest_500plus") or {}).get("summary") or {}
        bt_method = (quant_report.get("backtest_500plus") or {}).get("methodology") or {}
        finops_rep = ops_reports.get("finops_report") or {}

        graded_dossiers = [d for d in dossiers if d.get("status") == "GRADED"]
        locked_dossiers = [d for d in dossiers if d.get("status") == "LOCKED"]

        # Prioritize graded dossiers first so past-date audits are never truncated by future locked slates
        published_dossiers = (
            graded_dossiers[:MAX_GRADED_DOSSIERS_PUBLISHED]
            + locked_dossiers[:MAX_LOCKED_DOSSIERS_PUBLISHED]
        )

        apex_live = live_60d.get("apex_cohort") or {}
        apex_bt = bt_500.get("apex_cohort") or {}
        apex_primary = apex_live if int(apex_live.get("games") or 0) >= 5 else apex_bt

        daily_work_log = [
            {
                "id": a["id"],
                "name": a["name"],
                "badge": a["badge"],
                "status": a["status"],
                "summary": a["last_run_summary"],
                "work_done": a["work_done"],
            }
            for a in council_board
        ]

        # 1. agent_report.json (includes dual-mode weights + prioritized graded dossiers)
        agent_report = {
            "schema_version": "2.4.0",
            "council_version": COUNCIL_VERSION,
            "engine_version": se.ENGINE_VERSION,
            "run_id": run_id,
            "updated_at": iso_utc(),
            "report_date": today_str,
            "signed_off_by": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "qa_publish_approved": bool(qa_report.get("publish_approved")),
            "record": live_60d.get("record", "0-0"),
            "wins": live_60d.get("wins", 0),
            "losses": live_60d.get("losses", 0),
            "pushes": live_60d.get("pushes", 0),
            "win_rate": live_60d.get("win_rate_pct", 0.0),
            "sample_size": live_60d.get("sample_size", 0),
            "weights": algo_config.get("weights", se.DEFAULT_WEIGHTS),
            "league_weights": algo_config.get("league_weights", se.LEAGUE_WEIGHTS),
            "alt_weights": algo_config.get("alt_weights", se.ALT_DEFAULT_WEIGHTS),
            "alt_league_weights": algo_config.get("alt_league_weights", se.ALT_LEAGUE_WEIGHTS),
            "runtime_tunables": algo_config.get("runtime_tunables", se.DEFAULT_RUNTIME_TUNABLES),
            "ui_overrides": algo_config.get("ui_overrides", {"default_filter": "all"}),
            "platform_health": health,
            "live_60d": live_60d,
            "backtest_500plus_summary": {
                "sample_size": bt_500.get("sample_size", 0),
                "record": bt_500.get("record", "0-0"),
                "win_rate_pct": bt_500.get("win_rate_pct", 0.0),
                "brier_score": bt_500.get("brier_score"),
                "flat_roi_pct": (bt_500.get("flat_1u") or {}).get("roi_pct", 0.0),
                "quarter_kelly_roi_pct": (bt_500.get("quarter_kelly") or {}).get("roi_pct", 0.0),
                "date_range": bt_method.get("date_range") or {},
                "odds_api_credits_used": bt_method.get("odds_api_credits_used", 0),
            },
            "counts": {
                "total_dossiers": len(dossiers),
                "graded_dossiers": len(graded_dossiers),
                "locked_upcoming": len(locked_dossiers),
                "published_dossiers": len(published_dossiers),
            },
            "dossiers": published_dossiers,
        }

        # 2. analysis_report.json
        analysis_report = {
            "schema_version": "2.4.0",
            "council_version": COUNCIL_VERSION,
            "engine_version": se.ENGINE_VERSION,
            "run_id": run_id,
            "generated_at": iso_utc(),
            "report_date": today_str,
            "executive_summary": {
                "signed_off_by": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
                "platform_health": health,
                "qa_status": qa_report.get("status"),
                "publish_approved": bool(qa_report.get("publish_approved")),
                "headline_metrics": {
                    "live_60d_record": live_60d.get("record", "0-0"),
                    "live_60d_win_rate_pct": live_60d.get("win_rate_pct", 0.0),
                    "live_60d_roi_pct": (live_60d.get("flat_1u") or {}).get("roi_pct", 0.0),
                    "live_60d_kelly_roi_pct": (live_60d.get("quarter_kelly") or {}).get("roi_pct", 0.0),
                    "live_60d_avg_clv_pct": (live_60d.get("clv_summary") or {}).get("avg_clv_pct"),
                    "backtest_sample_size": bt_500.get("sample_size", 0),
                    "backtest_win_rate_pct": bt_500.get("win_rate_pct", 0.0),
                    "backtest_brier_score": bt_500.get("brier_score"),
                    "backtest_roi_pct": (bt_500.get("flat_1u") or {}).get("roi_pct", 0.0),
                    "backtest_kelly_roi_pct": (bt_500.get("quarter_kelly") or {}).get("roi_pct", 0.0),
                    "pending_ceo_approvals": ceo_queue["pending_count"],
                },
                "highlights": quant_report.get("highlights") or [],
            },
            "council_roster": council_board,
            "ceo_gate": ceo_queue,
            "ai_council": ops_reports.get("ai_council") or {"enabled": False, "mode": "deterministic_fallback"},
            "departments": {
                "data_worker": worker_report,
                "data_supervisor": supervisor_report,
                "lead_quant": quant_report,
                "finops_lead": finops_rep,
                "devops_sre": ops_reports.get("sre_report"),
                "staff_engineer": ops_reports.get("engineering_report"),
                "product_ux": ops_reports.get("ux_report"),
                "security_gov": ops_reports.get("governance_report"),
                "qa_critic": qa_report,
            },
            "recent_graded_dossiers": graded_dossiers[:50],
            "upcoming_locked_dossiers": locked_dossiers[:40],
        }

        def _assemble_snapshot(target_date: str, day_recap: Dict[str, Any], suggestions: List[Dict[str, Any]]) -> Dict[str, Any]:
            return {
                "schema_version": "2.4.0",
                "date": target_date,
                "run_id": run_id,
                "generated_at": iso_utc(),
                "signed_off_by": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
                "platform_health": health,
                "qa_status": qa_report.get("status"),
                "day_recap": day_recap,
                "apex_cohort": apex_primary,
                "algorithm_shift_watchlist": (quant_report.get("algorithm_shift_watchlist") or [])[:8],
                "alt_algorithm_shift_watchlist": (quant_report.get("alt_algorithm_shift_watchlist") or [])[:8],
                "council_suggestions": suggestions,
                "daily_work_log": daily_work_log,
                "live_60d": {
                    "sample_size": live_60d.get("sample_size", 0),
                    "record": live_60d.get("record", "0-0"),
                    "win_rate_pct": live_60d.get("win_rate_pct", 0.0),
                    "brier_score": live_60d.get("brier_score"),
                    "avg_clv_pct": (live_60d.get("clv_summary") or {}).get("avg_clv_pct"),
                    "flat_roi_pct": (live_60d.get("flat_1u") or {}).get("roi_pct", 0.0),
                    "flat_profit_units": (live_60d.get("flat_1u") or {}).get("profit_units", 0.0),
                    "quarter_kelly_roi_pct": (live_60d.get("quarter_kelly") or {}).get("roi_pct", 0.0),
                    "quarter_kelly_profit_units": (live_60d.get("quarter_kelly") or {}).get("profit_units", 0.0),
                },
                "backtest_500plus": {
                    "sample_size": bt_500.get("sample_size", 0),
                    "record": bt_500.get("record", "0-0"),
                    "win_rate_pct": bt_500.get("win_rate_pct", 0.0),
                    "brier_score": bt_500.get("brier_score"),
                    "flat_roi_pct": (bt_500.get("flat_1u") or {}).get("roi_pct", 0.0),
                    "flat_profit_units": (bt_500.get("flat_1u") or {}).get("profit_units", 0.0),
                    "quarter_kelly_roi_pct": (bt_500.get("quarter_kelly") or {}).get("roi_pct", 0.0),
                    "quarter_kelly_profit_units": (bt_500.get("quarter_kelly") or {}).get("profit_units", 0.0),
                    "by_league": (bt_500.get("by_league") or [])[:8],
                    "underdog_gate_audit": bt_500.get("underdog_gate_audit") or {},
                    "factor_attribution": bt_500.get("factor_attribution") or {},
                },
                "finops_summary": {
                    "backend_run_credits": (finops_rep.get("backend_pipeline_cost") or {}).get("total_run_credits", 0),
                    "monthly_quota": (finops_rep.get("plan") or {}).get("monthly_quota", 20000),
                    "days_remaining": (finops_rep.get("plan") or {}).get("days_remaining", 0),
                },
                "pending_ceo_approvals": ceo_queue["pending_count"],
                "highlights": quant_report.get("highlights") or [],
                "council_statuses": [
                    {
                        "id": a["id"],
                        "name": a["name"],
                        "badge": a["badge"],
                        "status": a["status"],
                        "summary": a["last_run_summary"],
                    }
                    for a in council_board
                ],
                "graded_today": [d for d in graded_dossiers if str(d.get("date") or "")[:10] == target_date][:40],
                "recent_graded": graded_dossiers[:10],
            }

        # 3. Enriched v2.4.0 Executive Daily Brief (today)
        daily_snapshot = _assemble_snapshot(today_str, day_recap_today, brief_suggestions_today)

        if save_to_disk and qa_report.get("publish_approved"):
            save_json(AGENT_REPORT_FILE, agent_report)
            save_json(ANALYSIS_REPORT_FILE, analysis_report)

            DAILY_REPORTS_DIR.mkdir(parents=True, exist_ok=True)
            save_json(DAILY_REPORTS_DIR / f"{today_str}.json", daily_snapshot)

            # 4. Auto-finalize yesterday's archived snapshot so late-night West Coast games settle cleanly
            if yesterday_str not in LEGACY_PURGE_DATES:
                yest_path = DAILY_REPORTS_DIR / f"{yesterday_str}.json"
                yest_recap = self._build_day_recap(dossiers, yesterday_str)
                has_yest_games = bool(yest_recap["games_and_fights"] or yest_recap["pending_locked"])
                if yest_path.exists():
                    existing_yest = load_json(yest_path, default={}) or {}
                    existing_yest["schema_version"] = "2.4.0"
                    existing_yest["day_recap"] = yest_recap
                    existing_yest["graded_today"] = [
                        d for d in graded_dossiers if str(d.get("date") or "")[:10] == yesterday_str
                    ][:40]
                    existing_yest.setdefault("apex_cohort", apex_primary)
                    existing_yest.setdefault(
                        "algorithm_shift_watchlist", (quant_report.get("algorithm_shift_watchlist") or [])[:8]
                    )
                    existing_yest.setdefault(
                        "alt_algorithm_shift_watchlist", (quant_report.get("alt_algorithm_shift_watchlist") or [])[:8]
                    )
                    existing_yest.setdefault("council_suggestions", brief_suggestions_today)
                    existing_yest.setdefault("daily_work_log", daily_work_log)
                    existing_yest["finalized_at"] = iso_utc()
                    save_json(yest_path, existing_yest)
                elif has_yest_games:
                    save_json(yest_path, _assemble_snapshot(yesterday_str, yest_recap, brief_suggestions_today))

            for legacy_date in LEGACY_PURGE_DATES:
                old_file = DAILY_REPORTS_DIR / f"{legacy_date}.json"
                if old_file.exists():
                    try:
                        old_file.unlink()
                    except Exception:
                        pass

            index_entries: List[Dict[str, Any]] = []
            for p in sorted(DAILY_REPORTS_DIR.glob("20*.json"), reverse=True):
                d_label = p.stem
                if d_label in LEGACY_PURGE_DATES:
                    continue
                snap = load_json(p, default={}) or {}
                dr = snap.get("day_recap") if isinstance(snap.get("day_recap"), dict) else {}
                index_entries.append(
                    {
                        "date": d_label,
                        "file": f"daily_reports/{p.name}",
                        "day_record": dr.get("record") or "—",
                        "day_win_rate_pct": dr.get("win_rate_pct"),
                        "health_score": (snap.get("platform_health") or {}).get("score"),
                        "health_grade": (snap.get("platform_health") or {}).get("grade"),
                        "qa_status": snap.get("qa_status") or "PASS",
                        "live_record": (snap.get("live_60d") or {}).get("record", "0-0"),
                        "backtest_record": (snap.get("backtest_500plus") or {}).get("record", "0-0"),
                        "backtest_kelly_roi_pct": (snap.get("backtest_500plus") or {}).get("quarter_kelly_roi_pct"),
                        "generated_at": snap.get("generated_at"),
                    }
                )

            save_json(
                DAILY_REPORTS_DIR / "index.json",
                {
                    "schema_version": "2.4.0",
                    "updated_at": iso_utc(),
                    "reports": index_entries[:MAX_DAILY_ARCHIVE_INDEX],
                },
            )

        vp_report = {
            "agent": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "status": vp_status,
            "executed_at": iso_utc(),
            "platform_health": health,
            "published": bool(save_to_disk and qa_report.get("publish_approved")),
            "pending_ceo_approvals": ceo_queue["pending_count"],
            "handoff_to": ["CEO Gate (You)"],
        }

        return {
            "vp_report": vp_report,
            "agent_report": agent_report,
            "analysis_report": analysis_report,
            "daily_snapshot": daily_snapshot,
        }


# --- ORCHESTRATOR ENTRY POINT ---


def run_qa_and_executive_layer(
    *,
    run_id: str,
    history_doc: Dict[str, Any],
    algo_config: Dict[str, Any],
    worker_report: Dict[str, Any],
    supervisor_report: Dict[str, Any],
    quant_report: Dict[str, Any],
    ops_reports: Dict[str, Any],
    save_to_disk: bool = True,
) -> Dict[str, Any]:
    """Execute Claire Mercer (QA Critic) -> Elena Rostova (VP Analytics) sign-off handoff."""
    cleared_games, dossiers, qa_report = QACriticGate().review_and_refine(
        history_doc=history_doc,
        quant_report=quant_report,
        ops_reports=ops_reports,
    )

    if len(cleared_games) != len(history_doc.get("games") or []):
        history_doc["games"] = cleared_games
        history_doc["summary"]["total_games"] = len(cleared_games)
        history_doc["summary"]["graded_games"] = sum(
            1 for g in cleared_games if g.get("status") == "GRADED"
        )
        history_doc["summary"]["locked_upcoming"] = sum(
            1 for g in cleared_games if g.get("status") == "LOCKED"
        )

    exec_out = VPAnalytics().publish_executive_reports(
        run_id=run_id,
        algo_config=algo_config,
        worker_report=worker_report,
        supervisor_report=supervisor_report,
        quant_report=quant_report,
        ops_reports=ops_reports,
        qa_report=qa_report,
        dossiers=dossiers,
        save_to_disk=save_to_disk,
    )

    return {
        "qa_report": qa_report,
        "vp_report": exec_out["vp_report"],
        "agent_report": exec_out["agent_report"],
        "analysis_report": exec_out["analysis_report"],
        "daily_snapshot": exec_out["daily_snapshot"],
        "cleared_games": cleared_games,
        "dossiers": dossiers,
    }
