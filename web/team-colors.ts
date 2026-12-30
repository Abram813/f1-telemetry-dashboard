// Formula 1 broadcast colors from FastF1 season-specific plotting constants.
// https://docs.fastf1.dev/plotting.html
const palettes: Record<number, Record<string, string>> = {
    2021: {
        'alfa romeo': '#900000', 'alphatauri': '#2b4562', 'alpine': '#0090ff',
        'aston martin': '#006f62', 'ferrari': '#dc0004', 'haas': '#ffffff',
        'mclaren': '#ff9800', 'mercedes': '#00d2be', 'red bull': '#0600ef',
        'williams': '#005aff',
    },
    2022: {
        'alfa romeo': '#b12039', 'alphatauri': '#4e7c9b', 'alpine': '#2293d1',
        'aston martin': '#2d826d', 'ferrari': '#ed1c24', 'haas': '#b6babd',
        'mclaren': '#f58020', 'mercedes': '#6cd3bf', 'red bull': '#1e5bc6',
        'williams': '#37bedd',
    },
    2023: {
        'alfa romeo': '#c92d4b', 'alphatauri': '#5e8faa', 'alpine': '#2293d1',
        'aston martin': '#358c75', 'ferrari': '#f91536', 'haas': '#b6babd',
        'mclaren': '#f58020', 'mercedes': '#6cd3bf', 'red bull': '#3671c6',
        'williams': '#37bedd',
    },
    2024: {
        'alpine': '#0093cc', 'aston martin': '#229971', 'ferrari': '#e8002d',
        'haas': '#b6babd', 'mclaren': '#ff8000', 'mercedes': '#27f4d2',
        'rb': '#6692ff', 'red bull': '#3671c6', 'kick sauber': '#52e252',
        'williams': '#64c4ff',
    },
};

const aliases: Record<string, string> = {
    'alpine f1 team': 'alpine',
    'haas f1 team': 'haas',
    'red bull racing': 'red bull',
    'rb f1 team': 'rb',
    sauber: 'kick sauber',
    'stake f1 team kick sauber': 'kick sauber',
};

export function teamColor(year: number, team: string, recorded = '') {
    const name = team.trim().toLowerCase();
    const color = palettes[year]?.[aliases[name] ?? name];
    if (color) return color;
    return (/^#?[0-9a-f]{6}$/i.test(recorded) ? '#' + recorded.replace(/^#/, '') : '#999999');
}
