import React, { useState } from 'react';
import { Session, Picked, Lap, Model, Race, mean, sd, clean, fmt, group, compounds, signed, slope, indices, corners, csv } from './data';
import { Panel, Chart, Select, Table, Series } from './ui';

export function Telemetry({ s, picks, time, seek, mini = false }: {
    s: Session;
    picks: Picked[];
    time: number;
    seek: (t: number) => void;
    mini?: boolean;
}) {
    const ref = picks[0].lap.tr;
    const x = indices.map(i => Math.round(i / 300 * ref[0]));
    const labels = ['km/h', 'Throttle %', 'Brake', 'Gear', 'RPM', 'DRS', 'Delta s'];
    const channels = mini ? ['Speed'] : ['Speed', 'Throttle', 'Brake', 'Gear', 'RPM', 'DRS', 'Delta'];
    const lines = picks.flatMap(d => channels.map((name, k) => {
        const tr = d.lap.tr;
        return { name: d.code + ' ' + name, x, y: k === 6 ? indices.map(i => (tr[1][i] - ref[1][i]) / 1000) : tr[k + 2] as number[], color: d.ink, dash: d.dash, axis: k ? k + 1 : undefined, step: [2, 3, 5].includes(k) };
    }));
    const marks = corners(s, ref);
    const sectors = picks[0].lap.sectors.map((v, k) => [k + 1, ...picks.map(d => d.lap.sectors[k])]);
    return <>
    <Panel title={mini ? 'Speed comparison' : 'Telemetry channels'} action={<button onClick={() => csv('telemetry', [['Distance m', ...lines.map(l => l.name)], ...x.map((v, i) => [v, ...lines.map(l => l.y[i])])])}>CSV ↓</button>}>
 <p>{picks.map(d => d.code + ' · ' + (d.lap.traceSource || 'FastF1')).join(' · ')}</p>
 <Chart lines={lines} labels={labels.slice(0, channels.length)} unit={'Distance · m (' + picks[0].code + ')'} cursor={ref[1].findIndex(v => v >= time * 1000) < 0 ? 1 : ref[1].findIndex(v => v >= time * 1000) / 300} seek={v => seek(ref[1][x.indexOf(v)] / 1000)}/>
 </Panel>
 {!mini && <>
        <Panel title="Lap summary">
        <Table head={['Driver', 'Lap time', 'Max km/h', 'Avg km/h', 'S1', 'S2', 'S3']} rows={picks.map(d => [d.code, fmt(d.lap.time), Math.max(...d.lap.tr[2]), (d.lap.tr[0] * 3.6 / d.lap.time).toFixed(1), ...d.lap.sectors])}/>
 {picks.slice(1).map(d => { if (d.lap.sectors.some(v => v === null) || picks[0].lap.sectors.some(v => v === null)) return null; const gains = sectors.map((a, i) => a[1] - d.lap.sectors[i]); const k = gains.indexOf(Math.max(...gains)); return <p key={d.code}>{d.code} vs {picks[0].code} · Best relative sector S{k + 1} ({signed(-gains[k])} s). Positive delta means slower than {picks[0].code}.</p>; })}</Panel>
 <Panel title="Corner speeds">
        <p>Approximate turn locations. Entry and exit are sampled three grid points either side of the turn, about {Math.round(ref[0] / 100)} m. Values in km/h.</p>
 {marks.length === 0 && <p>Corner location data is unavailable for this circuit.</p>}
 <Table head={['Turn', 'Distance', ...picks.map(d => d.code + ' in / out')]} rows={marks.map(([n, i]) => [n, x[i] + ' m', ...picks.map(d => d.lap.tr[2][Math.max(0, i - 3)] + ' / ' + d.lap.tr[2][Math.min(300, i + 3)])])}/>
        </Panel></>}
 </>;
}

export function RaceView({ s, picks }: {
    s: Session;
    picks: Picked[];
}) {
    const laps = s.drivers.flatMap(d => d.laps);
    const sc = [...new Set(laps.filter(l => /[467]/.test(l.status)).map(l => l.n))];
    const first = new Map(group(laps.filter(l => l.end != null), l => String(l.n)).map(([n, a]) => [+n, Math.min(...a.map(l => l.end))]));
    const reference = new Map(picks[0].laps.map(l => [l.n, l.end]));
    const series = (fn: (l: Lap) => number | null) => picks.map(d => ({ name: d.code, x: d.laps.map(l => l.n), y: d.laps.map(fn), color: d.ink, dash: d.dash }));
    const stats = s.drivers.map(d => { const known = d.laps.some(l => l.status); const t = (known ? clean(d) : d.laps.filter(l => !l.pitStop && l.n > 1)).map(l => l.time).filter(t => Number.isFinite(t) && t > 0); return { d, t, spread: sd(t) }; }).filter(r => r.t.length >= 10).sort((a, b) => a.spread - b.spread);
    const [metric, set] = useState('Position');
    const options: Record<string, (l: Lap) => number | null> = { 'Position': l => l.p, 'Lap time': l => l.time, 'Leader gap': l => s.source !== 'Results + archive' && l.end != null && first.has(l.n) ? l.end - first.get(l.n)! : null, 'Driver gap': l => l.end && reference.get(l.n) ? l.end - reference.get(l.n)! : null };
    return <>
    <Panel title="Race progression" action={<Select label="Race metric" value={metric} items={Object.keys(options)} set={set}/>}>
 <Chart labels={[metric === 'Position' ? 'Position' : 'Seconds']} lines={series(options[metric])} reverse={metric === 'Position'} bands={sc}/>
 <p>{s.source === 'Results + archive' ? 'Leader gap is unavailable without field-wide timing.' : 'Gaps use the same lap’s recorded crossing times.'} Driver gap is relative to {picks[0].code}. Amber marks safety car or virtual safety car laps {sc.sort((a, b) => a - b).join(', ') || 'if recorded'}. Position changes can include pit cycles.</p>
    </Panel>
 <Panel title="Race pace">
    <p>{stats[0]?.d.code || 'No driver'} {stats.length ? 'had the lowest lap-time standard deviation among drivers with 10+ eligible laps.' : 'has at least ten eligible laps.'} When track status is recorded, only valid green laps are used. Timing-only drivers exclude recorded pit-entry laps and lap 1; cautions may remain.</p>
 <Table head={['Driver', 'Laps', 'Mean pace', 'SD (s)', 'Stops on lap', 'Net positions*']} rows={stats.map(({ d, t, spread }) => [d.name, t.length, fmt(mean(t)), spread.toFixed(3), d.laps.filter(l => l.pit || l.pitStop).map(l => l.n).join(', ') || '—', d.laps[0].p - d.laps.at(-1)!.p])}/>
    <p>*From first to last recorded lap. This is not an overtake count.</p>
    </Panel></>;
}

export function Strategy({ s, picks }: {
    s: Session;
    picks: Picked[];
}) {
    const total = Math.max(2, s.raceDistance || 0, ...s.drivers.flatMap(d => d.laps.map(l => l.n)));
    const [stops, setStops] = useState(2), [loss, setLoss] = useState(22), [deg, setDeg] = useState(.06);
    const [tyres, setTyres] = useState(['SOFT', 'MEDIUM', 'MEDIUM', 'HARD']);
    const [pit, setPit] = useState([.36, .68, .85].map(f => Math.round(f * total)));
    const [offset, setOffset] = useState([0, .35, .7]);
    const options = ['SOFT', 'MEDIUM', 'HARD'];
    const marks = pit.slice(0, stops);
    const valid = marks.every((p, i) => p > (marks[i - 1] || 0) && p < total && Number.isInteger(p));
    const cost = (ends: number[], seq: string[]) => ends.length * loss + [...ends, total].reduce((sum, end, i) => {
        const len = end - (ends[i - 1] || 0);
        return sum + len * offset[options.indexOf(seq[i])] + deg * len * (len - 1) / 2;
    }, 0);
    const delta = cost(marks, tyres) - cost([Math.round(total / 2)], ['SOFT', 'MEDIUM']);
    const candidates = Array.from({ length: total - 1 }, (_, i) => i + 1).filter(i => i < (marks[1] || total)).map(i => ({ i, v: cost([i, ...marks.slice(1)], tyres) }));
    const min = Math.min(...candidates.map(x => x.v)), window = candidates.filter(x => x.v <= min + 1);
    const stints = picks.flatMap(d => group(clean(d).filter(l => l.stint != null && l.age != null && l.compound !== 'UNKNOWN'), l => String(l.stint)).map(([n, a]) => ({ d, n, a, rate: slope(a) })));
    const lines: Series[] = stints.map(({ d, n, a }) => ({ name: d.code + ' · ' + n, x: a.map(l => l.age), y: a.map(l => l.time), color: compounds[a[0].compound] }));
    const matched = group(s.drivers.flatMap(d => clean(d)), l => String(l.n))
        .flatMap(([, a]) => {
        const soft = a.filter(l => l.compound === 'SOFT'), medium = a.filter(l => l.compound === 'MEDIUM');
        return soft.flatMap(u => medium.filter(v => Math.abs(u.age - v.age) <= 2).map(v => u.time - v.time));
    });
    const worst = stints.filter(o => o.a.length >= 5 && Number.isFinite(o.rate)).sort((a, b) => b.rate - a.rate)[0];
    return <>
    <Panel title="Stint history">
    <div className="stints">{picks.map(d => <div key={d.code}><b>{d.code}</b>{group(d.laps.filter(l => l.stint != null && l.compound !== 'UNKNOWN'), l => String(l.stint)).map(([n, a]) => <span key={n} style={{ width: a.length / total * 100 + '%', background: compounds[a[0].compound] || '#aaa' }} title={a[0].compound + ' · ' + a.length + ' laps'}>{a[0].compound[0]} {a.length}</span>)}</div>)}</div>
 <Table head={['Driver', 'Pit lap', 'Lane time', 'Position before → after', 'Gap change vs reference*']} rows={picks.flatMap(d => d.laps.flatMap((l, i) => {
            const next = d.laps[i + 1], prev = d.laps[i - 1], other = picks.find(x => x !== d);
            if (!l.pit && !l.pitStop) return [];
            if (!l.pit || !next?.out) return [[d.code, l.n, l.pitDuration == null ? '—' : l.pitDuration.toFixed(2) + ' s (recorded)', (prev?.p ?? '—') + ' → ' + (next?.p ?? '—'), '—']];
            const ref = (n: number) => other?.laps.find(x => x.n === n)?.end;
            const a = ref(prev?.n), b = ref(next.n);
            return [[d.code, l.n, (next.out - l.pit).toFixed(2) + ' s', prev?.p + ' → ' + next.p, a && b && prev?.end != null && next.end != null ? other?.code + ' ' + signed(next.end - b - prev.end + a) + ' s' : '—']];
        }))}/>
    <p>*Change from the lap before entry to the out-lap against the first other selected driver. Negative means gained time. Lane transit includes travel. Traffic and rival stops also affect the gap.</p>
 {picks.length > 1 && group(picks.slice(0, 2).flatMap(d => d.laps.filter(l => l.pit).map(l => ({ d, l }))), v => String(v.l.stint)).map(([n, stops]) => {
            if (stops.length !== 2)
                return null;
            const [early, late] = stops.sort((a, b) => a.l.n - b.l.n);
            const gap = (lap: number) => Number(early.d.laps.find(l => l.n === lap)?.end ?? NaN) - Number(late.d.laps.find(l => l.n === lap)?.end ?? NaN);
            const change = gap(late.l.n + 1) - gap(early.l.n - 1);
            return Number.isFinite(change) && late.l.n !== early.l.n ? <p key={n}>Stop {n} · {early.d.code} stopped {late.l.n - early.l.n} laps earlier. {change < 0 ? early.d.code + ' (undercut)' : late.d.code + ' (overcut)'} gained {Math.abs(change).toFixed(2)} s across the full stop cycle. This is an observed gap change.</p> : null;
        })}</Panel>
 <Panel title="Strategy simulator" action={<Select label="Stops" items={[1, 2, 3].map(i => [i, i + ' stop' + (i === 1 ? '' : 's')])} value={stops} set={v => setStops(+v)}/>}>
 <div className="fields">{tyres.slice(0, stops + 1).map((t, i) => <label key={i}>Stint {i + 1}<Select label={'Compound ' + i} value={t} items={options} set={v => setTyres(tyres.map((x, j) => i === j ? v : x))}/></label>)}
 {marks.map((v, i) => <label key={i}>Pit lap {i + 1}<input type="number" min={1} max={total - 1} value={v} onChange={e => setPit(pit.map((x, j) => i === j ? +e.target.value : x))}/></label>)}
 <label>Loss per stop (s)<input type="number" min="0" value={loss} onChange={e => setLoss(Math.max(0, +e.target.value))}/></label>
 <label>Wear (s/lap)<input type="number" step=".01" min="0" value={deg} onChange={e => setDeg(Math.max(0, +e.target.value))}/></label>
 {offset.map((v, i) => <label key={i}>{options[i]} offset (s)<input type="number" step=".05" value={v} onChange={e => setOffset(offset.map((x, j) => i === j ? +e.target.value : x))}/></label>)}</div>
 <p className="callout">{valid ? signed(delta) + ' s vs soft → medium one-stop at lap ' + Math.round(total / 2) + ' · First stop within 1 s of optimum on laps ' + window[0]?.i + '–' + window.at(-1)?.i : 'Enter increasing pit laps before the finish.'}</p>
 <p>Illustrative inputs. Each lap adds the compound offset plus wear × laps since the stop. Other stops stay fixed for the window. No fuel, traffic, caution, legality or weather adjustments.</p>
    </Panel>
 <Panel title="Tyre-age curves">
    {lines.length ? <Chart labels={['Lap s']} lines={lines} unit="Tyre age · laps"/> : <p>No verified tyre-age data for the selected drivers. Recorded pit stops are shown above where available.</p>}
 <Table head={['Driver', 'Stint', 'Compound', 'Green laps', 'Mean', 's / lap']} rows={stints.map(({ d, n, a, rate }) => [d.code, n, a[0].compound, a.length, fmt(mean(a.map(l => l.time))), a.length >= 5 && isFinite(rate) ? signed(rate) : '—'])}/>
 {matched.length > 0 && <p>Across {matched.length} field-wide pairs on the same green lap within two laps of tyre age, {mean(matched) < 0 ? 'soft' : 'medium'} was quicker by {Math.abs(mean(matched)).toFixed(3)} s on average. Driver and car differences remain.</p>}
 <p>{worst && 'Largest slope: ' + worst.d.code + ' stint ' + worst.n + '. '}Linear fits need five green laps. Fuel burn and traffic confound tyre wear.</p>
 </Panel></>;
}

export function Models({ models }: {
    models: Model[];
}) {
    const [n, set] = useState(0);
    const m = models?.[n];
    if (!m)
        return <p>Insufficient race data for a forward test.</p>;
    const pit = m.events !== null;
    const cross = m.validation === 'grouped-race';
    const trend = m.title === 'Five-lap trend';
    return <>
    <Panel title={cross ? "Cross-race validation" : "Forward validation"} action={<Select label="Target" items={models.map((a, i) => [i, a.title])} value={n} set={v => set(+v)}/>}>
 <p>{cross ? 'Other races for training · ' + m.train + ' examples. Entire selected race held out · ' + m.test + ' examples. Retrospective grouped validation, not a live forecast.' : 'First 70% of crossing times for training · ' + m.train + ' examples. Final 30% for testing · ' + m.test + ' examples. Pairs crossing the cutoff are dropped.'} Lower is better.</p>
 <Table head={['Estimator', pit ? 'Brier score' : trend ? 'Mean absolute error (s/lap)' : 'Mean absolute error (s)']} rows={m.scores.map((v, i) => [[pit ? 'Training frequency' : trend ? 'No change' : 'Previous lap', pit ? 'Logistic regression' : 'Linear regression', 'Random forest'][i], v.toFixed(5)])}/>
 <p className="callout">{Math.min(...m.scores) === m.scores[0] ? 'Neither fitted model beat the baseline.' : 'Lowest error: ' + (m.scores[1] < m.scores[2] ? 'linear regression' : 'random forest') + '.'} {pit ? m.events + ' pit entries in the test set. Do not use this for pit calls.' : '90th percentile absolute forest error: ' + m.p90 + (trend ? ' s/lap.' : ' s.')}</p>
 <p>{cross ? 'Predict the next recorded lap from the previous lap time, race lap, position and known pit entry. Includes pit and caution laps; no tyre or flag values are fabricated. Training may include later races.' : 'Predict from the previous valid green lap. Five-lap trend estimates the fitted slope across the next five valid green laps within one stint. It includes fuel and traffic effects. Results apply to this race only.'}</p>
    </Panel>
 <Panel title="Forest predictions">
    <Chart lines={[m.actual, m.predicted].map((y, i) => ({ name: i ? 'Forest' : 'Actual', color: i ? '#ff5861' : '#51dfca', y, x: y.map((_, k) => k + 1), dots: true }))} labels={[pit ? 'Probability' : trend ? 's / lap' : 'Seconds']} unit="Holdout sample · grouped by driver"/>
    </Panel>
 <Panel title="Forest feature importance">
    <Table head={['Input', 'Impurity reduction share']} rows={Object.entries(m.importance).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, (100 * v).toFixed(1) + '%'])}/>
    </Panel></>;
}
