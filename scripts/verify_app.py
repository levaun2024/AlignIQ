#!/usr/bin/env python3
"""
AlignIQ Automated Preflight Gate (scripts/verify_app.py)
Runs on every push/PR via .github/workflows/ci_preflight.yml to catch:
  1. JS syntax errors (node --check)
  2. Missing/wrong-case local assets in index.html, manifest.json & sw.js
  3. Broken cross-file module calls (AlignIQGateway, AlignIQScouting, AlignIQAudits, AlignIQScoring)
  4. True JS <-> Python scoring_engine parity (Core/Alt weights, Esports, Per-Sport Factor Profiles,
     4-Cipher Gematria + Date Numerology, 3-way No-Vig, and Fee-adjusted Exchange EV)
  5. JSON validity, algo_config engine_version alignment & retired file hygiene
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Set

REPO_ROOT = Path(__file__).resolve().parent.parent

JS_FILES = [
    "scoring_engine.js",
    "player_metrics.js",
    "app.js",
    "audit_analytics.js",
    "security.js",
    "sw.js",
]

OPTIONAL_JS_FILES = [
    "worker.js",
]

JSON_FILES = [
    "manifest.json",
    "algo_config.json",
    "owner_approvals.json",
]

RETIRED_FILES = [
    "owner_agents.py",
    "agent.py",
    "assistant.js",
    "maya.glb",
    ".github/workflows/aligniq-agent.yml",
]

errors: List[str] = []
warnings: List[str] = []


def read_text(rel: str) -> str:
    p = REPO_ROOT / rel
    if not p.exists():
        errors.append(f"Missing required file: {rel}")
        return ""
    return p.read_text(encoding="utf-8", errors="replace")


def check_js_syntax() -> None:
    for rel in JS_FILES:
        p = REPO_ROOT / rel
        if not p.exists():
            errors.append(f"Missing JS file: {rel}")
            continue
        res = subprocess.run(["node", "--check", str(p)], capture_output=True, text=True)
        if res.returncode != 0:
            errors.append(f"JS syntax error in {rel}:\n{res.stderr.strip()}")

    for rel in OPTIONAL_JS_FILES:
        p = REPO_ROOT / rel
        if not p.exists():
            continue
        res = subprocess.run(["node", "--check", str(p)], capture_output=True, text=True)
        if res.returncode != 0:
            errors.append(f"JS syntax error in {rel}:\n{res.stderr.strip()}")


def check_json_files() -> None:
    for rel in JSON_FILES:
        p = REPO_ROOT / rel
        if not p.exists():
            if rel == "owner_approvals.json":
                continue
            errors.append(f"Missing JSON file: {rel}")
            continue
        try:
            json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"Invalid JSON in {rel}: {exc}")


def check_case_sensitive_assets() -> None:
    """Verify every local ./asset referenced in index.html, manifest.json & sw.js exists with exact casing."""
    actual_entries: Dict[str, Set[str]] = {}
    for item in REPO_ROOT.rglob("*"):
        if ".git" in item.parts:
            continue
        parent_rel = str(item.parent.relative_to(REPO_ROOT))
        actual_entries.setdefault(parent_rel, set()).add(item.name)

    def assert_exact_exists(rel_path: str, source_file: str) -> None:
        clean = rel_path.split("?")[0].split("#")[0].lstrip("./").strip()
        if not clean or clean.endswith("/"):
            return
        target = Path(clean)
        parent = "." if str(target.parent) == "." else str(target.parent)
        if target.name not in actual_entries.get(parent, set()):
            errors.append(f"Asset not found (case-sensitive) '{clean}' referenced in {source_file}")

    html = read_text("index.html")
    for m in re.finditer(r'(?:src|href)=["\'](\./[^"\']+|[^"\':/]+\.(?:png|jpe?g|svg|ico|css|js|json)(?:\?[^"\']*)?)["\']', html):
        assert_exact_exists(m.group(1), "index.html")

    manifest_raw = read_text("manifest.json")
    if manifest_raw:
        try:
            manifest = json.loads(manifest_raw)
            for icon in manifest.get("icons", []):
                if isinstance(icon, dict) and icon.get("src"):
                    assert_exact_exists(icon["src"], "manifest.json")
        except Exception:
            pass

    sw = read_text("sw.js")
    for m in re.finditer(r"['\"](\./[^'\"]+)['\"]", sw):
        assert_exact_exists(m.group(1), "sw.js")


def check_cross_file_contracts() -> None:
    """Verify exported module APIs match every call site across frontend JS files."""
    app_js = read_text("app.js")
    audit_js = read_text("audit_analytics.js")
    metrics_js = read_text("player_metrics.js")
    security_js = read_text("security.js")

    # 1. Verify AlignIQScouting exports used by app.js
    scouting_exports: Set[str] = set()
    m_api = re.search(r"const\s+api\s*=\s*\{([\s\S]*?)\n\s*\};", metrics_js)
    if m_api:
        body = m_api.group(1)
        for key in re.findall(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?::|\(|,|$)", body, re.MULTILINE):
            scouting_exports.add(key)

    for called in set(re.findall(r"\b(?:Scouting|AlignIQScouting)\.([A-Za-z_][A-Za-z0-9_]*)\s*\(", app_js)):
        if scouting_exports and called not in scouting_exports:
            errors.append(f"app.js calls Scouting.{called}() which is not exported by player_metrics.js")

    # 2. Verify AlignIQGateway exports used by audit_analytics.js & app.js
    gateway_exports: Set[str] = set()
    m_gw = re.search(r"window\.AlignIQGateway\s*=\s*Object\.freeze\(\{([\s\S]*?)\}\);", security_js)
    if m_gw:
        for key in re.findall(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:", m_gw.group(1), re.MULTILINE):
            gateway_exports.add(key)

    for fname, src in (("audit_analytics.js", audit_js), ("app.js", app_js)):
        for called in set(re.findall(r"\bAlignIQGateway\.([A-Za-z_][A-Za-z0-9_]*)\s*\(", src)):
            if gateway_exports and called not in gateway_exports:
                errors.append(f"{fname} calls AlignIQGateway.{called}() which is not exported by security.js")

    # 3. Catch stale/removed global hooks
    for banned in ("ownerSaveApproval", "ownerDispatchWorkflow"):
        for fname, src in (("audit_analytics.js", audit_js), ("app.js", app_js)):
            if banned in src and f"window.{banned}" not in security_js:
                errors.append(f"{fname} references '{banned}' which is not defined in security.js (use AlignIQGateway)")

    # 4. Verify index.html script ordering & PWA meta tag
    html = read_text("index.html")
    if 'name="mobile-web-app-capable"' not in html:
        errors.append("index.html missing <meta name=\"mobile-web-app-capable\" content=\"yes\" />")
    if html.find("scoring_engine.js") == -1 or html.find("scoring_engine.js") > html.find("app.js"):
        errors.append("index.html must load scoring_engine.js before app.js")


def check_js_python_scoring_parity() -> None:
    """Run scoring_engine.py and scoring_engine.js on identical test cases and assert exact parity."""
    sys.path.insert(0, str(REPO_ROOT))
    import scoring_engine as se

    se.run_self_test()

    # Check algo_config.json engine_version alignment
    cfg_raw = read_text("algo_config.json")
    if cfg_raw:
        try:
            cfg = json.loads(cfg_raw)
            if cfg.get("engine_version") != se.ENGINE_VERSION:
                errors.append(
                    f"algo_config.json engine_version ({cfg.get('engine_version')}) != scoring_engine.py ({se.ENGINE_VERSION})"
                )
        except Exception:
            pass

    cases = [
        {
            "name": "nba_core_2pillar",
            "home": {"gem": 80, "h2h": 56, "ros": 64},
            "away": {"gem": 20, "h2h": 44, "ros": 48},
            "league": "NBA",
            "use_gematria": False,
        },
        {
            "name": "esports_cs2_core",
            "home": {"gem": 0, "h2h": 55, "ros": 68},
            "away": {"gem": 0, "h2h": 45, "ros": 48},
            "league": "CS2",
            "use_gematria": False,
        },
        {
            "name": "ncaaw_alt_3pillar",
            "home": {"gem": 65, "h2h": 53, "ros": 70},
            "away": {"gem": 18, "h2h": 47, "ros": 52},
            "league": "NCAAW",
            "use_gematria": True,
        },
        {
            "name": "dog_gate_block",
            "home": {"gem": 95, "h2h": 42, "ros": 90},
            "away": {"gem": 10, "h2h": 46, "ros": 30},
            "league": "NBA",
            "use_gematria": False,
        },
    ]

    ros_cases = [
        {"name": "mlb_pitcher", "league": "MLB", "overall_pct": 0.56, "split_pct": 0.61, "l5_pct": 0.60, "net_margin": 1.4, "matchup_edge": 82, "is_home": True},
        {"name": "nba_b2b", "league": "NBA", "overall_pct": 0.62, "l5_pct": 0.40, "net_margin": 4.2, "is_home": False, "is_b2b": True, "injury_out_count": 2},
        {"name": "ufc_neutral", "league": "UFC", "overall_pct": 0.72, "l5_pct": 0.80, "matchup_edge": 76, "is_home": True},
        {"name": "cs2_esports", "league": "CS2", "overall_pct": 0.65, "l5_pct": 0.80, "net_margin": 2.2, "matchup_edge": 74, "is_home": True},
    ]

    py_out = {
        "version": se.ENGINE_VERSION,
        "cases": [
            se.score_matchup(c["home"], c["away"], league=c["league"], use_gematria=c["use_gematria"])
            for c in cases
        ],
        "ros": [se.compute_sport_ros_breakdown(r) for r in ros_cases],
        "gem_ciphers": se.compute_gematria_ciphers("Atlanta Hawks"),
        "gem_date": se.compute_date_numerology("2026-12-12"),
        "gem_align": se.compute_gematria_alignment("Atlanta Hawks", "2026-12-12", "State Farm Arena"),
        "nv3": se.compute_no_vig_probabilities(-115, 265, 270),
        "kalshi_ev": se.compute_exchange_ev_pct(0.58, -110, "kalshi"),
    }

    node_script = f"""
    const fs = require('fs');
    const vm = require('vm');
    const sandbox = {{ window: {{}}, globalThis: {{}} }};
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(fs.readFileSync({json.dumps(str(REPO_ROOT / 'scoring_engine.js'))}, 'utf8'), sandbox);
    const S = sandbox.AlignIQScoring;
    const cases = {json.dumps(cases)};
    const rosCases = {json.dumps(ros_cases)};
    const out = {{
      version: S.ENGINE_VERSION,
      cases: cases.map(c => S.scoreMatchup(c.home, c.away, {{ league: c.league, useGematria: c.use_gematria }})),
      ros: rosCases.map(r => S.computeSportRosBreakdown(r)),
      gem_ciphers: S.computeGematriaCiphers('Atlanta Hawks'),
      gem_date: S.computeDateNumerology('2026-12-12'),
      gem_align: S.computeGematriaAlignment('Atlanta Hawks', '2026-12-12', 'State Farm Arena'),
      nv3: S.computeNoVigProbabilities(-115, 265, 270),
      kalshi_ev: S.computeExchangeEvPct(0.58, -110, 'kalshi')
    }};
    process.stdout.write(JSON.stringify(out));
    """
    res = subprocess.run(["node", "-e", node_script], capture_output=True, text=True)
    if res.returncode != 0:
        errors.append(f"Node parity runner failed:\n{res.stderr.strip()}")
        return

    js_out = json.loads(res.stdout)
    if py_out["version"] != js_out["version"]:
        errors.append(f"ENGINE_VERSION mismatch: py={py_out['version']} vs js={js_out['version']}")

    for idx, c in enumerate(cases):
        p = py_out["cases"][idx]
        j = js_out["cases"][idx]
        if (
            p["pick"] != j["pick"]
            or p["pregame_confidence"] != j["pregameConfidence"]
            or p["dog_gate_triggered"] != j["dogGateTriggered"]
            or p["sport_profile"] != j["sportProfile"]
        ):
            errors.append(
                f"Scoring parity drift on '{c['name']}': py=({p['pick']}, {p['pregame_confidence']}%, gate={p['dog_gate_triggered']}, prof={p['sport_profile']}) "
                f"vs js=({j['pick']}, {j['pregameConfidence']}%, gate={j['dogGateTriggered']}, prof={j['sportProfile']})"
            )

    for idx, r in enumerate(ros_cases):
        pr = py_out["ros"][idx]
        jr = js_out["ros"][idx]
        if abs(pr["score"] - jr["score"]) > 0.05 or pr["profile_key"] != jr["profile_key"]:
            errors.append(
                f"Sport ROS breakdown drift on '{r['name']}': py=({pr['score']}, {pr['profile_key']}) vs js=({jr['score']}, {jr['profile_key']})"
            )

    for key in ("english_ordinal", "full_reduction", "reverse_ordinal", "reverse_full_reduction"):
        if py_out["gem_ciphers"][key] != js_out["gem_ciphers"][key]:
            errors.append(f"Gematria cipher drift on '{key}': py={py_out['gem_ciphers'][key]} vs js={js_out['gem_ciphers'][key]}")

    for key in ("full_date_num", "short_date_num", "digit_sum", "short_digit_sum", "life_path", "day_of_year", "days_remaining"):
        if py_out["gem_date"][key] != js_out["gem_date"][key]:
            errors.append(f"Date numerology drift on '{key}': py={py_out['gem_date'][key]} vs js={js_out['gem_date'][key]}")

    if abs(py_out["gem_align"]["score"] - js_out["gem_align"]["score"]) > 0.05:
        errors.append(f"Gematria alignment score drift: py={py_out['gem_align']['score']} vs js={js_out['gem_align']['score']}")

    if abs(py_out["nv3"]["home_prob"] - js_out["nv3"]["homeProb"]) > 0.0005:
        errors.append(f"3-way No-Vig drift: py={py_out['nv3']} vs js={js_out['nv3']}")
    if abs(py_out["kalshi_ev"] - js_out["kalshi_ev"]) > 0.01:
        errors.append(f"Kalshi EV drift: py={py_out['kalshi_ev']} vs js={js_out['kalshi_ev']}")


def check_retired_files() -> None:
    for rel in RETIRED_FILES:
        if (REPO_ROOT / rel).exists():
            warnings.append(f"Retired file still present in repo: {rel}")


def main() -> int:
    check_js_syntax()
    check_json_files()
    check_case_sensitive_assets()
    check_cross_file_contracts()
    check_js_python_scoring_parity()
    check_retired_files()

    for w in warnings:
        print(f"WARN: {w}")
    if errors:
        print("\nPREFLIGHT FAILED:")
        for e in errors:
            print(f"  [X] {e}")
        return 1

    print("AlignIQ Preflight Gate PASSED (JS syntax, assets, exports, JSON, Esports, Per-Sport Profiles, Gematria & JS/PY parity verified).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())