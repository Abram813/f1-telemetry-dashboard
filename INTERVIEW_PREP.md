# Interview practice

**What user problem did you choose?**

A fan can see a finishing gap but may struggle to separate pace from pit timing. I put the classification, synchronized lap traces, stint history and stop-cycle comparisons in one workflow. My demo starts with the 2021 Spanish race and asks how the gap changed while Hamilton and Verstappen were on different stop schedules.

**Why use two sources?**

FastF1 supplies high-frequency samples. Jolpica gives broad, compact historical results. I can offer 90 race weekends for profiles even though the offline build contains two detailed telemetry sessions. I show only the relevant controls for each type of coverage.

**What is the complexity of aligning laps?**

Cumulative trapezoidal integration is linear in the number of source samples. NumPy interpolates continuous channels on 301 distance points. Binary searches locate the previous observation for each switch, costing O(m log n) for m requested points and n samples. A fixed output length bounds the cost of rendering each lap.

**What could distort a lap comparison?**

Tyre age, fuel load, traffic, weather and distance drift. Normalized lap distance fixes unequal endpoints but cannot correct every local error. I expose sector splits and distinguish a recorded brake-on sample from exact pedal timing.

**How did you prevent leakage?**

A feature row uses a completed lap. Its label can depend on up to five later laps. Training requires the label to be available before one shared timestamp, and testing requires the input to be available after it. Scaling is fit only on training rows. Random splitting would mix neighboring windows and drivers from the same race phase.

**Why did you keep the baseline?**

The training pit frequency scored 0.02350 on Brier loss, beating a forest at 0.02970 and logistic regression at 0.17219. Only eight test cases were positive. I would add race-grouped tests, probability calibration and precision-recall analysis before considering operational use.

**Can the simulator explain what would have happened with a later stop?**

It calculates an estimated difference conditional on explicit parameters. Traffic, safety cars and competitors reacting to the stop are absent. An observed stop-cycle gap change also combines many effects. Neither calculation proves a causal result.

**Why package a standalone app?**

It supports an offline portfolio demo with no service dependency. The cost is a larger initial download and a rebuild after imports. A larger deployment would keep session metadata in the client and fetch selected laps through indexed queries on demand.

**How did you test the project?**

I checked inclusion rules, switch handling, time alignment, target horizons, JSON responses and real lap times. The browser flow changes drivers, exercises replay, exports files, reloads a filtered page, changes the strategy and checks mobile width. I also ran the original Streamlit acceptance flow. Live server binding, Docker and the optional PostgreSQL mirror still need connected-host validation.

**What would you measure with users?**

Ask someone to identify the fastest lap, compare the first stop cycle and explain a model limitation. Record time, incorrect answers and where the interface caused confusion. These are proposed usability measures. No user study has been run.
