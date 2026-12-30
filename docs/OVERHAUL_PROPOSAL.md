# Apexline product and visual overhaul proposal

Status: approved and implemented locally. Abram approved the race-analysis-desk direction in chat after reviewing this proposal.

## Objective

Help a portfolio reviewer or motorsport analyst answer a concrete question about a historical race quickly, understand which recorded data supports the answer, and move into a deeper comparison without confusing archived data gaps for product failures.

The project already has six useful workspaces, a 2021–2024 race-results archive, two bundled detailed sessions, and on-demand historical timing and telemetry. The redesign will build on those real capabilities. It will not add live-data claims, generated race facts, or new ML claims.

## Proposed direction: race analysis desk

Keep Apexline's dark motorsport identity and red brand accent. Shift the interface from a generic dark dashboard toward a focused race-analysis desk: one persistent event context, an explicit data-coverage summary, and a primary analysis surface with supporting evidence beside it. Use compact technical typography for readings and readable proportional type for explanations. Use driver colors for comparisons and red only for brand and selected navigation.

Reference principles: F1 Live Timing connects lap/sector data, track position, car detail, and weather in one task context; Grafana places visualization controls with the panels they change. These are interaction references only. Apexline retains its own layout, wording, colors, and assets.

## Wireframes

### Desktop, overview / race briefing

```text
┌────────────┬─────────────────────────────────────────────────────────────────────┐
│ APEXLINE   │ 2021  Spanish Grand Prix  ·  Race                    [share state]  │
│            ├─────────────────────────────────────────────────────────────────────┤
│ Overview   │  DATA AVAILABLE  Results ✓  Lap timing ✓  Car traces ✓  Weather —  │
│ Telemetry  ├─────────────────────────────────────────────────────────────────────┤
│ Race       │ Spanish Grand Prix                         66 laps · Barcelona      │
│ Strategy   │ Hamilton won · Verstappen +15.841 s · Fastest lap 1:18.149          │
│ Models     │ [Compare laps: HAM L54 1:20.665] [VER L62 1:18.149] [+ driver]       │
│ Profiles   ├────────────────────────────────────┬────────────────────────────────┤
│            │ CIRCUIT REPLAY                      │ CLASSIFICATION                 │
│            │ map + chosen telemetry layer        │ searchable rows + result facts │
│            │ playback controls close to map      │ timing source / data note      │
│            ├────────────────────────────────────┴────────────────────────────────┤
│            │ LAP COMPARISON · Speed / throttle / brake / gear / …               │
│            │ synchronized plot; selected drivers and export beside the chart     │
└────────────┴─────────────────────────────────────────────────────────────────────┘
```

For a results-only event, keep classification and grid-to-finish analysis available. Replace replay and trace comparison with a clear coverage explanation and a link to the nearest available detailed session. Do not show an empty chart as if data were expected.

### Mobile, overview / race briefing

```text
┌──────────────────────────────────────┐
│ APEXLINE       2021 · Spanish GP  ▾   │
├──────────────────────────────────────┤
│ Overview  Telemetry  Race  Strategy   │  horizontally scrollable workspace tabs
│ Models  Profiles                     │
├──────────────────────────────────────┤
│ DATA: results ✓ timing ✓ traces ✓    │
│ Spanish Grand Prix · Race · 66 laps   │
│ Hamilton · winner                     │
│ [Driver / lap selectors]              │
├──────────────────────────────────────┤
│ CIRCUIT REPLAY                        │
│ map                                   │
│ [play] ━━━━━━━━━━━ [speed]            │
├──────────────────────────────────────┤
│ CLASSIFICATION                        │
│ compact rows; scroll within table     │
├──────────────────────────────────────┤
│ LAP COMPARISON                        │
│ chart with horizontal-safe controls   │
└──────────────────────────────────────┘
```

Mobile retains the same event and driver state, moves workspace navigation into a clearly labeled horizontally scrollable row, and stacks analysis surfaces. The table remains locally scrollable; page content must not overflow horizontally.

## Feature decisions and acceptance criteria

| ID | Decision | Reason and tradeoff | Acceptance check |
|---|---|---|---|
| A1 Event context and shareable selection | Keep and simplify | Event, workspace, driver, lap, URL, and local persistence are already core behavior. Preserve compatibility while making the active event easier to scan. | Switch season/event/workspace, reload a shared fragment, and retain valid selections. |
| A2 Data coverage and empty states | Elevate | README and current UI explicitly document partial coverage; users should see available results, timing, traces, tyre data, and weather before interpreting a panel. More visible detail adds a small amount of chrome. | Full, partial, and unavailable events each state exactly what is recorded and provide a valid next action. |
| A3 Overview race briefing | Reshape | Existing metric tiles, replay, classification, and charts work but do not establish a clear reading order. Lead with race outcome and available evidence, then put controls next to the analysis they change. | A user can identify winner, gap, event coverage, choose laps, and read the corresponding replay/chart without hunting across the page. |
| A4 Six analysis workspaces | Keep; standardize | Telemetry, race analysis, strategy, models, and profiles are valuable differentiated work. A global redesign must not silently remove them. | Existing calculations and actions remain reachable, with workspace-specific loading, empty, unavailable, and error states. |
| A5 Retrospective ML reporting | Keep; clarify | Current documentation accurately distinguishes grouped retrospective validation from live forecasting and notes when a baseline wins. | Every score shows target, unit, evaluation split, baseline, sample count/limitations, and no live-forecast implication. |
| A6 New live telemetry, more seasons, new model families | Defer | These require new reliable data and validation; visual work cannot establish their availability or predictive value. | No new source, model, or coverage claim is included in this release. |
| A7 Change frontend framework or add a dashboard library | Reject for this scope | React, TypeScript, CSS, esbuild, and Plotly already support the app; changing stack adds migration and bundle risk without evidence it improves the analysis task. | No new runtime dependency; preserve static hosted and standalone build modes. |

## Scope and sequence

1. Rework the shell, event context, coverage status, and overview hierarchy.
2. Apply consistent workspace headers, filters, status messages, and responsive behavior to all six existing workspaces while retaining analysis logic.
3. Verify the main interactions on desktop and mobile, run the existing Python, lint, build, and Playwright checks, and update README/screenshots only after the implementation is approved and verified.

Success means the existing supported workflows remain correct, the current data limits are visible, and the product is easier to navigate at desktop and mobile widths. No user research or production adoption evidence is available, so this is a usability hypothesis rather than a measured user-outcome claim.

## Product review (coordinator applying PM perspective)

Reviewed project basis: current README, PLAN, PROGRESS, `web/main.tsx`, `web/analysis.tsx`, `web/style.css`, `e2e/dashboard.spec.cjs`, and `docs/overview.png`; repository HEAD `a81f11f` (`release`). The user-supplied brief confirms the intended portfolio audience and analytical integrity requirements.

- A1–A5: ready for visual approval. They preserve the core product job and existing analysis; acceptance criteria are verifiable with current assets and tests.
- A6: defer. The known archive is partial, and adding a source/model is a separate data and validation project.
- A7: reject. Existing stack matches the supported static/standalone architecture.
- Main risk: coverage wording may be overstated if it infers data availability from session-level flags. Implementation must derive each coverage state from actual selected-event fields/assets and keep unknown distinct from unavailable.
- Privacy/security and operating cost: no account, new service, or new data collection is proposed. Keep the existing free static hosting and source attribution.
- Accessibility and responsive guardrails: semantic headings/labels, keyboard-visible focus, usable control names, no page-level horizontal overflow at 390 px, and reduced-motion respect for any added motion.

This was a coordinator review applying the PM perspective, not an independent PM review. The user approval was received before implementation. The accepted packet fingerprint at the implementation gate was `160065a8457112a1d09b8c7b829bed697a16c065b01cbbf375023f940b10d644` for this document.

## Implementation and verification

- Replaced the old collapsible icon rail with named desktop workspace navigation and a horizontally scrollable, labeled mobile workspace row.
- Kept season, Grand Prix, and session selection together in a persistent event bar; added a copy-link action with a browser-address fallback.
- Added a data-coverage summary for classification, lap timing, car traces, tyre data, and weather. Statuses distinguish recorded, partial, loading, on-demand, and not recorded.
- Replaced overview metric tiles with a race briefing led by the winner, gap to P2, fastest lap, and race distance. Existing replay, classification, comparison, and analytical workspaces remain in place.
- Refined responsive spacing and touch targets, preserved visible keyboard focus, and disabled nonessential animation for reduced-motion preferences.
- Updated `docs/overview.png`, `docs/race.png`, `docs/strategy.png`, and `docs/mobile.png` from the Playwright run.

Checks run against the local build:

- `.venv/bin/python -m pytest -q` — 29 passed; 16 existing NumPy deprecation warnings.
- `.venv/bin/python tests/run_offline.py` — 16 passed.
- `F1LAB_OFFLINE=1 .venv/bin/python scripts/verify_exercise.py` — passed; reproduced the recorded +11.128 m comparison.
- `F1LAB_OFFLINE=1 .venv/bin/python tests/integration_smoke.py` — passed both existing dashboard flows.
- `npm run lint` and `npm run build` — passed.
- All four Playwright tests passed in separate `SINGLE_PROCESS=1` invocations. One combined run could not complete because Chromium was terminated by the macOS sandbox between test contexts; no app assertion failed in that run. The separate runs verified overview interactions, all six hosted workspaces, archive failure/retry, timing-only data, and 390 px mobile overflow.

The measurements above are test results, not user-study evidence. Release commit `5adcc8acb2490c3e446c2a91252b6f13205e1bb7` was pushed to `main`; GitHub Actions `Apexline` run 6 and `fresh-clone-ci` run 13 both passed. The public Render URL returned HTTP 200 on 2026-12-30, but still reported a 2026-12-16 last-modified date and the old “Collapse navigation” control. The new revision is not verified live, and no Render dashboard/API deployment access was available to investigate or trigger a deployment.

## Evidence and references

- Existing product capabilities and analytical limitations: [README](../README.md), [PROGRESS](../PROGRESS.md), and the current `web/` implementation.
- F1 Live Timing capability context: https://www.formula1.com/en/timing/f1-live
- F1 Live Timing support description: https://f1help.formula1.com/article/F1-Live-Timing
- Grafana panel and visualization organization: https://grafana.com/docs/grafana/latest/visualizations/
