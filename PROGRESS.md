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

The owner authorized GitHub pushes for major updates and a public Render deployment. The default branch is the release branch. Render's static-site build imports data, rebuilds the dashboard and publishes only the web entry point. The historical cache, local credentials and developer environment are excluded.
