export type Trace = [
    number,
    ...number[][]
];
export type Lap = {
    n: number;
    time: number;
    end: number;
    compound: string;
    age: number;
    stint: number;
    status: string;
    pit: number | null;
    pitStop?: boolean;
    pitDuration?: number | null;
    out: number | null;
    p: number;
    sectors: number[];
    reason: string;
    tr: Trace;
    traceSource?: string;
};
export type Driver = {
    code: string;
    name: string;
    team: string;
    color: string;
    position: number;
    laps: Lap[];
};
export type Picked = Driver & {
    lap: Lap;
    ink: string;
};
export type Session = {
    year: number;
    rnd: number;
    name: string;
    kind: string;
    drivers: Driver[];
    weather: {
        air: number;
        track: number;
        rain: boolean;
    } | null;
    corners: number[][];
    source?: string;
    archive?: boolean;
    hasTelemetry?: boolean;
    raceDistance?: number;
};
export type Row = {
    code: string;
    name: string;
    team: string;
    points: number;
    p: number;
    q: number | null;
    grid: number;
    status: string;
    laps: number;
    result: string;
    fastest: string;
    rank: string;
};
export type Race = {
    year: number;
    rnd: number;
    name: string;
    circuit: string;
    rows: Row[];
};
export type Model = {
    title: string;
    validation?: string;
    train: number;
    test: number;
    scores: number[];
    importance: Record<string, number>;
    events: number | null;
    p90: number | null;
    actual: number[];
    predicted: number[];
};
export type Data = {
    sessions: Session[];
    history: Race[];
    models: Record<string, Model[]>;
    sessionAssets?: Record<string, string>;
};
export const id = (s: Session) => [s.year, s.rnd, s.kind].join('-');
export const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
export const sd = (a: number[]) => Math.sqrt(mean(a.map(x => (x - mean(a)) ** 2)));
export const fmt = (n: number) => Number.isFinite(n) ? Math.floor(n / 60) + ':' + (n % 60).toFixed(3).padStart(6, '0') : '—';
export const signed = (n: number) => (n > 0 ? '+' : '') + n.toFixed(3);
export const valid = (d: Driver) => d.laps.filter(l => Number.isFinite(l.time) && l.time > 0).sort((a, b) => Number(!!b.tr) - Number(!!a.tr) || Number(!!a.reason) - Number(!!b.reason) || a.time - b.time);
export const clean = (d: Driver) => d.laps.filter(l => !l.reason && l.status === '1');
export const ink = (d: Driver) => ({ '0600EF': '#5a86ff', '900000': '#ff535c', '006F62': '#35bd92' }[d.color] || ('#' + (d.color || 'bbbbbb')));
export const compounds: Record<string, string> = { SOFT: '#ff545f', MEDIUM: '#ffce47', HARD: '#ebeff7', INTERMEDIATE: '#50d889', WET: '#5595ff' };
export const indices = Array.from({ length: 301 }, (_, i) => i);

export function corners(s: Session, t: Trace) {
    const built: Record<string, number[]> = {
        '2021-4-R': [54, 60, 75, 111, 136, 152, 164, 170, 186, 225, 234, 244, 259, 267, 271, 280],
        '2021-10-Q': [21, 32, 46, 54, 63, 103, 112, 130, 160, 183, 190, 198, 204, 213, 258, 282, 286, 295]
    };
    return built[id(s)]?.map((i, j) => [j + 1, i]) ?? s.corners.map(([n, m]) => [n, Math.min(300, Math.round(m / t[0] * 300))]);
}

export function csv(name: string, rows: unknown[][]) {
    const text = rows.map(r => r.map(x => '"' + String(x ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    link.download = name + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function group<T>(a: T[], key: (x: T) => string) {
    const result: Record<string, T[]> = {};
    for (const x of a)
        (result[key(x)] ??= []).push(x);
    return Object.entries(result);
}

export function slope(a: Lap[]) {
    const x = mean(a.map(l => l.age)), y = mean(a.map(l => l.time));
    return a.reduce((z, l) => z + (l.age - x) * (l.time - y), 0) / a.reduce((z, l) => z + (l.age - x) ** 2, 0);
}
