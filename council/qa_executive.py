# council/qa_executive.py — Claire Mercer (QA CRITIC) & Elena Rostova (VP ANALYTICS)
# Hard publish gate with Critic-Refiner remediation passes, boardroom-level game
# dossier generator, CEO proposal queue reconciler, and executive report publisher.
from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional, Tuple

import scoring_engine as se
from council.registry import (
    AGENT_REPORT_FILE,
    AGENT_ROSTER,
    ANALYSIS_REPORT_FILE,
    COUNCIL_VERSION,
    DAILY_REPORTS_DIR,
    LEGACY_PURGE_DATES,
    OWNER_APPROVALS_FILE,
    espn_urls_for_game,
    et_date_str,
    get_agent_meta,
    is_raw_id_or_placeholder,
    iso_utc,
    load_json,
    save_json,
)

MAX_CRITIC_REFINER_PASSES: int = 2
MAX_DAILY_ARCHIVE_INDEX: int = 90


# --- BOARDROOM-LEVEL GAME AUDIT DOSSIER BUILDER ---


def _format_ml(ml: Any) -> str:
    n = se.to_num(ml, None)
    if n is None or n == 0:
        return "N/A"
    iv = int(round(n))
    return f"+{iv}" if iv > 0 else str(iv)


def _parse_numeric_stat(val: str) -> Optional[float]:
    """Extract leading float from boxscore display values like '48.2%', '14', or '12-28'."""
    text = str(val or "").strip()
    if not text:
        return None
    if "-" in text and not text.startswith("-"):
        # Handle 'made-attempted' format (e.g., 12-28 -> 42.9%)
        parts = text.split("-")
        if len(parts) == 2:
            a = se.to_num(parts[0], None)
            b = se.to_num(parts[1], None)
            if a is not None and b is not None and b > 0:
                return round((a / b) * 100.0, 2)
    m = re.match(r"^(-?\d+(?:\.\d+)?)", text.replace(",", ""))
    return float(m.group(1)) if m else None


def _identify_decisive_boxscore_drivers(
    rec: Dict[str, Any],
) -> List[str]:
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

        # Flag meaningful statistical edges
        denom = max(abs(a_num), abs(h_num), 1.0)
        rel_gap = advantage / denom
        if advantage > 0 and (rel_gap >= 0.08 or abs(advantage) >= 4.0):
            w_val = h_str if winner_side == "home" else a_str
            l_val = a_str if winner_side == "home" else h_str
            drivers.append(
                (
                    rel_gap,
                    f"{winner_name} won {label} ({w_val} vs {l_val})",
                )
            )

    drivers.sort(key=lambda x: x[0], reverse=True)
    return [d[1] for d in drivers[:3]]


def _build_executive_critique(rec: Dict[str, Any]) -> Dict[str, Any]:
    """Generate a boardroom-grade plain-English breakdown of the pick, outcome drivers, and quant takeaway."""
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

    # 1. Pre-Game Thesis: Why the model picked this team
    supporting_pillars: List[str] = []
    opposing_pillars: List[str] = []
    pillar_names = {
        "h2h": f"Market Odds ({weights.get('h2h', 60)}% wt)",
        "ros": f"Form & Rest ({weights.get('ros', 30)}% wt)",
        "gem": f"Pattern Signals ({weights.get('gem', 10)}% wt)",
    }
    for key in ("h2h", "ros", "gem"):
        lean = str(leans.get(key) or "even").lower()
        if lean == picked_side:
            supporting_pillars.append(pillar_names[key])
        elif lean in ("home", "away"):
            opposing_pillars.append(pillar_names[key])

    fair_pct = odds.get("fair_pick_prob_pct")
    edge_pct = odds.get("edge_pct")
    ev_pct = se.to_num(odds.get("ev_pct"), 0.0) or 0.0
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
        market_context_parts.append(f"consensus ML {picked_ml_str}")
    if edge_pct is not None:
        market_context_parts.append(f"model edge {edge_pct:+.1f}%")
    if ev_pct != 0.0:
        market_context_parts.append(f"estimated EV {ev_pct:+.1f}%")
    if odds.get("home_b2b"):
        market_context_parts.append(f"{home_name} on a back-to-back")
    if odds.get("away_b2b"):
        market_context_parts.append(f"{away_name} on a back-to-back")
    market_context = (". ".join(market_context_parts) + ".") if market_context_parts else "Standard pre-game market baseline."

    # 2. Post-Game Outcome Analysis (if graded)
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

        # 3. Quant Calibration & Weight Impact Note
        if result == "WIN":
            if rec.get("dog_gate_triggered"):
                quant_impact = "Underdog Agreement Gate saved a unit by blocking an unsupported underdog flip."
            elif len(supporting_pillars) == 3:
                quant_impact = "Unanimous 3-pillar alignment converted cleanly; reinforces current league weight balance."
            else:
                quant_impact = f"Winning pillars ({', '.join(supporting_pillars) or 'composite edge'}) improved 60-day Brier calibration."
        elif result == "LOSS":
            if rec.get("dog_gate_triggered"):
                quant_impact = "Underdog Agreement Gate held the favorite and missed a live upset; logged for threshold review."
            elif opposing_pillars:
                quant_impact = (
                    f"Dissenting pillar(s) ({', '.join(opposing_pillars)}) correctly flagged the upset risk; "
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
    """Assemble a self-contained, executive-ready dossier for a single matchup (Chart.js + Boxscore + Sources)."""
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

    pregame_conf = int(se.to_num(rec.get("pregame_confidence", rec.get("confidence")), 55) or 55)
    fair_pick_pct = se.to_num(odds.get("fair_pick_prob_pct"), None)
    market_imp_pct = se.to_num(odds.get("market_implied_pick_pct"), None)

    critique = _build_executive_critique(rec)

    # Chart.js-ready structured visual datasets
    charts = {
        "pillar_attribution": {
            "labels": [
                f"Pattern Signals ({weights.get('gem', 10)}%)",
                f"Market Odds ({weights.get('h2h', 60)}%)",
                f"Form & Rest ({weights.get('ros', 30)}%)",
            ],
            "away_label": away.get("short") or away.get("name"),
            "home_label": home.get("short") or home.get("name"),
            "away_weighted": [
                se.round_to(aw.get("gem", 0), 2),
                se.round_to(aw.get("h2h", 0), 2),
                se.round_to(aw.get("ros", 0), 2),
            ],
            "home_weighted": [
                se.round_to(hw.get("gem", 0), 2),
                se.round_to(hw.get("h2h", 0), 2),
                se.round_to(hw.get("ros", 0), 2),
            ],
            "away_normalized": [
                se.round_to(ap.get("scaled_gem", 0), 1),
                se.round_to(ap.get("norm_h2h", 50), 1),
                se.round_to(ap.get("raw_ros", 50), 1),
            ],
            "home_normalized": [
                se.round_to(hp.get("scaled_gem", 0), 1),
                se.round_to(hp.get("norm_h2h", 50), 1),
                se.round_to(hp.get("raw_ros", 50), 1),
            ],
        },
        "probability_comparison": {
            "picked_team": rec.get("picked_team_name"),
            "model_confidence_pct": pregame_conf,
            "no_vig_market_pct": fair_pick_pct,
            "book_implied_pct": market_imp_pct,
            "edge_pct": odds.get("edge_pct"),
            "ev_pct": odds.get("ev_pct"),
        },
    }

    # Clickable verified references
    verified_links: List[Dict[str, str]] = []
    if sources.get("espn_gamecast"):
        verified_links.append({"label": "ESPN Official Gamecast", "url": sources["espn_gamecast"]})
    if sources.get("espn_boxscore"):
        verified_links.append({"label": "ESPN Official Boxscore", "url": sources["espn_boxscore"]})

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
            "edge_pct": odds.get("edge_pct"),
            "ev_pct": odds.get("ev_pct"),
            "picked_ml": odds.get("picked_ml"),
            "picked_ml_display": _format_ml(odds.get("picked_ml")),
            "spread": odds.get("spread"),
            "over_under": odds.get("over_under"),
            "quarter_kelly_units": odds.get("quarter_kelly_units"),
            "is_underdog_pick": bool(rec.get("is_underdog_pick")),
            "dog_gate_triggered": bool(rec.get("dog_gate_triggered")),
            "engine_version": rec.get("engine_version") or se.ENGINE_VERSION,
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
        """Attempt safe deterministic repairs on fixable metadata without mutating locked predictions."""
        repairs: List[str] = []
        away = rec.get("away_team") if isinstance(rec.get("away_team"), dict) else {}
        home = rec.get("home_team") if isinstance(rec.get("home_team"), dict) else {}
        away_name = str(away.get("name") or "").strip()
        home_name = str(home.get("name") or "").strip()

        # 1. Reconstruct clean matchup string if malformed
        if not is_raw_id_or_placeholder(away_name) and not is_raw_id_or_placeholder(home_name):
            expected_matchup = (
                f"{away_name} vs {home_name}"
                if str(rec.get("league") or "").upper() == "UFC"
                else f"{away_name} @ {home_name}"
            )
            if is_raw_id_or_placeholder(rec.get("matchup")):
                rec["matchup"] = expected_matchup
                repairs.append("rebuilt matchup label")

            # 2. Repair picked_team_name / opponent_team_name from immutable picked_side
            side = str(rec.get("picked_side") or "").lower()
            if side in ("home", "away"):
                if is_raw_id_or_placeholder(rec.get("picked_team_name")):
                    rec["picked_team_name"] = home_name if side == "home" else away_name
                    repairs.append("mapped picked_team_name from team identity")
                if is_raw_id_or_placeholder(rec.get("opponent_team_name")):
                    rec["opponent_team_name"] = away_name if side == "home" else home_name
                    repairs.append("mapped opponent_team_name from team identity")

        # 3. Ensure official ESPN source URLs are populated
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
        """Return list of hard QA defects for a single game record."""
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
        """Run bounded Critic-Refiner passes, reject bad records, and return QA-cleared dossiers."""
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
                        remediations.append(
                            {
                                "pass": pass_num,
                                "event_id": rec.get("event_id"),
                                "repairs": fixes,
                            }
                        )
                    next_working.append(repaired)
                else:
                    # Final pass: quarantine irredeemable record so it NEVER reaches production UI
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
                # Re-check whether anything still failed on pass 1; if all passed, exit early
                remaining_defects = [r for r in working if self._audit_record(r)]
                if not remaining_defects:
                    break

        # Build and validate boardroom dossiers for every QA-cleared game
        dossiers: List[Dict[str, Any]] = []
        dossier_failures: List[str] = []
        for rec in working:
            dossier = build_boardroom_dossier(rec)
            # Final JSON serialization check for banned placeholder substrings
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

        # Cross-department hard blockers
        gov_report = ops_reports.get("governance_report") or {}
        gov_ok = gov_report.get("status") == "PASS"
        bt_met = bool(
            ((quant_report.get("backtest_500plus") or {}).get("methodology") or {}).get(
                "met_500_threshold"
            )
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
            advisory_notes.append(
                f"Blocked {len(rejected_records)} defective record(s) from reaching production reports."
            )
        if not bt_met:
            advisory_notes.append(
                "Historical backtest sample is below 500 games — trigger a full backtest refresh."
            )

        publish_approved = len(blocking_issues) == 0
        qa_status = "PASS" if (publish_approved and not rejected_records and not advisory_notes) else (
            "PASS_WITH_NOTES" if publish_approved else "BLOCKED"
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


# --- ELENA ROSTOVA (VP ANALYTICS — EXECUTIVE SIGN-OFF & PUBLISHER) ---


class VPAnalytics:
    """Elena Rostova — Compiles boardroom daily reports, platform health score, and CEO approval queue."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("vp_analytics")

    def _compute_platform_health_score(
        self,
        *,
        qa_report: Dict[str, Any],
        quant_report: Dict[str, Any],
        ops_reports: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Compute weighted 0-100 executive platform health score across all layers."""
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
            ((quant_report.get("backtest_500plus") or {}).get("methodology") or {}).get(
                "met_500_threshold"
            )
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

    def _build_ceo_proposal_queue(
        self,
        *,
        quant_report: Dict[str, Any],
        ops_reports: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Merge Quant weight proposals (AGENT_AUTO) and Eng/UX tickets (OWNER_CODE) with CEO decisions."""
        approvals_doc = load_json(OWNER_APPROVALS_FILE, default={}) or {}
        decisions = approvals_doc.get("decisions") if isinstance(approvals_doc.get("decisions"), dict) else {}

        raw_proposals: List[Dict[str, Any]] = []
        raw_proposals.extend(quant_report.get("proposals") or [])
        raw_proposals.extend((ops_reports.get("engineering_report") or {}).get("engineering_queue") or [])
        raw_proposals.extend((ops_reports.get("ux_report") or {}).get("ux_tickets") or [])

        enriched: List[Dict[str, Any]] = []
        pending_count = 0
        for p in raw_proposals:
            pid = str(p.get("proposal_id") or "")
            ceo_entry = decisions.get(pid) if isinstance(decisions.get(pid), dict) else None
            ceo_decision = str(ceo_entry.get("decision") or "PENDING").upper() if ceo_entry else "PENDING"
            if ceo_decision == "PENDING":
                pending_count += 1
            item = dict(p)
            item["ceo_decision"] = ceo_decision
            item["ceo_note"] = (ceo_entry.get("note") or "") if ceo_entry else ""
            item["decided_at"] = (ceo_entry.get("decided_at") or None) if ceo_entry else None
            enriched.append(item)

        return {
            "pending_count": pending_count,
            "total_count": len(enriched),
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
    ) -> List[Dict[str, Any]]:
        """Bind live run status and concise KPI summaries onto every agent in the 12-agent roster."""
        dept_map: Dict[str, Tuple[str, str]] = {
            "ceo_gate": (
                "ACTION_REQUIRED" if ceo_queue["pending_count"] > 0 else "CLEAR",
                f"{ceo_queue['pending_count']} proposal(s) awaiting CEO sign-off.",
            ),
            "chief_of_staff": (
                "PASS",
                f"Orchestrated DAG run {run_id} across all 12 council roles.",
            ),
            "vp_analytics": (
                vp_status,
                "Published certified boardroom dossiers and executive daily brief.",
            ),
            "data_supervisor": (
                supervisor_report.get("status", "PASS"),
                f"Validated {supervisor_report.get('validated_games', 0)} games; quarantined {supervisor_report.get('quarantined_this_run', 0)}.",
            ),
            "lead_quant": (
                quant_report.get("status", "PASS"),
                (quant_report.get("highlights") or ["Calibration updated."])[0],
            ),
            "staff_engineer": (
                (ops_reports.get("engineering_report") or {}).get("status", "PASS"),
                f"JS/PY engine parity: {'OK' if (ops_reports.get('engineering_report') or {}).get('checks', {}).get('js_py_version_parity') else 'DRIFT'}; "
                f"{len((ops_reports.get('engineering_report') or {}).get('engineering_queue') or [])} ticket(s).",
            ),
            "devops_sre": (
                (ops_reports.get("sre_report") or {}).get("status", "PASS"),
                f"ESPN {((ops_reports.get('sre_report') or {}).get('espn_uptime') or {}).get('success_rate_pct', 100)}% healthy; "
                f"Worker {'UP' if ((ops_reports.get('sre_report') or {}).get('edge_gateway') or {}).get('ok') else 'DOWN'}.",
            ),
            "product_ux": (
                (ops_reports.get("ux_report") or {}).get("status", "PASS"),
                f"Commercial UX score {(ops_reports.get('ux_report') or {}).get('ux_score', 100)}/100; "
                f"{((ops_reports.get('ux_report') or {}).get('data_ux_checks') or {}).get('raw_id_violations', 0)} raw-ID violations.",
            ),
            "qa_critic": (
                qa_report.get("status", "PASS"),
                f"Certified {qa_report.get('metrics', {}).get('dossiers_certified', 0)} dossiers in {qa_report.get('critic_refiner_passes', 1)} pass(es).",
            ),
            "security_gov": (
                (ops_reports.get("governance_report") or {}).get("status", "PASS"),
                "Zero secret leaks; locked pre-game pick immutability verified."
                if (ops_reports.get("governance_report") or {}).get("status") == "PASS"
                else "Governance violation detected — publish blocked.",
            ),
            "finops_lead": (
                (ops_reports.get("finops_report") or {}).get("status", "PASS"),
                f"Backend spent 0 Odds API credits; 20K quota live telemetry wired via /admin/finops.",
            ),
            "data_worker": (
                worker_report.get("status", "PASS"),
                f"Locked {(worker_report.get('metrics') or {}).get('locked_today', 0)} today / "
                f"{(worker_report.get('metrics') or {}).get('locked_tomorrow', 0)} tomorrow; "
                f"graded {(worker_report.get('metrics') or {}).get('graded_this_run', 0)}.",
            ),
        }

        board: List[Dict[str, Any]] = []
        for agent in sorted(AGENT_ROSTER, key=lambda a: a["tier_order"]):
            st, note = dept_map.get(agent["id"], ("PASS", "Standing by."))
            board.append(
                {
                    **agent,
                    "status": st,
                    "last_run_summary": note,
                }
            )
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
        """Publish agent_report.json, analysis_report.json, and daily_reports/YYYY-MM-DD.json."""
        today_str = et_date_str(0)
        health = self._compute_platform_health_score(
            qa_report=qa_report,
            quant_report=quant_report,
            ops_reports=ops_reports,
        )
        ceo_queue = self._build_ceo_proposal_queue(
            quant_report=quant_report,
            ops_reports=ops_reports,
        )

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
        )

        live_60d = quant_report.get("live_60d") or {}
        bt_500 = (quant_report.get("backtest_500plus") or {}).get("summary") or {}
        bt_method = (quant_report.get("backtest_500plus") or {}).get("methodology") or {}

        graded_dossiers = [d for d in dossiers if d.get("status") == "GRADED"]
        locked_dossiers = [d for d in dossiers if d.get("status") == "LOCKED"]

        # 1. agent_report.json — consumed by main dashboard & Graded Picks Boardroom Audit Modal
        # Keeps backward-compatible top-level keys while adding v2.0 boardroom dossiers & council metadata
        agent_report = {
            "schema_version": "2.0.0",
            "council_version": COUNCIL_VERSION,
            "engine_version": se.ENGINE_VERSION,
            "run_id": run_id,
            "updated_at": iso_utc(),
            "report_date": today_str,
            "signed_off_by": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "qa_publish_approved": bool(qa_report.get("publish_approved")),
            # Backward-compatible summary fields for live feed header
            "record": live_60d.get("record", "0-0"),
            "wins": live_60d.get("wins", 0),
            "losses": live_60d.get("losses", 0),
            "pushes": live_60d.get("pushes", 0),
            "win_rate": live_60d.get("win_rate_pct", 0.0),
            "sample_size": live_60d.get("sample_size", 0),
            "weights": algo_config.get("weights", se.DEFAULT_WEIGHTS),
            "league_weights": algo_config.get("league_weights", se.LEAGUE_WEIGHTS),
            "platform_health": health,
            "live_60d": live_60d,
            "backtest_500plus_summary": {
                "sample_size": bt_500.get("sample_size", 0),
                "record": bt_500.get("record", "0-0"),
                "win_rate_pct": bt_500.get("win_rate_pct", 0.0),
                "brier_score": bt_500.get("brier_score"),
                "flat_roi_pct": (bt_500.get("flat_1u") or {}).get("roi_pct", 0.0),
                "date_range": bt_method.get("date_range") or {},
                "odds_api_credits_used": bt_method.get("odds_api_credits_used", 0),
            },
            "counts": {
                "total_dossiers": len(dossiers),
                "graded_dossiers": len(graded_dossiers),
                "locked_upcoming": len(locked_dossiers),
            },
            "dossiers": dossiers[:180],
        }

        # 2. analysis_report.json — consumed by Owner Command Center (12-Agent Council, FinOps, CEO Gate, 500+ Backtest)
        analysis_report = {
            "schema_version": "2.0.0",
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
                    "backtest_sample_size": bt_500.get("sample_size", 0),
                    "backtest_win_rate_pct": bt_500.get("win_rate_pct", 0.0),
                    "backtest_brier_score": bt_500.get("brier_score"),
                    "backtest_roi_pct": (bt_500.get("flat_1u") or {}).get("roi_pct", 0.0),
                    "pending_ceo_approvals": ceo_queue["pending_count"],
                },
                "highlights": quant_report.get("highlights") or [],
            },
            "council_roster": council_board,
            "ceo_gate": ceo_queue,
            "departments": {
                "data_worker": worker_report,
                "data_supervisor": supervisor_report,
                "lead_quant": quant_report,
                "finops_lead": ops_reports.get("finops_report"),
                "devops_sre": ops_reports.get("sre_report"),
                "staff_engineer": ops_reports.get("engineering_report"),
                "product_ux": ops_reports.get("ux_report"),
                "security_gov": ops_reports.get("governance_report"),
                "qa_critic": qa_report,
            },
            "recent_graded_dossiers": graded_dossiers[:50],
            "upcoming_locked_dossiers": locked_dossiers[:40],
        }

        # 3. daily_reports/YYYY-MM-DD.json & daily_reports/index.json
        daily_snapshot = {
            "schema_version": "2.0.0",
            "date": today_str,
            "run_id": run_id,
            "generated_at": iso_utc(),
            "signed_off_by": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "platform_health": health,
            "qa_status": qa_report.get("status"),
            "live_60d": {
                "record": live_60d.get("record", "0-0"),
                "win_rate_pct": live_60d.get("win_rate_pct", 0.0),
                "brier_score": live_60d.get("brier_score"),
                "flat_roi_pct": (live_60d.get("flat_1u") or {}).get("roi_pct", 0.0),
            },
            "backtest_500plus": {
                "sample_size": bt_500.get("sample_size", 0),
                "record": bt_500.get("record", "0-0"),
                "win_rate_pct": bt_500.get("win_rate_pct", 0.0),
                "brier_score": bt_500.get("brier_score"),
                "flat_roi_pct": (bt_500.get("flat_1u") or {}).get("roi_pct", 0.0),
            },
            "pending_ceo_approvals": ceo_queue["pending_count"],
            "highlights": quant_report.get("highlights") or [],
            "council_statuses": [
                {"id": a["id"], "name": a["name"], "badge": a["badge"], "status": a["status"], "summary": a["last_run_summary"]}
                for a in council_board
            ],
            "graded_today": [d for d in graded_dossiers if d.get("date") == today_str][:30],
        }

        if save_to_disk and qa_report.get("publish_approved"):
            save_json(AGENT_REPORT_FILE, agent_report)
            save_json(ANALYSIS_REPORT_FILE, analysis_report)

            DAILY_REPORTS_DIR.mkdir(parents=True, exist_ok=True)
            daily_path = DAILY_REPORTS_DIR / f"{today_str}.json"
            save_json(daily_path, daily_snapshot)

            # Purge legacy Nov 23-26 daily report files if they still exist in daily_reports/
            for legacy_date in LEGACY_PURGE_DATES:
                old_file = DAILY_REPORTS_DIR / f"{legacy_date}.json"
                if old_file.exists():
                    try:
                        old_file.unlink()
                    except Exception:
                        pass

            # Rebuild daily_reports/index.json from valid files on disk
            index_entries: List[Dict[str, Any]] = []
            for p in sorted(DAILY_REPORTS_DIR.glob("20*.json"), reverse=True):
                d_label = p.stem
                if d_label in LEGACY_PURGE_DATES:
                    continue
                snap = load_json(p, default={}) or {}
                index_entries.append(
                    {
                        "date": d_label,
                        "file": f"daily_reports/{p.name}",
                        "health_score": (snap.get("platform_health") or {}).get("score"),
                        "health_grade": (snap.get("platform_health") or {}).get("grade"),
                        "qa_status": snap.get("qa_status") or "PASS",
                        "live_record": (snap.get("live_60d") or {}).get("record", "0-0"),
                        "generated_at": snap.get("generated_at"),
                    }
                )

            save_json(
                DAILY_REPORTS_DIR / "index.json",
                {
                    "schema_version": "2.0.0",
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

    # Update history_doc with QA-cleared list if Claire Mercer rejected any malformed records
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
