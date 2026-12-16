"""
AlignIQ 12-Agent Council — Gemini LLM Brain (v3.1 — Weight-Only + Visual Preview Mode)
Zero-dependency Python stdlib Gemini REST client:
  - Continuous AI auditing across Quant, Engineering, SRE, Product/UX, and Executive Brief
  - Strictly ADVISORY proposals for UI/code/feature ideas (never mutates live source files)
  - Emits ephemeral preview_css / preview_js mockups for sandboxed Before vs. After mobile screenshots
  - 14-day cooldown on declined ideas + max 3 proposals/run anti-spam
  - Graceful fallback when GEMINI_API_KEY is unset
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

REPO_ROOT = Path(__file__).resolve().parent.parent
CONSTITUTION_FILE = REPO_ROOT / "COUNCIL_CONSTITUTION.md"
AI_PROPOSALS_FILE = REPO_ROOT / "ai_proposals_queue.json"
OWNER_APPROVALS_FILE = REPO_ROOT / "owner_approvals.json"

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
DEFAULT_FAST_MODEL = os.environ.get("GEMINI_MODEL_FAST", "gemini-2.5-flash")

MAX_PROPOSALS_PER_RUN = 3
REJECT_COOLDOWN_DAYS = 14


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso() -> str:
    return _utc_now().strftime("%Y-%m-%dT%H:%M:%SZ")


def load_constitution() -> str:
    if CONSTITUTION_FILE.exists():
        return CONSTITUTION_FILE.read_text(encoding="utf-8")
    return "Weight shifts only in algo_config.json. All other improvements are advisory with Before/After previews."


def call_gemini_json(
    prompt: str,
    system_instruction: str,
    model: Optional[str] = None,
    temperature: float = 0.25,
    timeout_sec: int = 75,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Call Gemini REST API with JSON response mode using stdlib urllib (zero pip dependencies)."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None, "GEMINI_API_KEY not configured"

    chosen_model = model or DEFAULT_FAST_MODEL
    url = f"{GEMINI_API_BASE}/{chosen_model}:generateContent?key={api_key}"
    payload = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": temperature,
            "responseMimeType": "application/json",
            "maxOutputTokens": 4096,
        },
    }
    data = json.dumps(payload).encode("utf-8")

    last_err = None
    for attempt in range(2):
        req = urllib.request.Request(
            url,
            data=data,
            headers={
                "Content-Type": "application/json",
                "User-Agent": "AlignIQ-Council-Agent/3.1",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            candidates = raw.get("candidates") or []
            if not candidates:
                return None, "Gemini returned no candidates"
            parts = (candidates[0].get("content") or {}).get("parts") or []
            text = "".join(str(p.get("text") or "") for p in parts).strip()
            if text.startswith("```"):
                text = re.sub(r"^```(?:json)?\s*", "", text)
                text = re.sub(r"\s*```$", "", text)
            parsed = json.loads(text)
            return parsed, None
        except urllib.error.HTTPError as e:
            body = ""
            try:
                body = e.read().decode("utf-8", errors="ignore")[:300]
            except Exception:
                pass
            last_err = f"HTTP {e.code}: {body}"
            if e.code in (429, 500, 503) and attempt == 0:
                time.sleep(2.5)
                continue
            break
        except Exception as e:
            last_err = f"{type(e).__name__}: {e}"
            if attempt == 0:
                time.sleep(1.5)
                continue
            break

    return None, last_err


def _load_suppressed_ids() -> set:
    suppressed = set()
    if not OWNER_APPROVALS_FILE.exists():
        return suppressed
    try:
        doc = json.loads(OWNER_APPROVALS_FILE.read_text(encoding="utf-8"))
        cutoff = _utc_now() - timedelta(days=REJECT_COOLDOWN_DAYS)
        for pid, entry in (doc.get("decisions") or {}).items():
            dec = str(entry.get("decision") or "").upper()
            if dec in ("REJECTED", "DECLINED", "DEFERRED"):
                ts = str(entry.get("decided_at") or "")
                try:
                    dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
                    if dt >= cutoff:
                        suppressed.add(pid)
                except Exception:
                    suppressed.add(pid)
            elif dec in ("APPROVED", "MODIFIED"):
                suppressed.add(pid)
    except Exception:
        pass
    return suppressed


def _collect_repo_telemetry(
    quant_report: Dict[str, Any],
    ops_reports: Dict[str, Any],
    platform_health: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """Gather lightweight, token-efficient telemetry snapshot for the Gemini Council."""
    file_sizes = {}
    for p in sorted(REPO_ROOT.iterdir()):
        if p.is_file() and p.suffix in (".js", ".html", ".css", ".json", ".py"):
            file_sizes[p.name] = round(p.stat().st_size / 1024.0, 1)

    eng = ops_reports.get("engineering_report") or {}
    sre = ops_reports.get("sre_report") or {}
    ux = ops_reports.get("ux_report") or {}
    finops = ops_reports.get("finops_report") or {}
    live_60d = quant_report.get("live_60d") or {}

    return {
        "timestamp_utc": _utc_iso(),
        "platform_health": platform_health or {},
        "repo_file_sizes_kb": file_sizes,
        "live_60d_quant": {
            "record": live_60d.get("record"),
            "win_rate_pct": live_60d.get("win_rate_pct"),
            "brier": live_60d.get("brier_score"),
            "flat_roi_pct": live_60d.get("flat_roi_pct"),
            "avg_clv_pct": live_60d.get("avg_clv_pct"),
        },
        "engineering_checks": eng.get("checks") or {},
        "sre_summary": {
            "status": sre.get("status"),
            "edge_gateway": sre.get("edge_gateway"),
            "warnings": sre.get("warnings") or [],
            "espn_uptime": sre.get("espn_uptime"),
        },
        "ux_summary": {
            "status": ux.get("status"),
            "score": ux.get("ux_score"),
            "tickets": ux.get("ux_tickets") or [],
        },
        "finops_summary": {
            "status": finops.get("status"),
            "notes": finops.get("notes") or finops.get("summary"),
        },
    }


def _sanitize_preview_css(css: str) -> str:
    """Strip unsafe directives or Android scroll-lock regressions from preview-only CSS."""
    if not css:
        return ""
    cleaned = re.sub(r"@import[^;]+;", "", css, flags=re.I)
    cleaned = re.sub(r"overscroll-behavior-y\s*:\s*none", "", cleaned, flags=re.I)
    return cleaned.strip()[:3000]


def run_ai_council_review(
    run_id: str,
    quant_report: Dict[str, Any],
    ops_reports: Dict[str, Any],
    platform_health: Optional[Dict[str, Any]] = None,
    save_to_disk: bool = True,
) -> Dict[str, Any]:
    """
    Runs the Gemini-powered 12-Agent Council continuous improvement audit.
    Emits ADVISORY proposals (with optional sandboxed preview CSS/HTML mockups for Before/After mobile screenshots)
    and a real natural-language Executive Brief. NEVER edits live source code.
    """
    if not os.environ.get("GEMINI_API_KEY", "").strip():
        return {
            "enabled": False,
            "mode": "deterministic_fallback",
            "reason": "GEMINI_API_KEY secret not set in GitHub Actions",
            "model": None,
            "executive_narrative": None,
            "proposals": [],
            "generated_at": _utc_iso(),
        }

    constitution = load_constitution()
    telemetry = _collect_repo_telemetry(quant_report, ops_reports, platform_health)
    suppressed_ids = _load_suppressed_ids()

    system_prompt = (
        "You are the AlignIQ 12-Agent AI Council (Elena Rostova VP Analytics, Devon Brooks Staff Engineer, "
        "Tomas Lind DevOps/SRE, Dr. Priya Nair Lead Quant, Sora Takahashi Product & UX, Claire Mercer QA Critic).\n"
        "You MUST obey every rule in the COUNCIL CONSTITUTION below:\n\n"
        f"{constitution}\n\n"
        "IMPORTANT: You are in ADVISORY + VISUAL PREVIEW mode. Only weight shifts auto-execute; all UI, UX, "
        "performance, and engineering ideas are presented as suggestions with optional sandboxed Before/After previews.\n\n"
        "Return strictly valid JSON with keys:\n"
        "{\n"
        '  "executive_narrative": "2-3 crisp sentences summarizing health, active wins/risks, and top priority for the CEO.",\n'
        '  "agent_notes": {\n'
        '    "staff_engineer": "1 sentence",\n'
        '    "devops_sre": "1 sentence",\n'
        '    "lead_quant": "1 sentence",\n'
        '    "product_ux": "1 sentence"\n'
        "  },\n"
        '  "proposals": [\n'
        "    {\n"
        '      "proposal_id": "ai-<short-slug>-YYYYMM",\n'
        '      "title": "Short concrete title (max 70 chars)",\n'
        '      "category": "UX|PERFORMANCE|SRE|ENGINEERING|FEATURE",\n'
        '      "owner_agent": "Sora Takahashi (PRODUCT & UX)|Devon Brooks (STAFF ENGINEER)|Tomas Lind (DEVOPS / SRE)|Dr. Priya Nair (LEAD QUANT)",\n'
        '      "severity": "HIGH|MEDIUM|LOW",\n'
        '      "rationale": "Exact data-backed reason why this improves AlignIQ.",\n'
        '      "expected_impact": "Concrete measurable gain (e.g., cleaner mobile card hierarchy or -350ms boot).",\n'
        '      "has_visual_preview": true or false,\n'
        '      "preview_css": "Optional safe CSS rules (using AlignIQ dark vars) to visually simulate the After state in a sandboxed 390x844 mobile screenshot. Empty string if non-visual.",\n'
        '      "preview_banner_html": "Optional small HTML snippet injected at top of #games-feed in the sandboxed After screenshot ONLY to illustrate a new UI card/widget. Empty string if CSS-only or non-visual."\n'
        "    }\n"
        "  ]\n"
        "}\n"
        f"Limit proposals to at most {MAX_PROPOSALS_PER_RUN} highest-impact, concrete, non-duplicate items."
    )

    user_prompt = (
        f"Run ID: {run_id}\n"
        f"Suppressed/Already-Decided Proposal IDs (do NOT re-propose): {sorted(list(suppressed_ids))[:40]}\n\n"
        "LIVE TELEMETRY SNAPSHOT:\n"
        f"{json.dumps(telemetry, indent=2)}\n\n"
        "Audit AlignIQ's live telemetry, mobile UX, SRE health, and quant metrics. "
        "Suggest up to 3 high-value improvements (including at least 1 visual UX/card enhancement with preview_css or preview_banner_html so the CEO can inspect Before vs. After screenshots on their phone)."
    )

    parsed, err = call_gemini_json(
        prompt=user_prompt,
        system_instruction=system_prompt,
        model=DEFAULT_FAST_MODEL,
        temperature=0.25,
    )

    if err or not isinstance(parsed, dict):
        return {
            "enabled": True,
            "mode": "gemini_error_fallback",
            "reason": err or "Invalid JSON from Gemini",
            "model": DEFAULT_FAST_MODEL,
            "executive_narrative": None,
            "proposals": [],
            "generated_at": _utc_iso(),
        }

    clean_proposals: List[Dict[str, Any]] = []
    for raw_p in (parsed.get("proposals") or [])[:MAX_PROPOSALS_PER_RUN]:
        if not isinstance(raw_p, dict):
            continue
        pid = re.sub(r"[^a-zA-Z0-9_-]", "-", str(raw_p.get("proposal_id") or "").strip())[:64]
        if not pid or pid in suppressed_ids:
            continue

        preview_css = _sanitize_preview_css(str(raw_p.get("preview_css") or ""))
        preview_banner = str(raw_p.get("preview_banner_html") or "").strip()[:2500]
        # Strip any <script> tags from preview HTML for absolute safety
        preview_banner = re.sub(r"<script[\s\S]*?</script>", "", preview_banner, flags=re.I)
        has_visual = bool(raw_p.get("has_visual_preview")) and bool(preview_css or preview_banner)

        clean_proposals.append({
            "proposal_id": pid,
            "title": str(raw_p.get("title") or "AI Improvement Suggestion")[:90],
            "category": str(raw_p.get("category") or "UX").upper(),
            "execution_type": "ADVISORY_VISUAL_PREVIEW" if has_visual else "ADVISORY_ONLY",
            "owner_agent": str(raw_p.get("owner_agent") or "Sora Takahashi (PRODUCT & UX)"),
            "severity": str(raw_p.get("severity") or "MEDIUM").upper(),
            "lane": "Advisory Suggestion · No Auto-Code",
            "rationale": str(raw_p.get("rationale") or "")[:400],
            "detail": (
                f"{str(raw_p.get('rationale') or '').strip()} "
                f"Expected Impact: {str(raw_p.get('expected_impact') or 'Improved UX/stability').strip()}"
            )[:550],
            "expected_impact": str(raw_p.get("expected_impact") or "")[:200],
            "has_visual_preview": has_visual,
            "preview_css": preview_css,
            "preview_banner_html": preview_banner,
            "preview_before": f"./council_previews/{pid}_before.png" if has_visual else None,
            "preview_after": f"./council_previews/{pid}_after.png" if has_visual else None,
            "ai_generated": True,
            "model": DEFAULT_FAST_MODEL,
            "generated_at": _utc_iso(),
        })

    result = {
        "enabled": True,
        "mode": "gemini_advisory_live",
        "model": DEFAULT_FAST_MODEL,
        "run_id": run_id,
        "generated_at": _utc_iso(),
        "executive_narrative": str(parsed.get("executive_narrative") or "").strip()[:600],
        "agent_notes": parsed.get("agent_notes") if isinstance(parsed.get("agent_notes"), dict) else {},
        "proposals": clean_proposals,
    }

    if save_to_disk:
        existing = {}
        if AI_PROPOSALS_FILE.exists():
            try:
                old = json.loads(AI_PROPOSALS_FILE.read_text(encoding="utf-8"))
                for item in old.get("proposals") or []:
                    if item.get("proposal_id") and item["proposal_id"] not in suppressed_ids:
                        existing[item["proposal_id"]] = item
            except Exception:
                pass
        for item in clean_proposals:
            existing[item["proposal_id"]] = item
        queue_doc = {
            "updated_at": _utc_iso(),
            "run_id": run_id,
            "model": DEFAULT_FAST_MODEL,
            "executive_narrative": result["executive_narrative"],
            "proposals": list(existing.values())[-12:],
        }
        AI_PROPOSALS_FILE.write_text(json.dumps(queue_doc, indent=2) + "\n", encoding="utf-8")

    return result
