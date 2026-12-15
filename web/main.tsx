import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Data, Session, Race, Row, Picked, id, fmt, valid, ink, group, csv, mean, sd } from './data';
import { Panel, Table, Select, Chart, Track } from './ui';
import { RaceView, Strategy, Models, Telemetry } from './analysis';
const views = ['Overview', 'Telemetry', 'Race analysis', 'Strategy', 'Models', 'Profiles'];
const icons = ['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z', 'M2 12h5l3-9 4 18 3-9h5', 'M4 20V10m6 10V4m6 16v-8m5 8H2', 'M12 2a10 10 0 1 0 .01 0 M12 7a5 5 0 1 0 .01 0', 'M2 18l7-7 4 4 9-10m-7 0h7v7', 'M3 21v-3a6 6 0 0 1 6-5h6a6 6 0 0 1 6 5v3M12 3a4 4 0 1 0 .01 0'];

function Icon({ n }: {
    n: number;
}) { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={icons[n]}/></svg>; }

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
 <Table head={['Pos', 'Driver', 'Time / gap', 'Pts']} rows={shown.map(r => [String(r.p).padStart(2, '0'), <span className="driver" style={{ borderColor: s.drivers.find(d => d.code === r.code) ? ink(s.drivers.find(d => d.code === r.code)!) : 'gray' }}>{r.name}<small>{r.team} · Grid {r.grid || 'Pit'}</small></span>, r.result || r.status, r.points])}/></> : <>
        <p>Race points through round {s.rnd}. Sprint points and championship adjustments excluded.</p>
        <Table head={['Pos', tab, 'Wins', 'Pts']} rows={standings.map((r, i) => [i + 1, r.name, r.wins, r.points])}/></>}
 </Panel>;
}

function Profiles({ history }: {
    history: Race[];
}) {
    const [year, select] = useState('All'), [team, mode] = useState('Driver'), [a, setA] = useState('HAM'), [b, setB] = useState('VER');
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
    <Chart labels={['Points']} unit="Race index" lines={stats.map((v, i) => ({ name: v.name, x: races.map((_, j) => j + 1), y: v.y, color: i ? '#6394ff' : '#19ddbd' }))}/>
    </Panel>
 <Panel title="Race history">
    <Table head={['Year', 'Grand Prix', ...pair.map(v => v + ' · Q → finish')]} rows={races.map((r, i) => [r.year, r.name, ...stats.map(x => x.results[i].map(y => y.code + ' ' + (y.q ?? '—') + ' → ' + y.p).join(' / ') || '—')])}/>
    </Panel></>;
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
    const [collapsed, collapse] = useState(false), [time, seek] = useState(0);
    const events = React.useMemo(() => [...data.sessions, ...data.history.filter(r => !data.sessions.some(t => t.year === r.year && t.rnd === r.rnd && t.kind === 'R')).map((r): Session => ({ ...r, kind: 'Results', drivers: [], weather: null, corners: [] }))].sort((a, b) => a.year - b.year || a.rnd - b.rnd), [data]);
    const s = events.find(v => id(v) === params.get('event')) || data.sessions.find(v => id(v) === '2021-4-R') || data.sessions[0];
    const race = s.kind === "S" ? undefined : data.history.find(r => r.year === s.year && r.rnd === s.rnd);
    const archived = s.kind === 'Results';
    const isRace = ['R','S'].includes(s.kind) || archived;
    const available = views.filter((_, i) => archived ? [0, 5].includes(i) : isRace || ![2, 3, 4].includes(i));
    const view = available.find(v => v === params.get('page')) || 'Overview';
    const pool = React.useMemo(() => s.drivers.filter(d => valid(d).length), [s]);
    const raw = (params.get('drivers') || '').split(',').filter((v, i, arr) => pool.some(d => d.code === v) && arr.indexOf(v) === i).slice(0, 4);
    const codes = raw.length ? raw : pool.slice(0, 2).map(d => d.code);
    const picks: Picked[] = React.useMemo(() => codes.map((code, k) => {
        const d = pool.find(d => d.code === code)!, laps = valid(d);
        return { ...d, lap: laps.find(l => l.n === Number(params.get(code))) || laps[0], ink: codes.slice(0, k).some(c => pool.find(v => v.code === c)?.color === d.color) ? '#fbc653' : ink(d) };
    }), [s, params]);
    const key = id(s) + picks.map(d => d.code + d.lap.n).join();
    const change = (k: string, v: string) => {
        const p = k === 'event' ? new URLSearchParams() : new URLSearchParams(params);
        p.set(k, v);
        if (k !== 'page') seek(0);
        update(p);
    };
    useEffect(() => { const p = new URLSearchParams(params); p.set('event', id(s)); p.set('page', view); p.set('drivers', codes.join(',')); try { localStorage.setItem('apexline', p.toString()); } catch { /* Private storage disabled. */ }
        history.replaceState(null, '', '#' + p); }, [params]);
    const winner = race?.rows[0], pole = race?.rows.find(r => r.grid === 1), fast = race?.rows.find(r => r.rank === '1');
    const metrics = isRace && race ? [['Race winner', winner?.name, winner?.result], ['Fastest lap', fast?.fastest, fast?.name], [archived ? 'Grid leader' : 'Pole position', pole?.name, pole?.team], ['Race distance', winner ? winner.laps + ' laps' : '—', race?.circuit]] : [['Session leader', s.drivers[0].name, s.drivers[0].team], ['Quickest valid lap', fmt(Math.min(...pool.map(d => valid(d)[0].time))), s.name], ['Drivers', pool.length, 'With valid laps'], ['Session', s.kind, race?.circuit]];
    const sessions = events.filter(o => o.year === s.year);
    return <div className={'app ' + (collapsed ? 'closed' : '')}>
    <aside>
 <button className="logo" aria-label="Collapse navigation" onClick={() => collapse(!collapsed)}>
    <svg width="34" height="29" viewBox="0 0 36 29" fill="#ff3846"><path d="M0 26 16 2h8L8 26zm12 0L26 5l10 21h-9l-3-8-5 8z"/></svg><b>APEXLINE</b></button>
 <small>Workspace</small>{available.map(v => <button key={v} aria-label={v} className={view === v ? 'active' : ''} title={v} onClick={() => change('page', v)}><Icon n={views.indexOf(v)}/>
        <span>{v}</span></button>)}
 <footer><b>FastF1 + Jolpica</b><br />{data.history.length} race weekends<br />{data.sessions.length} telemetry sessions<br /><br />Independent project</footer>
    </aside>
 <main><nav>
    <strong>{view}</strong>
    <div>
    <Select label="Season" items={[...new Set(events.map(x => x.year))]} value={s.year} set={v => change('event', id(events.find(x => x.year === +v)!))}/>
    <Select label="Grand Prix" value={s.rnd} items={group(sessions, x => x.name).map(([name, a]) => [a[0].rnd, name])} set={v => change('event', id(sessions.find(x => x.rnd === +v)!))}/>
    <Select label="Session" items={sessions.filter(x => x.rnd === s.rnd).map(x => [id(x), x.kind === 'R' ? 'Race' : x.kind === 'Q' ? 'Qualifying' : x.kind])} value={id(s)} set={v => change('event', v)}/>
    </div></nav>
 <article>
    <div className="title">
    <div>
    <small>{s.year} Season &nbsp; / &nbsp; Round {String(s.rnd).padStart(2, '0')}</small><h1>{view === 'Overview' ? s.name : view}</h1>
    </div>
 <span>{view !== 'Overview' ? s.name : archived ? 'Race classification' : s.weather ? s.weather.air + '°C air · ' + s.weather.track + '°C track' : id(s) === '2021-4-R' ? 'Dry race  ·  Barcelona' : 'Weather unavailable'}</span>
    </div>
 {view === 'Overview' && <div className="metrics">{metrics.map(([a, b, c]) => <div key={a}>
            <small>{a}</small><b>{b || '—'}</b>
            <span>{c}</span>
            </div>)}</div>}
 {!archived && !['Models', 'Profiles'].includes(view) && <div className="picks">{picks.map((d, i) => <div key={d.code} style={{ borderLeftColor: d.ink }}>
 <Select label={'Driver ' + (i + 1)} value={d.code} items={pool.filter(v => !codes.includes(v.code) || v.code === d.code).map(v => v.code)} set={v => change('drivers', codes.map((x, j) => i === j ? v : x).join())}/>
 <Select label={'Lap ' + d.code} value={valid(d)[0].n === d.lap.n ? 'best' : d.lap.n} items={['best', ...valid(d).slice(1).sort((a, b) => a.n - b.n).map(l => l.n)].map(v => [v, v === 'best' ? 'Best · L' + valid(d)[0].n : 'Lap ' + v])} set={v => change(d.code, v)}/>
 <code>{fmt(d.lap.time)}</code>{codes.length > 1 && <button aria-label={'Remove ' + d.code} onClick={() => change('drivers', codes.filter(x => x !== d.code).join())}>×</button>}</div>)}
 {codes.length < Math.min(4, pool.length) && <button onClick={() => change('drivers', [...codes, pool.find(d => !codes.includes(d.code))!.code].join())}>＋ Driver</button>}</div>}
 <div key={key + view}>
 {archived && view === 'Overview' && <>
        <p className="callout">Results archive · Choose the 2021 Spanish Grand Prix for race telemetry or British qualifying for lap comparisons.</p><Classification race={race} s={s} history={data.history}/></>}
 {!archived && ['Overview', 'Telemetry'].includes(view) && <>
        <div className={view === 'Overview' ? 'grid' : 'stack'}><Track s={s} picks={picks} time={time} setTime={seek}/>
 {view === 'Overview' && (isRace && race ? <Classification race={race} s={s} history={data.history}/> : <Panel title="Session results">
            <Table head={['Pos', 'Driver', 'Best valid']} rows={s.drivers.map(d => [d.position, d.name, fmt(valid(d)[0]?.time)])}/>
            </Panel>)}</div>
 <Telemetry mini={view === 'Overview'} s={s} picks={picks} time={time} seek={seek}/>
 {view === 'Overview' && winner && isRace && <Panel title="Race insights">
            <p>{winner.name} finished {race?.rows[1]?.result?.replace('+', '')} s ahead of {race?.rows[1]?.name}, with {s.drivers.find(d => d.code === winner.code)?.laps.filter(l => l.pit).length} recorded pit entries. {fast?.name} set the fastest race lap.</p>
            </Panel>}</>}
 {view === 'Race analysis' && <RaceView s={s} picks={picks}/>}
 {view === 'Strategy' && <Strategy s={s} picks={picks}/>}
 {view === 'Models' && <Models models={data.models[id(s)]}/>}
 {view === 'Profiles' && <Profiles history={data.history}/>}
 </div>
    <p className="note">Historical data · Estimated distance and turn markers · Squares mark timing lines · Independent of Formula 1</p></article>
    </main>
    </div>;
}
async function start() {
    const packed = (window as any).packed as string;
    const bytes = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data: Data = await new Response(stream).json();
    if (!data.sessions.length)
        throw Error('No sessions');
    createRoot(document.getElementById('root')!).render(<App data={data}/>);
}
start().catch(() => { document.getElementById('root')!.textContent = 'Session archive unavailable. Rebuild the snapshot or open in a current browser.'; });
