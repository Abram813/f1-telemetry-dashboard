# Take a lap through Apexline

Open dist/index.html in a current browser. Select 2021, Spanish Grand Prix and Race. The two default drivers are Hamilton and Verstappen. Their fastest laps happened at different times in the race, so comparing them tells you how those two laps differed under their respective conditions.

## 1. Follow the data

Start in apex/ingest.py. FastF1 supplies a table of laps plus separate position and car samples. Jolpica supplies classifications. The join uses year, round and driver code. The existing f1lab/data.py audit marks inaccurate laps, stops and deleted times. The race chart still needs pit laps to show strategy, so each lap retains its audit reason. Only suitable laps receive a comparison trace.

## 2. Compare like positions

Press Play. The dots show where each car was at the same elapsed time after its own start. Pause and hover the speed chart. Now you are asking how fast each driver was at the same fraction of the circuit. Those are different questions.

To turn speed into distance, convert km/h to m/s and multiply the average speed of adjacent samples by elapsed seconds. Add the pieces. Each lap is then divided into 300 segments. A brake channel can be on or off, so the code holds the last observed value. Interpolating it like speed would create misleading partial braking.

Switch to British qualifying. The fastest valid laps are 86.023 s for Hamilton and 86.209 s for Verstappen. The original scripts/verify_exercise.py checks sampled braking in the 3,700–4,200 m window. Hamilton's first recorded brake-on row was 11.128 m farther along. This cannot identify the exact instant of pedal application.

## 3. Investigate the strategy

Return to Spain and open Race analysis. Compare position with driver gap. A pit stop can cost a position without an on-track pass. In Strategy, Hamilton entered the pits on laps 28 and 42. Verstappen stopped on 24 and 60. Compare the gap before the early entry and after the late driver's out-lap. Other factors can change that gap during the intervening laps.

Set a one-stop plan, soft then medium, with a stop on lap 33. The simulator should read zero against its reference. Move the stop or change wear to see how the result changes. A stint of length n has ages 0 through n−1. The total wear surcharge is wear × n × (n−1) / 2. The defaults are adjustable illustrations.

## 4. Interpret the models

Read apex/models.py. One row contains the information available after a completed lap and a later outcome. The five-lap label is the slope of a line fitted to the next five lap times. The split discards rows whose labels become known across the cutoff. This avoids training on future outcomes.

Linear regression reduced average next-lap error by about 0.048 seconds relative to repeating the last lap. For pit predictions the simplest model won. This is useful evidence about the limits of the available data. Test across more circuits before claiming that either result generalizes.

## 5. Change the app

The database stores one snapshot per key. apex/export.py compresses them and build.cjs packages the React interface with Plotly. web/main.tsx owns selectors and profiles. web/ui.tsx handles maps, charts and tables. web/analysis.tsx holds race and model views. web/data.ts defines shared types and calculations. After a frontend change run npm run lint, npm run build and npm test. After a pipeline change, reimport and retrain first.
