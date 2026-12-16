"""
AlignIQ 12-Agent Council — Sandboxed Mobile Before/After Preview Renderer (v3.1)
Renders lightweight 390x844 mobile Before vs. After screenshots for pending visual
proposals inside an isolated headless Chromium tab — NEVER modifying any live source file.
Saves PNGs to council_previews/ so the CEO can inspect them directly in the CEO Gate on their phone.
"""

from __future__ import annotations

import functools
import http.server
import json
import socketserver
import sys
import threading
from pathlib import Path
from typing import Any, Dict, List

REPO_ROOT = Path(__file__).resolve().parent.parent
AI_PROPOSALS_FILE = REPO_ROOT / "ai_proposals_queue.json"
ANALYSIS_REPORT_FILE = REPO_ROOT / "analysis_report.json"
PREVIEWS_DIR = REPO_ROOT / "council_previews"
MAX_KEEP_PREVIEW_PAIRS = 6


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass


def _start_local_server() -> tuple[socketserver.TCPServer, int]:
    handler = functools.partial(_QuietHandler, directory=str(REPO_ROOT))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def _prune_old_previews(active_ids: List[str]) -> None:
    if not PREVIEWS_DIR.exists():
        return
    keep_prefixes = set(active_ids[-MAX_KEEP_PREVIEW_PAIRS:])
    for png in PREVIEWS_DIR.glob("*.png"):
        stem = png.stem.replace("_before", "").replace("_after", "")
        if stem not in keep_prefixes:
            try:
                png.unlink()
            except Exception:
                pass


def render_pending_previews() -> Dict[str, Any]:
    """Generate Before/After mobile screenshots for all pending visual AI proposals."""
    if not AI_PROPOSALS_FILE.exists():
        return {"rendered": 0, "reason": "No ai_proposals_queue.json found"}

    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        return {"rendered": 0, "reason": f"Playwright not installed ({exc}); skipping screenshots"}

    queue_doc = json.loads(AI_PROPOSALS_FILE.read_text(encoding="utf-8"))
    proposals = queue_doc.get("proposals") or []
    visual_proposals = [p for p in proposals if p.get("has_visual_preview") and (p.get("preview_css") or p.get("preview_banner_html"))]

    if not visual_proposals:
        return {"rendered": 0, "reason": "No pending visual proposals"}

    PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)
    httpd, port = _start_local_server()
    base_url = f"http://127.0.0.1:{port}/index.html"
    rendered_ids: List[str] = []

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                device_scale_factor=2,
                color_scheme="dark",
                is_mobile=True,
                has_touch=True,
            )

            for prop in visual_proposals[:MAX_KEEP_PREVIEW_PAIRS]:
                pid = str(prop.get("proposal_id") or "").strip()
                if not pid:
                    continue
                before_path = PREVIEWS_DIR / f"{pid}_before.png"
                after_path = PREVIEWS_DIR / f"{pid}_after.png"

                page = context.new_page()
                try:
                    page.goto(base_url, wait_until="domcontentloaded", timeout=25000)
                    # Force-reveal main app shell for visual preview even without Firebase login in CI
                    page.evaluate(
                        """() => {
                            const auth = document.getElementById('auth-screen');
                            const main = document.getElementById('main-app') || document.querySelector('.app-shell');
                            if (auth) auth.style.display = 'none';
                            if (main) main.style.display = 'block';
                        }"""
                    )
                    page.wait_for_timeout(1200)
                    page.screenshot(path=str(before_path), full_page=False)

                    # Inject ephemeral preview CSS & optional banner HTML in memory ONLY (never touches disk)
                    preview_css = str(prop.get("preview_css") or "")
                    preview_banner = str(prop.get("preview_banner_html") or "")
                    if preview_css:
                        page.add_style_tag(content=preview_css)
                    if preview_banner:
                        page.evaluate(
                            """(html) => {
                                const target = document.getElementById('games-feed') || document.querySelector('main') || document.body;
                                const wrap = document.createElement('div');
                                wrap.setAttribute('data-council-preview', 'true');
                                wrap.innerHTML = html;
                                target.prepend(wrap);
                            }""",
                            preview_banner,
                        )
                    page.wait_for_timeout(450)
                    page.screenshot(path=str(after_path), full_page=False)

                    prop["preview_before"] = f"./council_previews/{pid}_before.png"
                    prop["preview_after"] = f"./council_previews/{pid}_after.png"
                    prop["preview_rendered"] = True
                    rendered_ids.append(pid)
                except Exception as exc:
                    prop["preview_rendered"] = False
                    prop["preview_error"] = str(exc)[:180]
                finally:
                    page.close()

            browser.close()
    finally:
        httpd.shutdown()

    _prune_old_previews([str(p.get("proposal_id") or "") for p in visual_proposals])
    AI_PROPOSALS_FILE.write_text(json.dumps(queue_doc, indent=2) + "\n", encoding="utf-8")

    # Sync rendered flags into analysis_report.json so CEO Gate knows images exist
    if ANALYSIS_REPORT_FILE.exists():
        try:
            ar = json.loads(ANALYSIS_REPORT_FILE.read_text(encoding="utf-8"))
            rendered_set = set(rendered_ids)
            for p in (ar.get("ceo_gate") or {}).get("pending_proposals") or []:
                pid = p.get("proposal_id")
                if pid in rendered_set:
                    p["preview_before"] = f"./council_previews/{pid}_before.png"
                    p["preview_after"] = f"./council_previews/{pid}_after.png"
                    p["preview_rendered"] = True
            ANALYSIS_REPORT_FILE.write_text(json.dumps(ar, indent=2) + "\n", encoding="utf-8")
        except Exception:
            pass

    return {"rendered": len(rendered_ids), "proposal_ids": rendered_ids}


def main() -> int:
    res = render_pending_previews()
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
