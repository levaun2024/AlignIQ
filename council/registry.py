# council/registry.py — AlignIQ 12-Agent Roster, League Config & Shared Primitives (v2.2)
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

try:
    from zoneinfo import ZoneInfo

    ET_TZ = ZoneInfo("America/New_York")
except Exception:
    ET_TZ = timezone(timedelta(hours=-5))

COUNCIL_VERSION: str = "2.2.0"

# --- REPOSITORY PATHS ---
REPO_ROOT: Path = Path(__file__).resolve().parent.parent
HISTORY_FILE: Path = REPO_ROOT / "history.json"
AGENT_REPORT_FILE: Path = REPO_ROOT / "agent_report.json"
ANALYSIS_REPORT_FILE: Path = REPO_ROOT / "analysis_report.json"
ALGO_CONFIG_FILE: Path = REPO_ROOT / "algo_config.json"
OWNER_APPROVALS_FILE: Path = REPO_ROOT / "owner_approvals.json"
BACKTEST_REPORT_FILE: Path = REPO_ROOT / "backtest_report.json"
COUNCIL_STATE_FILE: Path = REPO_ROOT / "council_state.json"
AUDIT_TRAIL_FILE: Path = REPO_ROOT / "audit_trail.json"
FIGHTERS_FILE: Path = REPO_ROOT / "fighters.json"
DAILY_REPORTS_DIR: Path = REPO_ROOT / "daily_reports"

# Artifacts written in compact JSON (zero indentation) to stay safely under 4 MB GitHub hygiene caps
COMPACT_JSON_FILENAMES = frozenset({"history.json", "backtest_report.json"})

# Legacy post-tip placeholder dates approved by CEO for permanent purge
LEGACY_PURGE_DATES: Tuple[str, ...] = (
    "2026-11-23",
    "2026-11-24",
    "2026-11-25",
    "2026-11-26",
)

COMBAT_LEAGUES: Tuple[str, ...] = ("UFC", "PFL", "BOXING", "BKFC")
COLLEGE_LEAGUES: Tuple[str, ...] = ("NCAAB", "NCAAW", "NCAAF")
THREE_WAY_LEAGUES: Tuple[str, ...] = ("EPL", "MLS", "UCL")

ROLLING_ARCHIVE_DAYS: int = 60
ODDS_MONTHLY_QUOTA: int = 20000
DEFAULT_KV_CACHE_TTL_SEC: int = 1800  # 30 minutes (synced with worker.js v2.2)

# --- 12-AGENT COMPANY-GRADE COUNCIL ROSTER ---
# Consumed by both Python reports and the frontend clickable (i) role popover.
AGENT_ROSTER: List[Dict[str, Any]] = [
    {
        "id": "ceo_gate",
        "name": "You",
        "badge": "CEO · GATE",
        "layer": "Human-in-the-Loop",
        "tier_order": 1,
        "responsibilities": (
            "Final executive approval gate to approve, interactively modify, or decline Council "
            "suggestions, dual-mode per-sport weight shifts, runtime tunables, and manual deployments."
        ),
        "receives_from": ["VP Analytics (Elena Rostova)"],
        "hands_off_to": ["Chief of Staff (Marcus Vance)", "Staff Engineer (Devon Brooks)"],
        "owned_artifacts": ["owner_approvals.json"],
    },
    {
        "id": "chief_of_staff",
        "name": "Marcus Vance",
        "badge": "CHIEF OF STAFF",
        "layer": "Orchestration",
        "tier_order": 2,
        "responsibilities": (
            "Runs the council pipeline in deterministic DAG order, enforces retry caps to prevent "
            "infinite loops, validates typed handoffs, and writes durable council state."
        ),
        "receives_from": ["GitHub Actions Schedule", "CEO Gate (You)"],
        "hands_off_to": ["All Council Departments"],
        "owned_artifacts": ["council_state.json", "audit_trail.json"],
    },
    {
        "id": "vp_analytics",
        "name": "Elena Rostova",
        "badge": "VP ANALYTICS",
        "layer": "Executive",
        "tier_order": 3,
        "responsibilities": (
            "Signs off on QA-cleared daily boardroom reports, computes overall platform health "
            "and ROI/CLV scorecards, and routes actionable proposals to the CEO gate."
        ),
        "receives_from": [
            "QA Critic (Claire Mercer)",
            "DevOps / SRE (Tomas Lind)",
            "FinOps Lead (Nadia Okafor)",
        ],
        "hands_off_to": ["CEO Gate (You)"],
        "owned_artifacts": ["daily_reports/", "agent_report.json", "analysis_report.json"],
    },
    {
        "id": "data_supervisor",
        "name": "Derrick Cole",
        "badge": "DATA SUPERVISOR",
        "layer": "Validation",
        "tier_order": 4,
        "responsibilities": (
            "Audits ingested slates for missing odds, duplicate event IDs, post-tip contamination, "
            "and schema breaks; quarantines invalid rows and escalates data pipeline incidents."
        ),
        "receives_from": ["Data Worker (Sam Reyes)"],
        "hands_off_to": ["Lead Quant (Dr. Priya Nair)", "DevOps / SRE (Tomas Lind)"],
        "owned_artifacts": ["history.json (validated)"],
    },
    {
        "id": "lead_quant",
        "name": "Dr. Priya Nair",
        "badge": "LEAD QUANT",
        "layer": "Data Science",
        "tier_order": 5,
        "responsibilities": (
            "Monitors 60-day calibration (Brier score), Closing Line Value (CLV%), pillar attribution, "
            "+EV% & ROI performance, 500+ game historical backtests, and dual-mode (Core 2-Pillar & "
            "Alt-Signals 3-Pillar) walk-forward per-sport weight optimization."
        ),
        "receives_from": ["Data Supervisor (Derrick Cole)"],
        "hands_off_to": ["QA Critic (Claire Mercer)", "Product & UX (Sora Takahashi)"],
        "owned_artifacts": ["backtest_report.json", "algo_config.json (proposals)"],
    },
    {
        "id": "staff_engineer",
        "name": "Devon Brooks",
        "badge": "STAFF ENGINEER",
        "layer": "Maintenance",
        "tier_order": 6,
        "responsibilities": (
            "Detects frontend/backend scoring math drift, monitors schema and version contracts, "
            "and prepares structured engineering tickets for the CEO dev queue."
        ),
        "receives_from": ["DevOps / SRE (Tomas Lind)", "Product & UX (Sora Takahashi)"],
        "hands_off_to": ["QA Critic (Claire Mercer)", "CEO Gate (You)"],
        "owned_artifacts": ["analysis_report.json (engineering_queue)"],
    },
    {
        "id": "devops_sre",
        "name": "Tomas Lind",
        "badge": "DEVOPS / SRE",
        "layer": "Reliability",
        "tier_order": 7,
        "responsibilities": (
            "Monitors workflow cadence, compact JSON archive size budgets, ESPN/Worker endpoint "
            "health, service worker freshness, and silent pipeline failures."
        ),
        "receives_from": ["Chief of Staff (Marcus Vance)", "Data Supervisor (Derrick Cole)"],
        "hands_off_to": ["Staff Engineer (Devon Brooks)", "VP Analytics (Elena Rostova)"],
        "owned_artifacts": ["council_state.json (sre_telemetry)"],
    },
    {
        "id": "product_ux",
        "name": "Sora Takahashi",
        "badge": "PRODUCT & UX",
        "layer": "Design",
        "tier_order": 8,
        "responsibilities": (
            "Enforces commercial UX standards: bans clutter badges, rejects raw IDs or generic "
            "Home/Away labels, and verifies every boardroom game dossier has complete chart & boxscore data."
        ),
        "receives_from": ["Lead Quant (Dr. Priya Nair)", "Data Worker (Sam Reyes)"],
        "hands_off_to": ["QA Critic (Claire Mercer)", "Staff Engineer (Devon Brooks)"],
        "owned_artifacts": ["analysis_report.json (ux_audit)"],
    },
    {
        "id": "qa_critic",
        "name": "Claire Mercer",
        "badge": "QA CRITIC",
        "layer": "Critic-Refiner",
        "tier_order": 9,
        "responsibilities": (
            "Hard publish gate before anything reaches production: rejects raw Game IDs, undefined fields, "
            "missing team names, broken source links, or incomplete dossiers and triggers remediation passes."
        ),
        "receives_from": [
            "Lead Quant (Dr. Priya Nair)",
            "Product & UX (Sora Takahashi)",
            "Staff Engineer (Devon Brooks)",
        ],
        "hands_off_to": ["VP Analytics (Elena Rostova)", "Data Worker (Sam Reyes) on bounce"],
        "owned_artifacts": ["audit_trail.json (qa_verdicts)"],
    },
    {
        "id": "security_gov",
        "name": "Julian Hayes",
        "badge": "SECURITY & GOV",
        "layer": "Governance",
        "tier_order": 10,
        "responsibilities": (
            "Scans all outgoing JSON artifacts to guarantee zero API keys or secrets leak to GitHub "
            "and enforces immutability so no agent overwrites locked pre-game historical picks."
        ),
        "receives_from": ["All Council Departments"],
        "hands_off_to": ["Chief of Staff (Marcus Vance)"],
        "owned_artifacts": ["audit_trail.json (governance_checks)"],
    },
    {
        "id": "finops_lead",
        "name": "Nadia Okafor",
        "badge": "FINOPS LEAD",
        "layer": "Finance / FinOps",
        "tier_order": 11,
        "responsibilities": (
            "Tracks Odds API credit burn against the 20,000-credit monthly quota, forecasts month-end "
            "utilization, verifies 0-credit ESPN backtests, and monitors 30-minute Cloudflare KV cache savings."
        ),
        "receives_from": ["Cloudflare KV Telemetry", "Data Worker (Sam Reyes)"],
        "hands_off_to": ["VP Analytics (Elena Rostova)"],
        "owned_artifacts": ["analysis_report.json (finops)"],
    },
    {
        "id": "data_worker",
        "name": "Sam Reyes",
        "badge": "DATA WORKER",
        "layer": "Ingestion",
        "tier_order": 12,
        "responsibilities": (
            "Executes scheduled pre-game slate locking (including PFL, 3-way soccer draws & non-D1 priors), "
            "L5 form & injury hydration, closing line capture for CLV%, ESPN boxscores, and final grading."
        ),
        "receives_from": ["Chief of Staff (Marcus Vance)"],
        "hands_off_to": ["Data Supervisor (Derrick Cole)", "Product & UX (Sora Takahashi)"],
        "owned_artifacts": ["history.json (raw_ingest)"],
    },
]

AGENT_BY_ID: Dict[str, Dict[str, Any]] = {a["id"]: a for a in AGENT_ROSTER}


def get_agent_meta(agent_id: str) -> Dict[str, Any]:
    return AGENT_BY_ID.get(agent_id, AGENT_ROSTER[0])


# --- LEAGUE CONFIGURATION (ESPN + ODDS API MAPPING) ---
LEAGUE_CONFIG: Dict[str, Dict[str, Any]] = {
    "NBA": {
        "sport": "basketball",
        "espn_league": "nba",
        "odds_key": "basketball_nba",
        "gamecast_path": "nba/game/_/gameId/{event_id}",
        "boxscore_path": "nba/boxscore/_/gameId/{event_id}",
        "backtest_priority": 1,
    },
    "NFL": {
        "sport": "football",
        "espn_league": "nfl",
        "odds_key": "americanfootball_nfl",
        "gamecast_path": "nfl/game/_/gameId/{event_id}",
        "boxscore_path": "nfl/boxscore/_/gameId/{event_id}",
        "backtest_priority": 1,
    },
    "NHL": {
        "sport": "hockey",
        "espn_league": "nhl",
        "odds_key": "icehockey_nhl",
        "gamecast_path": "nhl/game/_/gameId/{event_id}",
        "boxscore_path": "nhl/boxscore/_/gameId/{event_id}",
        "backtest_priority": 1,
    },
    "NCAAF": {
        "sport": "football",
        "espn_league": "college-football",
        "odds_key": "americanfootball_ncaaf",
        "gamecast_path": "college-football/game/_/gameId/{event_id}",
        "boxscore_path": "college-football/boxscore/_/gameId/{event_id}",
        "backtest_priority": 2,
    },
    "NCAAB": {
        "sport": "basketball",
        "espn_league": "mens-college-basketball",
        "odds_key": "basketball_ncaab",
        "gamecast_path": "mens-college-basketball/game/_/gameId/{event_id}",
        "boxscore_path": "mens-college-basketball/boxscore/_/gameId/{event_id}",
        "backtest_priority": 1,
    },
    "NCAAW": {
        "sport": "basketball",
        "espn_league": "womens-college-basketball",
        "odds_key": "basketball_wncaab",
        "gamecast_path": "womens-college-basketball/game/_/gameId/{event_id}",
        "boxscore_path": "womens-college-basketball/boxscore/_/gameId/{event_id}",
        "backtest_priority": 2,
    },
    "MLB": {
        "sport": "baseball",
        "espn_league": "mlb",
        "odds_key": "baseball_mlb",
        "gamecast_path": "mlb/game/_/gameId/{event_id}",
        "boxscore_path": "mlb/boxscore/_/gameId/{event_id}",
        "backtest_priority": 3,
    },
    "WNBA": {
        "sport": "basketball",
        "espn_league": "wnba",
        "odds_key": "basketball_wnba",
        "gamecast_path": "wnba/game/_/gameId/{event_id}",
        "boxscore_path": "wnba/boxscore/_/gameId/{event_id}",
        "backtest_priority": 3,
    },
    "EPL": {
        "sport": "soccer",
        "espn_league": "eng.1",
        "odds_key": "soccer_epl",
        "gamecast_path": "soccer/match/_/gameId/{event_id}",
        "boxscore_path": "soccer/matchstats/_/gameId/{event_id}",
        "backtest_priority": 2,
    },
    "MLS": {
        "sport": "soccer",
        "espn_league": "usa.1",
        "odds_key": "soccer_usa_mls",
        "gamecast_path": "soccer/match/_/gameId/{event_id}",
        "boxscore_path": "soccer/matchstats/_/gameId/{event_id}",
        "backtest_priority": 3,
    },
    "UFC": {
        "sport": "mma",
        "espn_league": "ufc",
        "odds_key": "mma_mixed_martial_arts",
        "gamecast_path": "mma/fightcenter/_/id/{event_id}",
        "boxscore_path": "mma/fightcenter/_/id/{event_id}",
        "backtest_priority": 4,
    },
    "PFL": {
        "sport": "mma",
        "espn_league": "pfl",
        "odds_key": "mma_mixed_martial_arts",
        "gamecast_path": "mma/fightcenter/_/id/{event_id}",
        "boxscore_path": "mma/fightcenter/_/id/{event_id}",
        "backtest_priority": 4,
    },
}


def espn_urls_for_game(league: str, event_id: str) -> Dict[str, str]:
    cfg = LEAGUE_CONFIG.get(str(league or "").upper())
    eid = str(event_id or "").strip()
    if not cfg or not eid:
        return {"gamecast": "", "boxscore": "", "summary_api": ""}
    sport = cfg["sport"]
    espn_lg = cfg["espn_league"]
    return {
        "gamecast": f"https://www.espn.com/{cfg['gamecast_path'].format(event_id=eid)}",
        "boxscore": f"https://www.espn.com/{cfg['boxscore_path'].format(event_id=eid)}",
        "summary_api": (
            f"https://site.api.espn.com/apis/site/v2/sports/{sport}/{espn_lg}/summary?event={eid}"
        ),
    }


def espn_scoreboard_url(league: str, yyyymmdd: str) -> Optional[str]:
    cfg = LEAGUE_CONFIG.get(str(league or "").upper())
    if not cfg:
        return None
    base = (
        f"https://site.api.espn.com/apis/site/v2/sports/"
        f"{cfg['sport']}/{cfg['espn_league']}/scoreboard"
    )
    params = f"dates={yyyymmdd}&limit=250"
    if league.upper() in ("NCAAB", "NCAAW"):
        params += "&groups=50"
    elif league.upper() == "NCAAF":
        params += "&groups=80"
    return f"{base}?{params}"


# --- DATE & TIME HELPERS ---


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def now_et() -> datetime:
    return now_utc().astimezone(ET_TZ)


def iso_utc(dt: Optional[datetime] = None) -> str:
    return (dt or now_utc()).strftime("%Y-%m-%dT%H:%M:%SZ")


def et_date_str(days_offset: int = 0) -> str:
    return (now_et() + timedelta(days=days_offset)).strftime("%Y-%m-%d")


def parse_iso_date(date_str: str) -> Optional[datetime]:
    try:
        return datetime.strptime(str(date_str).strip()[:10], "%Y-%m-%d")
    except Exception:
        return None


# --- SAFE JSON I/O (WITH COMPACT MODE FOR LARGE ARCHIVES) ---


def load_json(path: Path, default: Any = None) -> Any:
    if not path.exists():
        return default
    try:
        with path.open("r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return default


def serialized_json_bytes(payload: Any, *, compact: bool = False) -> int:
    """Measure exact UTF-8 serialized byte footprint of a JSON payload before persistence."""
    try:
        if compact:
            raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
        else:
            raw = json.dumps(payload, indent=2, ensure_ascii=False)
        return len(raw.encode("utf-8")) + 1
    except Exception:
        return 0


def save_json(path: Path, payload: Any, *, compact: Optional[bool] = None) -> None:
    """Atomically write JSON; automatically uses compact encoding for large archive artifacts."""
    use_compact = (path.name in COMPACT_JSON_FILENAMES) if compact is None else bool(compact)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        if use_compact:
            json.dump(payload, fh, separators=(",", ":"), ensure_ascii=False)
        else:
            json.dump(payload, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    os.replace(tmp_path, path)


# --- HTTP CLIENT (STDLIB, RETRY-SAFE, ZERO PIP DEPENDENCIES) ---


def fetch_json(
    url: str,
    timeout: int = 12,
    retries: int = 2,
    headers: Optional[Dict[str, str]] = None,
) -> Tuple[Optional[Any], Optional[str]]:
    req_headers = {
        "User-Agent": "AlignIQ-Council/2.2 (+https://github.com/levaun2024/AlignIQ)",
        "Accept": "application/json",
        **(headers or {}),
    }
    last_err: Optional[str] = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=req_headers, method="GET")
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                return json.loads(raw), None
        except urllib.error.HTTPError as exc:
            last_err = f"HTTP {exc.code}: {exc.reason}"
            if exc.code in (400, 401, 403, 404):
                break
        except Exception as exc:
            last_err = str(exc)
        if attempt < retries:
            time.sleep(0.45 * (attempt + 1))
    return None, last_err


# --- ZERO RAW-ID & PLACEHOLDER GUARDRAILS ---

RAW_ID_PATTERNS = (
    re.compile(r"^game\s*#?\s*\d+$", re.IGNORECASE),
    re.compile(r"^event\s*#?\s*\d+$", re.IGNORECASE),
    re.compile(r"^\d{5,}$"),
    re.compile(r"^(home|away|tbd|unknown|n/a|null|none|undefined)$", re.IGNORECASE),
    re.compile(r"^pick:\s*(home|away)$", re.IGNORECASE),
)


def is_raw_id_or_placeholder(value: Any) -> bool:
    if value is None:
        return True
    text = str(value).strip()
    if not text or len(text) < 2:
        return True
    for pat in RAW_ID_PATTERNS:
        if pat.match(text):
            return True
    if "undefined" in text.lower() or "game #" in text.lower():
        return True
    return False


# --- 4-CIPHER GEMATRIA & DAILY NUMEROLOGY ENGINE ---


def _reduce_digit(n: int) -> int:
    n = abs(int(n))
    while n > 9 and n not in (11, 22, 33):
        n = sum(int(ch) for ch in str(n))
    return n


def compute_gematria_ciphers(text: str) -> Dict[str, int]:
    """Compute the 4 canonical AlignIQ ciphers: Ordinal, Reduction, Reverse Ordinal, Reverse Reduction."""
    clean = re.sub(r"[^A-Za-z]", "", str(text or "")).upper()
    ordinal = 0
    reduction = 0
    rev_ordinal = 0
    rev_reduction = 0

    for ch in clean:
        pos = ord(ch) - 64  # A=1..Z=26
        rpos = 27 - pos     # A=26..Z=1
        ordinal += pos
        reduction += ((pos - 1) % 9) + 1
        rev_ordinal += rpos
        rev_reduction += ((rpos - 1) % 9) + 1

    return {
        "ordinal": ordinal,
        "reduction": reduction,
        "reverse_ordinal": rev_ordinal,
        "reverse_reduction": rev_reduction,
    }


def compute_date_numerology(date_str: str) -> Dict[str, Any]:
    """Generate daily numerology targets for YYYY-MM-DD."""
    dt = parse_iso_date(date_str) or now_et()
    m, d, y = dt.month, dt.day, dt.year
    y_short = y % 100
    y_digits = sum(int(c) for c in str(y))
    m_digits = sum(int(c) for c in str(m))
    d_digits = sum(int(c) for c in str(d))
    day_of_year = dt.timetuple().tm_yday
    days_left = (366 if (y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)) else 365) - day_of_year

    full_sum = m + d + (y // 100) + y_short
    short_sum = m + d + y_short
    reduced_sum = m_digits + d_digits + y_digits
    life_path = _reduce_digit(reduced_sum)

    targets = sorted(
        {
            full_sum,
            short_sum,
            reduced_sum,
            life_path,
            day_of_year,
            days_left,
            m + d,
        }
    )
    return {
        "date": dt.strftime("%Y-%m-%d"),
        "full_sum": full_sum,
        "short_sum": short_sum,
        "reduced_sum": reduced_sum,
        "life_path": life_path,
        "day_of_year": day_of_year,
        "days_left": days_left,
        "targets": targets,
    }


def score_team_gematria(team_name: str, date_str: str, venue: str = "") -> Dict[str, Any]:
    """Score a team name against daily numerology targets across all 4 ciphers (0-100)."""
    ciphers = compute_gematria_ciphers(team_name)
    dm = compute_date_numerology(date_str)
    target_set = set(dm["targets"])

    matches: List[Dict[str, Any]] = []
    score = 18.0  # neutral baseline

    for cipher_name, val in ciphers.items():
        red_val = _reduce_digit(val)
        if val in target_set:
            score += 24.0
            matches.append({"cipher": cipher_name, "value": val, "match_type": "exact"})
        elif red_val in target_set:
            score += 11.0
            matches.append({"cipher": cipher_name, "value": val, "reduced": red_val, "match_type": "reduced"})

    if venue:
        v_ciphers = compute_gematria_ciphers(venue)
        for cname, vval in v_ciphers.items():
            if vval == ciphers.get(cname):
                score += 10.0
                matches.append({"cipher": cname, "value": vval, "match_type": "venue_mirror"})

    final_score = min(100.0, round(score, 1))
    return {
        "score": final_score,
        "ciphers": ciphers,
        "matches": matches,
        "date_targets": dm["targets"],
    }


# --- SECRET LEAK PATTERNS (JULIAN HAYES / SECURITY & GOV) ---
SECRET_LEAK_PATTERNS = (
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"AIza[0-9A-Za-z\-_]{30,}"),
    re.compile(r"sk-[A-Za-z0-9]{20,}"),
    re.compile(r"Bearer\s+[A-Za-z0-9\-_.]{20,}"),
    re.compile(r"apiKey=[a-f0-9]{24,}", re.IGNORECASE),
)