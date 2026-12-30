Initial inspection complete. Network and TCP bind blocked. Located two FastF1 sessions and cached Python and JS dependencies.
Imported main 936f7fd into a local snapshot. Existing suite passed 16 tests. Ingested two sessions (1,201 traces), 90 race weekends, evaluated models. Dashboard integration underway.

All 90 rounds now available in the results selector. Added four-driver replay, comparison, stint simulator, profiles, race review and model evaluation. Upgraded the pace-change target to a five-lap forward slope. First desktop/mobile review complete. Fixed the replay cursor after zooming and rotated Silverstone. Verified the legacy demo and race acceptance flow using F1LAB_OFFLINE=1. Added Docker and CI definitions. PostgreSQL serving mirror requires optional packages.

## Local verification

- Recovered 21 upstream files via the GitHub connector from main at 936f7fd85713c615becd96de0b656890fa40cbfa. Shell DNS blocked git clone. Local Git history begins with an imported snapshot. Compare the local main and apexline branches or apply the change commit to a normal clone. No remote writes.
- Cached FastF1 and Jolpica import passed. SQLite contains 1,799 archive entries, 1,080 Spanish race traces and 121 British qualifying traces.
- Local pytest passed 21 tests with 16 deprecation warnings. The 16 original offline tests are a subset. The braking exercise reproduced +11.128 m. Streamlit AppTest passed both sessions using offline mode after DNS prevented the online schedule check.
- Strict TypeScript, ESLint, esbuild and one Playwright end-to-end workflow passed. Visually reviewed desktop and 390-pixel mobile screenshots. The standalone build was tested in Chromium using the macOS single-process setting.
- The local shell denied TCP bind on 127.0.0.1. Uvicorn initialized but could not stay up. API routes were exercised in process. No Docker executable was present. PostgreSQL, live refresh, remote CI and a normal TCP server remain unverified.
- Additional scope for later work includes official championship standings, weather coverage, causal strategy modeling, reliable pass classification, cross-race validation and per-session lazy loading.

## Publication workflow

The owner authorized GitHub pushes for major updates and a public Render deployment. The default branch is the release branch. Render's static-site build imports data, rebuilds the dashboard and publishes the web entry point and compressed session assets. The historical cache, local credentials and developer environment are excluded.


## Season-switch release

- Keep all six workspaces accessible across seasons and preserve the selected workspace when switching events.
- Default online import: Spanish GP races for 2021–2024 and 2021 British qualifying. The featured race is preferred when switching seasons; other weekends remain results-only until imported. Results-only race analysis reports grid-to-finish changes and recorded fastest laps.
- Hosted build loads compressed telemetry assets on demand rather than embedding all sessions in the page. Verified the production shell, session fetch/retry, archived data behavior, and season navigation using the existing cached sessions.
- Existing 21 Python tests, TypeScript/ESLint/build and both Playwright scenarios passed locally (separate single-process browser invocations due to the sandbox). DNS prevents new FastF1 imports and direct GitHub pushes from this environment. Online season coverage is checked by CI after importing the new sessions.


## Reliability fix after season-switch release

- GitHub Actions run 49678376114 successfully saved the 2022 Spanish race, then reported no car, position or timing data for the 2023 Spanish race. The failure prevented the 2024 import and the browser checks.
- Default ingestion now retries expected availability failures, tries the British and Hungarian races in the affected season, retains valid historical snapshots, stops new requests on an explicit rate limit, and logs the actual coverage. At least one race is required for a publishable default build; strict full-year coverage is available as an explicit check.
- Browser integration tests now exercise every season against the actual imported catalog, including results-only and full-analysis paths. The exact 2021 reference scenario runs whenever both original snapshots are available. Unknown import/code failures still fail verification.

## Race-analysis-desk redesign

- Reviewed and approved scope is documented in [OVERHAUL_PROPOSAL.md](docs/OVERHAUL_PROPOSAL.md). Preserved the React/TypeScript/Plotly static architecture and all six analysis workspaces.
- Added persistent session controls and link copying, named responsive workspace navigation, explicit per-session data coverage, and a race briefing that leads with recorded race facts.
- Updated screenshots for overview, race analysis, strategy, and the 390 px mobile viewport.
- Verification: 29 pytest tests, 16 offline legacy tests, FastF1 braking exercise, original Streamlit integration flows, lint, production build, and all four Playwright cases passed. Browser cases were run separately with the documented single-process flag because the sandbox terminated Chromium when contexts were reused in one invocation. The full combined browser invocation is therefore environment-blocked, while each individual test passes.
- Release commit `5adcc8acb2490c3e446c2a91252b6f13205e1bb7` was pushed to `main`. GitHub Actions `Apexline` run 6 and `fresh-clone-ci` run 13 both passed on that SHA.
- Render URL `https://apexline-f1-telemetry.onrender.com` returned HTTP 200 on 2026-12-30, but the response still had `Last-Modified: 2026-12-16` and the old “Collapse navigation” UI. The new revision is not verified live; no Render dashboard/API deployment access was available to diagnose or trigger it.
