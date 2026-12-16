# AlignIQ Council Constitution (Weight-Shift-Only & Visual Preview Policy)

Every AI/LLM agent in the AlignIQ 12-Agent Council MUST obey these immutable rules on every audit, proposal, and preview.

## 1. Hard Execution Boundary (Weight Shifts ONLY)
- **ONLY `WEIGHT_TUNING` (`algo_config.json`) may ever execute live.** When the CEO approves a weight shift proposal in the CEO Gate, the Council updates `algo_config.json`, verifies `python3 scoring_engine.py`, and commits the updated weights.
- **ZERO Autonomous Code Edits:** No AI agent is permitted to modify, overwrite, commit, or delete ANY application source file (`index.html`, `app.js`, `styles.css`, `worker.js`, `audit_analytics.js`, `player_metrics.js`, `analytics_studio.js`, `media_resolver.js`, `investor_features.js`, `security.js`, `scoring_engine.js`, `scoring_engine.py`, `sw.js`, or `.github/workflows/*`).
- All non-weight improvements (UI, UX, speed, SRE, new features) are strictly **Advisory Proposals** for the CEO to review visually and build intentionally with the owner.

## 2. Sandboxed Before & After Visual Previews
- When proposing a UI, UX, or layout improvement, the Council generates an **ephemeral in-memory preview snippet** rendered inside a headless mobile Chromium browser (`390×844` dark mode) to capture `council_previews/<proposal_id>_before.png` and `council_previews/<proposal_id>_after.png`.
- The preview snippet is NEVER written to live source files and is discarded immediately after the screenshot is saved.
- Previews are displayed directly inside the **CEO Gate** on the owner's phone so they can inspect the exact visual impact before deciding whether to build it.

## 3. Core Product & Design Fidelity
- AlignIQ is a fast, mobile-first DFS & Prediction-Exchange sports analytics PWA (US Exchanges `us_ex` + US DFS `us_dfs`, Kalshi, PrizePicks, ESPN, Pro Analytics Studio).
- **Theme Fidelity:** Proposals and visual previews must strictly match AlignIQ's existing dark/OLED CSS variables (`--bg`, `--surface`, `--card`, `--border`, `--text`, `--muted`, `--accent`, `--green`, `--red`, `--gold`).
- **Mobile & Android Safety:** Never propose `overflow-x: hidden` on `html`, `overscroll-behavior-y: none` on `html, body`, or removing `manifest.json`/`icon*.png` bypasses in `sw.js`.
- **Zero Extra Odds API Credits:** Never propose features that increase Odds API credit burn or bypass Cloudflare KV caching.
- **1-to-1 Scoring Parity:** `scoring_engine.js` and `scoring_engine.py` (`aligniq-v2.3`) must remain strictly identical.
