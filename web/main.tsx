import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Data, Session, Race, Row, Picked, Driver, id, fmt, valid, group, csv, mean, sd } from './data';
import { teamColor } from './team-colors';
import { Panel, Table, Select, Chart, Track } from './ui';
import { RaceView, Strategy, Models, Telemetry } from './analysis';
import { archiveLaps, archiveTrace, archiveCorners, ArchiveTrace } from './archive';
const views = ['Overview', 'Telemetry', 'Race analysis', 'Strategy', 'Models', 'Profiles'];
const icons = ['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z', 'M2 12h5l3-9 4 18 3-9h5', 'M4 20V10m6 10V4m6 16v-8m5 8H2', 'M12 2a10 10 0 1 0 .01 0 M12 7a5 5 0 1 0 .01 0', 'M2 18l7-7 4 4 9-10m-7 0h7v7', 'M3 21v-3a6 6 0 0 1 6-5h6a6 6 0 0 1 6 5v3M12 3a4 4 0 1 0 .01 0'];

function Icon({ n }: {
    n: number;
}) { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={icons[n]}/></svg>; }

type CoverageState = 'recorded' | 'partial' | 'loading' | 'on-demand' | 'not-recorded';
function CoverageItem({ label, state }: { label: string; state: CoverageState }) {
    const text = { recorded: 'Recorded', partial: 'Partial', loading: 'Loading', 'on-demand': 'On demand', 'not-recorded': 'Not recorded' }[state];
    return <li className={'coverage-' + state}><span>{label}</span><b>{text}</b></li>;
}

function Coverage({ raceAvailable, pending, timingAvailable, canArchive, traceCount, missingTraceCount, archiveErrors, drivers, weatherAvailable }: {
    raceAvailable: boolean;
    pending: boolean;
    timingAvailable: boolean;
    canArchive: boolean;
    traceCount: number;
    missingTraceCount: number;
    archiveErrors: Record<string, boolean>;
    drivers: Driver[];
    weatherAvailable: boolean;
}) {
    const anyError = Object.values(archiveErrors).some(Boolean);
    const tyreAvailable = drivers.some(d => d.laps.some(l => l.compound && l.compound !== 'UNKNOWN'));
    const timing: CoverageState = timingAvailable ? 'recorded' : pending ? 'loading' : canArchive ? anyError ? 'partial' : 'on-demand' : 'not-recorded';
    const traces: CoverageState = traceCount && missingTraceCount === 0 ? 'recorded'
        : traceCount ? anyError ? 'partial' : 'loading'
            : pending ? 'loading' : canArchive ? anyError ? 'partial' : 'on-demand' : 'not-recorded';
    const tyres: CoverageState = tyreAvailable ? 'recorded' : pending ? 'loading' : canArchive ? anyError ? 'partial' : 'on-demand' : 'not-recorded';
    return <section className="coverage" aria-label="Data coverage">
        <span className="coverage-label">Data coverage</span>
        <ul>
            <CoverageItem label="Classification" state={raceAvailable ? 'recorded' : 'not-recorded'}/>
            <CoverageItem label="Lap timing" state={timing}/>
            <CoverageItem label="Car traces" state={traces}/>
            <CoverageItem label="Tyres" state={tyres}/>
            <CoverageItem label="Weather" state={pending ? 'loading' : weatherAvailable ? 'recorded' : 'not-recorded'}/>
        </ul>
        <span className="coverage-note">Archive data loads for the selected event and drivers.</span>
    </section>;
}

function WorkspaceNav({ view, change }: { view: string; change: (key: string, value: string) => void }) {
    return <aside aria-label="Apexline workspace">
        <button className="logo" aria-label="Apexline home" onClick={() => change('page', 'Overview')}>
            <svg width="34" height="29" viewBox="0 0 36 29" fill="#ff3846" aria-hidden="true"><path d="M0 26 16 2h8L8 26zm12 0L26 5l10 21h-9l-3-8-5 8z"/></svg><b>APEXLINE</b>
        </button>
        <small>Workspaces</small>
        <div className="workspace-links">{views.map(v => <button key={v} aria-label={v} aria-current={view === v ? 'page' : undefined} className={view === v ? 'active' : ''} title={v} onClick={() => change('page', v)}><Icon n={views.indexOf(v)}/><span>{v}</span></button>)}</div>
        <footer><b>FastF1 · Jolpica · TracingInsights · OpenF1</b><br/>90 race weekends<br/>On-demand lap telemetry<br/><br/>Independent project</footer>
    </aside>;
}

function CopyLink() {
    const [message, setMessage] = useState('Copy link');
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(location.href);
            setMessage('Link copied');
            window.setTimeout(() => setMessage('Copy link'), 1800);
        } catch {
            setMessage('Copy address from bar');
            window.setTimeout(() => setMessage('Copy link'), 2600);
        }
    };
    return <button className="share-link" onClick={copy} aria-label="Copy link to this view" aria-live="polite">{message}</button>;
}

function Classification({ race, s, history }: {
    race?: Race;
    s: Session;
    history: Race[];
}) {
    const [tab, set] = useState('Results'), [query, filter] = useState(''), [sort, order] = useState('Pos');
    const rows = race?.rows || [];
    const through = history.filter(r => r.year === s.year && r.rnd <= s.rnd).flatMap(r => r.rows);
    const standings = group(through, r => tab === 'Drivers' ? r.name : r.team).map(([name, a]) => ({ name, points: a.reduce((z, r) => z + r.points, 0), wins: a.filter(r => r.p === 1).length })).sort((a, b) => b.points - a.points || b.wins - a.wins);
    const shown = rows.filter(r => (r.name + r.team + r.code).toLowerCase().includes(query.toLowerCase())).sort((a, b) => sort === 'Name' ? a.name.localeCompare(b.name) : sort === 'Grid' ? a.grid - b.grid : a.p - b.p);
    return <Panel title="Classification" action={<Select label="Table" value={tab} set={set} items={['Results', 'Drivers', 'Teams']}/>}>
 {tab === 'Results' ? <>
        <div className="filters">
        <input aria-label="Filter results" placeholder="Find driver or team" value={query} onChange={e => filter(e.target.value)}/>
        <Select label="Sort results" value={sort} items={['Pos', 'Name', 'Grid']} set={order}/>
        <button onClick={() => csv('results', [Object.keys(rows[0] || {}), ...shown.map(r => Object.values(r))])}>CSV ↓</button>
        </div>
 <Table head={['Pos', 'Driver', 'Time / gap', 'Pts']} rows={shown.map(r => [String(r.p).padStart(2, '0'), <span className="driver" style={{ borderColor: teamColor(s.year, r.team) }}>{r.name}<small>{r.team} · Grid {r.grid || 'Pit'}</small></span>, r.result || r.status, r.points])}/></> : <>
        <p>Race points through round {s.rnd}. Sprint points and championship adjustments excluded.</p>
        <Table head={['Pos', tab, 'Wins', 'Pts']} rows={standings.map((r, i) => [i + 1, r.name, r.wins, r.points])}/></>}
 </Panel>;
}

function Profiles({ history, season }: {
    history: Race[];
    season: number;
}) {
    const [year, select] = useState(String(season)), [team, mode] = useState('Driver'), [a, setA] = useState('HAM'), [b, setB] = useState('VER');
    const races = history.filter(r => year === 'All' || r.year === +year);
    const key = (r: Row) => team === 'Driver' ? r.code : r.team;
    const names = [...new Set(races.flatMap(r => r.rows.map(key)))].sort();
    const pair = [names.includes(a) ? a : names[0], names.includes(b) ? b : names[1]];
    const stats = pair.map(name => {
        const results = races.map(r => r.rows.filter(x => key(x) === name)), all = results.flat();
        const finished = all.filter(r => /^(Finished|\+\d+ Lap)/.test(r.status));
        const q = all.filter(r => r.q).map(r => r.q!);
        let points = 0;
        const y = results.map(rows => points += rows.reduce((z, r) => z + r.points, 0));
        const mate = results.flatMap((rows, i) => rows.flatMap(x => races[i].rows.filter(r => r.team === x.team && r.code !== x.code).map(r => x.p < r.p)));
        return { name, results, y, row: [name, all.length, all.filter(r => r.p === 1).length, points, mean(q).toFixed(2), mean(finished.map(r => r.p)).toFixed(2), sd(finished.map(r => r.p)).toFixed(2), all.length - finished.length, team === 'Driver' ? mate.filter(Boolean).length + '/' + mate.length : '—'] };
    });
    const wins = stats.map((x, k) => x.results.filter((r, i) => r.length && stats[1 - k].results[i].length && Math.min(...r.map(v => v.p)) < Math.min(...stats[1 - k].results[i].map(v => v.p))).length);
    return <>
    <Panel title="Historical comparison" action={<Select label="Season history" items={['All', ...new Set(history.map(r => r.year))]} value={year} set={select}/>}>
 <div className="filters">
    <Select label="Profile" value={team} items={['Driver', 'Team']} set={mode}/>{pair.map((v, i) => <Select key={i} label={'Profile ' + i} items={names} value={v} set={i ? setB : setA}/>)}</div>
 <Table head={['Name', 'Entries', 'Wins', 'Pts', 'Avg Q', 'Avg finish', 'Finish SD', 'Non-finish*', 'Beat teammate']} rows={stats.map(x => x.row)}/>
 <p>Head to head · {pair[0]} {wins.join(' – ')} {pair[1]} in shared rounds by classified order, using each team’s best car. *Non-finishes include DNFs, exclusions and non-starts. Finish averages use finishers only.</p>
    </Panel>
 <Panel title="Cumulative race points">
    <p>Points are marked in the team color for each recorded race entry.</p>
    <Chart labels={['Points']} unit="Race index" lines={stats.map((v, i) => ({
        name: v.name, x: races.map((_, j) => j + 1), y: v.y, color: '#a6afbd', dash: i,
        pointColors: v.results.map((rows, j) => rows.length ? teamColor(races[j].year, rows[0].team) : 'transparent'),
    }))}/>
    </Panel>
 <Panel title="Race history">
    <Table head={['Year', 'Grand Prix', ...pair.map(v => v + ' · Q → finish')]} rows={races.map((r, i) => [r.year, r.name, ...stats.map(x => x.results[i].map(y => y.code + ' ' + (y.q ?? '—') + ' → ' + y.p).join(' / ') || '—')])}/>
    </Panel></>;
}

function ArchiveRace({ race }: { race: Race }) {
    const rows = race.rows.filter(r => r.grid > 0);
    const ranked = [...rows].sort((a,b) => (b.grid-b.p) - (a.grid-a.p));
    return <>
        <Panel title="Grid to finish">
            <p>Positions gained or lost from the starting grid to the classified result. This is not an overtake count; pit-lane starters are excluded from the comparison.</p>
            <Table head={['Driver', 'Team', 'Grid', 'Finish', 'Net change', 'Laps', 'Status']} rows={ranked.map(r => [r.name, r.team, r.grid, r.p, (r.grid > r.p ? '+' : '') + (r.grid - r.p), r.laps, r.status])}/>
        </Panel>
        <Panel title="Recorded fastest laps">
            <Table head={['Rank', 'Driver', 'Fastest lap', 'Finish']} rows={race.rows.filter(r => r.fastest && r.rank && +r.rank > 0).sort((a,b) => +a.rank - +b.rank).map(r => [r.rank, r.name, r.fastest, r.p])}/>
        </Panel>
    </>;
}

function preferredSeason(events: Session[], year: number, previous: Session) {
    const options = events.filter(v => v.year === year);
    const detailed = options.filter(v => v.kind !== 'Results');
    return detailed.find(v => v.name === previous.name && v.kind === previous.kind)
        || detailed.find(v => v.kind === 'R')
        || detailed[0] || options.find(v => v.name === previous.name) || options[0];
}

async function unpack<T>(stream: ReadableStream<BufferSource>): Promise<T> {
    return new Response(stream.pipeThrough(new DecompressionStream('gzip'))).json();
}

function savedState() {
    if (location.hash) return location.hash.slice(1);
    try { return localStorage.getItem("apexline") || ""; }
    catch { return ""; }
}

function App({ data }: {
    data: Data;
}) {
    const [params, update] = useState(() => new URLSearchParams(savedState()));
    const [time, seek] = useState(0);
    const events = React.useMemo(() => [...data.sessions, ...data.history.filter(r => !data.sessions.some(t => t.year === r.year && t.rnd === r.rnd && t.kind === 'R')).map((r): Session => ({ ...r, kind: 'R', source: 'Results + archive', archive: true, drivers: r.rows.map(row => ({ code: row.code, name: row.name, team: row.team, color: '999999', position: row.p, laps: [] })), weather: null, corners: [] }))].sort((a, b) => a.year - b.year || a.rnd - b.rnd), [data]);
    const event = events.find(v => id(v) === params.get('event')) || data.sessions.find(v => id(v) === '2021-4-R') || data.sessions[0] || events[0];
    const eventId = id(event);
    const asset = data.sessionAssets?.[eventId];
    const [loaded, setLoaded] = useState<Record<string, Session>>({});
    const [failed, setFailed] = useState('');
    const [retry, setRetry] = useState(0);
    const s = loaded[eventId] || event;
    const pending = !!asset && !loaded[eventId];
    useEffect(() => {
        if (!asset || loaded[eventId]) return;
        const controller = new AbortController();
        setFailed('');
        fetch(asset, { signal: controller.signal }).then(response => {
            if (!response.ok || !response.body) throw Error('Session unavailable');
            return unpack<Session>(response.body);
        }).then(session => {
            if (controller.signal.aborted) return;
            if (id(session) !== eventId || !session.drivers.some(d => valid(d).length)) throw Error('Invalid session');
            setLoaded(previous => ({ ...previous, [eventId]: session }));
        }).catch(() => { if (!controller.signal.aborted) setFailed(eventId); });
        return () => controller.abort();
    }, [eventId, asset, retry, loaded]);
    const race = s.kind === "S" ? undefined : data.history.find(r => r.year === s.year && r.rnd === s.rnd);
    const archived = s.source === 'Results + archive';
    const isRace = ['R','S'].includes(s.kind) || archived;
    const view = views.find(v => v === params.get('page')) || 'Overview';
    const isDetailedRace = ['R','S'].includes(s.kind);
    const detailedAvailable = !pending;
    const telemetryRequired = ['Overview', 'Telemetry', 'Race analysis', 'Strategy'].includes(view);
    const needsRace = ['Race analysis', 'Strategy', 'Models'].includes(view);
    const sameSeasonRace = events.find(v => v.year === s.year && v.kind === 'R');
    const sameSeasonTelemetry = sameSeasonRace || events.find(v => v.year === s.year && v.kind !== 'Results');
    const alternative = needsRace ? sameSeasonRace : sameSeasonTelemetry;
    const canArchive = s.kind === 'R' && s.year >= 2021 && s.year <= 2024;
    const pool = React.useMemo(() => s.drivers.filter(d => canArchive || valid(d).length), [s, canArchive]);
    const raw = (params.get('drivers') || '').split(',').filter((v, i, arr) => pool.some(d => d.code === v) && arr.indexOf(v) === i).slice(0, 4);
    const codes = raw.length ? raw : pool.slice(0, 2).map(d => d.code);
    const [rich, setRich] = useState<Record<string, Driver>>({});
    const [traces, setTraces] = useState<Record<string, ArchiveTrace>>({});
    const [archiveErrors, setArchiveErrors] = useState<Record<string, boolean>>({});
    const [archiveRetry, refreshArchive] = useState(0);
    const [cornerData, setCornerData] = useState<Record<string, number[][]>>({});
    const driverKey = (code: string) => eventId + ':' + code;
    const traceKey = (code: string, n: number) => driverKey(code) + ':' + n;
    const colorCounts = new Map<string, number>();
    const chosen = codes.map(code => {
        const d = pool.find(d => d.code === code)!;
        const enriched = rich[driverKey(code)] || d;
        const base = valid(d), laps = valid(enriched);
        const requested = Number(params.get(code));
        const lapNumber = requested || base[0]?.n || laps[0]?.n;
        const lap = laps.find(l => l.n === lapNumber) || laps[0];
        const trace = lap && traces[traceKey(code, lap.n)];
        const ink = teamColor(s.year, d.team, d.color);
        const dash = colorCounts.get(ink) ?? 0;
        colorCounts.set(ink, dash + 1);
        return { ...enriched, ink, dash,
            lap: lap && trace ? { ...lap, tr: trace.trace, traceSource: trace.source } : lap };
    });
    const picks: Picked[] = chosen.filter(d => d.lap);
    const tracePicks = picks.filter(d => d.lap.tr);
    const key = id(s) + codes.join(',');
    const traceView = ['Overview', 'Telemetry'].includes(view);
    const archiveView = traceView || view === 'Strategy' || view === 'Race analysis';
    useEffect(() => {
        if (!canArchive || !archiveView || pending) return;
        let active = true;
        for (const code of codes) {
            const d = pool.find(v => v.code === code)!;
            const k = driverKey(code);
            if (rich[k] || d.laps.some(l => l.tr)) continue;
            archiveLaps(s, d).then(v => {
                if (active) setRich(prev => ({ ...prev, [k]: v }));
            }).catch(() => {
                if (active) setArchiveErrors(prev => ({ ...prev, [k]: true }));
            });
        }
        return () => { active = false; };
    }, [eventId, codes.join(','), pending, archiveView, archiveRetry]);
    useEffect(() => {
        if (!canArchive || !traceView || pending) return;
        let active = true;
        for (const d of picks) {
            const k = traceKey(d.code, d.lap.n);
            if (d.lap.tr || traces[k]) continue;
            archiveTrace(s, d, d.lap).then(v => {
                if (active) setTraces(prev => ({ ...prev, [k]: v }));
            }).catch(() => {
                if (active) setArchiveErrors(prev => ({ ...prev, [k]: true }));
            });
        }
        return () => { active = false; };
    }, [eventId, picks.map(d => d.code + ':' + d.lap.n).join(','), pending, traceView, archiveRetry]);
    useEffect(() => {
        if (!canArchive || !traceView || pending || s.corners.length || cornerData[eventId]) return;
        let active = true;
        archiveCorners(s).then(v => { if (active) setCornerData(prev => ({ ...prev, [eventId]: v })); }).catch(() => {});
        return () => { active = false; };
    }, [eventId, traceView, pending, archiveRetry]);
    const enrichedSession = { ...s, corners: cornerData[eventId] || s.corners, raceDistance: race?.rows[0]?.laps, drivers: s.drivers.map(d => rich[driverKey(d.code)] || d) };
    const missingTraces = chosen.filter(d => !d.lap?.tr);
    const missingMeta = chosen.filter(d => !rich[driverKey(d.code)] && !d.laps.some(l => l.tr));
    const retryArchive = () => {
        setArchiveErrors(prev => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(eventId + ':'))));
        refreshArchive(n => n + 1);
    };
    const change = (k: string, v: string) => {
        const p = k === 'event' ? new URLSearchParams() : new URLSearchParams(params);
        if (k === 'event') p.set('page', view);
        p.set(k, v);
        if (k !== 'page') seek(0);
        update(p);
    };
    useEffect(() => { const p = new URLSearchParams(params); p.set('event', eventId); p.set('page', view); if (!pending) p.set('drivers', codes.join(',')); try { localStorage.setItem('apexline', p.toString()); } catch { /* Private storage disabled. */ }
        history.replaceState(null, '', '#' + p); }, [params, eventId, view, pending, codes.join(',')]);
    const winner = race?.rows[0], fast = race?.rows.find(r => r.rank === '1');
    const sessions = events.filter(o => o.year === s.year);
    const unavailable = needsRace && !isDetailedRace;
    const missingDetail = pending && telemetryRequired && !unavailable;
    const openAlternative = alternative && id(alternative) !== eventId
        ? <button onClick={() => change('event', id(alternative))}>Open {alternative.name} · {alternative.year}</button>
        : null;
    return <div className="app">
    <WorkspaceNav view={view} change={change}/>
 <main><nav aria-label="Event selection">
    <strong>{view}</strong>
    <div className="event-selectors">
    <Select label="Season" items={[...new Set(events.map(x => x.year))]} value={s.year} set={v => change('event', id(preferredSeason(events, +v, s)))}/>
    <Select label="Grand Prix" value={s.rnd} items={group(sessions, x => x.name).map(([name, a]) => [a[0].rnd, name])} set={v => change('event', id((sessions.find(x => x.rnd === +v && x.kind === 'R') || sessions.find(x => x.rnd === +v && x.kind !== 'Results') || sessions.find(x => x.rnd === +v))!))}/>
    <Select label="Session" items={sessions.filter(x => x.rnd === s.rnd).map(x => [id(x), x.kind === 'R' ? 'Race' : x.kind === 'Q' ? 'Qualifying · Telemetry' : x.kind === 'Results' ? 'Race · Results only' : x.kind])} value={id(s)} set={v => change('event', v)}/>
    <CopyLink/>
    </div></nav>
 <article>
    <div className="title page-heading">
    <div>
    <small>{s.year} Season &nbsp; / &nbsp; Round {String(s.rnd).padStart(2, '0')}</small><h1>{view === 'Overview' ? s.name : view}</h1>
    </div>
 <span>{view !== 'Overview' ? s.name + ' · ' + (s.kind === 'R' ? 'Race' : s.kind) : archived ? 'Historical results · archive data on demand' : s.weather ? s.weather.air + '°C air · ' + s.weather.track + '°C track' : 'Historical session'}</span>
    </div>
    <Coverage raceAvailable={!!race?.rows.length} pending={pending} timingAvailable={enrichedSession.drivers.some(d => valid(d).length > 0)} canArchive={canArchive} traceCount={tracePicks.length} missingTraceCount={missingTraces.length} archiveErrors={archiveErrors} drivers={enrichedSession.drivers} weatherAvailable={!!s.weather}/>
 {view === 'Overview' && <div className="race-brief">
    {isRace && race ? <>
        <div className="race-winner"><small>Race winner</small><h2>{winner?.name || 'Classification unavailable'}</h2><span>{winner?.team} · {winner?.result}</span></div>
        <div className="race-facts">
            <div><small>Gap to P2</small><b>{race.rows[1]?.result || '—'}</b><span>{race.rows[1]?.name || 'No second classified result'}</span></div>
            <div><small>Fastest lap</small><b>{fast?.fastest || '—'}</b><span>{fast?.name || 'Not recorded'}</span></div>
            <div><small>Race distance</small><b>{winner?.laps ?? '—'} laps</b><span>{race.circuit}</span></div>
        </div>
    </> : <div className="race-winner"><small>Session leader</small><h2>{s.drivers[0]?.name || 'Session data unavailable'}</h2><span>{s.name} · {s.drivers.length} drivers in this session</span></div>}
 </div>}
 {detailedAvailable && !unavailable && !['Models', 'Profiles'].includes(view) && <div className="picks">{chosen.map((d, i) => <div key={d.code} style={{ borderLeftColor: d.ink }}>
 <Select label={'Driver ' + (i + 1)} value={d.code} items={pool.filter(v => !codes.includes(v.code) || v.code === d.code).map(v => v.code)} set={v => change('drivers', codes.map((x, j) => i === j ? v : x).join())}/>
 {d.lap ? <><Select label={'Lap ' + d.code} value={valid(pool.find(v => v.code === d.code)!)[0]?.n === d.lap.n || !valid(pool.find(v => v.code === d.code)!)[0] && valid(d)[0]?.n === d.lap.n ? 'best' : d.lap.n} items={(() => { const best = valid(pool.find(v => v.code === d.code)!)[0] || valid(d)[0]; return [['best', 'Best · L' + best.n] as [string, string], ...valid(d).filter(l => l.n !== best.n).sort((a,b) => a.n-b.n).map(l => [l.n, 'Lap ' + l.n] as [number, string])]; })()} set={v => change(d.code, v)}/>
 <code>{fmt(d.lap.time)}</code></> : <code>{archiveErrors[driverKey(d.code)] ? 'No lap data' : 'Loading laps…'}</code>}{codes.length > 1 && <button aria-label={'Remove ' + d.code} onClick={() => change('drivers', codes.filter(x => x !== d.code).join())}>×</button>}</div>)}
 {codes.length < Math.min(4, pool.length) && <button onClick={() => change('drivers', [...codes, pool.find(d => !codes.includes(d.code))!.code].join())}>＋ Driver</button>}</div>}
 <div key={(['Profiles', 'Models'].includes(view) ? eventId : key) + view}>
 {missingDetail && <Panel title={failed === eventId ? 'Session could not load' : 'Loading telemetry'}>
        <p role="status">{failed === eventId ? 'The telemetry file could not be loaded. Try again or select another event.' : "Downloading the selected session's lap data…"}</p>
        {failed === eventId && <button onClick={() => setRetry(n => n + 1)}>Retry session</button>}
    </Panel>}
 {unavailable && <Panel title={view + ' · Data unavailable'}>
        <p>{view === 'Telemetry' ? 'This event has race results but no imported lap telemetry.' : 'This view needs a full race session with recorded lap data.'} Choose a telemetry-enabled event to use this analysis.</p>
        {openAlternative || <p>No matching session in this season yet. Select another season or an event marked Telemetry.</p>}
    </Panel>}
 {detailedAvailable && traceView && canArchive && missingTraces.length > 0 && <Panel title="Lap telemetry coverage">
    <p role="status">{missingTraces.map(d => d.code + ': ' + (!d.lap ? archiveErrors[driverKey(d.code)] ? 'lap timing unavailable' : 'loading lap timing' : archiveErrors[traceKey(d.code, d.lap.n)] ? 'trace unavailable for lap ' + d.lap.n : 'loading trace for lap ' + d.lap.n)).join(' · ')}</p>
    <p>Recorded timing remains available where present. Try another lap if an individual trace is missing.</p>
    {missingTraces.some(d => archiveErrors[driverKey(d.code)] || d.lap && archiveErrors[traceKey(d.code,d.lap.n)]) && <button onClick={retryArchive}>Retry archive</button>}
 </Panel>}
 {detailedAvailable && traceView && <>
        <div className={view === 'Overview' ? 'grid' : 'stack'}>{tracePicks.length > 0 && <Track s={enrichedSession} picks={tracePicks} time={time} setTime={seek}/>}
 {view === 'Overview' && (isRace && race ? <Classification race={race} s={s} history={data.history}/> : <Panel title="Session results">
            <Table head={['Pos', 'Driver', 'Best valid']} rows={s.drivers.map(d => [d.position, d.name, fmt(valid(d)[0]?.time)])}/>
            </Panel>)}</div>
 {tracePicks.length > 0 && <Telemetry mini={view === 'Overview'} s={enrichedSession} picks={tracePicks} time={time} seek={seek}/>}
 {view === 'Telemetry' && picks.length > 0 && <Panel title="Recorded lap timing"><Table head={['Driver','Lap','Time','S1','S2','S3']} rows={picks.map(d => [d.code,d.lap.n,fmt(d.lap.time),...d.lap.sectors.map(v => v ?? '—')])}/></Panel>}
 {view === 'Overview' && winner && isRace && <Panel title="Race insight">
            <p>{winner.name} won the race. {fast?.name ? fast.name + ' set the fastest recorded race lap.' : 'No fastest lap was recorded.'} Classification and lap data availability are listed above.</p>
            </Panel>}</>}
 {detailedAvailable && ['Race analysis','Strategy'].includes(view) && canArchive && missingMeta.length > 0 && <Panel title="Driver data coverage">
    <p role="status">{missingMeta.map(d => d.code + ': ' + (archiveErrors[driverKey(d.code)] ? 'additional timing/tyre data unavailable' : 'loading archived lap and tyre data')).join(' · ')}</p>
    {missingMeta.some(d => archiveErrors[driverKey(d.code)]) && <button onClick={retryArchive}>Retry archive</button>}
 </Panel>}
 {view === 'Race analysis' && isDetailedRace && detailedAvailable && (picks.length > 0 ? <RaceView s={enrichedSession} picks={picks}/> : race && <ArchiveRace race={race}/>)}
 {view === 'Strategy' && isDetailedRace && detailedAvailable && (picks.length > 0 ? <Strategy s={enrichedSession} picks={picks}/> : <Panel title="Strategy timing unavailable"><p>Choose a driver with recorded laps or retry the archive.</p></Panel>)}
 {view === 'Models' && isDetailedRace && <Models models={data.models[id(s)]}/>}
 {view === 'Profiles' && <Profiles history={data.history} season={s.year}/>}
 </div>
    <p className="note">Sources: <a href="https://docs.fastf1.dev/" target="_blank" rel="noreferrer">FastF1</a>, <a href="https://github.com/jolpica/jolpica-f1" target="_blank" rel="noreferrer">Jolpica</a>, <a href="https://github.com/TracingInsights/RaceData" target="_blank" rel="noreferrer">RaceData (CC BY-NC-SA 4.0)</a>, <a href="https://github.com/TracingInsights-Archive" target="_blank" rel="noreferrer">TracingInsights Archive</a>, <a href="https://openf1.org/" target="_blank" rel="noreferrer">OpenF1</a> · Estimated distance and turn markers · Squares mark timing lines · Independent of Formula 1</p></article>
    </main>
    </div>;
}
async function start() {
    const packed = (window as any).packed as string;
    const bytes = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
    const data = await unpack<Data>(new Blob([bytes]).stream());
    if (!data.sessions.length && !data.history.length)
        throw Error('No sessions');
    createRoot(document.getElementById('root')!).render(<App data={data}/>);
}
start().catch(() => { document.getElementById('root')!.textContent = 'Session archive unavailable. Rebuild the snapshot or open in a current browser.'; });
