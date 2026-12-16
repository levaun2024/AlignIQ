"""
AlignIQ 12-Agent Council — Weight-Shift-Only Executor (v3.1)
HARD LOCK: Only WEIGHT_TUNING (algo_config.json) proposals may execute live.
Zero source code files, UI files, Worker routes, or repo files are ever modified or deleted.
Advisory / visual preview approvals are recorded for manual review only.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent
OWNER_APPROVALS_FILE = REPO_ROOT / "owner_approvals.json"
ALGO_CONFIG_FILE = REPO_ROOT / "algo_config.json"
EXECUTED_LEDGER_FILE = REPO_ROOT / "council_executed_approvals.json"
EXEC_RESULT_FILE = REPO_ROOT / "council_exec_result.json"


def _utc_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _save_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def _validate_weights(w: Dict[str, Any]) -> bool:
    if not isinstance(w, dict):
        return False
    try:
        h2h = float(w.get("h2h", 0))
        ros = float(w.get("ros", 0))
        gem = float(w.get("gem", 0))
    except Exception:
        return False
    total = round(h2h + ros + gem, 2)
    return 99.5 <= total <= 100.5 and 35 <= h2h <= 85 and 10 <= ros <= 60 and 0 <= gem <= 25


def execute_approved_proposals(
    only_tier1: bool = True,
    target_proposal_id: Optional[str] = None,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """
    Executes ONLY CEO-approved WEIGHT_TUNING shifts into algo_config.json.
    All non-weight proposals are strictly advisory and never touch code.
    """
    approvals_doc = _load_json(OWNER_APPROVALS_FILE, {})
    decisions = approvals_doc.get("decisions") or {}
    ledger = _load_json(EXECUTED_LEDGER_FILE, {"executed": {}})
    executed_map = ledger.setdefault("executed", {})
    algo_cfg = _load_json(ALGO_CONFIG_FILE, {})

    summary: Dict[str, Any] = {
        "executed_at": _utc_iso(),
        "mode": "weight_shifts_only",
        "dry_run": dry_run,
        "applied_weight_shifts": [],
        "advisory_logged": [],
        "touched_files": [],
    }

    algo_changed = False
    orig_algo_bytes = ALGO_CONFIG_FILE.read_bytes() if ALGO_CONFIG_FILE.exists() else None

    for pid, dec_entry in decisions.items():
        if target_proposal_id and pid != target_proposal_id:
            continue
        decision = str(dec_entry.get("decision") or "").upper()
        if decision not in ("APPROVED", "MODIFIED"):
            continue
        if pid in executed_map and executed_map[pid].get("status") in ("APPLIED_WEIGHT_SHIFT", "ADVISORY_LOGGED"):
            continue

        category = str(dec_entry.get("category") or "").upper()
        proposed_weights = dec_entry.get("proposed_weights")

        if category != "WEIGHT_TUNING" or not isinstance(proposed_weights, dict):
            rec = {
                "proposal_id": pid,
                "status": "ADVISORY_LOGGED",
                "message": "Advisory proposal approved by CEO; live code is hard-locked (weight shifts only).",
                "at": _utc_iso(),
            }
            summary["advisory_logged"].append(rec)
            if not dry_run:
                executed_map[pid] = rec
            continue

        if not _validate_weights(proposed_weights):
            rec = {
                "proposal_id": pid,
                "status": "REJECTED_INVALID_WEIGHTS",
                "message": f"Weights failed sanity bounds: {proposed_weights}",
                "at": _utc_iso(),
            }
            summary["applied_weight_shifts"].append(rec)
            continue

        league = str(dec_entry.get("league") or "GLOBAL").upper()
        is_alt = float(proposed_weights.get("gem", 0) or 0) > 0
        clean_w = {
            "h2h": int(round(float(proposed_weights.get("h2h", 0)))),
            "ros": int(round(float(proposed_weights.get("ros", 0)))),
            "gem": int(round(float(proposed_weights.get("gem", 0)))),
        }

        if not dry_run:
            if league == "GLOBAL":
                key = "alt_weights" if is_alt else "weights"
                algo_cfg[key] = clean_w
            else:
                key = "alt_league_weights" if is_alt else "league_weights"
                algo_cfg.setdefault(key, {})[league] = clean_w
            algo_changed = True

        rec = {
            "proposal_id": pid,
            "league": league,
            "weights": clean_w,
            "mode": "alt_3pillar" if is_alt else "core_2pillar",
            "status": "DRY_RUN_READY" if dry_run else "APPLIED_WEIGHT_SHIFT",
            "at": _utc_iso(),
        }
        summary["applied_weight_shifts"].append(rec)
        if not dry_run:
            executed_map[pid] = rec

    if algo_changed and not dry_run:
        algo_cfg["updated_at"] = _utc_iso()
        _save_json(ALGO_CONFIG_FILE, algo_cfg)

        # Verify 1-to-1 scoring engine parity self-test before keeping weight shift
        scoring_py = REPO_ROOT / "scoring_engine.py"
        if scoring_py.exists():
            proc = subprocess.run(
                [sys.executable, str(scoring_py)],
                text=True,
                capture_output=True,
                cwd=str(REPO_ROOT),
            )
            if proc.returncode != 0:
                if orig_algo_bytes is not None:
                    ALGO_CONFIG_FILE.write_bytes(orig_algo_bytes)
                summary["error"] = f"scoring_engine.py parity check failed (rolled back): {proc.stderr[:200]}"
                return summary

        summary["touched_files"].append("algo_config.json")

    if not dry_run:
        ledger["updated_at"] = _utc_iso()
        _save_json(EXECUTED_LEDGER_FILE, ledger)
        _save_json(EXEC_RESULT_FILE, summary)

    return summary


def main() -> int:
    target_pid = os.environ.get("PROPOSAL_ID", "").strip() or None
    dry_run = os.environ.get("DRY_RUN", "false").lower() in ("1", "true", "yes")
    res = execute_approved_proposals(target_proposal_id=target_pid, dry_run=dry_run)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
