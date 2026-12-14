# scoring_engine.py — AlignIQ Canonical Quantitative Scoring Engine (v2.3)
# Single source of truth for backend grading, 500+ game backtests, dual-mode per-sport weights,
# per-sport outcome-driving factor profiles, audited 4-cipher Gematria + Date Numerology,
# 3-way soccer no-vig math, fee-adjusted exchange EV, and Esports support.
# Mirrored 1-to-1 with scoring_engine.js for zero frontend/backend drift.

import math
import re
from typing import Any, Dict, List, Optional

ENGINE_VERSION: str = "aligniq-v2.3"

# --- CORE 2-PILLAR WEIGHTS (DEFAULT COMMERCIAL MODE — 0% GEMATRIA) ---
DEFAULT_WEIGHTS: Dict[str, int] = {
    "gem": 0,
    "h2h": 64,
    "ros": 36,
}

LEAGUE_WEIGHTS: Dict[str, Dict[str, int]] = {
    "NBA":      {"gem": 0, "h2h": 62, "ros": 38},
    "NFL":      {"gem": 0, "h2h": 66, "ros": 34},
    "MLB":      {"gem": 0, "h2h": 64, "ros": 36},
    "WNBA":     {"gem": 0, "h2h": 64, "ros": 36},
    "UFC":      {"gem": 0, "h2h": 68, "ros": 32},
    "PFL":      {"gem": 0, "h2h": 68, "ros": 32},
    "BOXING":   {"gem": 0, "h2h": 72, "ros": 28},
    "BKFC":     {"gem": 0, "h2h": 68, "ros": 32},
    "NHL":      {"gem": 0, "h2h": 58, "ros": 42},
    "EPL":      {"gem": 0, "h2h": 60, "ros": 40},
    "MLS":      {"gem": 0, "h2h": 60, "ros": 40},
    "UCL":      {"gem": 0, "h2h": 60, "ros": 40},
    "NCAAF":    {"gem": 0, "h2h": 68, "ros": 32},
    "NCAAB":    {"gem": 0, "h2h": 64, "ros": 36},
    "NCAAW":    {"gem": 0, "h2h": 62, "ros": 38},
    "TENNIS":   {"gem": 0, "h2h": 66, "ros": 34},
    "ESPORTS":  {"gem": 0, "h2h": 62, "ros": 38},
    "LOL":      {"gem": 0, "h2h": 64, "ros": 36},
    "CS2":      {"gem": 0, "h2h": 60, "ros": 40},
    "VALORANT": {"gem": 0, "h2h": 60, "ros": 40},
    "DOTA2":    {"gem": 0, "h2h": 62, "ros": 38},
    "COD":      {"gem": 0, "h2h": 60, "ros": 40},
    "RL":       {"gem": 0, "h2h": 60, "ros": 40},
    "TT":       {"gem": 0, "h2h": 64, "ros": 36},
    "BAD":      {"gem": 0, "h2h": 64, "ros": 36},
    "SERIE_A":  {"gem": 0, "h2h": 60, "ros": 40},
    "LA_LIGA":  {"gem": 0, "h2h": 60, "ros": 40},
    "BUNDESLIGA": {"gem": 0, "h2h": 60, "ros": 40},
    "LIGUE_1":  {"gem": 0, "h2h": 60, "ros": 40},
    "LIGA_MX":  {"gem": 0, "h2h": 60, "ros": 40},
    "PGA":      {"gem": 0, "h2h": 62, "ros": 38},
    "EUROGOLF": {"gem": 0, "h2h": 62, "ros": 38},
    "CRICKET":  {"gem": 0, "h2h": 62, "ros": 38},
    "NBA1Q":    {"gem": 0, "h2h": 60, "ros": 40},
    "NFL1H":    {"gem": 0, "h2h": 64, "ros": 36},
    "NFL1Q":    {"gem": 0, "h2h": 62, "ros": 38},
}

# --- ALTERNATIVE SIGNALS 3-PILLAR WEIGHTS (WHEN GEMATRIA LAB IS TOGGLED ON) ---
ALT_DEFAULT_WEIGHTS: Dict[str, int] = {
    "gem": 6,
    "h2h": 60,
    "ros": 34,
}

ALT_LEAGUE_WEIGHTS: Dict[str, Dict[str, int]] = {
    "NBA":      {"gem": 8, "h2h": 58, "ros": 34},
    "NFL":      {"gem": 6, "h2h": 62, "ros": 32},
    "MLB":      {"gem": 6, "h2h": 60, "ros": 34},
    "WNBA":     {"gem": 6, "h2h": 60, "ros": 34},
    "UFC":      {"gem": 8, "h2h": 62, "ros": 30},
    "PFL":      {"gem": 8, "h2h": 62, "ros": 30},
    "BOXING":   {"gem": 6, "h2h": 68, "ros": 26},
    "BKFC":     {"gem": 6, "h2h": 64, "ros": 30},
    "NHL":      {"gem": 6, "h2h": 55, "ros": 39},
    "EPL":      {"gem": 6, "h2h": 56, "ros": 38},
    "MLS":      {"gem": 6, "h2h": 56, "ros": 38},
    "UCL":      {"gem": 6, "h2h": 56, "ros": 38},
    "NCAAF":    {"gem": 4, "h2h": 64, "ros": 32},
    "NCAAB":    {"gem": 6, "h2h": 64, "ros": 30},
    "NCAAW":    {"gem": 4, "h2h": 62, "ros": 34},
    "TENNIS":   {"gem": 4, "h2h": 64, "ros": 32},
    "ESPORTS":  {"gem": 4, "h2h": 60, "ros": 36},
    "LOL":      {"gem": 4, "h2h": 62, "ros": 34},
    "CS2":      {"gem": 4, "h2h": 58, "ros": 38},
    "VALORANT": {"gem": 4, "h2h": 58, "ros": 38},
    "DOTA2":    {"gem": 4, "h2h": 60, "ros": 36},
    "COD":      {"gem": 4, "h2h": 58, "ros": 38},
    "RL":       {"gem": 4, "h2h": 58, "ros": 38},
    "TT":       {"gem": 4, "h2h": 62, "ros": 34},
    "BAD":      {"gem": 4, "h2h": 62, "ros": 34},
    "SERIE_A":  {"gem": 6, "h2h": 56, "ros": 38},
    "LA_LIGA":  {"gem": 6, "h2h": 56, "ros": 38},
    "BUNDESLIGA": {"gem": 6, "h2h": 56, "ros": 38},
    "LIGUE_1":  {"gem": 6, "h2h": 56, "ros": 38},
    "LIGA_MX":  {"gem": 6, "h2h": 56, "ros": 38},
    "PGA":      {"gem": 4, "h2h": 60, "ros": 36},
    "EUROGOLF": {"gem": 4, "h2h": 60, "ros": 36},
    "CRICKET":  {"gem": 4, "h2h": 60, "ros": 36},
    "NBA1Q":    {"gem": 6, "h2h": 58, "ros": 36},
    "NFL1H":    {"gem": 6, "h2h": 60, "ros": 34},
    "NFL1Q":    {"gem": 6, "h2h": 58, "ros": 36},
}

DEFAULT_RUNTIME_TUNABLES: Dict[str, Any] = {
    "l5_weight": 0.25,
    "injury_out_penalty": 3.0,
    "injury_cap": 12.0,
    "b2b_penalty": 6.5,
    "apex_threshold": 80,
}

# --- PER-SPORT OUTCOME-DRIVING FACTOR PROFILES (ROS / FUNDAMENTALS PILLAR) ---
SPORT_FACTOR_PROFILES: Dict[str, Dict[str, Any]] = {
    "DEFAULT": {
        "profile_key": "DEFAULT",
        "weights": {"season_eff": 0.45, "split": 0.25, "l5": 0.20, "margin": 0.10, "matchup_edge": 0.0},
        "margin_scale": 12.0,
        "home_bonus": 3.0,
        "b2b_penalty": 6.5,
        "injury_out_penalty": 3.0,
        "injury_cap": 12.0,
        "neutral_venue": False,
        "matchup_edge_label": "Matchup Context Edge",
    },
    "BASKETBALL_PRO": {
        "profile_key": "BASKETBALL_PRO",
        "weights": {"season_eff": 0.28, "split": 0.16, "l5": 0.22, "margin": 0.20, "matchup_edge": 0.14},
        "margin_scale": 10.0,
        "home_bonus": 3.2,
        "b2b_penalty": 7.5,
        "injury_out_penalty": 3.8,
        "injury_cap": 14.0,
        "neutral_venue": False,
        "matchup_edge_label": "Pace & Lineup Matchup",
    },
    "BASKETBALL_COLLEGE": {
        "profile_key": "BASKETBALL_COLLEGE",
        "weights": {"season_eff": 0.32, "split": 0.18, "l5": 0.18, "margin": 0.22, "matchup_edge": 0.10},
        "margin_scale": 14.0,
        "home_bonus": 4.0,
        "b2b_penalty": 4.5,
        "injury_out_penalty": 3.0,
        "injury_cap": 11.0,
        "neutral_venue": False,
        "matchup_edge_label": "Tempo & Rotation Depth",
    },
    "FOOTBALL": {
        "profile_key": "FOOTBALL",
        "weights": {"season_eff": 0.26, "split": 0.12, "l5": 0.16, "margin": 0.26, "matchup_edge": 0.20},
        "margin_scale": 12.0,
        "home_bonus": 2.6,
        "b2b_penalty": 5.0,
        "injury_out_penalty": 4.2,
        "injury_cap": 16.0,
        "neutral_venue": False,
        "matchup_edge_label": "QB, Trenches & Weather Edge",
    },
    "BASEBALL": {
        "profile_key": "BASEBALL",
        "weights": {"season_eff": 0.22, "split": 0.14, "l5": 0.16, "margin": 0.18, "matchup_edge": 0.30},
        "margin_scale": 2.5,
        "home_bonus": 2.2,
        "b2b_penalty": 3.5,
        "injury_out_penalty": 2.5,
        "injury_cap": 10.0,
        "neutral_venue": False,
        "matchup_edge_label": "Starting Pitcher & Bullpen Edge",
    },
    "HOCKEY": {
        "profile_key": "HOCKEY",
        "weights": {"season_eff": 0.22, "split": 0.14, "l5": 0.18, "margin": 0.20, "matchup_edge": 0.26},
        "margin_scale": 1.8,
        "home_bonus": 2.5,
        "b2b_penalty": 7.0,
        "injury_out_penalty": 3.0,
        "injury_cap": 12.0,
        "neutral_venue": False,
        "matchup_edge_label": "Goalie & Special Teams (PP/PK)",
    },
    "COMBAT": {
        "profile_key": "COMBAT",
        "weights": {"season_eff": 0.24, "split": 0.0, "l5": 0.26, "margin": 0.14, "matchup_edge": 0.36},
        "margin_scale": 10.0,
        "home_bonus": 0.0,
        "b2b_penalty": 4.0,
        "injury_out_penalty": 3.0,
        "injury_cap": 10.0,
        "neutral_venue": True,
        "matchup_edge_label": "Fight IQ, Reach/Age & Weight Cut",
    },
    "SOCCER": {
        "profile_key": "SOCCER",
        "weights": {"season_eff": 0.26, "split": 0.24, "l5": 0.18, "margin": 0.20, "matchup_edge": 0.12},
        "margin_scale": 1.5,
        "home_bonus": 4.2,
        "b2b_penalty": 5.5,
        "injury_out_penalty": 2.8,
        "injury_cap": 11.0,
        "neutral_venue": False,
        "matchup_edge_label": "xG & Fixture Congestion Edge",
    },
    "TENNIS": {
        "profile_key": "TENNIS",
        "weights": {"season_eff": 0.24, "split": 0.0, "l5": 0.24, "margin": 0.18, "matchup_edge": 0.34},
        "margin_scale": 6.0,
        "home_bonus": 0.0,
        "b2b_penalty": 6.0,
        "injury_out_penalty": 3.5,
        "injury_cap": 10.0,
        "neutral_venue": True,
        "matchup_edge_label": "Surface Form & H2H Edge",
    },
    "ESPORTS": {
        "profile_key": "ESPORTS",
        "weights": {"season_eff": 0.20, "split": 0.0, "l5": 0.28, "margin": 0.20, "matchup_edge": 0.32},
        "margin_scale": 4.0,
        "home_bonus": 0.0,
        "b2b_penalty": 4.0,
        "injury_out_penalty": 3.5,
        "injury_cap": 12.0,
        "neutral_venue": True,
        "matchup_edge_label": "Map Pool, Patch Form & H2H Edge",
    },
    "GOLF": {
        "profile_key": "GOLF",
        "weights": {"season_eff": 0.24, "split": 0.0, "l5": 0.26, "margin": 0.16, "matchup_edge": 0.34},
        "margin_scale": 6.0,
        "home_bonus": 0.0,
        "b2b_penalty": 3.5,
        "injury_out_penalty": 3.0,
        "injury_cap": 10.0,
        "neutral_venue": True,
        "matchup_edge_label": "Course Fit, Strokes Gained & Form",
    },
    "CRICKET": {
        "profile_key": "CRICKET",
        "weights": {"season_eff": 0.26, "split": 0.14, "l5": 0.22, "margin": 0.16, "matchup_edge": 0.22},
        "margin_scale": 10.0,
        "home_bonus": 2.4,
        "b2b_penalty": 4.0,
        "injury_out_penalty": 3.0,
        "injury_cap": 10.0,
        "neutral_venue": False,
        "matchup_edge_label": "Pitch, Toss & Batting/Bowling Depth",
    },
}

LEAGUE_TO_PROFILE: Dict[str, str] = {
    "NBA": "BASKETBALL_PRO",
    "WNBA": "BASKETBALL_PRO",
    "NCAAB": "BASKETBALL_COLLEGE",
    "NCAAW": "BASKETBALL_COLLEGE",
    "NFL": "FOOTBALL",
    "NCAAF": "FOOTBALL",
    "MLB": "BASEBALL",
    "NHL": "HOCKEY",
    "UFC": "COMBAT",
    "PFL": "COMBAT",
    "BOXING": "COMBAT",
    "BKFC": "COMBAT",
    "EPL": "SOCCER",
    "MLS": "SOCCER",
    "UCL": "SOCCER",
    "SOCCER": "SOCCER",
    "TENNIS": "TENNIS",
    "ESPORTS": "ESPORTS",
    "LOL": "ESPORTS",
    "CS2": "ESPORTS",
    "VALORANT": "ESPORTS",
    "DOTA2": "ESPORTS",
    "COD": "ESPORTS",
    "RL": "ESPORTS",
    "TT": "TENNIS",
    "BAD": "TENNIS",
    "SERIE_A": "SOCCER",
    "LA_LIGA": "SOCCER",
    "BUNDESLIGA": "SOCCER",
    "LIGUE_1": "SOCCER",
    "LIGA_MX": "SOCCER",
    "PGA": "GOLF",
    "EUROGOLF": "GOLF",
    "CRICKET": "CRICKET",
    "NBA1Q": "BASKETBALL_PRO",
    "NFL1H": "FOOTBALL",
    "NFL1Q": "FOOTBALL",
}

THREE_WAY_LEAGUES = frozenset({"EPL", "MLS", "UCL", "SOCCER", "SERIE_A", "LA_LIGA", "BUNDESLIGA", "LIGUE_1", "LIGA_MX"})
ESPORTS_LEAGUES = frozenset({"ESPORTS", "LOL", "CS2", "VALORANT", "DOTA2", "COD", "RL"})
MASTER_NUMBERS = frozenset({11, 22, 33})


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


def get_sport_factor_profile(league: Optional[str] = None) -> Dict[str, Any]:
    """Return the canonical outcome-driving factor profile for a league."""
    lg = str(league or "").upper().strip()
    prof_key = LEAGUE_TO_PROFILE.get(lg, "DEFAULT")
    base = SPORT_FACTOR_PROFILES.get(prof_key, SPORT_FACTOR_PROFILES["DEFAULT"])
    return {
        "profile_key": base["profile_key"],
        "weights": dict(base["weights"]),
        "margin_scale": float(base["margin_scale"]),
        "home_bonus": float(base["home_bonus"]),
        "b2b_penalty": float(base["b2b_penalty"]),
        "injury_out_penalty": float(base["injury_out_penalty"]),
        "injury_cap": float(base["injury_cap"]),
        "neutral_venue": bool(base["neutral_venue"]),
        "matchup_edge_label": str(base["matchup_edge_label"]),
    }


def _strip_gem_proportionally(vec: Dict[str, float]) -> Dict[str, float]:
    """Redistribute any residual Gematria weight proportionally into H2H and ROS for Core 2-Pillar mode."""
    h2h = max(0.0, float(vec.get("h2h", 64.0)))
    ros = max(0.0, float(vec.get("ros", 36.0)))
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
      1. Explicit `overrides`
      2. `league_overrides[league]`
      3. Built-in per-league table (`ALT_LEAGUE_WEIGHTS` if use_gematria else `LEAGUE_WEIGHTS`)
      4. `global_fallback`
      5. Built-in global defaults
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


# --- CANONICAL 4-CIPHER GEMATRIA & DATE NUMEROLOGY ENGINE (ACTUAL RULES) ---


def clean_gematria_text(text: Any) -> str:
    """Retain strictly A-Z letters for classical English Gematria ciphers."""
    return re.sub(r"[^A-Z]", "", str(text or "").upper())


def reduce_to_root(num: Any, *, keep_masters: bool = True) -> int:
    """Pythagorean digit reduction preserving Master Numbers (11, 22, 33) when keep_masters=True."""
    val = abs(int(js_round(to_num(num, 0) or 0)))
    while val > 9:
        if keep_masters and val in MASTER_NUMBERS:
            break
        val = sum(int(ch) for ch in str(val))
    return val


def compute_gematria_ciphers(text: Any) -> Dict[str, Any]:
    """
    Compute the 4 canonical English Gematria ciphers:
      - English Ordinal:        A=1 .. Z=26
      - Full Reduction (Pyth.): ((ord - 1) % 9) + 1  (A-I=1-9, J-R=1-9, S-Z=1-8)
      - Reverse Ordinal:        Z=1 .. A=26          (27 - ord)
      - Reverse Full Reduction: ((rev_ord - 1) % 9) + 1
    """
    clean = clean_gematria_text(text)
    eng_ord = 0
    full_red = 0
    rev_ord = 0
    rev_red = 0

    for ch in clean:
        o = ord(ch) - 64
        r = 27 - o
        eng_ord += o
        full_red += ((o - 1) % 9) + 1
        rev_ord += r
        rev_red += ((r - 1) % 9) + 1

    return {
        "clean_text": clean,
        "letter_count": len(clean),
        "english_ordinal": eng_ord,
        "full_reduction": full_red,
        "reverse_ordinal": rev_ord,
        "reverse_full_reduction": rev_red,
        "roots": {
            "english_ordinal": reduce_to_root(eng_ord, keep_masters=True),
            "full_reduction": reduce_to_root(full_red, keep_masters=True),
            "reverse_ordinal": reduce_to_root(rev_ord, keep_masters=True),
            "reverse_full_reduction": reduce_to_root(rev_red, keep_masters=True),
        },
    }


def _is_leap_year(year: int) -> bool:
    return (year % 4 == 0 and year % 100 != 0) or (year % 400 == 0)


def compute_date_numerology(date_str: Any) -> Dict[str, Any]:
    """
    Compute standard Gematria date numerology from YYYY-MM-DD (timezone-independent):
      - full_date_num:   M + D + Century + YY   (e.g. 12 + 12 + 20 + 26 = 70)
      - short_date_num:  M + D + YY             (e.g. 12 + 12 + 26 = 50)
      - digit_sum:       sum of digits(M,D,YYYY)(e.g. 1+2+1+2+2+0+2+6 = 16)
      - short_digit_sum: sum of digits(M,D,YY)  (e.g. 1+2+1+2+2+6 = 14)
      - life_path:       Pythagorean root of digit_sum (preserving 11, 22, 33)
      - day_of_year / days_remaining
    """
    m = re.match(r"^\s*(\d{4})-(\d{1,2})-(\d{1,2})", str(date_str or ""))
    if not m:
        return {
            "valid": False,
            "date": str(date_str or ""),
            "full_date_num": 0,
            "short_date_num": 0,
            "digit_sum": 0,
            "short_digit_sum": 0,
            "life_path": 0,
            "day_of_year": 0,
            "days_remaining": 0,
        }

    year = int(m.group(1))
    month = int(m.group(2))
    day = int(m.group(3))
    century = year // 100
    short_year = year % 100

    full_date_num = month + day + century + short_year
    short_date_num = month + day + short_year
    digit_sum = sum(int(ch) for ch in f"{month}{day}{year}")
    short_digit_sum = sum(int(ch) for ch in f"{month}{day}{short_year:02d}")
    life_path = reduce_to_root(digit_sum, keep_masters=True)

    month_days = [31, 29 if _is_leap_year(year) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    clamped_month = max(1, min(12, month))
    day_of_year = sum(month_days[: clamped_month - 1]) + day
    total_days = 366 if _is_leap_year(year) else 365
    days_remaining = max(0, total_days - day_of_year)

    return {
        "valid": True,
        "date": f"{year:04d}-{month:02d}-{day:02d}",
        "full_date_num": full_date_num,
        "short_date_num": short_date_num,
        "digit_sum": digit_sum,
        "short_digit_sum": short_digit_sum,
        "life_path": life_path,
        "day_of_year": day_of_year,
        "days_remaining": days_remaining,
    }


def compute_gematria_alignment(
    name: Any,
    date_str: Any,
    venue_name: Any = "",
) -> Dict[str, Any]:
    """
    Score verifiable 4-cipher alignments against game date numerology & venue echoes (0-100).
    Returns complete cipher totals, date numbers, and exact matched rules for Signals tab transparency.
    """
    ciphers = compute_gematria_ciphers(name)
    date_num = compute_date_numerology(date_str)
    venue_ciphers = compute_gematria_ciphers(venue_name) if str(venue_name or "").strip() else None

    if not ciphers["clean_text"] or not date_num["valid"]:
        return {
            "name": str(name or ""),
            "ciphers": ciphers,
            "date_numerology": date_num,
            "matches": [],
            "score": 0.0,
        }

    cipher_pairs = [
        ("English Ordinal", ciphers["english_ordinal"]),
        ("Full Reduction", ciphers["full_reduction"]),
        ("Reverse Ordinal", ciphers["reverse_ordinal"]),
        ("Reverse Full Reduction", ciphers["reverse_full_reduction"]),
    ]

    date_targets = [
        ("Full Date Numerology", date_num["full_date_num"], 26.0),
        ("Short Date Numerology", date_num["short_date_num"], 24.0),
        ("Date Digit Sum", date_num["digit_sum"], 20.0),
        ("Short Date Digit Sum", date_num["short_digit_sum"], 18.0),
        ("Day of Year", date_num["day_of_year"], 22.0),
        ("Days Remaining", date_num["days_remaining"], 18.0),
    ]

    matches: List[Dict[str, Any]] = []
    score = 0.0

    # 1. Exact 4-cipher to Date Numerology hits
    for c_label, c_val in cipher_pairs:
        for d_label, d_val, pts in date_targets:
            if c_val > 0 and c_val == d_val:
                score += pts
                matches.append(
                    {
                        "type": "DATE_EXACT",
                        "cipher": c_label,
                        "value": c_val,
                        "target": d_label,
                        "points": pts,
                    }
                )

    # 2. Life Path Root Resonance (only count once per unique matching cipher root)
    lp = date_num["life_path"]
    root_hits = 0
    for c_key, c_label in (
        ("english_ordinal", "English Ordinal"),
        ("full_reduction", "Full Reduction"),
        ("reverse_ordinal", "Reverse Ordinal"),
        ("reverse_full_reduction", "Reverse Full Reduction"),
    ):
        r_val = ciphers["roots"][c_key]
        if lp > 0 and r_val == lp and root_hits < 2:
            pts = 10.0 if lp in MASTER_NUMBERS else 7.0
            score += pts
            root_hits += 1
            matches.append(
                {
                    "type": "LIFE_PATH_ROOT",
                    "cipher": c_label,
                    "value": r_val,
                    "target": f"Date Life Path ({lp})",
                    "points": pts,
                }
            )

    # 3. Master Number (11, 22, 33) exact cipher alignment
    for c_label, c_val in cipher_pairs:
        if c_val in MASTER_NUMBERS:
            score += 12.0
            matches.append(
                {
                    "type": "MASTER_NUMBER",
                    "cipher": c_label,
                    "value": c_val,
                    "target": f"Master Number {c_val}",
                    "points": 12.0,
                }
            )

    # 4. Venue 4-cipher exact echo (if venue provided)
    if venue_ciphers and venue_ciphers["clean_text"]:
        venue_vals = {
            venue_ciphers["english_ordinal"],
            venue_ciphers["full_reduction"],
            venue_ciphers["reverse_ordinal"],
            venue_ciphers["reverse_full_reduction"],
        }
        venue_hits = 0
        for c_label, c_val in cipher_pairs:
            if c_val > 0 and c_val in venue_vals and venue_hits < 2:
                score += 14.0
                venue_hits += 1
                matches.append(
                    {
                        "type": "VENUE_ECHO",
                        "cipher": c_label,
                        "value": c_val,
                        "target": f"Venue ({venue_name})",
                        "points": 14.0,
                    }
                )

    return {
        "name": str(name or ""),
        "ciphers": ciphers,
        "date_numerology": date_num,
        "matches": matches,
        "score": round_to(clamp(score, 0.0, 100.0), 1),
    }


# --- PER-SPORT OUTCOME-DRIVING FUNDAMENTAL / ROS COMPOSITE ---


def compute_sport_ros_breakdown(
    params: Optional[Dict[str, Any]],
    tunable_overrides: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Compute sport-specific Fundamental / ROS pillar score (10-95) with full factor-to-tab provenance.
    When `league` is supplied, uses that sport's dedicated SPORT_FACTOR_PROFILES weights and situational
    penalties; otherwise falls back cleanly to DEFAULT + runtime_tunables.
    """
    p = params if isinstance(params, dict) else {}
    league_raw = p.get("league")
    has_league = bool(str(league_raw or "").strip())
    profile = get_sport_factor_profile(league_raw if has_league else None)

    explicit_t = tunable_overrides if isinstance(tunable_overrides, dict) else {}
    t = get_runtime_tunables(explicit_t)

    # Allow explicit runtime overrides to supersede profile defaults when supplied
    has_l5_override = "l5_weight" in explicit_t or "l5Weight" in explicit_t
    has_b2b_override = "b2b_penalty" in explicit_t or "b2bPenalty" in explicit_t
    has_inj_override = "injury_out_penalty" in explicit_t or "injuryOutPenalty" in explicit_t
    has_cap_override = "injury_cap" in explicit_t or "injuryCap" in explicit_t

    b2b_pen = float(t["b2b_penalty"]) if (has_b2b_override or not has_league) else profile["b2b_penalty"]
    inj_pen = float(t["injury_out_penalty"]) if (has_inj_override or not has_league) else profile["injury_out_penalty"]
    inj_cap = float(t["injury_cap"]) if (has_cap_override or not has_league) else profile["injury_cap"]

    overall_raw = to_num(p.get("overall_pct", p.get("overallPct")), None)
    split_raw = to_num(p.get("split_pct", p.get("splitPct")), None)
    l5_raw = to_num(p.get("l5_pct", p.get("l5Pct")), None)
    net_margin = to_num(p.get("net_margin", p.get("netMargin")), None)
    matchup_edge_raw = to_num(p.get("matchup_edge", p.get("matchupEdge")), None)
    margin_scale = max(
        0.5,
        float(to_num(p.get("margin_scale", p.get("marginScale")), profile["margin_scale"]) or profile["margin_scale"]),
    )
    is_non_d1 = bool(p.get("is_non_d1", p.get("isNonD1", False)))
    is_home = bool(p.get("is_home", p.get("isHome", False)))
    is_combat = bool(p.get("is_combat", p.get("isCombat", False))) or profile["neutral_venue"]
    is_b2b = bool(p.get("is_b2b", p.get("isB2b", False)))

    base_pct = clamp(overall_raw, 0.0, 1.0) if overall_raw is not None else (0.18 if is_non_d1 else 0.50)

    w_map = dict(profile["weights"])
    if has_l5_override and not has_league:
        w_map["l5"] = float(t["l5_weight"])

    active_factors: List[Dict[str, Any]] = []

    def _add_factor(key: str, label: str, weight: float, norm_01: Optional[float], display_val: str) -> None:
        if weight > 0.0 and norm_01 is not None:
            active_factors.append(
                {
                    "key": key,
                    "label": label,
                    "base_weight": round_to(weight, 4),
                    "norm_01": round_to(clamp(norm_01, 0.0, 1.0), 4),
                    "display_value": display_val,
                }
            )

    _add_factor("season_eff", "Season Efficiency / Record", w_map["season_eff"], base_pct, f"{round_to(base_pct * 100.0, 1)}%")
    if split_raw is not None:
        s_val = clamp(split_raw, 0.0, 1.0)
        _add_factor("split", "Home / Away Split", w_map["split"], s_val, f"{round_to(s_val * 100.0, 1)}%")
    if l5_raw is not None:
        l5_val = clamp(l5_raw, 0.0, 1.0)
        _add_factor("l5", "Recent Form (L5)", w_map["l5"], l5_val, f"{round_to(l5_val * 100.0, 1)}%")
    if net_margin is not None:
        m_norm = clamp(0.5 + (float(net_margin) / margin_scale) * 0.5, 0.0, 1.0)
        _add_factor("margin", "Scoring / Margin Differential", w_map["margin"], m_norm, f"{net_margin:+.1f}")
    if matchup_edge_raw is not None:
        me_norm = clamp(float(matchup_edge_raw) / 100.0, 0.0, 1.0)
        _add_factor("matchup_edge", profile["matchup_edge_label"], w_map["matchup_edge"], me_norm, f"{round_to(me_norm * 100.0, 1)}")

    weight_sum = sum(f["base_weight"] for f in active_factors) or 1.0
    composite_01 = 0.0
    for f in active_factors:
        eff_w = f["base_weight"] / weight_sum
        f["effective_weight_pct"] = round_to(eff_w * 100.0, 1)
        f["contribution_pts"] = round_to(eff_w * f["norm_01"] * 58.0, 2)
        composite_01 += eff_w * f["norm_01"]

    score = 22.0 + composite_01 * 58.0

    home_adj = profile["home_bonus"] if (is_home and not is_combat) else 0.0
    b2b_adj = -b2b_pen if is_b2b else 0.0

    out_cnt = max(0.0, float(to_num(p.get("injury_out_count", p.get("injuryOutCount")), 0.0) or 0.0))
    doubt_cnt = max(0.0, float(to_num(p.get("injury_doubtful_count", p.get("injuryDoubtfulCount")), 0.0) or 0.0))
    raw_inj = out_cnt * inj_pen + doubt_cnt * (inj_pen * 0.4)
    inj_adj = -min(inj_cap, raw_inj)

    score += home_adj + b2b_adj + inj_adj
    final_score = round_to(clamp(score, 10.0, 95.0), 1)

    return {
        "score": final_score,
        "profile_key": profile["profile_key"],
        "league": str(league_raw or "DEFAULT").upper(),
        "factors": active_factors,
        "adjustments": {
            "home_bonus": round_to(home_adj, 2),
            "b2b_penalty": round_to(b2b_adj, 2),
            "injury_penalty": round_to(inj_adj, 2),
        },
    }


def compute_ros_score(
    params: Optional[Dict[str, Any]],
    tunable_overrides: Optional[Dict[str, Any]] = None,
) -> float:
    """Compute sport-aware ROS pillar score (10-95), matching scoring_engine.js 1-to-1."""
    return compute_sport_ros_breakdown(params, tunable_overrides)["score"]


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
    k = str(book_key or "").lower().strip()
    o = to_num(american_odds, None)
    if o is None or o == 0.0:
        return 0.0
    if "kalshi" in k:
        c = american_to_implied(o)
        return round_to(min(0.035, 0.07 * (1.0 - c)), 4)
    if any(ex in k for ex in ("betopenly", "novig", "polymarket", "prophetx", "limitless")):
        return 0.01
    return 0.0


def compute_exchange_ev_pct(
    fair_prob_01: Any,
    american_odds: Any,
    book_key: str = "",
) -> float:
    p = to_num(fair_prob_01, None)
    o = to_num(american_odds, None)
    if p is None or p <= 0.0 or p >= 1.0 or o is None or o == 0.0:
        return 0.0
    dec = american_to_decimal(o)
    fee_drag = compute_exchange_fee_drag(o, book_key)
    k = str(book_key or "").lower().strip()
    if "kalshi" in k:
        net_ev = (p * dec - 1.0) - fee_drag
    else:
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
    val = to_num(raw_h2h, 50.0)
    return clamp(((float(val) - 36.0) / 32.0) * 100.0, 0.0, 100.0)


def scale_gematria(raw_gem: Any) -> float:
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
        "sport_profile": get_sport_factor_profile(league)["profile_key"],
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
    """QA parity self-test confirming dual-mode weights, per-sport factor profiles, 4-cipher Gematria, Esports, and gating."""
    # 1. Core 2-Pillar league precedence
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
    assert nhl_core["sport_profile"] == "HOCKEY"
    assert nhl_core["pillar_leans"]["gem"] == "off"

    # 2. Esports & Alt-Signals 3-Pillar mode
    cs2_core = score_matchup(
        {"gem": 0, "h2h": 55, "ros": 68},
        {"gem": 0, "h2h": 45, "ros": 48},
        league="CS2",
        use_gematria=False,
    )
    assert cs2_core["weights_used"] == {"gem": 0.0, "h2h": 60.0, "ros": 40.0}
    assert cs2_core["sport_profile"] == "ESPORTS"

    ncaaw_alt = score_matchup(
        {"gem": 60, "h2h": 54, "ros": 70},
        {"gem": 18, "h2h": 46, "ros": 50},
        league="NCAAW",
        league_weights=ALT_LEAGUE_WEIGHTS,
        use_gematria=True,
    )
    assert ncaaw_alt["weights_used"] == {"gem": 4.0, "h2h": 62.0, "ros": 34.0}
    assert ncaaw_alt["mode"] == "alt_signals_3pillar"

    # 3. Per-sport outcome-driving ROS profiles
    combat_home = compute_ros_score({"league": "UFC", "overall_pct": 0.6, "is_home": True})
    combat_away = compute_ros_score({"league": "UFC", "overall_pct": 0.6, "is_home": False})
    assert combat_home == combat_away

    mlb_pitch = compute_sport_ros_breakdown({"league": "MLB", "overall_pct": 0.55, "matchup_edge": 85})
    assert mlb_pitch["profile_key"] == "BASEBALL"
    assert any(f["key"] == "matchup_edge" for f in mlb_pitch["factors"])

    injured_ros = compute_ros_score({"overall_pct": 0.6, "injury_out_count": 6})
    uninjured_ros = compute_ros_score({"overall_pct": 0.6, "injury_out_count": 0})
    assert round_to(uninjured_ros - injured_ros, 1) == DEFAULT_RUNTIME_TUNABLES["injury_cap"]

    non_d1_ros = compute_ros_score({"overall_pct": None, "is_non_d1": True})
    d1_str_ros = compute_ros_score({"overall_pct": 0.30, "is_home": True})
    assert non_d1_ros < d1_str_ros

    # 4. Audited 4-Cipher Gematria & Date Numerology exact test vectors
    hawks = compute_gematria_ciphers("Atlanta Hawks")
    assert hawks["english_ordinal"] == 131
    assert hawks["full_reduction"] == 32
    assert hawks["reverse_ordinal"] == 193
    assert hawks["reverse_full_reduction"] == 76
    assert reduce_to_root(22, keep_masters=True) == 22
    assert reduce_to_root(29, keep_masters=True) == 11

    d_num = compute_date_numerology("2026-12-12")
    assert d_num["valid"] is True
    assert d_num["full_date_num"] == 70
    assert d_num["short_date_num"] == 50
    assert d_num["digit_sum"] == 16
    assert d_num["short_digit_sum"] == 14
    assert d_num["life_path"] == 7
    assert d_num["day_of_year"] == 346
    assert d_num["days_remaining"] == 19

    # 5. Underdog Agreement Gate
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

    # 6. 2-way & 3-way soccer No-Vig & Fee-adjusted Exchange EV
    nv2 = compute_no_vig_probabilities(-110, -110)
    assert nv2["valid"] is True and nv2["home_prob"] == 0.5 and nv2["vig_pct"] > 0.0

    nv3_explicit = compute_no_vig_probabilities(-115, 265, 270)
    assert nv3_explicit["is_three_way"] is True and nv3_explicit["vig_pct"] > 0.0
    assert abs((nv3_explicit["home_prob"] + nv3_explicit["away_prob"] + nv3_explicit["draw_prob"]) - 1.0) < 0.01

    gross_ev = compute_ev_pct(0.58, -110)
    kalshi_ev = compute_exchange_ev_pct(0.58, -110, "kalshi")
    assert gross_ev > kalshi_ev
    assert is_playable_odds(-145) is True and is_playable_odds(-49900) is False


if __name__ == "__main__":
    run_self_test()
    print(f"{ENGINE_VERSION} self-test passed.")