# council/orchestrator.py — Marcus Vance (CHIEF OF STAFF)
# Deterministic DAG orchestrator for the 12-Agent AlignIQ Council.
# Enforces stage order, retry caps, typed handoffs, hard QA/Governance publish gates,
# and durable council_state.json + audit_trail.json persistence.
from __future__ import annotations

import argparse
import os
import sys
import time
import traceback
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

# Ensure repo root is importable whether run as `python -m council.orchestrator`
# or `python council/orchestrator.py`
_REPO_ROOT = Path(__file__).resolve().parent.parent
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

import scoring_engine as se
from council.data_worker import _load_existing_games, run_data_layer
from council.operations import run_operations_layer
from council.qa_executive import run_qa_and_executive_layer
from council.gemini_brain import run_ai_council_review
from council.executor import execute_approved_proposals
from council.quants import (
    apply_ceo_weight_approvals,
    load_or_init_algo_config,
    run_quant_layer,
)
from council.registry import (
    ALGO_CONFIG_FILE,
    AUDIT_TRAIL_FILE,
    BACKTEST_REPORT_FILE,
    COUNCIL_STATE_FILE,
    COUNCIL_VERSION,
    HISTORY_FILE,
    get_agent_meta,
    iso_utc,
    load_json,
    now_utc,
    save_json,
)

MAX_STAGE_RETRIES: int = 1
MAX_AUDIT_TRAIL_RUNS: int = 50


def _env_flag(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _generate_run_id() -> str:
    gh_run = os.environ.get("GITHUB_RUN_NUMBER", "").strip()
    stamp = now_utc().strftime("%Y%m%d-%H%M%S")
    return f"run-{stamp}-gh{gh_run}" if gh_run else f"run-{stamp}"


class ChiefOfStaffOrchestrator:
    """Marcus Vance — Executes the 12-agent council DAG with strict handoffs and retry caps."""

    def __init__(
        self,
        *,
        force_backtest: bool = False,
        lock_tomorrow: bool = True,
        dry_run: bool = False,
    ) -> None:
        self.meta = get_agent_meta("chief_of_staff")
        self.run_id = _generate_run_id()
        self.force_backtest = force_backtest
        self.lock_tomorrow = lock_tomorrow
        self.dry_run = dry_run
        self.started_at = iso_utc()
        self.stage_logs: List[Dict[str, Any]] = []
        self.handoffs: List[Dict[str, str]] = []

    def _run_stage(
        self,
        stage_id: str,
        label: str,
        owner: str,
        fn: Callable[[], Dict[str, Any]],
        *,
        max_retries: int = MAX_STAGE_RETRIES,
    ) -> Dict[str, Any]:
        """Run one DAG stage with bounded retries, timing, and structured logging."""
        attempts = 0
        last_error: Optional[str] = None
        t0 = time.monotonic()

        while attempts <= max_retries:
            attempts += 1
            try:
                result = fn()
                duration_ms = int(round((time.monotonic() - t0) * 1000))
                self.stage_logs.append(
                    {
                        "stage_id": stage_id,
                        "label": label,
                        "owner": owner,
                        "status": "OK",
                        "attempts": attempts,
                        "duration_ms": duration_ms,
                        "completed_at": iso_utc(),
                        "error": None,
                    }
                )
                return result
            except Exception as exc:
                last_error = f"{type(exc).__name__}: {exc}"
                if attempts <= max_retries:
                    time.sleep(1.5 * attempts)
                    continue
                duration_ms = int(round((time.monotonic() - t0) * 1000))
                self.stage_logs.append(
                    {
                        "stage_id": stage_id,
                        "label": label,
                        "owner": owner,
                        "status": "ERROR",
                        "attempts": attempts,
                        "duration_ms": duration_ms,
                        "completed_at": iso_utc(),
                        "error": last_error,
                        "traceback_tail": traceback.format_exc().splitlines()[-5:],
                    }
                )
                raise

        raise RuntimeError(f"Stage {stage_id} failed: {last_error}")

    def _record_handoff(self, sender: str, receiver: str, artifact: str, status: str) -> None:
        self.handoffs.append(
            {
                "from": sender,
                "to": receiver,
                "artifact": artifact,
                "status": status,
                "at": iso_utc(),
            }
        )

    def _persist_durable_state(
        self,
        *,
        overall_status: str,
        publish_approved: bool,
        platform_health: Optional[Dict[str, Any]],
        department_statuses: Dict[str, str],
        qa_summary: Optional[Dict[str, Any]],
        governance_summary: Optional[Dict[str, Any]],
        error_message: Optional[str] = None,
    ) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """Persist council_state.json and append a bounded entry to audit_trail.json."""
        finished_at = iso_utc()
        total_duration_ms = sum(s.get("duration_ms", 0) for s in self.stage_logs)

        state_doc = {
            "schema_version": "2.0.0",
            "council_version": COUNCIL_VERSION,
            "engine_version": se.ENGINE_VERSION,
            "orchestrator": {
                "id": self.meta["id"],
                "name": self.meta["name"],
                "badge": self.meta["badge"],
            },
            "last_run": {
                "run_id": self.run_id,
                "status": overall_status,
                "publish_approved": publish_approved,
                "dry_run": self.dry_run,
                "force_backtest": self.force_backtest,
                "started_at": self.started_at,
                "finished_at": finished_at,
                "total_duration_ms": total_duration_ms,
                "error": error_message,
            },
            "platform_health": platform_health,
            "department_statuses": department_statuses,
            "stages": self.stage_logs,
            "handoffs": self.handoffs,
            "qa_verdict": qa_summary,
            "governance_verdict": governance_summary,
        }

        prior_trail = load_json(AUDIT_TRAIL_FILE, default={})
        runs = prior_trail.get("runs") if isinstance(prior_trail, dict) and isinstance(prior_trail.get("runs"), list) else []

        trail_entry = {
            "run_id": self.run_id,
            "timestamp": finished_at,
            "status": overall_status,
            "publish_approved": publish_approved,
            "dry_run": self.dry_run,
            "duration_ms": total_duration_ms,
            "health_score": (platform_health or {}).get("score"),
            "health_grade": (platform_health or {}).get("grade"),
            "department_statuses": department_statuses,
            "qa_status": (qa_summary or {}).get("status"),
            "qa_dossiers_certified": ((qa_summary or {}).get("metrics") or {}).get("dossiers_certified"),
            "qa_rejected_count": ((qa_summary or {}).get("metrics") or {}).get("rejected_count"),
            "governance_status": (governance_summary or {}).get("status"),
            "error": error_message,
        }

        updated_runs = [trail_entry] + runs
        trail_doc = {
            "schema_version": "2.0.0",
            "council_version": COUNCIL_VERSION,
            "updated_at": finished_at,
            "retained_runs": min(len(updated_runs), MAX_AUDIT_TRAIL_RUNS),
            "runs": updated_runs[:MAX_AUDIT_TRAIL_RUNS],
        }

        if not self.dry_run:
            save_json(COUNCIL_STATE_FILE, state_doc)
            save_json(AUDIT_TRAIL_FILE, trail_doc)

        return state_doc, trail_doc

    def execute(self) -> int:
        """Run the full 12-agent council DAG and return process exit code."""
        print(f"[Chief of Staff · Marcus Vance] Starting Council DAG {self.run_id} (engine={se.ENGINE_VERSION})")

        dept_statuses: Dict[str, str] = {"chief_of_staff": "RUNNING"}
        qa_report: Optional[Dict[str, Any]] = None
        gov_report: Optional[Dict[str, Any]] = None
        platform_health: Optional[Dict[str, Any]] = None

        try:
            # --- STAGE 0: PRE-FLIGHT SNAPSHOT & CEO APPROVAL PREVIEW ---
            def _stage_preflight() -> Dict[str, Any]:
                se.run_self_test()
                prev_games, _ = _load_existing_games()
                # Preview CEO-approved weights in memory so today's new pre-game locks use them immediately
                preview_cfg, _ = apply_ceo_weight_approvals(load_or_init_algo_config())
                return {
                    "previous_history_games": prev_games,
                    "preview_algo_config": preview_cfg,
                }

            preflight = self._run_stage(
                "stage_0_preflight",
                "Pre-Flight Self-Test & Immutability Snapshot",
                "Marcus Vance (CHIEF OF STAFF)",
                _stage_preflight,
                max_retries=0,
            )
            self._record_handoff(
                "CEO Gate (You)",
                "Marcus Vance (CHIEF OF STAFF)",
                "owner_approvals.json + baseline history snapshot",
                "OK",
            )

            # --- STAGE 1: DATA WORKER (SAM REYES) -> DATA SUPERVISOR (DERRICK COLE) ---
            data_out = self._run_stage(
                "stage_1_data_layer",
                "Legacy Purge, Pre-Game Lock, Boxscore Grading & Validation",
                "Sam Reyes (DATA WORKER) -> Derrick Cole (DATA SUPERVISOR)",
                lambda: run_data_layer(
                    algo_config=preflight["preview_algo_config"],
                    lock_tomorrow=self.lock_tomorrow,
                    save_to_disk=False,  # Held in memory until QA & Governance certify
                ),
                max_retries=MAX_STAGE_RETRIES,
            )
            history_doc = data_out["history_doc"]
            worker_report = data_out["worker_report"]
            supervisor_report = data_out["supervisor_report"]
            espn_health = data_out["espn_health"]

            dept_statuses["data_worker"] = worker_report.get("status", "PASS")
            dept_statuses["data_supervisor"] = supervisor_report.get("status", "PASS")
            self._record_handoff(
                "Sam Reyes (DATA WORKER)",
                "Derrick Cole (DATA SUPERVISOR)",
                f"history_doc ({len(history_doc.get('games') or [])} games)",
                dept_statuses["data_supervisor"],
            )

            # --- STAGE 2: LEAD QUANT (DR. PRIYA NAIR) ---
            quant_out = self._run_stage(
                "stage_2_quant_layer",
                "60-Day Calibration, 500+ Game Historical Backtest & Walk-Forward Proposals",
                "Dr. Priya Nair (LEAD QUANT)",
                lambda: run_quant_layer(
                    history_doc,
                    force_backtest=self.force_backtest,
                    save_to_disk=False,  # Persisted atomically after QA & Governance pass
                ),
                max_retries=MAX_STAGE_RETRIES,
            )
            quant_report = quant_out["quant_report"]
            algo_config = quant_out["algo_config"]
            backtest_report = quant_out["backtest_report"]

            dept_statuses["lead_quant"] = quant_report.get("status", "PASS")
            self._record_handoff(
                "Derrick Cole (DATA SUPERVISOR)",
                "Dr. Priya Nair (LEAD QUANT)",
                "validated archive -> backtest_report + calibration + proposals",
                dept_statuses["lead_quant"],
            )

            # --- STAGE 2.5: EXECUTE CEO-APPROVED TIER-1 MAINTENANCE (BEFORE DEVON/SRE AUDIT) ---
            self._run_stage(
                "stage_2b_tier1_executor",
                "Execute CEO-Approved Tier-1 Maintenance & Cleanup",
                "Devon Brooks (STAFF ENGINEER)",
                lambda: execute_approved_proposals(only_tier1=True, dry_run=self.dry_run),
                max_retries=0,
            )

            # --- STAGE 3: OPERATIONS, UX & GOVERNANCE LAYER (5 AGENTS) ---
            ops_reports = self._run_stage(
                "stage_3_operations_layer",
                "FinOps, DevOps/SRE, Staff Engineer, Product/UX & Security Governance Audits",
                "Nadia Okafor / Tomas Lind / Devon Brooks / Sora Takahashi / Julian Hayes",
                lambda: run_operations_layer(
                    previous_history_games=preflight["previous_history_games"],
                    history_doc=history_doc,
                    worker_report=worker_report,
                    espn_health=espn_health,
                    quant_report=quant_report,
                    algo_config=algo_config,
                    backtest_report=backtest_report,
                ),
                max_retries=0,
            )

            gov_report = ops_reports.get("governance_report") or {}
            dept_statuses["finops_lead"] = (ops_reports.get("finops_report") or {}).get("status", "PASS")
            dept_statuses["devops_sre"] = (ops_reports.get("sre_report") or {}).get("status", "PASS")
            dept_statuses["staff_engineer"] = (ops_reports.get("engineering_report") or {}).get("status", "PASS")
            dept_statuses["product_ux"] = (ops_reports.get("ux_report") or {}).get("status", "PASS")
            dept_statuses["security_gov"] = gov_report.get("status", "PASS")

            self._record_handoff(
                "Operations & Governance Layer",
                "Claire Mercer (QA CRITIC)",
                "finops + sre + engineering + ux + governance audits",
                dept_statuses["security_gov"],
            )

            # --- STAGE 3.5: GEMINI AI COUNCIL CONTINUOUS IMPROVEMENT AUDIT ---
            ai_council_report = self._run_stage(
                "stage_3b_gemini_ai_council",
                "Gemini AI Council Continuous Improvement Audit & Proposal Generation",
                "Elena Rostova (VP ANALYTICS) + Gemini LLM Council",
                lambda: run_ai_council_review(
                    run_id=self.run_id,
                    quant_report=quant_report,
                    ops_reports=ops_reports,
                    save_to_disk=(not self.dry_run),
                ),
                max_retries=0,
            )
            ops_reports["ai_council"] = ai_council_report

            # --- STAGE 4: QA CRITIC GATE (CLAIRE MERCER) -> VP ANALYTICS (ELENA ROSTOVA) ---
            qa_exec_out = self._run_stage(
                "stage_4_qa_executive",
                "Critic-Refiner QA Publish Gate & VP Analytics Boardroom Sign-Off",
                "Claire Mercer (QA CRITIC) -> Elena Rostova (VP ANALYTICS)",
                lambda: run_qa_and_executive_layer(
                    run_id=self.run_id,
                    history_doc=history_doc,
                    algo_config=algo_config,
                    worker_report=worker_report,
                    supervisor_report=supervisor_report,
                    quant_report=quant_report,
                    ops_reports=ops_reports,
                    save_to_disk=(not self.dry_run),
                ),
                max_retries=0,
            )

            qa_report = qa_exec_out["qa_report"]
            vp_report = qa_exec_out["vp_report"]
            publish_approved = bool(qa_report.get("publish_approved"))
            platform_health = vp_report.get("platform_health")

            dept_statuses["qa_critic"] = qa_report.get("status", "BLOCKED")
            dept_statuses["vp_analytics"] = vp_report.get("status", "BLOCKED")
            dept_statuses["ceo_gate"] = (
                "ACTION_REQUIRED" if (vp_report.get("pending_ceo_approvals") or 0) > 0 else "CLEAR"
            )

            self._record_handoff(
                "Claire Mercer (QA CRITIC)",
                "Elena Rostova (VP ANALYTICS)",
                f"certified dossiers ({qa_report.get('metrics', {}).get('dossiers_certified', 0)})",
                dept_statuses["qa_critic"],
            )

            # --- STAGE 5: ATOMIC CORE DATA COMMIT (ONLY IF QA & GOVERNANCE APPROVED) ---
            def _stage_commit() -> Dict[str, Any]:
                if not publish_approved:
                    return {"persisted": False, "reason": "Blocked by QA Critic / Governance gate"}

                # Record any QA-rejected rows inside history_doc quarantine for auditability
                qa_rejected = qa_report.get("rejected_records") or []
                if qa_rejected:
                    existing_q = history_doc.get("quarantine") if isinstance(history_doc.get("quarantine"), list) else []
                    history_doc["quarantine"] = (qa_rejected + existing_q)[:100]
                    history_doc["summary"]["quarantined_total"] = len(history_doc["quarantine"])

                if not self.dry_run:
                    save_json(HISTORY_FILE, history_doc)
                    save_json(ALGO_CONFIG_FILE, algo_config)
                    save_json(BACKTEST_REPORT_FILE, backtest_report)
                return {"persisted": not self.dry_run}

            self._run_stage(
                "stage_5_atomic_persist",
                "Atomic Persistence of Certified Core Data Artifacts",
                "Marcus Vance (CHIEF OF STAFF)",
                _stage_commit,
                max_retries=0,
            )

            overall_status = "PUBLISHED" if publish_approved else "BLOCKED_BY_QA"
            dept_statuses["chief_of_staff"] = "PASS" if publish_approved else "BLOCKED"

            self._persist_durable_state(
                overall_status=overall_status,
                publish_approved=publish_approved,
                platform_health=platform_health,
                department_statuses=dept_statuses,
                qa_summary=qa_report,
                governance_summary=gov_report,
            )

            self._print_executive_summary(
                overall_status=overall_status,
                platform_health=platform_health,
                worker_report=worker_report,
                quant_report=quant_report,
                qa_report=qa_report,
                vp_report=vp_report,
            )

            if not publish_approved:
                print(
                    "::error::AlignIQ Council publication BLOCKED by QA Critic / Security Governance gate. "
                    "Inspect council_state.json and audit_trail.json for blocking_issues."
                )
                return 2
            return 0

        except Exception as exc:
            dept_statuses["chief_of_staff"] = "FAILED"
            self._persist_durable_state(
                overall_status="ERROR",
                publish_approved=False,
                platform_health=platform_health,
                department_statuses=dept_statuses,
                qa_summary=qa_report,
                governance_summary=gov_report,
                error_message=f"{type(exc).__name__}: {exc}",
            )
            print(f"::error::Council DAG {self.run_id} failed: {exc}")
            traceback.print_exc()
            return 1

    def _print_executive_summary(
        self,
        *,
        overall_status: str,
        platform_health: Optional[Dict[str, Any]],
        worker_report: Dict[str, Any],
        quant_report: Dict[str, Any],
        qa_report: Dict[str, Any],
        vp_report: Dict[str, Any],
    ) -> None:
        m = worker_report.get("metrics") or {}
        bt = (quant_report.get("backtest_500plus") or {}).get("summary") or {}
        live = quant_report.get("live_60d") or {}
        h = platform_health or {}

        print("=" * 72)
        print(f"AlignIQ 12-Agent Council — {overall_status} ({self.run_id})")
        print(f"  Platform Health : {h.get('score', 'N/A')}/100 ({h.get('grade', 'N/A')}) · {h.get('status', '')}")
        print(
            f"  Data Worker     : purged_legacy={m.get('purged_legacy_rows', 0)}, "
            f"locked_today={m.get('locked_today', 0)}, locked_tomorrow={m.get('locked_tomorrow', 0)}, "
            f"graded={m.get('graded_this_run', 0)}, boxscores={m.get('boxscores_fetched', 0)}"
        )
        print(
            f"  Live 60d Archive: {live.get('record', '0-0')} ({live.get('win_rate_pct', 0)}% WR, "
            f"ROI {(live.get('flat_1u') or {}).get('roi_pct', 0):+.2f}%)"
        )
        print(
            f"  500+ Backtest   : {bt.get('sample_size', 0)} games · {bt.get('record', '0-0')} "
            f"({bt.get('win_rate_pct', 0)}% WR, Brier {bt.get('brier_score')}, "
            f"ROI {(bt.get('flat_1u') or {}).get('roi_pct', 0):+.2f}%) · 0 Odds API credits"
        )
        print(
            f"  QA Critic Gate  : {qa_report.get('status')} · "
            f"dossiers={qa_report.get('metrics', {}).get('dossiers_certified', 0)}, "
            f"rejected={qa_report.get('metrics', {}).get('rejected_count', 0)}"
        )
        print(f"  CEO Gate Queue  : {vp_report.get('pending_ceo_approvals', 0)} proposal(s) pending review")
        print("=" * 72)


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the AlignIQ 12-Agent Council DAG Orchestrator.")
    parser.add_argument(
        "--force-backtest",
        action="store_true",
        default=_env_flag("FORCE_BACKTEST", False),
        help="Force a fresh 500+ game ESPN historical backtest regardless of cache age.",
    )
    parser.add_argument(
        "--skip-tomorrow",
        action="store_true",
        default=not _env_flag("LOCK_TOMORROW", True),
        help="Skip locking tomorrow's pre-game slate.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        default=_env_flag("DRY_RUN", False),
        help="Execute the full council DAG without writing JSON artifacts to disk.",
    )
    args = parser.parse_args()

    orchestrator = ChiefOfStaffOrchestrator(
        force_backtest=args.force_backtest,
        lock_tomorrow=not args.skip_tomorrow,
        dry_run=args.dry_run,
    )
    return orchestrator.execute()


if __name__ == "__main__":
    sys.exit(main())
