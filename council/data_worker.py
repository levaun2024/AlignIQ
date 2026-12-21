# council/data_worker.py — Sam Reyes (DATA WORKER) & Derrick Cole (DATA SUPERVISOR)
# Handles legacy Nov 23-26 purge, pre-game slate locking (including PFL, 3-way soccer draws & non-D1 priors),
# L5 form & injury hydration, Closing Line Value (CLV%) capture, ESPN boxscore grading, and typed handoffs.
from __future__ import annotations

import re
from datetime import timedelta
from typing import Any, Dict, List, Optional, Set, Tuple

import scoring_engine as se
from council.registry import (
    ALGO_CONFIG_FILE,
    COLLEGE_LEAGUES,
    COMBAT_LEAGUES,
    HISTORY_FILE,
    LEAGUE_CONFIG,
    LEGACY_PURGE_DATES,
    ROLLING_ARCHIVE_DAYS,
    THREE_WAY_LEAGUES,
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
    score_team_gematria,
)

# Priority order for daily automated ingestion
DEFAULT_ACTIVE_LEAGUES: Tuple[str, ...] = (
    "NBA",
    "NFL",
    "NHL",
    "NCAAF",
    "NCAAB",
    "NCAAW",
    "MLB",
    "WNBA",
    "EPL",
    "MLS",
    "UFC",
    "PFL",
)

# Cap ESPN summary calls per workflow run to keep GitHub Actions fast & polite
MAX_SUMMARY_FETCHES_PER_RUN: int = 65
MAX_PREGAME_SUMMARY_FETCHES: int = 28

# Preferred stat keys/labels to surface cleanly in Boardroom Boxscore comparison tables
PRIORITY_STAT_LABELS: Tuple[str, ...] = (
    "field goal %",
    "fieldgoalpct",
    "three point %",
    "threepointfieldgoalpct",
    "free throw %",
    "freethrowpct",
    "rebounds",
    "totalrebounds",
    "assists",
    "turnovers",
    "steals",
    "blocks",
    "points in paint",
    "total yards",
    "totalyards",
    "passing yards",
    "rushing yards",
    "first downs",
    "3rd down efficiency",
    "shots",
    "shots on goal",
    "shotsontarget",
    "possession",
    "possessionpct",
    "power play",
    "hits",
    "faceoffs won",
    "saves",
    "errors",
)


# --- RECORD, NON-D1 PRIOR, L5 FORM, INJURY & ODDS PARSING HELPERS ---


def _parse_record_win_pct(record_str: str) -> Optional[float]:
    """Parse 'W-L' or 'W-L-T' record string into win percentage (0.0-1.0)."""
    m = re.match(r"^\s*(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?", str(record_str or ""))
    if not m:
        return None
    w = int(m.group(1))
    l = int(m.group(2))
    t = int(m.group(3) or 0)
    total = w + l + t
    if total <= 0:
        return None
    return (w + 0.5 * t) / total


def _parse_form_string(form_str: str) -> Optional[float]:
    """Parse ESPN competitor 'form' string (e.g. 'WWLWL' or 'W-D-L-W-W') into win percentage (0.0-1.0)."""
    tokens = [ch for ch in str(form_str or "").upper() if ch in ("W", "L", "T", "D")]
    if not tokens:
        return None
    recent = tokens[-5:]
    pts = sum(1.0 if ch == "W" else (0.5 if ch in ("T", "D") else 0.0) for ch in recent)
    return round(pts / len(recent), 4)


def _detect_non_d1_flags(
    league: str,
    home: Dict[str, Any],
    away: Dict[str, Any],
) -> Tuple[bool, bool]:
    """
    Detect non-D1 exhibition opponents on college slates (0-0 record + missing split/logo
    playing against an established D1 opponent with a real season record).
    """
    if str(league or "").upper() not in COLLEGE_LEAGUES:
        return False, False

    h_ov = home.get("_overall_pct")
    a_ov = away.get("_overall_pct")

    def _looks_non_d1(team: Dict[str, Any], team_ov: Optional[float], opp_ov: Optional[float]) -> bool:
        if team_ov is not None or opp_ov is None:
            return False
        no_split = not str(team.get("home_away_split") or "").strip()
        no_logo = not str(team.get("logo") or "").strip()
        return no_split or no_logo

    return _looks_non_d1(home, h_ov, a_ov), _looks_non_d1(away, a_ov, h_ov)


def _extract_team_records(comp_team: Dict[str, Any]) -> Tuple[str, str, Optional[float], Optional[float], Optional[float]]:
    """Return (overall_str, split_str, overall_pct, split_pct, l5_pct) from an ESPN competitor object."""
    records = comp_team.get("records") or []
    home_away = str(comp_team.get("homeAway") or "").lower()
    overall_str = ""
    split_str = ""
    l5_pct = _parse_form_string(str(comp_team.get("form") or ""))

    for rec in records:
        if not isinstance(rec, dict):
            continue
        r_type = str(rec.get("type") or rec.get("name") or "").lower().replace("_", "").replace("-", "")
        summary = str(rec.get("summary") or "").strip()
        if not summary:
            continue
        if r_type in ("total", "overall", "ytd") and not overall_str:
            overall_str = summary
        elif home_away == "home" and r_type == "home" and not split_str:
            split_str = f"Home {summary}"
        elif home_away == "away" and r_type in ("road", "away") and not split_str:
            split_str = f"Away {summary}"
        elif r_type in ("last5", "l5", "last10", "l10") and l5_pct is None:
            l5_pct = _parse_record_win_pct(summary)

    if overall_str == "" and records and isinstance(records[0], dict):
        overall_str = str(records[0].get("summary") or "").strip()

    overall_pct = _parse_record_win_pct(overall_str)
    split_raw = re.sub(r"^(Home|Away)\s+", "", split_str)
    split_pct = _parse_record_win_pct(split_raw) if split_raw else None
    return overall_str or "0-0", split_str, overall_pct, split_pct, l5_pct


def _extract_team_identity(comp_team: Dict[str, Any], is_mma: bool = False) -> Dict[str, Any]:
    """Extract strict, human-readable team or fighter identity (zero raw IDs)."""
    if is_mma:
        athlete = comp_team.get("athlete") or {}
        name = str(athlete.get("fullName") or athlete.get("displayName") or "").strip()
        short = str(athlete.get("shortName") or name).strip()
        tid = str(athlete.get("id") or comp_team.get("id") or "").strip()
        flag = (athlete.get("flag") or {}).get("href") or ""
        headshot = (athlete.get("headshot") or {}).get("href") or ""
        overall, split_str, overall_pct, split_pct, l5_pct = _extract_team_records(comp_team)
        abbr = "".join(w[0] for w in name.split()[:3]).upper() if name else ""
        return {
            "id": tid,
            "name": name,
            "short": short,
            "abbr": abbr,
            "logo": headshot or flag,
            "record": overall,
            "home_away_split": split_str,
            "_overall_pct": overall_pct,
            "_split_pct": split_pct,
            "_l5_pct": l5_pct,
        }

    team = comp_team.get("team") or {}
    tid = str(team.get("id") or comp_team.get("id") or "").strip()
    name = str(team.get("displayName") or team.get("name") or "").strip()
    short = str(team.get("shortDisplayName") or team.get("name") or name).strip()
    abbr = str(team.get("abbreviation") or "").strip().upper()
    logo = str(team.get("logo") or "").strip()
    if not logo:
        logos = team.get("logos") or []
        if logos and isinstance(logos[0], dict):
            logo = str(logos[0].get("href") or "").strip()

    overall, split_str, overall_pct, split_pct, l5_pct = _extract_team_records(comp_team)
    return {
        "id": tid,
        "name": name,
        "short": short,
        "abbr": abbr,
        "logo": logo,
        "record": overall,
        "home_away_split": split_str,
        "_overall_pct": overall_pct,
        "_split_pct": split_pct,
        "_l5_pct": l5_pct,
    }


def _strip_internal_team_fields(team: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in team.items() if not k.startswith("_")}


def _extract_pregame_summary_context(
    summary: Dict[str, Any],
    home_id: Dict[str, Any],
    away_id: Dict[str, Any],
) -> Dict[str, Any]:
    """Extract L5 game-result win % and active OUT/Doubtful injury counts from ESPN summary JSON."""
    l5_by_side: Dict[str, Optional[float]] = {"home": None, "away": None}
    inj_by_side: Dict[str, Dict[str, int]] = {
        "home": {"out": 0, "doubtful": 0},
        "away": {"out": 0, "doubtful": 0},
    }

    h_tid = str(home_id.get("id") or "")
    a_tid = str(away_id.get("id") or "")
    h_abbr = str(home_id.get("abbr") or "").upper()
    a_abbr = str(away_id.get("abbr") or "").upper()

    def _match_side(t_obj: Dict[str, Any]) -> Optional[str]:
        tid = str(t_obj.get("id") or "")
        tabbr = str(t_obj.get("abbreviation") or "").upper()
        if (h_tid and tid == h_tid) or (h_abbr and tabbr == h_abbr):
            return "home"
        if (a_tid and tid == a_tid) or (a_abbr and tabbr == a_abbr):
            return "away"
        return None

    for blk in summary.get("lastFiveGames") or []:
        if not isinstance(blk, dict):
            continue
        side = _match_side(blk.get("team") or {})
        if not side:
            continue
        events = (blk.get("events") or [])[:5]
        decided = 0
        pts = 0.0
        for ev in events:
            if not isinstance(ev, dict):
                continue
            res = str(ev.get("gameResult") or "").strip().upper()
            if res == "W":
                pts += 1.0
                decided += 1
            elif res == "L":
                decided += 1
            elif res in ("T", "D"):
                pts += 0.5
                decided += 1
        if decided > 0:
            l5_by_side[side] = round(pts / decided, 4)

    for grp in summary.get("injuries") or []:
        if not isinstance(grp, dict):
            continue
        side = _match_side(grp.get("team") or {})
        if not side:
            continue
        for inj in grp.get("injuries") or []:
            if not isinstance(inj, dict):
                continue
            status_txt = str(inj.get("status") or (inj.get("type") or {}).get("description") or "").lower()
            if re.search(r"\b(out|ir|injured reserve|suspend|pup|nfi)\b", status_txt):
                inj_by_side[side]["out"] += 1
            elif "doubt" in status_txt:
                inj_by_side[side]["doubtful"] += 1

    return {"l5": l5_by_side, "injuries": inj_by_side}


def _extract_espn_odds(
    comp: Dict[str, Any],
    home_abbr: str,
    away_abbr: str,
    league: str = "",
) -> Dict[str, Any]:
    """Parse official ESPN consensus odds (2-way & 3-way soccer ML, spread, O/U) for 0-credit locking & CLV."""
    odds_list = comp.get("odds") or []
    chosen: Dict[str, Any] = {}
    for item in odds_list:
        if isinstance(item, dict) and (
            item.get("homeTeamOdds")
            or item.get("awayTeamOdds")
            or item.get("spread") is not None
            or item.get("details")
        ):
            chosen = item
            break

    is_three_way = str(league or "").upper() in THREE_WAY_LEAGUES
    provider = str((chosen.get("provider") or {}).get("name") or "ESPN Consensus").strip()
    details = str(chosen.get("details") or "").strip()
    over_under = se.to_num(chosen.get("overUnder"), None)
    spread_num = se.to_num(chosen.get("spread"), None)

    home_odds_obj = chosen.get("homeTeamOdds") or {}
    away_odds_obj = chosen.get("awayTeamOdds") or {}
    draw_odds_obj = chosen.get("drawOdds") or {}

    home_ml = se.to_num(home_odds_obj.get("moneyLine"), None)
    away_ml = se.to_num(away_odds_obj.get("moneyLine"), None)
    draw_ml = se.to_num(draw_odds_obj.get("moneyLine"), None)

    if home_ml is None:
        home_ml = se.to_num(((chosen.get("moneyline") or {}).get("home") or {}).get("close", {}).get("odds"), None)
    if away_ml is None:
        away_ml = se.to_num(((chosen.get("moneyline") or {}).get("away") or {}).get("close", {}).get("odds"), None)
    if draw_ml is None:
        draw_ml = se.to_num(((chosen.get("moneyline") or {}).get("draw") or {}).get("close", {}).get("odds"), None)

    home_ml_int = int(round(home_ml)) if home_ml is not None and home_ml != 0 else None
    away_ml_int = int(round(away_ml)) if away_ml is not None and away_ml != 0 else None
    draw_ml_int = int(round(draw_ml)) if draw_ml is not None and draw_ml != 0 else None

    home_open_ml = se.to_num(((chosen.get("moneyline") or {}).get("home") or {}).get("open", {}).get("odds"), None)
    away_open_ml = se.to_num(((chosen.get("moneyline") or {}).get("away") or {}).get("open", {}).get("odds"), None)
    home_line_move = 0.0
    away_line_move = 0.0
    if home_ml_int is not None and home_open_ml:
        home_line_move = se.round_to(
            (se.american_to_implied(home_ml_int) - se.american_to_implied(home_open_ml)) * 100.0,
            1,
        )
    if away_ml_int is not None and away_open_ml:
        away_line_move = se.round_to(
            (se.american_to_implied(away_ml_int) - se.american_to_implied(away_open_ml)) * 100.0,
            1,
        )

    nv = se.compute_no_vig_probabilities(
        home_ml_int,
        away_ml_int,
        draw_ml_int,
        is_three_way=is_three_way,
    )
    fair_home_prob: Optional[float] = nv["home_prob"] if nv["valid"] else None
    fair_away_prob: Optional[float] = nv["away_prob"] if nv["valid"] else None
    fair_draw_prob: float = nv["draw_prob"] if nv["valid"] else 0.0
    fair_home_two_way: Optional[float] = nv["home_two_way_prob"] if nv["valid"] else None
    vig_pct: float = nv["vig_pct"] if nv["valid"] else 0.0
    resolved_three_way = bool(nv.get("is_three_way"))

    if fair_home_prob is None and spread_num is not None:
        est_home = se.clamp(0.50 + (-spread_num * 0.028), 0.12, 0.88)
        fair_home_prob = se.round_to(est_home, 4)
        fair_away_prob = se.round_to(1.0 - est_home, 4)
        fair_home_two_way = fair_home_prob
    elif fair_home_prob is None and details and not is_three_way:
        m_sp = re.search(r"([A-Z]{2,5})\s*([+-]?\d+(?:\.\d+)?)", details.upper())
        if m_sp:
            fav_abbr = m_sp.group(1)
            pts = abs(float(m_sp.group(2)))
            delta = min(0.36, pts * 0.028)
            if fav_abbr == home_abbr:
                fair_home_prob = se.round_to(0.50 + delta, 4)
                fair_away_prob = se.round_to(0.50 - delta, 4)
                fair_home_two_way = fair_home_prob
            elif fav_abbr == away_abbr:
                fair_home_prob = se.round_to(0.50 - delta, 4)
                fair_away_prob = se.round_to(0.50 + delta, 4)
                fair_home_two_way = fair_home_prob

    return {
        "source": provider if chosen else "Form-Derived Baseline",
        "spread": details or (f"{home_abbr} {spread_num:+g}" if spread_num is not None and home_abbr else "PK"),
        "over_under": over_under,
        "home_ml": home_ml_int,
        "away_ml": away_ml_int,
        "draw_ml": draw_ml_int,
        "fair_home_prob": fair_home_prob,
        "fair_away_prob": fair_away_prob,
        "fair_draw_prob": fair_draw_prob,
        "fair_home_two_way_prob": fair_home_two_way if fair_home_two_way is not None else fair_home_prob,
        "is_three_way": resolved_three_way,
        "vig_pct": vig_pct,
        "home_line_move": home_line_move,
        "away_line_move": away_line_move,
        "has_market_odds": bool(nv["valid"] or spread_num is not None or details),
    }


def _compute_pillar_inputs(
    home: Dict[str, Any],
    away: Dict[str, Any],
    odds: Dict[str, Any],
    date_str: str,
    venue: str,
    home_b2b: bool,
    away_b2b: bool,
    *,
    league: str = "",
    is_combat: bool = False,
    runtime_tunables: Optional[Dict[str, Any]] = None,
    home_l5_pct: Optional[float] = None,
    away_l5_pct: Optional[float] = None,
    home_inj: Optional[Dict[str, int]] = None,
    away_inj: Optional[Dict[str, int]] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
    """Build normalized pre-game inputs for scoring_engine.score_matchup (1-to-1 parity with app.js)."""
    h_gem_raw = score_team_gematria(home["name"], date_str, venue)
    a_gem_raw = score_team_gematria(away["name"], date_str, venue)
    date_targets = h_gem_raw.get("date_targets") or []

    # Strip repeated date_targets inside home/away sub-objects to keep history.json compact
    h_gem_detail = {k: v for k, v in h_gem_raw.items() if k != "date_targets"}
    a_gem_detail = {k: v for k, v in a_gem_raw.items() if k != "date_targets"}

    home_non_d1, away_non_d1 = _detect_non_d1_flags(league, home, away)

    eff_home_l5 = home_l5_pct if home_l5_pct is not None else home.get("_l5_pct")
    eff_away_l5 = away_l5_pct if away_l5_pct is not None else away.get("_l5_pct")
    h_inj = home_inj or {"out": 0, "doubtful": 0}
    a_inj = away_inj or {"out": 0, "doubtful": 0}

    h_ros = se.compute_ros_score(
        {
            "overall_pct": home.get("_overall_pct"),
            "split_pct": home.get("_split_pct"),
            "l5_pct": eff_home_l5,
            "is_home": True,
            "is_combat": is_combat,
            "is_b2b": False if is_combat else home_b2b,
            "is_non_d1": home_non_d1,
            "injury_out_count": h_inj.get("out", 0),
            "injury_doubtful_count": h_inj.get("doubtful", 0),
        },
        runtime_tunables,
    )
    a_ros = se.compute_ros_score(
        {
            "overall_pct": away.get("_overall_pct"),
            "split_pct": away.get("_split_pct"),
            "l5_pct": eff_away_l5,
            "is_home": False,
            "is_combat": is_combat,
            "is_b2b": False if is_combat else away_b2b,
            "is_non_d1": away_non_d1,
            "injury_out_count": a_inj.get("out", 0),
            "injury_doubtful_count": a_inj.get("doubtful", 0),
        },
        runtime_tunables,
    )

    # For 3-way soccer, scale H2H relative strength using Draw-No-Bet 2-way fair probability
    fair_home_h2h = odds.get("fair_home_two_way_prob")
    if fair_home_h2h is None:
        fair_home_h2h = odds.get("fair_home_prob")

    if fair_home_h2h is not None:
        h_h2h = se.round_to(se.clamp(36.0 + fair_home_h2h * 32.0, 36.0, 68.0), 2)
        a_h2h = se.round_to(se.clamp(36.0 + (1.0 - fair_home_h2h) * 32.0, 36.0, 68.0), 2)
    else:
        h_ov = (
            home.get("_overall_pct")
            if home.get("_overall_pct") is not None
            else (0.18 if home_non_d1 else 0.50)
        )
        a_ov = (
            away.get("_overall_pct")
            if away.get("_overall_pct") is not None
            else (0.18 if away_non_d1 else 0.50)
        )
        home_prior = 0.0 if is_combat else 1.2
        diff = (h_ov - a_ov) * 14.0 + home_prior
        h_h2h = se.round_to(se.clamp(52.0 + diff, 38.0, 66.0), 2)
        a_h2h = se.round_to(se.clamp(52.0 - diff, 38.0, 66.0), 2)

    home_input = {
        "gem": h_gem_detail["score"],
        "h2h": h_h2h,
        "ros": h_ros,
        "line_move": odds.get("home_line_move", 0.0),
    }
    away_input = {
        "gem": a_gem_detail["score"],
        "h2h": a_h2h,
        "ros": a_ros,
        "line_move": odds.get("away_line_move", 0.0),
    }
    gem_bundle = {
        "home": h_gem_detail,
        "away": a_gem_detail,
        "date_targets": date_targets,
        "ros_context": {
            "home_l5_pct": eff_home_l5,
            "away_l5_pct": eff_away_l5,
            "home_injuries": h_inj,
            "away_injuries": a_inj,
            "home_non_d1": home_non_d1,
            "away_non_d1": away_non_d1,
        },
    }
    return home_input, away_input, gem_bundle


# --- ESPN BOXSCORE & TOP PERFORMER EXTRACTION (BOARDROOM DOSSIER PROOF) ---


def _extract_boxscore_from_summary(
    summary: Dict[str, Any],
    away_team_id: str,
    home_team_id: str,
    away_abbr: str,
    home_abbr: str,
) -> Dict[str, Any]:
    """Parse team-vs-team stat comparison and top individual performers from ESPN summary JSON."""
    box = summary.get("boxscore") or {}
    teams = box.get("teams") or []

    away_stats_map: Dict[str, Tuple[str, str]] = {}
    home_stats_map: Dict[str, Tuple[str, str]] = {}

    for t_entry in teams:
        if not isinstance(t_entry, dict):
            continue
        t_obj = t_entry.get("team") or {}
        tid = str(t_obj.get("id") or "").strip()
        tabbr = str(t_obj.get("abbreviation") or "").strip().upper()
        ha = str(t_entry.get("homeAway") or "").lower()

        is_home = ha == "home" or (home_team_id and tid == home_team_id) or (home_abbr and tabbr == home_abbr)
        is_away = ha == "away" or (away_team_id and tid == away_team_id) or (away_abbr and tabbr == away_abbr)

        target_map = home_stats_map if is_home and not is_away else (away_stats_map if is_away else None)
        if target_map is None:
            continue

        for st in t_entry.get("statistics") or []:
            if not isinstance(st, dict):
                continue
            label = str(st.get("label") or st.get("name") or "").strip()
            name_key = str(st.get("name") or label).strip().lower()
            val = str(st.get("displayValue") or "").strip()
            if label and val:
                target_map[name_key] = (label, val)

    ordered_keys: List[str] = []
    all_keys = [k for k in away_stats_map if k in home_stats_map]

    def _priority_rank(k: str) -> int:
        lbl = away_stats_map[k][0].lower()
        for idx, pat in enumerate(PRIORITY_STAT_LABELS):
            if pat in k or pat in lbl:
                return idx
        return 999

    for k in sorted(all_keys, key=_priority_rank):
        if k not in ordered_keys:
            ordered_keys.append(k)

    team_stats: List[Dict[str, str]] = []
    seen_labels: Set[str] = set()
    for k in ordered_keys:
        label, away_val = away_stats_map[k]
        _, home_val = home_stats_map[k]
        lbl_low = label.lower()
        if lbl_low in seen_labels:
            continue
        seen_labels.add(lbl_low)
        team_stats.append({"label": label, "away": away_val, "home": home_val})
        if len(team_stats) >= 10:
            break

    top_performers: Dict[str, List[Dict[str, str]]] = {"away": [], "home": []}
    for leader_team in summary.get("leaders") or []:
        if not isinstance(leader_team, dict):
            continue
        t_obj = leader_team.get("team") or {}
        tid = str(t_obj.get("id") or "").strip()
        tabbr = str(t_obj.get("abbreviation") or "").strip().upper()

        side: Optional[str] = None
        if (home_team_id and tid == home_team_id) or (home_abbr and tabbr == home_abbr):
            side = "home"
        elif (away_team_id and tid == away_team_id) or (away_abbr and tabbr == away_abbr):
            side = "away"
        if not side:
            continue

        seen_players: Set[str] = set()
        for cat in leader_team.get("leaders") or []:
            if not isinstance(cat, dict):
                continue
            cat_label = str(
                cat.get("shortDisplayName") or cat.get("displayName") or cat.get("name") or ""
            ).strip()
            athletes = cat.get("leaders") or []
            if not athletes or not isinstance(athletes[0], dict):
                continue
            top_ath = athletes[0]
            ath_info = top_ath.get("athlete") or {}
            p_name = str(ath_info.get("displayName") or ath_info.get("shortName") or "").strip()
            stat_line = str(top_ath.get("displayValue") or "").strip()
            pos = str((ath_info.get("position") or {}).get("abbreviation") or "").strip()
            if p_name and stat_line and p_name not in seen_players:
                seen_players.add(p_name)
                top_performers[side].append(
                    {
                        "name": p_name,
                        "position": pos,
                        "category": cat_label,
                        "line": stat_line,
                    }
                )
            if len(top_performers[side]) >= 3:
                break

    article = summary.get("article") or {}
    notes = str(article.get("headline") or "").strip()

    return {
        "team_stats": team_stats,
        "top_performers": top_performers,
        "notes": notes,
        "fetched_at": iso_utc(),
    }


def _extract_summary_header_identity(summary: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Extract team names, logos, date, and final score from an ESPN summary header."""
    header = summary.get("header") or {}
    comps = header.get("competitions") or []
    if not comps or not isinstance(comps[0], dict):
        return None
    comp = comps[0]
    competitors = comp.get("competitors") or []
    if len(competitors) < 2:
        return None

    home_c = next((c for c in competitors if str(c.get("homeAway")).lower() == "home"), competitors[0])
    away_c = next((c for c in competitors if str(c.get("homeAway")).lower() == "away"), competitors[1])

    home_id = _extract_team_identity(home_c, is_mma=False)
    away_id = _extract_team_identity(away_c, is_mma=False)
    if is_raw_id_or_placeholder(home_id["name"]) or is_raw_id_or_placeholder(away_id["name"]):
        return None

    status_type = ((comp.get("status") or {}).get("type") or {})
    completed = bool(status_type.get("completed")) or str(status_type.get("state") or "").lower() == "post"
    h_score = se.to_num(home_c.get("score"), None)
    a_score = se.to_num(away_c.get("score"), None)

    final_score = None
    if completed and h_score is not None and a_score is not None:
        hs, as_ = int(round(h_score)), int(round(a_score))
        winner_side = "tie" if hs == as_ else ("home" if hs > as_ else "away")
        winner_name = (
            "Draw"
            if winner_side == "tie"
            else (home_id["name"] if winner_side == "home" else away_id["name"])
        )
        final_score = {
            "away": as_,
            "home": hs,
            "display": f"{as_} - {hs}",
            "winner_side": winner_side,
            "winner_name": winner_name,
        }

    return {
        "home_team": _strip_internal_team_fields(home_id),
        "away_team": _strip_internal_team_fields(away_id),
        "completed": completed,
        "final_score": final_score,
        "tipoff_utc": str(comp.get("date") or ""),
    }


# --- ARCHIVE NORMALIZATION & LEGACY MIGRATION ---


def _load_existing_games() -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Read history.json regardless of prior legacy layout (list, dict, or date-keyed map)."""
    raw = load_json(HISTORY_FILE, default={})
    games: List[Dict[str, Any]] = []
    quarantine: List[Dict[str, Any]] = []

    if isinstance(raw, list):
        games = [g for g in raw if isinstance(g, dict)]
    elif isinstance(raw, dict):
        if isinstance(raw.get("games"), list):
            games = [g for g in raw["games"] if isinstance(g, dict)]
        elif isinstance(raw.get("history"), list):
            games = [g for g in raw["history"] if isinstance(g, dict)]
        elif isinstance(raw.get("picks"), list):
            games = [g for g in raw["picks"] if isinstance(g, dict)]
        else:
            for k, v in raw.items():
                if re.match(r"^\d{4}-\d{2}-\d{2}$", str(k)) and isinstance(v, list):
                    for item in v:
                        if isinstance(item, dict):
                            item.setdefault("date", k)
                            games.append(item)
        if isinstance(raw.get("quarantine"), list):
            quarantine = [q for q in raw["quarantine"] if isinstance(q, dict)]

    return games, quarantine


def _coerce_legacy_record(rec: Dict[str, Any]) -> Dict[str, Any]:
    """Map any older history.json field names cleanly into canonical v2.2 keys without mutating locked picks."""
    event_id = str(rec.get("event_id") or rec.get("id") or rec.get("game_id") or "").strip()
    league = str(rec.get("league") or rec.get("sport") or "").strip().upper()
    date_str = str(rec.get("date") or rec.get("game_date") or "").strip()[:10]

    away_obj = rec.get("away_team") if isinstance(rec.get("away_team"), dict) else {}
    home_obj = rec.get("home_team") if isinstance(rec.get("home_team"), dict) else {}

    away_name = str(away_obj.get("name") or rec.get("away_name") or rec.get("away") or "").strip()
    home_name = str(home_obj.get("name") or rec.get("home_name") or rec.get("home") or "").strip()

    away_team = {
        "id": str(away_obj.get("id") or ""),
        "name": away_name,
        "short": str(away_obj.get("short") or away_name),
        "abbr": str(away_obj.get("abbr") or "").upper(),
        "logo": str(away_obj.get("logo") or ""),
        "record": str(away_obj.get("record") or ""),
        "home_away_split": str(away_obj.get("home_away_split") or ""),
    }
    home_team = {
        "id": str(home_obj.get("id") or ""),
        "name": home_name,
        "short": str(home_obj.get("short") or home_name),
        "abbr": str(home_obj.get("abbr") or "").upper(),
        "logo": str(home_obj.get("logo") or ""),
        "record": str(home_obj.get("record") or ""),
        "home_away_split": str(home_obj.get("home_away_split") or ""),
    }

    picked_side = str(rec.get("picked_side") or rec.get("pick") or "").strip().lower()
    if picked_side not in ("home", "away"):
        picked_side = "home"

    picked_team_name = str(rec.get("picked_team_name") or "").strip()
    if is_raw_id_or_placeholder(picked_team_name):
        picked_team_name = home_team["name"] if picked_side == "home" else away_team["name"]

    opponent_team_name = str(rec.get("opponent_team_name") or "").strip()
    if is_raw_id_or_placeholder(opponent_team_name):
        opponent_team_name = away_team["name"] if picked_side == "home" else home_team["name"]

    matchup = str(rec.get("matchup") or "").strip()
    if is_raw_id_or_placeholder(matchup) and away_team["name"] and home_team["name"]:
        sep = "vs" if league in COMBAT_LEAGUES else "@"
        matchup = f"{away_team['name']} {sep} {home_team['name']}"

    urls = espn_urls_for_game(league, event_id)
    sources = rec.get("sources") if isinstance(rec.get("sources"), dict) else {}
    sources.setdefault("espn_gamecast", urls["gamecast"])
    sources.setdefault("espn_boxscore", urls["boxscore"])
    sources.setdefault("espn_summary_api", urls["summary_api"])

    status = str(rec.get("status") or ("GRADED" if rec.get("result") in ("WIN", "LOSS", "PUSH") else "LOCKED")).upper()
    result = rec.get("result")
    if isinstance(result, str):
        result = result.upper()
        if result == "W":
            result = "WIN"
        elif result == "L":
            result = "LOSS"
        elif result not in ("WIN", "LOSS", "PUSH"):
            result = None

    normalized = dict(rec)

    # Compact redundant nested date_targets on older rows without touching immutable pick fields
    gd = normalized.get("gematria_detail")
    if isinstance(gd, dict):
        gd_copy = dict(gd)
        for side_k in ("home", "away"):
            if isinstance(gd_copy.get(side_k), dict) and "date_targets" in gd_copy[side_k]:
                if "date_targets" not in gd_copy:
                    gd_copy["date_targets"] = gd_copy[side_k]["date_targets"]
                gd_copy[side_k] = {k: v for k, v in gd_copy[side_k].items() if k != "date_targets"}
        normalized["gematria_detail"] = gd_copy

    normalized.update(
        {
            "event_id": event_id,
            "league": league,
            "date": date_str,
            "matchup": matchup,
            "away_team": away_team,
            "home_team": home_team,
            "picked_side": picked_side,
            "picked_team_name": picked_team_name,
            "opponent_team_name": opponent_team_name,
            "status": status,
            "result": result,
            "sources": sources,
            "locked_pregame": bool(rec.get("locked_pregame", True)),
        }
    )
    return normalized


# --- SAM REYES (DATA WORKER) ---


class DataWorker:
    """Sam Reyes — Scheduled ingestion, team-name mapping, L5/injury enrichment, CLV capture, and grading."""

    def __init__(self, algo_config: Dict[str, Any]) -> None:
        self.meta = get_agent_meta("data_worker")
        self.algo_config = algo_config or {}
        self.league_weights = self.algo_config.get("league_weights") or {}
        self.global_weights = self.algo_config.get("weights") or None
        self.runtime_tunables = se.get_runtime_tunables(self.algo_config.get("runtime_tunables"))
        self.espn_health: Dict[str, Dict[str, Any]] = {}
        self.api_errors: List[str] = []
        self.summary_fetches: int = 0
        self.pregame_summary_fetches: int = 0
        self._kalshi_markets_cache: Optional[List[Dict[str, Any]]] = None

    def _load_kalshi_markets(self) -> List[Dict[str, Any]]:
        """Fetch open public Kalshi v2 exchange markets once per run (0 Odds API credits)."""
        if self._kalshi_markets_cache is not None:
            return self._kalshi_markets_cache
        url = "https://api.elections.kalshi.com/trade-api/v2/markets?status=open&limit=200"
        data, err = fetch_json(url, timeout=10, retries=1)
        if err or not isinstance(data, dict) or not isinstance(data.get("markets"), list):
            self._kalshi_markets_cache = []
            return self._kalshi_markets_cache
        self._kalshi_markets_cache = [m for m in data["markets"] if isinstance(m, dict)]
        return self._kalshi_markets_cache

    def _lookup_kalshi_fallback_odds(
        self,
        home_id: Dict[str, Any],
        away_id: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        """Match a game lacking ESPN bookmaker odds against live Kalshi v2 exchange contracts (0 credits)."""
        markets = self._load_kalshi_markets()
        if not markets:
            return None

        def _norm(s: str) -> str:
            return re.sub(r"[^a-z0-9 ]+", " ", str(s or "").lower()).strip()

        h_tokens = {t for t in (_norm(home_id.get("name")), _norm(home_id.get("short"))) if len(t) >= 4}
        a_tokens = {t for t in (_norm(away_id.get("name")), _norm(away_id.get("short"))) if len(t) >= 4}
        if not h_tokens or not a_tokens:
            return None

        for m in markets:
            hay = _norm(f"{m.get('title', '')} {m.get('subtitle', '')} {m.get('yes_sub_title', '')}")
            if not any(ht in hay for ht in h_tokens) or not any(at in hay for at in a_tokens):
                continue
            yes_ask = se.to_num(m.get("yes_ask"), None)
            yes_bid = se.to_num(m.get("yes_bid"), None)
            last_p = se.to_num(m.get("last_price"), None)
            cents = None
            if yes_ask is not None and yes_bid is not None and yes_ask > 0 and yes_bid > 0:
                cents = (yes_ask + yes_bid) / 2.0
            elif yes_ask is not None and yes_ask > 0:
                cents = yes_ask
            elif last_p is not None and last_p > 0:
                cents = last_p
            if cents is None or cents <= 2 or cents >= 98:
                continue

            yes_prob = se.clamp(cents / 100.0, 0.03, 0.97)
            yes_sub = _norm(str(m.get("yes_sub_title") or m.get("title") or ""))
            yes_is_home = any(ht in yes_sub for ht in h_tokens) and not any(at in yes_sub for at in a_tokens)
            home_prob = yes_prob if yes_is_home else (1.0 - yes_prob)
            away_prob = 1.0 - home_prob
            home_ml = int(se.decimal_to_american(1.0 / home_prob))
            away_ml = int(se.decimal_to_american(1.0 / away_prob))
            return {
                "source": "Kalshi Exchange",
                "spread": "PK",
                "over_under": None,
                "home_ml": home_ml,
                "away_ml": away_ml,
                "draw_ml": None,
                "fair_home_prob": se.round_to(home_prob, 4),
                "fair_away_prob": se.round_to(away_prob, 4),
                "fair_draw_prob": 0.0,
                "fair_home_two_way_prob": se.round_to(home_prob, 4),
                "is_three_way": False,
                "vig_pct": 0.0,
                "home_line_move": 0.0,
                "away_line_move": 0.0,
            }
        return None

    def _fetch_scoreboard(self, league: str, date_str: str) -> Optional[Dict[str, Any]]:
        yyyymmdd = date_str.replace("-", "")
        url = espn_scoreboard_url(league, yyyymmdd)
        if not url:
            return None
        data, err = fetch_json(url, timeout=12, retries=2)
        key = f"{league}:{date_str}"
        if err or not isinstance(data, dict):
            self.espn_health[key] = {"ok": False, "error": err or "Invalid JSON", "events": 0}
            self.api_errors.append(f"ESPN scoreboard failed ({league} {date_str}): {err}")
            return None
        events = data.get("events") or []
        self.espn_health[key] = {"ok": True, "error": None, "events": len(events)}
        return data

    def _collect_yesterday_team_ids(self, league: str, yesterday_str: str) -> Set[str]:
        """Collect team IDs that played yesterday for accurate B2B rest scoring."""
        if league not in ("NBA", "NHL", "NCAAB", "NCAAW", "MLB", "WNBA"):
            return set()
        sb = self._fetch_scoreboard(league, yesterday_str)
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

    def _iter_competitions(self, league: str, sb: Dict[str, Any]) -> List[Tuple[str, str, Dict[str, Any]]]:
        """Yield (unique_event_id, espn_url_event_id, competition_dict) for team sports and MMA (UFC/PFL)."""
        rows: List[Tuple[str, str, Dict[str, Any]]] = []
        is_mma = league in ("UFC", "PFL")
        prefix = league.lower()
        for ev in sb.get("events") or []:
            if not isinstance(ev, dict):
                continue
            ev_id = str(ev.get("id") or "").strip()
            comps = ev.get("competitions") or []
            if not comps:
                continue
            if is_mma:
                for comp in comps:
                    if isinstance(comp, dict):
                        cid = str(comp.get("id") or "").strip()
                        if cid:
                            rows.append((f"{prefix}-{ev_id}-{cid}", ev_id, comp))
            else:
                if isinstance(comps[0], dict) and ev_id:
                    rows.append((ev_id, ev_id, comps[0]))
        return rows

    def purge_legacy_and_expired(
        self,
        games: List[Dict[str, Any]],
    ) -> Tuple[List[Dict[str, Any]], int, int]:
        """Permanently purge approved legacy Nov 23-26 dates and rows outside the 60-day rolling window."""
        cutoff_dt = (now_et() - timedelta(days=ROLLING_ARCHIVE_DAYS)).replace(tzinfo=None)
        purge_set = set(LEGACY_PURGE_DATES)
        kept: List[Dict[str, Any]] = []
        purged_legacy = 0
        pruned_expired = 0

        for raw in games:
            rec = _coerce_legacy_record(raw)
            d_str = rec.get("date", "")
            if d_str in purge_set:
                purged_legacy += 1
                continue
            dt = parse_iso_date(d_str)
            if dt and dt < cutoff_dt:
                pruned_expired += 1
                continue
            kept.append(rec)

        return kept, purged_legacy, pruned_expired

    def hydrate_missing_identities(self, games: List[Dict[str, Any]]) -> int:
        """Backfill real team names, logos, and scores via ESPN summary for any incomplete surviving row."""
        hydrated = 0
        for rec in games:
            needs_identity = (
                is_raw_id_or_placeholder((rec.get("away_team") or {}).get("name"))
                or is_raw_id_or_placeholder((rec.get("home_team") or {}).get("name"))
                or is_raw_id_or_placeholder(rec.get("picked_team_name"))
                or is_raw_id_or_placeholder(rec.get("matchup"))
            )
            if not needs_identity:
                continue
            if self.summary_fetches >= MAX_SUMMARY_FETCHES_PER_RUN:
                break

            league = rec.get("league", "")
            espn_id = str(rec.get("espn_event_id") or rec.get("event_id") or "").strip()
            urls = espn_urls_for_game(league, espn_id)
            if not urls["summary_api"]:
                continue

            summary, err = fetch_json(urls["summary_api"], timeout=12, retries=1)
            self.summary_fetches += 1
            if err or not isinstance(summary, dict):
                continue

            parsed = _extract_summary_header_identity(summary)
            if not parsed:
                continue

            rec["away_team"] = parsed["away_team"]
            rec["home_team"] = parsed["home_team"]
            sep = "vs" if league in COMBAT_LEAGUES else "@"
            rec["matchup"] = f"{parsed['away_team']['name']} {sep} {parsed['home_team']['name']}"
            side = rec.get("picked_side") if rec.get("picked_side") in ("home", "away") else "home"
            rec["picked_team_name"] = parsed["home_team"]["name"] if side == "home" else parsed["away_team"]["name"]
            rec["opponent_team_name"] = parsed["away_team"]["name"] if side == "home" else parsed["home_team"]["name"]
            if parsed["final_score"] and not rec.get("final_score"):
                rec["final_score"] = parsed["final_score"]
            rec["sources"] = {
                "espn_gamecast": urls["gamecast"],
                "espn_boxscore": urls["boxscore"],
                "espn_summary_api": urls["summary_api"],
            }
            hydrated += 1

        return hydrated

    def lock_pregame_slate(
        self,
        games_by_id: Dict[str, Dict[str, Any]],
        leagues: Tuple[str, ...],
        date_str: str,
        yesterday_str: str,
        *,
        enrich_summaries: bool = True,
    ) -> int:
        """Lock upcoming pre-game slates immutably using canonical Core 2-Pillar per-sport weights."""
        locked_new = 0
        for league in leagues:
            if league not in LEAGUE_CONFIG:
                continue
            sb = self._fetch_scoreboard(league, date_str)
            if not sb:
                continue

            is_combat = league in COMBAT_LEAGUES
            is_mma = league in ("UFC", "PFL")
            b2b_ids = set() if is_combat else self._collect_yesterday_team_ids(league, yesterday_str)

            for unique_id, espn_ev_id, comp in self._iter_competitions(league, sb):
                # Immutability rule: never overwrite an already locked pre-game prediction
                if unique_id in games_by_id:
                    continue

                status_type = (comp.get("status") or {}).get("type") or {}
                state = str(status_type.get("state") or "").lower()
                # Strictly pre-game only — zero post-tip contamination
                if state != "pre":
                    continue

                competitors = comp.get("competitors") or []
                if len(competitors) < 2:
                    continue

                if is_mma:
                    home_c, away_c = competitors[0], competitors[1]
                else:
                    home_c = next((c for c in competitors if str(c.get("homeAway")).lower() == "home"), competitors[0])
                    away_c = next((c for c in competitors if str(c.get("homeAway")).lower() == "away"), competitors[1])

                home_id = _extract_team_identity(home_c, is_mma=is_mma)
                away_id = _extract_team_identity(away_c, is_mma=is_mma)

                if is_raw_id_or_placeholder(home_id["name"]) or is_raw_id_or_placeholder(away_id["name"]):
                    continue

                venue = str((comp.get("venue") or {}).get("fullName") or "").strip()
                home_b2b = not is_combat and bool(home_id["id"] and home_id["id"] in b2b_ids)
                away_b2b = not is_combat and bool(away_id["id"] and away_id["id"] in b2b_ids)
                urls = espn_urls_for_game(league, espn_ev_id)

                home_l5 = home_id.get("_l5_pct")
                away_l5 = away_id.get("_l5_pct")
                home_inj = {"out": 0, "doubtful": 0}
                away_inj = {"out": 0, "doubtful": 0}

                if (
                    enrich_summaries
                    and not is_combat
                    and urls["summary_api"]
                    and self.pregame_summary_fetches < MAX_PREGAME_SUMMARY_FETCHES
                    and self.summary_fetches < MAX_SUMMARY_FETCHES_PER_RUN
                ):
                    summary, s_err = fetch_json(urls["summary_api"], timeout=10, retries=1)
                    self.summary_fetches += 1
                    self.pregame_summary_fetches += 1
                    if not s_err and isinstance(summary, dict):
                        ctx = _extract_pregame_summary_context(summary, home_id, away_id)
                        if ctx["l5"]["home"] is not None:
                            home_l5 = ctx["l5"]["home"]
                        if ctx["l5"]["away"] is not None:
                            away_l5 = ctx["l5"]["away"]
                        home_inj = ctx["injuries"]["home"]
                        away_inj = ctx["injuries"]["away"]

                odds = _extract_espn_odds(comp, home_id["abbr"], away_id["abbr"], league=league)
                if odds.get("home_ml") is None and odds.get("away_ml") is None:
                    kal_odds = self._lookup_kalshi_fallback_odds(home_id, away_id)
                    if kal_odds:
                        odds = kal_odds
                home_in, away_in, gem_bundle = _compute_pillar_inputs(
                    home_id,
                    away_id,
                    odds,
                    date_str,
                    venue,
                    home_b2b,
                    away_b2b,
                    league=league,
                    is_combat=is_combat,
                    runtime_tunables=self.runtime_tunables,
                    home_l5_pct=home_l5,
                    away_l5_pct=away_l5,
                    home_inj=home_inj,
                    away_inj=away_inj,
                )

                # Official public locks use Core 2-Pillar per-sport weights (league_weights takes priority)
                scored = se.score_matchup(
                    home_in,
                    away_in,
                    league=league,
                    league_weights=self.league_weights,
                    global_weights=self.global_weights,
                    use_gematria=False,
                    fair_home_prob=odds.get("fair_home_two_way_prob"),
                )

                picked_side = scored["pick"]
                picked_team = home_id if picked_side == "home" else away_id
                opp_team = away_id if picked_side == "home" else home_id
                picked_ml = odds["home_ml"] if picked_side == "home" else odds["away_ml"]

                # Use true 3-way win probability on soccer MLs (draw loses) to prevent phantom +EV
                draw_prob = float(odds.get("fair_draw_prob") or 0.0)
                if odds.get("is_three_way") and draw_prob > 0.0:
                    fair_pick_prob_01 = odds["fair_home_prob"] if picked_side == "home" else odds["fair_away_prob"]
                    fair_pick_prob_pct = se.round_to(fair_pick_prob_01 * 100.0, 1) if fair_pick_prob_01 is not None else None
                    model_prob_01 = se.clamp((scored["pregame_confidence"] / 100.0) * (1.0 - draw_prob), 0.05, 0.95)
                    edge_pct = (
                        se.round_to(model_prob_01 * 100.0 - fair_pick_prob_pct, 1)
                        if fair_pick_prob_pct is not None
                        else None
                    )
                else:
                    fair_pick_prob_pct = scored["fair_pick_prob_pct"]
                    model_prob_01 = scored["pregame_confidence"] / 100.0
                    edge_pct = scored["edge_pct"]

                ev_pct = se.compute_ev_pct(model_prob_01, picked_ml) if picked_ml else 0.0
                kelly = se.compute_quarter_kelly(model_prob_01, picked_ml) if picked_ml else {"units": 0.0}
                market_implied_pick_pct = (
                    se.round_to(se.american_to_implied(picked_ml) * 100.0, 1)
                    if picked_ml
                    else fair_pick_prob_pct
                )

                matchup_label = (
                    f"{away_id['name']} vs {home_id['name']}"
                    if is_combat
                    else f"{away_id['name']} @ {home_id['name']}"
                )

                games_by_id[unique_id] = {
                    "event_id": unique_id,
                    "espn_event_id": espn_ev_id,
                    "league": league,
                    "date": date_str,
                    "tipoff_utc": str(comp.get("date") or ""),
                    "venue": venue,
                    "matchup": matchup_label,
                    "away_team": _strip_internal_team_fields(away_id),
                    "home_team": _strip_internal_team_fields(home_id),
                    "locked_pregame": True,
                    "locked_at": iso_utc(),
                    "engine_version": scored["engine_version"],
                    "model_mode": scored["mode"],
                    "weights_at_pick": scored["weights_used"],
                    "picked_side": picked_side,
                    "picked_team_name": picked_team["name"],
                    "opponent_team_name": opp_team["name"],
                    "confidence": scored["confidence"],
                    "pregame_confidence": scored["pregame_confidence"],
                    "confidence_tier": scored["confidence_tier"],
                    "home_score_model": scored["home_score"],
                    "away_score_model": scored["away_score"],
                    "score_margin": scored["score_margin"],
                    "is_underdog_pick": scored["is_underdog_pick"],
                    "dog_gate_triggered": scored["dog_gate_triggered"],
                    "dog_gate_reason": scored["dog_gate_reason"],
                    "pillars": scored["pillars"],
                    "pillar_leans": scored["pillar_leans"],
                    "gematria_detail": gem_bundle,
                    "odds_snapshot": {
                        "source": odds["source"],
                        "spread": odds["spread"],
                        "over_under": odds["over_under"],
                        "home_ml": odds["home_ml"],
                        "away_ml": odds["away_ml"],
                        "draw_ml": odds["draw_ml"],
                        "picked_ml": picked_ml,
                        "is_three_way": odds["is_three_way"],
                        "fair_home_prob": odds["fair_home_prob"],
                        "fair_away_prob": odds["fair_away_prob"],
                        "fair_draw_prob": draw_prob,
                        "fair_pick_prob_pct": fair_pick_prob_pct,
                        "market_implied_pick_pct": market_implied_pick_pct,
                        "vig_pct": odds["vig_pct"],
                        "edge_pct": edge_pct,
                        "ev_pct": ev_pct,
                        "quarter_kelly_units": kelly["units"],
                        "home_b2b": home_b2b,
                        "away_b2b": away_b2b,
                        "home_l5_pct": home_l5,
                        "away_l5_pct": away_l5,
                        "home_injury_out": home_inj.get("out", 0),
                        "away_injury_out": away_inj.get("out", 0),
                    },
                    "status": "LOCKED",
                    "result": None,
                    "graded_at": None,
                    "final_score": None,
                    "boxscore": None,
                    "sources": {
                        "espn_gamecast": urls["gamecast"],
                        "espn_boxscore": urls["boxscore"],
                        "espn_summary_api": urls["summary_api"],
                    },
                }
                locked_new += 1

        return locked_new

    def _capture_closing_line_value(self, rec: Dict[str, Any], comp: Dict[str, Any]) -> None:
        """Record closing consensus odds & Closing Line Value (CLV%) without altering locked pick."""
        odds_snap = rec.get("odds_snapshot")
        if not isinstance(odds_snap, dict):
            return
        if odds_snap.get("clv_captured_at"):
            return

        home_abbr = str((rec.get("home_team") or {}).get("abbr") or "")
        away_abbr = str((rec.get("away_team") or {}).get("abbr") or "")
        closing = _extract_espn_odds(comp, home_abbr, away_abbr, league=str(rec.get("league") or ""))
        if not closing.get("has_market_odds"):
            return

        picked_side = str(rec.get("picked_side") or "home").lower()
        closing_ml = closing["home_ml"] if picked_side == "home" else closing["away_ml"]

        if closing.get("is_three_way"):
            closing_fair_pick_01 = closing["fair_home_prob"] if picked_side == "home" else closing["fair_away_prob"]
        else:
            fh = closing.get("fair_home_prob")
            closing_fair_pick_01 = (fh if picked_side == "home" else (1.0 - fh)) if fh is not None else None

        closing_fair_pick_pct = (
            se.round_to(closing_fair_pick_01 * 100.0, 1) if closing_fair_pick_01 is not None else None
        )

        # Backfill picked_ml if early lock had no ML posted yet
        if odds_snap.get("picked_ml") is None and closing_ml is not None:
            odds_snap["picked_ml"] = closing_ml
            if odds_snap.get("home_ml") is None:
                odds_snap["home_ml"] = closing["home_ml"]
            if odds_snap.get("away_ml") is None:
                odds_snap["away_ml"] = closing["away_ml"]
            conf = float(se.to_num(rec.get("pregame_confidence", rec.get("confidence")), 55.0) or 55.0)
            draw_p = float(closing.get("fair_draw_prob") or 0.0) if closing.get("is_three_way") else 0.0
            eff_prob = se.clamp((conf / 100.0) * (1.0 - draw_p), 0.05, 0.95)
            odds_snap["ev_pct"] = se.compute_ev_pct(eff_prob, closing_ml)
            odds_snap["quarter_kelly_units"] = se.compute_quarter_kelly(eff_prob, closing_ml)["units"]

        locked_fair_pct = se.to_num(odds_snap.get("fair_pick_prob_pct"), None)
        clv_pct = (
            se.round_to(closing_fair_pick_pct - locked_fair_pct, 2)
            if (closing_fair_pick_pct is not None and locked_fair_pct is not None)
            else None
        )

        odds_snap["closing_ml"] = closing_ml
        odds_snap["closing_spread"] = closing.get("spread")
        odds_snap["closing_fair_pick_pct"] = closing_fair_pick_pct
        odds_snap["clv_pct"] = clv_pct
        odds_snap["clv_captured_at"] = iso_utc()

    def grade_completed_games(self, games_by_id: Dict[str, Dict[str, Any]]) -> Tuple[int, int]:
        """Grade finished locked matchups, capture closing lines (CLV%), and attach ESPN boxscores."""
        graded_now = 0
        boxscores_fetched = 0

        pending_buckets: Dict[Tuple[str, str], List[Dict[str, Any]]] = {}
        today_str = et_date_str(0)

        for rec in games_by_id.values():
            if rec.get("status") == "LOCKED" and rec.get("date") and rec.get("date") <= today_str:
                bucket = (rec.get("league", ""), rec.get("date", ""))
                pending_buckets.setdefault(bucket, []).append(rec)

        for (league, date_str), bucket_games in pending_buckets.items():
            if league not in LEAGUE_CONFIG:
                continue
            sb = self._fetch_scoreboard(league, date_str)
            if not sb:
                continue

            comp_lookup: Dict[str, Dict[str, Any]] = {}
            for uid, _, comp in self._iter_competitions(league, sb):
                comp_lookup[uid] = comp

            is_mma = league in ("UFC", "PFL")
            for rec in bucket_games:
                comp = comp_lookup.get(rec["event_id"])
                if not comp:
                    continue

                status_type = (comp.get("status") or {}).get("type") or {}
                state = str(status_type.get("state") or "").lower()
                completed = bool(status_type.get("completed")) or state == "post"
                status_name = str(status_type.get("name") or "").upper()

                if state in ("in", "post") or completed:
                    self._capture_closing_line_value(rec, comp)

                if "POSTPONED" in status_name or "CANCELED" in status_name:
                    rec["status"] = "POSTPONED"
                    rec["result"] = "PUSH"
                    rec["graded_at"] = iso_utc()
                    continue

                if not completed:
                    continue

                competitors = comp.get("competitors") or []
                if len(competitors) < 2:
                    continue

                if is_mma:
                    home_c, away_c = competitors[0], competitors[1]
                    home_won = bool(home_c.get("winner"))
                    away_won = bool(away_c.get("winner"))
                    winner_side = "home" if home_won else ("away" if away_won else "tie")
                    h_pts = 1 if home_won else 0
                    a_pts = 1 if away_won else 0
                    display_score = "Win" if winner_side != "tie" else "Draw / NC"
                else:
                    home_c = next((c for c in competitors if str(c.get("homeAway")).lower() == "home"), competitors[0])
                    away_c = next((c for c in competitors if str(c.get("homeAway")).lower() == "away"), competitors[1])
                    h_raw = se.to_num(home_c.get("score"), None)
                    a_raw = se.to_num(away_c.get("score"), None)
                    if h_raw is None or a_raw is None:
                        continue
                    h_pts, a_pts = int(round(h_raw)), int(round(a_raw))
                    winner_side = "tie" if h_pts == a_pts else ("home" if h_pts > a_pts else "away")
                    display_score = f"{a_pts} - {h_pts}"

                winner_name = (
                    "Draw"
                    if winner_side == "tie"
                    else (
                        rec["home_team"]["name"]
                        if winner_side == "home"
                        else rec["away_team"]["name"]
                    )
                )

                picked_side = rec.get("picked_side")
                if winner_side == "tie":
                    result = "PUSH"
                elif winner_side == picked_side:
                    result = "WIN"
                else:
                    result = "LOSS"

                rec["status"] = "GRADED"
                rec["result"] = result
                rec["graded_at"] = iso_utc()
                rec["final_score"] = {
                    "away": a_pts,
                    "home": h_pts,
                    "display": display_score,
                    "winner_side": winner_side,
                    "winner_name": winner_name,
                }
                graded_now += 1

        # Enrich recently graded games missing official ESPN boxscores (bounded per run)
        graded_needing_box = sorted(
            [
                g
                for g in games_by_id.values()
                if g.get("status") == "GRADED"
                and g.get("league") not in COMBAT_LEAGUES
                and not (isinstance(g.get("boxscore"), dict) and g["boxscore"].get("team_stats"))
            ],
            key=lambda x: x.get("date", ""),
            reverse=True,
        )

        for rec in graded_needing_box:
            if self.summary_fetches >= MAX_SUMMARY_FETCHES_PER_RUN:
                break
            summary_url = (rec.get("sources") or {}).get("espn_summary_api") or espn_urls_for_game(
                rec.get("league", ""), str(rec.get("espn_event_id") or rec.get("event_id") or "")
            )["summary_api"]
            if not summary_url:
                continue

            summary, err = fetch_json(summary_url, timeout=12, retries=1)
            self.summary_fetches += 1
            if err or not isinstance(summary, dict):
                continue

            box_data = _extract_boxscore_from_summary(
                summary,
                away_team_id=str((rec.get("away_team") or {}).get("id") or ""),
                home_team_id=str((rec.get("home_team") or {}).get("id") or ""),
                away_abbr=str((rec.get("away_team") or {}).get("abbr") or ""),
                home_abbr=str((rec.get("home_team") or {}).get("abbr") or ""),
            )
            if box_data["team_stats"] or box_data["top_performers"]["away"] or box_data["top_performers"]["home"]:
                rec["boxscore"] = box_data
                boxscores_fetched += 1

        return graded_now, boxscores_fetched


# --- DERRICK COLE (DATA SUPERVISOR) ---


class DataSupervisor:
    """Derrick Cole — Audits data integrity, blocks raw IDs, deduplicates, and quarantines bad rows."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("data_supervisor")

    def validate_archive(
        self,
        games: List[Dict[str, Any]],
        prior_quarantine: List[Dict[str, Any]],
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], Dict[str, Any]]:
        clean_games: List[Dict[str, Any]] = []
        quarantined: List[Dict[str, Any]] = []
        seen_ids: Set[str] = set()
        duplicate_count = 0
        raw_id_violations = 0
        missing_boxscore_graded = 0
        missing_odds_locked = 0
        warnings: List[str] = []

        sorted_games = sorted(
            games,
            key=lambda g: (str(g.get("date") or ""), str(g.get("tipoff_utc") or "")),
            reverse=True,
        )

        for rec in sorted_games:
            eid = str(rec.get("event_id") or "").strip()
            if not eid:
                quarantined.append({"reason": "Missing event_id", "record": rec})
                continue
            if eid in seen_ids:
                duplicate_count += 1
                continue
            seen_ids.add(eid)

            away_name = (rec.get("away_team") or {}).get("name")
            home_name = (rec.get("home_team") or {}).get("name")
            picked_name = rec.get("picked_team_name")
            matchup = rec.get("matchup")

            reasons: List[str] = []
            if is_raw_id_or_placeholder(away_name):
                reasons.append(f"Invalid away_team.name ({away_name!r})")
            if is_raw_id_or_placeholder(home_name):
                reasons.append(f"Invalid home_team.name ({home_name!r})")
            if is_raw_id_or_placeholder(picked_name):
                reasons.append(f"Invalid picked_team_name ({picked_name!r})")
            if is_raw_id_or_placeholder(matchup):
                reasons.append(f"Invalid matchup ({matchup!r})")
            if rec.get("date") in LEGACY_PURGE_DATES:
                reasons.append(f"Purged legacy date leaked ({rec.get('date')})")
            if not rec.get("locked_pregame"):
                reasons.append("Post-tip contamination (locked_pregame is False)")

            if reasons:
                raw_id_violations += 1
                quarantined.append(
                    {
                        "event_id": eid,
                        "league": rec.get("league"),
                        "date": rec.get("date"),
                        "quarantined_at": iso_utc(),
                        "reasons": reasons,
                    }
                )
                continue

            if not (rec.get("sources") or {}).get("espn_gamecast"):
                urls = espn_urls_for_game(rec.get("league", ""), str(rec.get("espn_event_id") or eid))
                rec["sources"] = {
                    "espn_gamecast": urls["gamecast"],
                    "espn_boxscore": urls["boxscore"],
                    "espn_summary_api": urls["summary_api"],
                }

            if rec.get("status") == "GRADED":
                box = rec.get("boxscore")
                if rec.get("league") not in COMBAT_LEAGUES and not (isinstance(box, dict) and box.get("team_stats")):
                    missing_boxscore_graded += 1
            elif rec.get("status") == "LOCKED":
                if not (rec.get("odds_snapshot") or {}).get("fair_home_prob"):
                    missing_odds_locked += 1

            clean_games.append(rec)

        if duplicate_count > 0:
            warnings.append(f"Deduplicated {duplicate_count} duplicate event records.")
        if raw_id_violations > 0:
            warnings.append(
                f"Quarantined {raw_id_violations} record(s) violating Zero-Raw-ID or pre-game lock policy."
            )
        if missing_boxscore_graded > 0:
            warnings.append(
                f"{missing_boxscore_graded} graded game(s) awaiting ESPN boxscore hydration on next sync."
            )

        status = "PASS" if raw_id_violations == 0 else "WARN"
        merged_quarantine = (quarantined + prior_quarantine)[:100]

        report = {
            "agent": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "status": status,
            "checked_at": iso_utc(),
            "validated_games": len(clean_games),
            "quarantined_this_run": len(quarantined),
            "duplicates_removed": duplicate_count,
            "missing_boxscore_graded": missing_boxscore_graded,
            "missing_odds_locked": missing_odds_locked,
            "warnings": warnings,
            "handoff_to": ["Dr. Priya Nair (LEAD QUANT)", "Tomas Lind (DEVOPS / SRE)"],
        }
        return clean_games, merged_quarantine, report


# --- ORCHESTRATOR ENTRY POINT ---


def run_data_layer(
    algo_config: Optional[Dict[str, Any]] = None,
    *,
    active_leagues: Tuple[str, ...] = DEFAULT_ACTIVE_LEAGUES,
    lock_tomorrow: bool = True,
    save_to_disk: bool = True,
) -> Dict[str, Any]:
    """Execute Sam Reyes (Data Worker) -> Derrick Cole (Data Supervisor) handoff."""
    cfg = algo_config if algo_config is not None else (load_json(ALGO_CONFIG_FILE, default={}) or {})
    worker = DataWorker(cfg)
    supervisor = DataSupervisor()

    existing_games, prior_quarantine = _load_existing_games()
    kept_games, purged_legacy, pruned_expired = worker.purge_legacy_and_expired(existing_games)
    hydrated_count = worker.hydrate_missing_identities(kept_games)

    games_by_id: Dict[str, Dict[str, Any]] = {
        str(g["event_id"]): g for g in kept_games if g.get("event_id")
    }

    today_str = et_date_str(0)
    yesterday_str = et_date_str(-1)
    tomorrow_str = et_date_str(1)

    locked_today = worker.lock_pregame_slate(
        games_by_id, active_leagues, today_str, yesterday_str, enrich_summaries=True
    )
    locked_tomorrow = (
        worker.lock_pregame_slate(
            games_by_id, active_leagues, tomorrow_str, today_str, enrich_summaries=False
        )
        if lock_tomorrow
        else 0
    )

    graded_now, boxscores_fetched = worker.grade_completed_games(games_by_id)

    clean_games, merged_quarantine, supervisor_report = supervisor.validate_archive(
        list(games_by_id.values()),
        prior_quarantine,
    )

    total_graded = sum(1 for g in clean_games if g.get("status") == "GRADED")
    total_locked = sum(1 for g in clean_games if g.get("status") == "LOCKED")

    history_doc = {
        "schema_version": "2.2.0",
        "engine_version": se.ENGINE_VERSION,
        "updated_at": iso_utc(),
        "rolling_window_days": ROLLING_ARCHIVE_DAYS,
        "purged_legacy_dates": list(LEGACY_PURGE_DATES),
        "summary": {
            "total_games": len(clean_games),
            "graded_games": total_graded,
            "locked_upcoming": total_locked,
            "quarantined_total": len(merged_quarantine),
        },
        "games": clean_games,
        "quarantine": merged_quarantine,
    }

    if save_to_disk:
        save_json(HISTORY_FILE, history_doc)

    worker_report = {
        "agent": {"id": worker.meta["id"], "name": worker.meta["name"], "badge": worker.meta["badge"]},
        "status": "PASS" if not worker.api_errors else "DEGRADED",
        "executed_at": iso_utc(),
        "metrics": {
            "purged_legacy_rows": purged_legacy,
            "pruned_expired_rows": pruned_expired,
            "hydrated_identities": hydrated_count,
            "locked_today": locked_today,
            "locked_tomorrow": locked_tomorrow,
            "graded_this_run": graded_now,
            "boxscores_fetched": boxscores_fetched,
            "total_archive_games": len(clean_games),
            "total_graded_games": total_graded,
            "total_locked_upcoming": total_locked,
            "odds_api_credits_used": 0,
        },
        "api_errors": worker.api_errors[:25],
        "handoff_to": ["Derrick Cole (DATA SUPERVISOR)", "Sora Takahashi (PRODUCT & UX)"],
    }

    return {
        "history_doc": history_doc,
        "worker_report": worker_report,
        "supervisor_report": supervisor_report,
        "espn_health": worker.espn_health,
    }


if __name__ == "__main__":
    result = run_data_layer(save_to_disk=False)
    print("Data Worker:", result["worker_report"]["metrics"])
    print("Supervisor:", result["supervisor_report"]["status"], result["supervisor_report"]["warnings"])
