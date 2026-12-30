import React, { useEffect, useRef, useState } from 'react';
import { Picked, Session, corners, indices, fmt } from './data';

export function Panel({ title, action, children }: {
    title: string;
    action?: React.ReactNode;
    children: React.ReactNode;
}) {
    return <section>
    <header>
    <h2>{title}</h2>{action}</header>{children}</section>;
}

export function Table({ head, rows }: {
    head: string[];
    rows: React.ReactNode[][];
}) {
    return <div className="scroll"><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j}>{x ?? '—'}</td>)}</tr>)}</tbody></table>{!rows.length && <p>No matching observations.</p>}</div>;
}

export function Select({ label, value, items, set }: {
    label: string;
    value: string | number;
    items: (string | number | [
        string | number,
        string
    ])[];
    set: (v: string) => void;
}) {
    return <select aria-label={label} value={value} onChange={e => set(e.target.value)}>{items.map(o => { const [v, x] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{x}</option>; })}</select>;
}
export type Series = {
    name: string;
    x: number[];
    y: (number | null)[];
    color: string;
    axis?: number;
    step?: boolean;
    dash?: number;
    dots?: boolean;
    pointColors?: string[];
};
declare const Plotly: {
    react: (el: HTMLElement, data: object[], layout: object, options: object) => Promise<void>;
    purge: (el: HTMLElement) => void;
    downloadImage: (el: HTMLElement, opts: object) => void;
};
type ChartProps = {
    lines: Series[];
    labels: string[];
    reverse?: boolean;
    unit?: string;
    seek?: (x: number) => void;
    cursor?: number;
    bands?: number[];
};

export function Chart({ lines, labels, reverse, unit = 'Lap', seek, cursor, bands = [] }: ChartProps) {
    const ref = useRef<HTMLDivElement>(null), cb = useRef(seek);
    cb.current = seek;
    const plotQueue = useRef<Promise<void>>(Promise.resolve());
    const [plotError, setPlotError] = useState(false);
    const n = labels.length;
    const [range, setRange] = useState([0, 1]);
    const marker = cursor == null ? null : (cursor - range[0]) / (range[1] - range[0]);
    const key = JSON.stringify([lines, labels, reverse, unit, bands]);
    useEffect(() => {
        const el = ref.current! as HTMLDivElement & {
            on: (k: string, f: (v: {
                points: {
                    x: number;
                }[];
            }) => void) => void;
        };
        const axis = { gridcolor: '#252b34', zerolinecolor: '#49515d', fixedrange: true, automargin: false };
        const layout: Record<string, unknown> = { paper_bgcolor: 'transparent', plot_bgcolor: 'transparent', font: { color: '#aeb8c6', size: 11, family: 'monospace' }, margin: { l: 72, r: 22, t: 16, b: 47 }, hovermode: 'x unified', hoversubplots: 'axis', hoverlabel: { bgcolor: '#151a23' }, showlegend: false, xaxis: { ...axis, fixedrange: false, title: { text: unit }, anchor: 'y' + (n === 1 ? '' : n) }, dragmode: 'zoom', shapes: bands.map(x => ({ type: 'rect', xref: 'x', yref: 'paper', x0: x - .5, x1: x + .5, y0: 0, y1: 1, line: { width: 0 }, fillcolor: 'rgba(255,195,55,.13)' })) };
        labels.forEach((text, i) => layout['yaxis' + (i ? i + 1 : '')] = { ...axis, title: { text, font: { size: 11 } }, domain: [1 - (i + 1) / n + .025, 1 - i / n - .025], dtick: text === 'Position' ? 1 : undefined, autorange: reverse ? 'reversed' : true });
        const data = lines.map(l => ({ name: l.name, x: l.x, y: l.y, yaxis: 'y' + (l.axis || ''), type: 'scatter', mode: l.dots ? 'markers' : l.pointColors ? 'lines+markers' : 'lines', marker: { color: l.pointColors ?? l.color, size: 5 }, line: { color: l.color, width: 1.8, dash: ['solid', 'dash', 'dot', 'dashdot'][l.dash ?? 0], shape: l.step ? 'hv' : 'linear' } }));
        let active = true;
        // Serialize asynchronous Plotly draws and purges. Archive traces may
        // arrive back-to-back; removing a plot during its draw corrupts it.
        plotQueue.current = plotQueue.current.then(async () => {
            if (!active) return;
            await Plotly.react(el, data, layout, { displaylogo: false, responsive: true, scrollZoom: false, displayModeBar: false });
            if (!active) return;
            setPlotError(false);
            setRange([0, 1]);
            const xmax = lines[0]?.x.at(-1) ?? 1;
            (el as any).on('plotly_relayout', (r: Record<string, number>) => {
                if (r['xaxis.autorange'])
                    setRange([0, 1]);
                if (r['xaxis.range[0]'] != null)
                    setRange([r['xaxis.range[0]'] / xmax, r['xaxis.range[1]'] / xmax]);
            });
            el.on('plotly_hover', v => cb.current?.(v.points[0].x));
        }).catch(() => { if (active) setPlotError(true); });
        return () => { active = false; plotQueue.current = plotQueue.current.then(() => Plotly.purge(el)).catch(() => {}); };
    }, [key]);
    return <div className="plot">
    <div className="tools">
    <button onClick={() => { const el = ref.current!; (window as any).Plotly.relayout(el, { dragmode: 'pan' }); }}>Pan</button>
    <button onClick={() => { (window as any).Plotly.relayout(ref.current, { 'xaxis.autorange': true, dragmode: 'zoom' }); }}>Reset zoom</button>
    <button onClick={() => Plotly.downloadImage(ref.current!, { format: 'png', filename: 'apexline', scale: 2 })}>PNG ↓</button>
    </div>
    {plotError && <p role="status">Chart unavailable. Try changing the selection.</p>}
    <div ref={ref} style={{ height: n === 1 ? 268 : 158 * n + 48 }}/>{marker != null && marker >= 0 && marker <= 1 && <i className="cursor" style={{ left: 'calc(72px + (100% - 94px) * ' + marker + ')' }}/>}</div>;
}
const heat = (v: number) => 'hsl(' + Math.min(225, Math.max(0, (325 - v) * .95)) + ',95%,60%)';

export function Track({ s, picks, time, setTime }: {
    s: Session;
    picks: Picked[];
    time: number;
    setTime: (v: number) => void;
}) {
    const [mode, setMode] = useState('Speed'), [rate, setRate] = useState('1'), [playing, play] = useState(false);
    const t = picks[0].lap.tr, duration = Math.max(...picks.map(d => d.lap.time));
    const at = (d: Picked) => { const i = d.lap.tr[1].findIndex(x => x >= time * 1000); return i < 0 ? 300 : i; };
    const i = at(picks[0]);
    useEffect(() => {
        if (!playing)
            return;
        const start = performance.now(), from = time >= duration ? 0 : time;
        const task = setInterval(() => { const next = from + (performance.now() - start) * Number(rate) / 1000; setTime(Math.min(next, duration)); if (next >= duration)
            play(false); }, 50);
        return () => clearInterval(task);
    }, [playing, rate, duration]);
    const rotate = (a: typeof t) => indices.map(j => { const x = a[8][j], y = a[9][j], r = s.name.startsWith('Spanish') ? -.55 : s.name.startsWith('British') ? 1.32 : 0; return [x * Math.cos(r) - y * Math.sin(r), -x * Math.sin(r) - y * Math.cos(r)]; });
    const base = rotate(t), xx = base.map(a => a[0]), yy = base.map(a => a[1]);
    const scale = Math.min(560 / (Math.max(...xx) - Math.min(...xx)), 240 / (Math.max(...yy) - Math.min(...yy)));
    const cx = (Math.max(...xx) + Math.min(...xx)) / 2, cy = (Math.max(...yy) + Math.min(...yy)) / 2;
    const path = (a: typeof t) => rotate(a).map(([x, y]) => [320 + (x - cx) * scale, 151 + (y - cy) * scale]);
    const pts = path(t), marks = corners(s, t);
    let sum = 0;
    return <Panel title="Circuit replay" action={<Select label="Map layer" value={mode} items={['Speed', 'Throttle', 'Brake', 'Drivers']} set={setMode}/>}>
 <div className="map">
 <svg viewBox="0 0 640 302" role="img" aria-label="Racing line from car position samples">
 <polyline points={pts.join(' ')} fill="none" stroke="#343d4a" strokeWidth="11" strokeLinejoin="round"/>
 {mode === 'Drivers' ? picks.map((d, k) => <polyline key={d.code} points={path(d.lap.tr).join(' ')} fill="none" stroke={d.ink} strokeWidth={8 - k * 2} strokeDasharray={['none', '8 5', '2 4', '8 4 2 4'][d.dash]}/>) : indices.slice(1).map(j => <line key={j} x1={pts[j - 1][0]} y1={pts[j - 1][1]} x2={pts[j][0]} y2={pts[j][1]} strokeWidth={6} strokeLinecap="round" stroke={mode === 'Speed' ? heat(t[2][j]) : mode === 'Throttle' ? 'hsl(164,85%,' + (20 + t[3][j] * .42) + '%)' : t[4][j] ? '#ff384a' : '#788598'} onClick={() => { play(false); setTime(t[1][j] / 1000); }}><title>{Math.round(j * t[0] / 300)} m · {t[2][j]} km/h</title></line>)}
 {marks.map(([n, j]) => {
            const [x, y] = pts[j], a = pts[Math.max(0, j - 3)], b = pts[Math.min(300, j + 3)], angle = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
            const sign = (x - 320) * Math.cos(angle) + (y - 151) * Math.sin(angle) > 0 ? 1 : -1;
            return <text key={n} x={x + sign * 18 * Math.cos(angle)} y={y + sign * 18 * Math.sin(angle) + 4} textAnchor="middle">{n}</text>;
        })}
 {picks[0].lap.sectors.map((v, k) => { if (k < 2 && (!v || !picks[0].lap.sectors.slice(0,k+1).every(Number.isFinite))) return null; sum += v || 0; const j = k === 2 ? 0 : t[1].findIndex(x => x >= sum * 1000); return j < 0 ? null : <rect key={k} x={pts[j][0] - 4} y={pts[j][1] - 4} width={8} height={8} fill="white" stroke="#151923"><title>{k === 2 ? 'Start / finish' : 'Sector ' + (k + 1)}</title></rect>; })}
 {picks.map(d => { const [x, y] = path(d.lap.tr)[at(d)]; return <circle key={d.code} cx={x} cy={y} r="7" fill={d.ink} stroke="white" strokeWidth="2"><title>{d.code}</title></circle>; })}
 </svg>
 <div className="scale">{picks[0].code} · L{picks[0].lap.n} {mode === 'Speed' ? <>80 <b /> 325 km/h</> : mode}</div>
 </div>
 <div className="readings">{picks.map(d => <span key={d.code}><i className="driver-swatch" style={{ backgroundColor: d.ink }} aria-hidden="true"/>{d.code} <strong>{d.lap.tr[2][at(d)]}</strong> km/h</span>)}<small>{Math.round(i * t[0] / 300)} m</small>
    </div>
 <div className="transport">
    <button aria-label={playing ? 'Pause' : 'Play'} onClick={() => play(!playing)}>{playing ? 'Ⅱ' : '▶'}</button>
    <button aria-label="Restart" onClick={() => { play(false); setTime(0); }}>↺</button>
    <input aria-label="Timeline" type="range" min="0" max={duration} step=".01" value={time} onChange={e => { play(false); setTime(+e.target.value); }}/>
    <code>{fmt(time).slice(0, -1)}</code>
    <Select label="Playback speed" value={rate} items={['0.5', '1', '2', '4', '8'].map(v => [v, v + '×'])} set={setRate}/>
    </div>
 </Panel>;
}
