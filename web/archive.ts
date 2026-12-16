import { Driver, Lap, Session, Trace } from './data';

// Public precomputed FastF1 archive. Load only a selected driver's lap list
// and trace, not an entire season or thousands of assets on every deployment.
const cache = new Map<string, Promise<unknown>>();
const raceBase = (s: Session) => ['https://raw.githubusercontent.com/TracingInsights-Archive', s.year, 'main', encodeURIComponent(s.name), 'Race'].join('/');
const base = (s: Session, d: Driver) => raceBase(s) + '/' + encodeURIComponent(d.code);
async function json(url: string): Promise<unknown> {
    let request = cache.get(url);
    if (!request) {
        request = (async () => {
            const response = await fetch(url, { signal: AbortSignal.timeout(15000), credentials: 'omit' });
            if (!response.ok) throw Error('Archive HTTP ' + response.status);
            return response.json();
        })();
        cache.set(url, request);
        request.catch(() => cache.delete(url));
    }
    return request;
}
const numeric = (v: unknown): number | null => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Number(v) : null;
type Columns = Record<string, unknown[]>;
const column = (raw: Columns, key: string, i: number) => raw[key]?.[i];
const num = (raw: Columns, key: string, i: number) => numeric(column(raw, key, i));

export async function archiveCorners(s: Session): Promise<number[][]> {
    const raw = await json(raceBase(s) + '/corners.json') as Columns;
    if (!Array.isArray(raw.CornerNumber) || !Array.isArray(raw.Distance)) throw Error('Corner data missing');
    return raw.CornerNumber.flatMap((v,i) => {
        const n = numeric(v), m = numeric(raw.Distance[i]);
        return n !== null && m !== null && m >= 0 ? [[n,m]] : [];
    });
}

export function mergeLaps(raw: Columns, d: Driver, archiveClock: boolean): Driver {
    if (!Array.isArray(raw.lap) || !Array.isArray(raw.time) || raw.lap.length !== raw.time.length)
        throw Error('Invalid archive lap list');
    const previous = new Map(d.laps.map(l => [l.n, l]));
    for (let i = 0; i < raw.lap.length; i++) {
        const n = num(raw, 'lap', i), time = num(raw, 'time', i);
        if (n === null || !Number.isInteger(n) || n <= 0 || time === null || time <= 0) continue;
        const code = column(raw, 'drv', i);
        if (code && code !== d.code) throw Error('Archive driver mismatch');
        const old = previous.get(n);
        if (old?.tr) continue; // keep richer measured trace and its exact timing
        const compound = column(raw, 'compound', i);
        const status = column(raw, 'status', i);
        const pin = num(raw, 'pin', i), out = num(raw, 'pout', i);
        // Never combine race elapsed times and absolute session timestamps.
        const lap: Lap = {
            n, time: old?.time ?? time,
            end: (archiveClock ? num(raw, 'sesT', i) : old?.end ?? null) as number,
            compound: typeof compound === 'string' && compound !== 'None' ? compound : 'UNKNOWN',
            age: num(raw, 'life', i) as number, stint: num(raw, 'stint', i) as number,
            status: typeof status === 'string' && status !== 'None' ? status : '',
            pit: pin, out, pitStop: old?.pitStop || pin !== null,
            pitDuration: old?.pitDuration,
            p: (num(raw, 'pos', i) ?? old?.p ?? null) as number,
            sectors: ['s1', 's2', 's3'].map(k => num(raw, k, i)) as number[],
            reason: column(raw, 'del', i) === true ? 'Deleted lap' :
                pin !== null || out !== null ? 'Pit in/out lap' :
                column(raw, 'iacc', i) !== true ? 'Timing not verified' : '',
            tr: null as unknown as Trace,
        };
        previous.set(n, lap);
    }
    const laps = [...previous.values()].sort((a, b) => a.n - b.n);
    if (!laps.length) throw Error('No recorded lap timing');
    return { ...d, laps };
}

export async function archiveLaps(s: Session, d: Driver): Promise<Driver> {
    const url = base(s, d) + '/laptimes.json';
    try { return mergeLaps(await json(url) as Columns, d, s.source === 'Results + archive'); }
    catch (error) {
        // A successful download can still contain invalid data. Allow retry
        // to fetch a fresh copy rather than reusing the rejected response.
        cache.delete(url);
        if (s.year < 2023) throw error;
        return openLaps(s,d);
    }
}

export function resampleTrace(raw: {tel?: Columns}, duration: number): Trace {
    const t = raw.tel;
    const keys = ['time', 'speed', 'throttle', 'brake', 'gear', 'rpm', 'drs', 'x', 'y', 'distance'];
    const count = t?.time?.length ?? 0;
    if (!t || count < 20 || !keys.every(k => Array.isArray(t[k]) && t[k].length === count))
        throw Error('Incomplete telemetry');
    const arrays = keys.map(k => t[k].map(numeric));
    if (arrays.some(a => a.some(v => v === null))) throw Error('Missing telemetry samples');
    const [clock, speed, throttle, brake, gear, rpm, drs, x, y, distance] = arrays as number[][];
    const length = distance[count - 1] - distance[0], elapsed = clock[count - 1] - clock[0];
    if (length < 1000 || Math.abs(elapsed - duration) > 1 || Math.abs(clock[0]) > 1 ||
        clock.some((v, i) => i > 0 && (v < clock[i - 1] || v - clock[i - 1] > 3)) ||
        distance.some((v, i) => i > 0 && v < distance[i - 1])) throw Error('Incomplete lap trace');
    const channels: number[][] = Array.from({ length: 9 }, () => []);
    let j = 0;
    for (let i = 0; i <= 300; i++) {
        const m = distance[0] + length * i / 300;
        while (j < count - 2 && distance[j + 1] <= m) j++;
        const fraction = distance[j + 1] > distance[j] ? (m - distance[j]) / (distance[j + 1] - distance[j]) : 0;
        const interpolate = (a: number[]) => a[j] + (a[j + 1] - a[j]) * fraction;
        const k = i === 300 ? count - 1 : j;
        const v = [(interpolate(clock) - clock[0]) * 1000, interpolate(speed), interpolate(throttle),
            brake[k] ? 1 : 0, gear[k], interpolate(rpm), drs[k] === 1 || [10, 12, 14].includes(drs[k]) ? 1 : 0,
            interpolate(x), interpolate(y)];
        v.forEach((a, k) => channels[k].push(Math.round(a)));
    }
    return [Math.round(length), ...channels];
}

export type ArchiveTrace = { trace: Trace; source: string };
export async function archiveTrace(s: Session, d: Driver, lap: Lap): Promise<ArchiveTrace> {
    const url = base(s, d) + '/' + lap.n + '_tel.json';
    try { return { trace: resampleTrace(await json(url) as {tel?: Columns}, lap.time), source: 'TracingInsights archive' }; }
    catch (error) {
        cache.delete(url); // Invalid lap clocks must not poison retries.
        if (s.year < 2023) throw error;
        return {trace: await openTrace(s,d,lap), source: 'OpenF1 (approximate lap clock)'};
    }
}

// OpenF1 is an independent historical API (2023+). Use it only after the
// static archive misses, with a conservative shared request budget.
type OpenRow = Record<string, unknown>;
let nextRequest = 0;
function openRows(endpoint: string, query: string): Promise<OpenRow[]> {
    const url = 'https://api.openf1.org/v1/' + endpoint + '?' + query;
    if (cache.has(url)) return cache.get(url) as Promise<OpenRow[]>;
    const request = (async () => {
        const start = Math.max(Date.now(), nextRequest);
        nextRequest = start + 2200; // under 30 requests/minute
        if (start > Date.now()) await new Promise(resolve => setTimeout(resolve, start - Date.now()));
        const r = await fetch(url, { signal: AbortSignal.timeout(15000), credentials: 'omit' });
        if (!r.ok) throw Error('OpenF1 HTTP ' + r.status);
        const data = await r.json();
        if (!Array.isArray(data)) throw Error('Invalid OpenF1 response');
        return data as OpenRow[];
    })();
    cache.set(url, request);
    request.catch(() => cache.delete(url));
    return request;
}
const normalized = (s: unknown) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function openIdentity(s: Session, d: Driver): Promise<string> {
    if (s.year < 2023 || s.kind !== 'R') throw Error('OpenF1 race coverage starts in 2023');
    const meetings = await openRows('meetings', 'year=' + s.year);
    const matches = meetings.filter(r => normalized(r.meeting_name) === normalized(s.name));
    if (matches.length !== 1) throw Error('Unmatched OpenF1 meeting');
    const sessions = await openRows('sessions', 'meeting_key=' + matches[0].meeting_key + '&session_name=Race');
    if (sessions.length !== 1) throw Error('Unmatched OpenF1 race');
    const query = 'session_key=' + sessions[0].session_key;
    const drivers = await openRows('drivers', query);
    const candidate = drivers.filter(r => r.name_acronym === d.code);
    if (candidate.length !== 1 || numeric(candidate[0].driver_number) === null) throw Error('Unmatched OpenF1 driver');
    return query + '&driver_number=' + candidate[0].driver_number;
}

async function openLaps(s: Session, d: Driver): Promise<Driver> {
    const query = await openIdentity(s,d);
    const [laps, stints] = await Promise.all([openRows('laps', query), openRows('stints', query)]);
    const raw: Columns = {};
    for (const l of laps) {
        const n = numeric(l.lap_number);
        if (n === null) continue;
        const stint = stints.find(st => n >= Number(st.lap_start) && n <= Number(st.lap_end));
        const data = { lap: n, time: l.lap_duration, drv: d.code, s1: l.duration_sector_1,
            s2: l.duration_sector_2, s3: l.duration_sector_3, compound: stint?.compound,
            stint: stint?.stint_number, life: stint && numeric(stint.tyre_age_at_start) !== null ? Number(stint.tyre_age_at_start) + n - Number(stint.lap_start) : null };
        for (const [k,v] of Object.entries(data)) (raw[k] ??= []).push(v);
    }
    // The OpenF1 fallback lacks flag verification and a shared crossing clock.
    return mergeLaps(raw, d, false);
}

async function openTrace(s: Session, d: Driver, lap: Lap): Promise<Trace> {
    const query = await openIdentity(s,d);
    const laps = await openRows('laps', query + '&lap_number=' + lap.n);
    if (laps.length !== 1) throw Error('OpenF1 lap missing');
    const start = Date.parse(String(laps[0].date_start)), duration = numeric(laps[0].lap_duration);
    if (!Number.isFinite(start) || duration === null || Math.abs(duration - lap.time) > 1) throw Error('OpenF1 lap timing mismatch');
    const end = start + duration * 1000;
    const bounds = '&date>=' + encodeURIComponent(new Date(start - 2000).toISOString()) + '&date<=' + encodeURIComponent(new Date(end + 2000).toISOString());
    const [car, pos] = await Promise.all([openRows('car_data', query + bounds), openRows('location', query + bounds)]);
    const series = (rows: OpenRow[], fields: string[]) => rows.map(r => [Date.parse(String(r.date)), ...fields.map(f => numeric(r[f]))])
        .filter(a => a.every(v => v !== null && Number.isFinite(v))).map(a => a as number[]).sort((a,b) => a[0]-b[0]);
    const c = series(car, ['speed','throttle','brake','n_gear','rpm','drs']), p = series(pos,['x','y']);
    if (c.length < 20 || p.length < 20 || c[0][0] > start || p[0][0] > start || c.at(-1)![0] < end || p.at(-1)![0] < end) throw Error('OpenF1 trace incomplete');
    const sample = (rows: number[][], at: number, discrete: number[]) => {
        const j = rows.findIndex(r => r[0] >= at);
        if (j === 0 && rows[0][0] === at) return rows[0].slice(1);
        if (j <= 0 || rows[j][0] - rows[j-1][0] > 2000) throw Error('OpenF1 sample gap');
        const [a,b] = [rows[j-1],rows[j]], f = (at-a[0])/(b[0]-a[0]);
        return a.slice(1).map((v,i) => discrete.includes(i) ? (f === 1 ? b[i+1] : v) : v+(b[i+1]-v)*f);
    };
    const times = [start, ...c.map(r => r[0]).filter(t => t > start && t < end), end];
    const tel: Record<string, number[]> = { time: [], distance: [], speed: [], throttle: [], brake: [], gear: [], rpm: [], drs: [], x: [], y: [] };
    let dist = 0, previous = 0;
    times.forEach((time,i) => {
        const values = sample(c,time,[2,3,5]), xy = sample(p,time,[]);
        if (i) dist += (time-times[i-1]) / 1000 * (values[0]+previous) / 7.2;
        previous = values[0];
        tel.time.push((time-start)/1000); tel.distance.push(dist);
        ['speed','throttle','brake','gear','rpm','drs','x','y'].forEach((k,j) => tel[k].push([...values,...xy][j]));
    });
    return resampleTrace({tel}, lap.time);
}
