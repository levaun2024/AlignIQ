# council/operations.py — AlignIQ Operational & Governance Departments (v2.2)
# Implements:
#   - Nadia Okafor   (FINOPS LEAD)    : Quota tracking, 0-credit verification & dynamic KV TTL sync
#   - Tomas Lind     (DEVOPS / SRE)   : Endpoint health, compact JSON size budgets, SW & workflow checks
#   - Devon Brooks   (STAFF ENGINEER) : JS/PY math parity, script wiring & CEO Dev Queue tickets
#   - Sora Takahashi (PRODUCT & UX)   : Boardroom dossier completeness, combat exemption & clutter scans
#   - Julian Hayes   (SECURITY & GOV) : Secret-leak scanning & locked-pick immutability guard
from __future__ import annotations

import calendar
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import scoring_engine as se
from council.registry import (
    AGENT_REPORT_FILE,
    ALGO_CONFIG_FILE,
    ANALYSIS_REPORT_FILE,
    AUDIT_TRAIL_FILE,
    BACKTEST_REPORT_FILE,
    COMBAT_LEAGUES,
    COMPACT_JSON_FILENAMES,
    COUNCIL_STATE_FILE,
    DEFAULT_KV_CACHE_TTL_SEC,
    HISTORY_FILE,
    LEGACY_PURGE_DATES,
    ODDS_MONTHLY_QUOTA,
    OWNER_APPROVALS_FILE,
    REPO_ROOT,
    SECRET_LEAK_PATTERNS,
    fetch_json,
    get_agent_meta,
    is_raw_id_or_placeholder,
    iso_utc,
    load_json,
    now_utc,
    serialized_json_bytes,
)

WORKER_HEALTH_URL: str = "https://alighiq-gate.levaun2024.workers.dev/health"
MAX_JSON_WARN_BYTES: int = 4 * 1024 * 1024  # 4 MB GitHub repo hygiene threshold

RETIRED_REPO_FILES: Tuple[str, ...] = (
    "agent.py",
    "owner_agents.py",
    "assistant.js",
    "maya.glb",
    "maya_closeup.png",
    "maya_topdown.png",
    ".github/workflows/aligniq-agent.yml",
)

CLUTTER_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    ("Banned '-ai verified-' / 'AI Verified' clutter badge", re.compile(r"ai\s+verified", re.IGNORECASE)),
    ("Retired Maya asset reference", re.compile(r"maya\.(glb|png)|assistant\.js", re.IGNORECASE)),
    ("Raw 'Game #' placeholder pattern", re.compile(r"Game\s*#\s*\$\{", re.IGNORECASE)),
)


def _read_text_safe(path: Path) -> str:
    if not path.exists() or not path.is_file():
        return ""
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return ""


def _probe_worker_health() -> Dict[str, Any]:
    """Ping Cloudflare Edge Gateway public /health endpoint and read live version + cache TTL."""
    start = time.monotonic()
    data, err = fetch_json(WORKER_HEALTH_URL, timeout=8, retries=1)
    latency_ms = int(round((time.monotonic() - start) * 1000))
    if err or not isinstance(data, dict) or not data.get("ok"):
        return {
            "ok": False,
            "url": WORKER_HEALTH_URL,
            "latency_ms": latency_ms,
            "worker_version": None,
            "cache_ttl_sec": DEFAULT_KV_CACHE_TTL_SEC,
            "error": err or "Unhealthy worker payload",
        }
    live_ttl = se.to_num(data.get("cache_ttl_sec"), None)
    ttl_sec = int(round(live_ttl)) if (live_ttl is not None and live_ttl >= 60) else DEFAULT_KV_CACHE_TTL_SEC
    return {
        "ok": True,
        "url": WORKER_HEALTH_URL,
        "latency_ms": latency_ms,
        "worker_version": data.get("version"),
        "cache_ttl_sec": ttl_sec,
        "error": None,
    }


# --- 1. NADIA OKAFOR (FINOPS LEAD) ---


class FinOpsLead:
    """Nadia Okafor — Tracks Odds API quota calendar, 0-credit backend compliance, and live KV telemetry."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("finops_lead")

    def evaluate(
        self,
        worker_report: Dict[str, Any],
        quant_report: Dict[str, Any],
        worker_health: Dict[str, Any],
    ) -> Dict[str, Any]:
        now = now_utc()
        days_in_month = calendar.monthrange(now.year, now.month)[1]
        days_elapsed = max(1, now.day)
        days_remaining = max(0, days_in_month - now.day)
        next_month = 1 if now.month == 12 else now.month + 1
        next_year = now.year + 1 if now.month == 12 else now.year
        next_reset_utc = datetime(next_year, next_month, 1, 0, 0, 0, tzinfo=timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )

        worker_credits = int((worker_report.get("metrics") or {}).get("odds_api_credits_used") or 0)
        bt_credits = int(
            ((quant_report.get("backtest_500plus") or {}).get("methodology") or {}).get(
                "odds_api_credits_used"
            )
            or 0
        )
        backend_credits_this_run = worker_credits + bt_credits
        ttl_sec = int(worker_health.get("cache_ttl_sec") or DEFAULT_KV_CACHE_TTL_SEC)

        alerts: List[str] = []
        if backend_credits_this_run > 0:
            alerts.append(
                f"Backend pipeline consumed {backend_credits_this_run} Odds API credit(s); expected 0 (ESPN-only)."
            )
        if not worker_health.get("ok"):
            alerts.append(
                "Cloudflare Edge Gateway /health unreachable — live KV credit telemetry may be delayed."
            )

        status = "PASS" if not alerts else "WARN"
        return {
            "agent": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "status": status,
            "executed_at": iso_utc(now),
            "plan": {
                "provider": "The Odds API",
                "tier": "Paid 20K Monthly",
                "monthly_quota": ODDS_MONTHLY_QUOTA,
                "billing_period": now.strftime("%Y-%m"),
                "days_elapsed": days_elapsed,
                "days_remaining": days_remaining,
                "days_in_month": days_in_month,
                "next_reset_utc": next_reset_utc,
            },
            "backend_pipeline_cost": {
                "data_worker_credits": worker_credits,
                "backtest_500plus_credits": bt_credits,
                "total_run_credits": backend_credits_this_run,
                "zero_credit_compliant": backend_credits_this_run == 0,
            },
            "live_telemetry_source": {
                "worker_endpoint": "/admin/finops",
                "worker_healthy": bool(worker_health.get("ok")),
                "worker_version": worker_health.get("worker_version"),
                "kv_cache_ttl_sec": ttl_sec,
                "note": (
                    f"Owner Dashboard merges real-time remaining credits, {round(ttl_sec / 60)}-min KV hit ratio, "
                    "and burn forecast directly from Cloudflare SECURITY_KV."
                ),
            },
            "alerts": alerts,
            "handoff_to": ["Elena Rostova (VP ANALYTICS)"],
        }


# --- 2. TOMAS LIND (DEVOPS / SRE) ---


class DevOpsSRE:
    """Tomas Lind — Monitors endpoint uptime, compact JSON size budgets, workflow hygiene, and SW isolation."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("devops_sre")

    def evaluate(
        self,
        espn_health: Dict[str, Dict[str, Any]],
        worker_health: Dict[str, Any],
        *,
        in_memory_artifacts: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        # 1. ESPN scoreboard health
        total_probes = len(espn_health)
        ok_probes = sum(1 for v in espn_health.values() if isinstance(v, dict) and v.get("ok"))
        failed_keys = [k for k, v in espn_health.items() if not (isinstance(v, dict) and v.get("ok"))]
        espn_success_pct = round((ok_probes / total_probes) * 100.0, 1) if total_probes > 0 else 100.0

        # 2. Repo JSON artifact health & exact current-run serialized footprint
        tracked_files = {
            "history.json": HISTORY_FILE,
            "backtest_report.json": BACKTEST_REPORT_FILE,
            "algo_config.json": ALGO_CONFIG_FILE,
            "owner_approvals.json": OWNER_APPROVALS_FILE,
            "agent_report.json": AGENT_REPORT_FILE,
            "analysis_report.json": ANALYSIS_REPORT_FILE,
            "council_state.json": COUNCIL_STATE_FILE,
            "audit_trail.json": AUDIT_TRAIL_FILE,
        }
        mem_map = in_memory_artifacts if isinstance(in_memory_artifacts, dict) else {}
        artifacts: Dict[str, Dict[str, Any]] = {}
        oversized: List[str] = []
        corrupt_files: List[str] = []

        for name, path in tracked_files.items():
            if name in mem_map and mem_map[name] is not None:
                use_compact = name in COMPACT_JSON_FILENAMES
                size_b = serialized_json_bytes(mem_map[name], compact=use_compact)
                valid_json = size_b > 2
                artifacts[name] = {
                    "exists": True,
                    "bytes": size_b,
                    "valid_json": valid_json,
                    "compact": use_compact,
                    "measured": "current_run",
                }
            elif not path.exists():
                artifacts[name] = {"exists": False, "bytes": 0, "valid_json": False}
                continue
            else:
                size_b = path.stat().st_size
                parsed = load_json(path, default="__CORRUPT__")
                valid_json = parsed != "__CORRUPT__"
                artifacts[name] = {
                    "exists": True,
                    "bytes": size_b,
                    "valid_json": valid_json,
                    "measured": "disk",
                }

            if not valid_json:
                corrupt_files.append(name)
            if size_b > MAX_JSON_WARN_BYTES:
                oversized.append(f"{name} ({round(size_b / (1024 * 1024), 2)} MB)")

        # 3. Workflow collision check & Service Worker cross-origin safety check
        legacy_wf_exists = (REPO_ROOT / ".github/workflows/aligniq-agent.yml").exists()
        sw_text = _read_text_safe(REPO_ROOT / "sw.js")
        sw_origin_guarded = "self.location.origin" in sw_text and "res.ok" in sw_text

        incidents: List[str] = []
        if corrupt_files:
            incidents.append(f"Corrupt JSON file(s) detected: {', '.join(corrupt_files)}")
        if not worker_health.get("ok"):
            incidents.append(f"Cloudflare Edge Gateway health check failed: {worker_health.get('error')}")
        if total_probes > 0 and espn_success_pct < 80.0:
            incidents.append(f"Elevated ESPN scoreboard error rate ({espn_success_pct}% healthy).")
        if legacy_wf_exists:
            incidents.append(
                "Duplicate workflow .github/workflows/aligniq-agent.yml still present — delete to prevent schedule collisions."
            )
        if not sw_origin_guarded:
            incidents.append("sw.js is missing same-origin or res.ok cache guardrails.")
        if oversized:
            incidents.append(f"Oversized JSON artifact(s): {', '.join(oversized)}")

        if corrupt_files or not worker_health.get("ok"):
            status = "CRITICAL"
        elif incidents:
            status = "WARN"
        else:
            status = "PASS"

        return {
            "agent": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "status": status,
            "executed_at": iso_utc(),
            "espn_uptime": {
                "probes": total_probes,
                "healthy": ok_probes,
                "success_rate_pct": espn_success_pct,
                "failed_endpoints": failed_keys[:10],
            },
            "edge_gateway": worker_health,
            "service_worker": {
                "origin_guarded": sw_origin_guarded,
            },
            "workflow_hygiene": {
                "duplicate_aligniq_agent_yml_present": legacy_wf_exists,
            },
            "artifacts": artifacts,
            "incidents": incidents,
            "handoff_to": ["Devon Brooks (STAFF ENGINEER)", "Elena Rostova (VP ANALYTICS)"],
        }


# --- 3. DEVON BROOKS (STAFF ENGINEER) ---


class StaffEngineer:
    """Devon Brooks — Checks JS/PY math parity, script wiring, retired asset cleanup, and CEO Dev Queue."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("staff_engineer")

    def evaluate(self, sre_report: Dict[str, Any]) -> Dict[str, Any]:
        tickets: List[Dict[str, Any]] = []

        # 1. Run canonical Python scoring engine self-test
        py_self_test_ok = True
        py_self_test_error = None
        try:
            se.run_self_test()
        except Exception as exc:
            py_self_test_ok = False
            py_self_test_error = str(exc)
            tickets.append(
                {
                    "proposal_id": "eng-scoring-py-selftest",
                    "category": "ENGINEERING",
                    "execution_type": "OWNER_CODE",
                    "owner_agent": "Devon Brooks (STAFF ENGINEER)",
                    "severity": "HIGH",
                    "title": "Fix scoring_engine.py self-test assertion failure",
                    "rationale": f"scoring_engine.run_self_test() raised: {py_self_test_error}",
                }
            )

        # 2. Verify scoring_engine.js version parity with scoring_engine.py
        js_text = _read_text_safe(REPO_ROOT / "scoring_engine.js")
        js_ver_match = re.search(r"ENGINE_VERSION\s*=\s*['\"]([^'\"]+)['\"]", js_text)
        js_version = js_ver_match.group(1) if js_ver_match else "MISSING"
        parity_ok = js_version == se.ENGINE_VERSION

        if not parity_ok:
            tickets.append(
                {
                    "proposal_id": "eng-scoring-parity-drift",
                    "category": "ENGINEERING",
                    "execution_type": "OWNER_CODE",
                    "owner_agent": "Devon Brooks (STAFF ENGINEER)",
                    "severity": "HIGH",
                    "title": f"Sync scoring_engine.js ({js_version}) with scoring_engine.py ({se.ENGINE_VERSION})",
                    "rationale": "Frontend and backend scoring engines must run the exact same canonical version to prevent confidence or pick drift.",
                }
            )

        # 3. Verify index.html loads scoring_engine.js before app.js and includes mobile-web-app-capable
        html_text = _read_text_safe(REPO_ROOT / "index.html")
        idx_scoring = html_text.find("scoring_engine.js")
        idx_app = html_text.find("app.js")
        scoring_loaded_first = idx_scoring != -1 and (idx_app == -1 or idx_scoring < idx_app)
        has_mobile_meta = 'name="mobile-web-app-capable"' in html_text

        if not scoring_loaded_first:
            tickets.append(
                {
                    "proposal_id": "eng-index-load-scoring-engine",
                    "category": "ENGINEERING",
                    "execution_type": "OWNER_CODE",
                    "owner_agent": "Devon Brooks (STAFF ENGINEER)",
                    "severity": "MEDIUM",
                    "title": "Load scoring_engine.js before app.js in index.html",
                    "rationale": "index.html must import scoring_engine.js ahead of app.js.",
                }
            )
        if not has_mobile_meta:
            tickets.append(
                {
                    "proposal_id": "eng-index-mobile-meta",
                    "category": "ENGINEERING",
                    "execution_type": "OWNER_CODE",
                    "owner_agent": "Devon Brooks (STAFF ENGINEER)",
                    "severity": "LOW",
                    "title": "Add mobile-web-app-capable meta tag to index.html",
                    "rationale": "Eliminates deprecated apple-mobile-web-app-capable console warning in modern browsers.",
                }
            )

        # 4. Detect retired legacy files still sitting in repo
        leftover_retired = [rel for rel in RETIRED_REPO_FILES if (REPO_ROOT / rel).exists()]
        if leftover_retired:
            tickets.append(
                {
                    "proposal_id": "eng-remove-retired-assets",
                    "category": "ENGINEERING",
                    "execution_type": "OWNER_CODE",
                    "owner_agent": "Devon Brooks (STAFF ENGINEER)",
                    "severity": "MEDIUM",
                    "title": f"Delete {len(leftover_retired)} retired file(s) from repository",
                    "rationale": f"Retired files still present: {', '.join(leftover_retired)}. Delete to keep repository clean.",
                }
            )

        if not sre_report.get("service_worker", {}).get("origin_guarded", True):
            tickets.append(
                {
                    "proposal_id": "eng-sw-origin-guard",
                    "category": "ENGINEERING",
                    "execution_type": "OWNER_CODE",
                    "owner_agent": "Devon Brooks (STAFF ENGINEER)",
                    "severity": "HIGH",
                    "title": "Upgrade sw.js to same-origin static-only network-first caching",
                    "rationale": "Prevents Service Worker from intercepting Cloudflare Worker /odds/ or ESPN requests.",
                }
            )

        has_high = any(t["severity"] == "HIGH" for t in tickets)
        status = "FAIL" if has_high else ("WARN" if tickets else "PASS")

        return {
            "agent": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "status": status,
            "executed_at": iso_utc(),
            "checks": {
                "python_scoring_self_test": py_self_test_ok,
                "js_py_version_parity": parity_ok,
                "python_engine_version": se.ENGINE_VERSION,
                "js_engine_version": js_version,
                "scoring_engine_loaded_in_html": scoring_loaded_first,
                "mobile_meta_present": has_mobile_meta,
                "leftover_retired_files": leftover_retired,
            },
            "engineering_queue": tickets,
            "handoff_to": ["Claire Mercer (QA CRITIC)", "CEO Gate (You)"],
        }


# --- 4. SORA TAKAHASHI (PRODUCT & UX) ---


class ProductUXGuardian:
    """Sora Takahashi — Enforces commercial UX, zero raw IDs, zero clutter, and dossier richness."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("product_ux")

    def evaluate(self, history_doc: Dict[str, Any]) -> Dict[str, Any]:
        games = history_doc.get("games") if isinstance(history_doc, dict) else []
        total_games = len(games)
        raw_id_hits: List[str] = []
        missing_logos = 0
        missing_pillars = 0
        graded_total = 0
        graded_with_boxscore = 0
        missing_source_links = 0
        combat_set = set(COMBAT_LEAGUES)

        for g in games:
            if not isinstance(g, dict):
                continue
            eid = str(g.get("event_id") or "")
            lg = str(g.get("league") or "").upper()
            away = g.get("away_team") if isinstance(g.get("away_team"), dict) else {}
            home = g.get("home_team") if isinstance(g.get("home_team"), dict) else {}

            if (
                is_raw_id_or_placeholder(away.get("name"))
                or is_raw_id_or_placeholder(home.get("name"))
                or is_raw_id_or_placeholder(g.get("picked_team_name"))
                or is_raw_id_or_placeholder(g.get("matchup"))
            ):
                raw_id_hits.append(eid or "unknown")

            if not away.get("logo") or not home.get("logo"):
                missing_logos += 1
            if not isinstance(g.get("pillars"), dict) or not g["pillars"].get("home_weighted"):
                missing_pillars += 1
            if not (g.get("sources") or {}).get("espn_gamecast"):
                missing_source_links += 1

            if str(g.get("status") or "").upper() == "GRADED":
                graded_total += 1
                box = g.get("boxscore")
                if lg in combat_set or (isinstance(box, dict) and box.get("team_stats")):
                    graded_with_boxscore += 1

        # Scan active frontend files for banned clutter badges or retired asset remnants
        frontend_clutter: List[Dict[str, str]] = []
        for fname in ("index.html", "app.js", "audit_analytics.js"):
            content = _read_text_safe(REPO_ROOT / fname)
            if not content:
                continue
            for label, pattern in CLUTTER_PATTERNS:
                if pattern.search(content):
                    frontend_clutter.append({"file": fname, "issue": label})

        boxscore_coverage_pct = (
            round((graded_with_boxscore / graded_total) * 100.0, 1) if graded_total > 0 else 100.0
        )

        # Compute commercial UX score (0-100)
        ux_score = 100
        ux_score -= min(40, len(raw_id_hits) * 10)
        ux_score -= min(25, len(frontend_clutter) * 8)
        ux_score -= min(15, missing_pillars * 3)
        ux_score -= min(10, missing_source_links * 2)
        if graded_total > 0 and boxscore_coverage_pct < 80.0:
            ux_score -= 10
        ux_score = max(0, ux_score)

        ux_tickets: List[Dict[str, Any]] = []
        if frontend_clutter:
            files_list = sorted({c["file"] for c in frontend_clutter})
            ux_tickets.append(
                {
                    "proposal_id": "ux-strip-clutter-badges",
                    "category": "PRODUCT_UX",
                    "execution_type": "OWNER_CODE",
                    "owner_agent": "Sora Takahashi (PRODUCT & UX)",
                    "severity": "MEDIUM",
                    "title": f"Remove {len(frontend_clutter)} banned clutter/legacy pattern(s) in {', '.join(files_list)}",
                    "rationale": "; ".join(f"{c['file']}: {c['issue']}" for c in frontend_clutter[:5]),
                }
            )

        status = "FAIL" if raw_id_hits else ("WARN" if (frontend_clutter or missing_pillars > 0) else "PASS")

        return {
            "agent": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "status": status,
            "executed_at": iso_utc(),
            "ux_score": ux_score,
            "data_ux_checks": {
                "total_archive_games": total_games,
                "raw_id_violations": len(raw_id_hits),
                "missing_logos": missing_logos,
                "missing_chart_pillars": missing_pillars,
                "missing_source_links": missing_source_links,
                "graded_boxscore_coverage_pct": boxscore_coverage_pct,
            },
            "frontend_clutter_findings": frontend_clutter,
            "ux_tickets": ux_tickets,
            "handoff_to": ["Claire Mercer (QA CRITIC)", "Devon Brooks (STAFF ENGINEER)"],
        }


# --- 5. JULIAN HAYES (SECURITY & GOV) ---


class SecurityGovernance:
    """Julian Hayes — Scans outgoing JSON for secret leaks and enforces locked-pick immutability."""

    def __init__(self) -> None:
        self.meta = get_agent_meta("security_gov")

    def _scan_payload_for_secrets(self, label: str, payload: Any) -> List[str]:
        try:
            serialized = json.dumps(payload, ensure_ascii=False)
        except Exception:
            return []
        hits: List[str] = []
        for idx, pat in enumerate(SECRET_LEAK_PATTERNS):
            if pat.search(serialized):
                hits.append(f"Potential secret pattern #{idx + 1} detected in {label}")
        return hits

    def _verify_immutability(
        self,
        previous_games: List[Dict[str, Any]],
        current_games: List[Dict[str, Any]],
    ) -> List[str]:
        """Ensure no agent altered picked_side, pregame_confidence, or weights on a locked pick."""
        if not previous_games:
            return []

        prev_by_id: Dict[str, Dict[str, Any]] = {}
        purge_set = set(LEGACY_PURGE_DATES)
        for g in previous_games:
            if not isinstance(g, dict):
                continue
            eid = str(g.get("event_id") or "").strip()
            if not eid or str(g.get("date") or "")[:10] in purge_set:
                continue
            if g.get("locked_pregame"):
                prev_by_id[eid] = g

        breaches: List[str] = []
        for cur in current_games:
            if not isinstance(cur, dict):
                continue
            eid = str(cur.get("event_id") or "").strip()
            prev = prev_by_id.get(eid)
            if not prev:
                continue

            prev_pick_side = prev.get("picked_side")
            cur_pick_side = cur.get("picked_side")
            if prev_pick_side in ("home", "away") and cur_pick_side != prev_pick_side:
                breaches.append(
                    f"Immutability breach on {eid}: picked_side changed ({prev_pick_side} -> {cur_pick_side})"
                )

            prev_conf = prev.get("pregame_confidence")
            cur_conf = cur.get("pregame_confidence")
            if prev_conf is not None and cur_conf is not None and prev_conf != cur_conf:
                breaches.append(
                    f"Immutability breach on {eid}: pregame_confidence changed ({prev_conf} -> {cur_conf})"
                )

            prev_w = prev.get("weights_at_pick")
            cur_w = cur.get("weights_at_pick")
            if isinstance(prev_w, dict) and isinstance(cur_w, dict) and prev_w != cur_w:
                breaches.append(
                    f"Immutability breach on {eid}: weights_at_pick mutated after lock"
                )

        return breaches

    def evaluate(
        self,
        *,
        previous_history_games: List[Dict[str, Any]],
        history_doc: Dict[str, Any],
        algo_config: Dict[str, Any],
        backtest_report: Dict[str, Any],
        quant_report: Dict[str, Any],
    ) -> Dict[str, Any]:
        secret_findings: List[str] = []
        for name, obj in (
            ("history.json", history_doc),
            ("algo_config.json", algo_config),
            ("backtest_report.json", backtest_report),
            ("quant_report", quant_report),
        ):
            secret_findings.extend(self._scan_payload_for_secrets(name, obj))

        unsafe_files = [
            f
            for f in (".env", ".env.local", ".env.production", "secrets.json", "serviceAccountKey.json")
            if (REPO_ROOT / f).exists()
        ]
        if unsafe_files:
            secret_findings.append(f"Sensitive local file(s) found in repository root: {', '.join(unsafe_files)}")

        current_games = history_doc.get("games") if isinstance(history_doc, dict) else []
        immutability_breaches = self._verify_immutability(previous_history_games, current_games)

        passed = (len(secret_findings) == 0) and (len(immutability_breaches) == 0)
        return {
            "agent": {"id": self.meta["id"], "name": self.meta["name"], "badge": self.meta["badge"]},
            "status": "PASS" if passed else "FAIL",
            "executed_at": iso_utc(),
            "checks": {
                "zero_secret_leaks": len(secret_findings) == 0,
                "locked_pick_immutability": len(immutability_breaches) == 0,
                "unsafe_root_files": unsafe_files,
            },
            "secret_findings": secret_findings,
            "immutability_breaches": immutability_breaches[:25],
            "handoff_to": ["Marcus Vance (CHIEF OF STAFF)"],
        }


# --- ORCHESTRATOR ENTRY POINT ---


def run_operations_layer(
    *,
    previous_history_games: List[Dict[str, Any]],
    history_doc: Dict[str, Any],
    worker_report: Dict[str, Any],
    espn_health: Dict[str, Dict[str, Any]],
    quant_report: Dict[str, Any],
    algo_config: Dict[str, Any],
    backtest_report: Dict[str, Any],
) -> Dict[str, Any]:
    """Execute FinOps, SRE, Staff Engineer, Product/UX, and Security Governance audits."""
    worker_health = _probe_worker_health()

    finops_report = FinOpsLead().evaluate(worker_report, quant_report, worker_health)
    sre_report = DevOpsSRE().evaluate(
        espn_health,
        worker_health,
        in_memory_artifacts={
            "history.json": history_doc,
            "backtest_report.json": backtest_report,
            "algo_config.json": algo_config,
        },
    )
    eng_report = StaffEngineer().evaluate(sre_report)
    ux_report = ProductUXGuardian().evaluate(history_doc)
    gov_report = SecurityGovernance().evaluate(
        previous_history_games=previous_history_games,
        history_doc=history_doc,
        algo_config=algo_config,
        backtest_report=backtest_report,
        quant_report=quant_report,
    )

    return {
        "finops_report": finops_report,
        "sre_report": sre_report,
        "engineering_report": eng_report,
        "ux_report": ux_report,
        "governance_report": gov_report,
    }


if __name__ == "__main__":
    sample_hist = load_json(HISTORY_FILE, default={"games": []}) or {"games": []}
    out = run_operations_layer(
        previous_history_games=[],
        history_doc=sample_hist,
        worker_report={"metrics": {"odds_api_credits_used": 0}},
        espn_health={},
        quant_report={"backtest_500plus": {"methodology": {"odds_api_credits_used": 0}}},
        algo_config=load_json(ALGO_CONFIG_FILE, default={}) or {},
        backtest_report=load_json(BACKTEST_REPORT_FILE, default={}) or {},
    )
    for k, rep in out.items():
        print(f"{k}: {rep['status']}")