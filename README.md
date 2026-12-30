# Apexline | F1 telemetry and race analytics

A browser-based workbench for comparing laps, investigating pit cycles and testing pace forecasts. The example opens on Lewis Hamilton and Max Verstappen at Barcelona in 2021. The original Streamlit tool is preserved for raw-sample braking analysis in [the original guide](docs/STREAMLIT.md).

![Barcelona replay, classification and linked speed traces](docs/overview.png)

## Explore

- Switch between 90 race classifications from 2021–2024. The archive has 1,799 result entries. Driver and team profiles include qualifying, head-to-head results, points progression and finish dispersion.
- RaceData bulk timing covers the 2021–2024 calendar, joined to Jolpica classifications by year, round and driver. The build reports actual weekend, driver and lap coverage. Existing full FastF1 snapshots take precedence. For any selected race, the browser loads per-driver lap/tyre metadata, car telemetry and corner positions from the TracingInsights archive as needed; OpenF1 is a secondary historical fallback from 2023 onward.
- All six workspaces stay visible for every race. Recorded timing, position and pit stops remain usable without car telemetry. Missing lap data, tyres, sectors, flags and traces are identified rather than fabricated. Drivers with no recorded laps cannot be replayed.
- The race briefing puts the winner, gap to P2, fastest lap and distance above the replay and classification. A coverage strip distinguishes recorded, partial, loading, on-demand and unrecorded classification, lap, trace, tyre and weather data.
- Compare up to four laps on seven synchronized Plotly channels. Switch track layers, scrub the clock, hover a chart, pan or zoom, and export CSV or PNG. The URL fragment remembers the session, page, drivers and lap choices. Share it with someone using the same build.
- Explore position, pace, same-lap time gaps, safety-car laps and pit timing. Compare observed stint slopes and try a counterfactual stop schedule.
- Inspect retrospective cross-race next-lap predictions using whole-race GroupKFold holdouts and three estimators. Cached full FastF1 sessions also provide the original within-race forward tests.

[Walkthrough](PROJECT_WALKTHROUGH.md) · [Interview practice](INTERVIEW_PREP.md) · [Résumé bullets](RESUME_BULLETS.md) · [Verification log](PROGRESS.md)

## Local start

The generated dist/index.html embeds imported timing and UI assets; new on-demand archived traces require internet access. On a Mac with an existing build, open it directly or run ./start.command in this directory and visit [localhost](http://127.0.0.1:8000). Stop the server with Control+C. Local history and builds are excluded from Git.

For a fresh checkout use Python 3.14 and Node 24 or later. The first import needs network access. Commands below use macOS or Linux.

```bash
python3.14 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
python -m apex.ingest --history-only
python -m apex.archive
python -m apex.models
npm run build
python -m uvicorn apex.server:app --host 127.0.0.1 --port 8000
```

With the original two FastF1 sessions and Jolpica history already in cache, use python -m apex.ingest --offline. An offline build retains any additional snapshots already imported; to ingest more from a warm FastF1 cache, specify --offline and the desired --session arguments. The original dashboard runs with F1LAB_OFFLINE=1 streamlit run app.py against a warm cache. Only load trusted local FastF1 caches because they contain serialized Python objects.

To add an event from 2018 onward, specify year, round and FastF1 session. Coverage varies. Repeat --session for additional sessions. Refit and rebuild after every import. For example, to request Monza in 2023, run

```bash
python -m apex.ingest --session 2023 15 R --history 2023
python -m apex.models
npm run build
```

Use --history without years to skip remote result refreshes. Jolpica responses are paginated and retried with backoff and Retry-After handling. FastF1 manages its own HTTP cache and limits. The default importer retries known telemetry failures once, tries alternate races in the same season, reuses previously validated snapshots, and prints a season coverage summary. When a season remains unavailable, its race results and profiles still work. The optional legacy featured import requires at least one full FastF1 race; use `python -m apex.ingest --require-full-coverage` to require one race for every season. Render no longer requires this import. Its bulk timing import falls back from the release ZIP to the raw CSVs; if both are unreachable it retains results and on-demand browser timing/telemetry, with models unavailable for races lacking training data. Explicit `--session` imports fail if that specific session is unavailable instead of silently substituting another. Unexpected code errors are not suppressed. An interrupted first import may require rerunning ingestion. The dashboard is built from snapshots, so a data refresh requires rebuilding.

Docker Compose is an alternative. Run docker compose up --build, then open port 8000. The container mounts ./cache and imports the default data if the SQLite file is absent. Docker was unavailable during local testing.

## Architecture

```mermaid
flowchart TD
    F[FastF1 timing and position] --> A[Lap audit and interpolation]
    J[Jolpica results and qualifying] --> H[Join by round and driver]
    A --> D[(SQLite snapshots)]
    H --> D
    T[RaceData lap times / pit stops] --> D
    D --> M[Whole-race and chronological model tests]
    M --> D
    D --> B[Compressed export]
    B --> U[React and Plotly dashboard]
    O[TracingInsights archive / OpenF1] --> U
    D --> R[Starlette API]
    D --> P[(Optional PostgreSQL mirror)]
    P --> R
```

The offline build uses React, strict TypeScript, CSS, esbuild and Plotly.js from the Python Plotly package. Python, FastF1, Pandas, NumPy and scikit-learn handle ingestion and analysis. This build uses Starlette directly and SQLite for local writes. The environment had cached packages for these components and blocked new package downloads and TCP listeners. Embedded timing and cached traces work without a server, CDN, API key or model service; unbundled car traces are retrieved directly from public historical sources.

### Data contract and API

Migration apex/001.sql creates snapshots with id TEXT PRIMARY KEY, payload TEXT NOT NULL and updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP. Each import replaces one complete JSON document in a transaction. Session keys have the form YEAR-ROUND-TYPE. A session contains drivers, their laps, exclusion reasons, timing, tyre information and optional traces. Each trace contains estimated length in metres followed by arrays of elapsed milliseconds, km/h, throttle percent, brake flag, gear, RPM, DRS flag, X and Y in decimetres. History stores classifications and qualifying positions. Models stores evaluation reports by session. No secrets or raw caches belong in Git.

| GET endpoint | JSON response |
| --- | --- |
| /api/snapshots | Available keys and modification timestamps |
| /api/snapshots/history | Array of weekends and result rows |
| /api/snapshots/2021-4-R | Full Spanish race session |
| /api/snapshots/2021-10-Q | British qualifying session |
| /api/snapshots/models | Evaluation data and held-out predictions |

Missing keys return HTTP 404 with a JSON error. Endpoints are read-only. Keep this unauthenticated development server on loopback. The app embeds the compressed export to avoid fetching all data repeatedly. The API provides separate access for analysis.

For an optional PostgreSQL serving mirror, install requirements-postgres.txt, export APEX_POSTGRES_URL using the format in .env.example, then run python -m apex.postgres to upsert local snapshots before starting the server. The API will read the mirror. Refresh the mirror after later imports. Ingestion and the browser export still use SQLite. This optional path is unverified. Environment settings must be exported by the shell.

## How measurements work

FastF1 inclusion rules reject missing, non-positive, deleted, inaccurate and pit-in/out laps. The overview retains all result entries. A trace also needs overlapping timing and position coverage. Speed is integrated using the trapezoid rule. A common grid of 301 progress fractions aligns differing measured lap lengths to the first driver's estimated distance. Continuous channels use linear interpolation. Switches use the last available sample. Replay advances each lap against its own clock. The hover comparison instead holds distance constant. A positive delta is slower than the reference. Rounded sample positions and normalized distance limit spatial precision. Use the original Streamlit tool for braking-onset measurements.

Race gaps compare session timestamps at the same lap number. Stint slopes regress green-lap time on tyre age with at least five laps. Paired compound observations compare soft and medium runners on the same lap within two laps of tyre age. Multiple pairs can share a car. Traffic, fuel and car quality remain confounders. Pit-lane transit includes travel. Stop-cycle gap changes do not prove causation. The simulator adds a compound offset and linear wear on each stint plus a user-specified loss per stop. The first-stop window holds later stops fixed and allows one second above the minimum.

![Stints and stop-cycle changes](docs/strategy.png)

## Evaluation on the 2021 Spanish race

Train on examples whose target was known before the 70th percentile of crossing times. Test on examples whose predictors were available at or after it. Discard all crossing pairs. Each input uses the last completed green lap, tyre age, lap number, position and compound flags. Scaling is fitted on training data only. Forests use 100 trees, minimum leaf size 8 and seed 42.

| Target | Train / test | Baseline | Linear or logistic | Forest |
| --- | ---: | ---: | ---: | ---: |
| Next valid green lap, MAE in s | 671 / 325 | 0.78994 | **0.74184** | 0.77800 |
| Next five green laps, slope MAE in s/lap | 430 / 218 | 0.29142 | **0.28574** | 0.28848 |
| Pit next lap, Brier score | 717 / 334 | **0.02350** | 0.17219 | 0.02970 |

Lower is better. Baselines repeat the prior time, assume zero trend or use the training pit frequency. The first two targets condition on valid future same-stint laps, so scores apply only to that subset. The five-lap windows overlap. Only eight held-out laps contained a pit entry. The baseline won for pit probability. The 90th percentile absolute forest errors were 1.914 s and 0.727 s/lap. These are retrospective errors, not calibrated intervals. These original within-race scores do not establish cross-race generalization or causal strategy benefit. The separate grouped-race experiment holds the entire selected race out, trains on other races using only previous lap time, position, lap number and known pit entry, and includes caution and pit laps. Training can include later seasons, so this is retrospective, not a live forecast.

## Verification

```bash
python -m pytest -q
python tests/run_offline.py
F1LAB_OFFLINE=1 python scripts/verify_exercise.py
F1LAB_OFFLINE=1 python tests/integration_smoke.py
npm run lint
npm run build
npx playwright install chromium
npm test
```

SHOTS=1 updates screenshots during the Playwright run. SINGLE_PROCESS=1 enables the restricted macOS test configuration. The 16 legacy unit tests are included in the 21 pytest tests. The real-data test skips without a database. GitHub Actions defines both the original Streamlit checks and the new dashboard workflow. Local results are documented in PROGRESS.md.

## Limitations and next steps

- The scores in the standings are race points only. Sprint points, penalties applied outside classifications and full championship tie-breaks are omitted. Profile non-finishes include exclusions and non-starts.
- The two cached sessions lacked weather time series and official corner coordinates. The Spanish race has a dry-condition label. Corner markers are estimates from the recorded trajectories. Other sessions use available FastF1 metadata. Position changes can reflect retirements and pit cycles, so there is no asserted overtake count.
- The standalone offline HTML grows as sessions are imported. The hosted static site uses compressed, versioned session assets loaded on demand. All 90 calendar rounds can be selected, but recorded data coverage varies by race, driver and lap. The browser loading new traces requires internet. No guarantee of weather, flag, tyre or trace availability is made. Cross-race models need the bulk timing dataset.
- The package registry and live upstream services were unreachable during the build. Fresh network imports, PostgreSQL, hosted CI, Docker and live TCP serving require verification on a connected host.

## Attribution and rights

Independent educational project. No affiliation with Formula 1, the FIA or any team. Data comes from [FastF1](https://github.com/theOehrly/Fast-F1), [Jolpica](https://github.com/jolpica/jolpica-f1), [TracingInsights RaceData](https://github.com/TracingInsights/RaceData) (Jolpica-derived, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) and [Jolpica terms](https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md)), [TracingInsights Archive](https://github.com/TracingInsights-Archive) and [OpenF1](https://openf1.org/). Imported lap and pit data is transformed and joined for this non-commercial demonstration. The derived RaceData portion retains the source attribution and share-alike license. See the [FIA Barcelona circuit reference](https://www.fia.com/sites/default/files/decision-document/2021%20Spanish%20Grand%20Prix%20-%20Circuit%20Map.pdf) and [race conditions](https://f1dailybrief.com/races/2021/spanish-grand-prix/weather). Source data, marks and dependencies retain their respective rights and terms. This project grants no redistribution rights to underlying race data. The source snapshot had no license file. No new license is granted without the owner's decision.

## Public portfolio deployment

The Render Blueprint in `render.yaml` defines an auto-deploying static site. It uses the same interactive build as the offline demo, so there is no always-on API process or database charge. Render will install the pinned dependencies, import historical classification and recorded race timing, evaluate models and publish `dist/site/`, including the catalog and compressed telemetry files. The hosted site loads only the selected session, while the offline build embeds the full imported dataset. Fresh builds require access to Jolpica and preferably RaceData. They no longer wait for FastF1 telemetry downloads. The browser retrieves archive telemetry only for selected drivers and laps, uses OpenF1 for supported missing traces, and displays explicit status and retry controls. Missing timing or tyres is never manufactured. The local cache, intermediate Plotly bundle and raw upstream responses remain outside the repository. The published page includes the processed analytical observations needed for its interactive charts.

Major tested updates are committed to the GitHub default branch. Render's auto-deploy follows those commits. For an existing Render static site set the branch to `main`, the build command to `bash scripts/render-build.sh`, and the publish directory to `dist/site`. Set the Python and Node versions from the Blueprint. The public demo is independent and non-commercial. API routes and SQL persistence remain available when running the project locally.
