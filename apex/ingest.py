"""Build compact, versioned session snapshots from FastF1 and Jolpica."""
import argparse
import json
import os
import sqlite3
import sys
import time
from pathlib import Path

import fastf1
import numpy as np
import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from f1lab.data import configure_cache, lap_inclusion

ROOT = Path("cache")
DB = os.getenv("APEX_DB", "cache/apex.db")
# Prefer the same circuit across seasons; fallbacks are actual rounds from
# the corresponding calendars (British and Hungarian GPs).
FEATURED_RACES = {
    2021: (4, 10, 11),
    2022: (6, 10, 13),
    2023: (7, 10, 11),
    2024: (10, 12, 13),
}
LEGACY_SESSIONS = [(2021, 4, 'R'), (2021, 10, 'Q')]
RETRYABLE = (fastf1.exceptions.DataNotLoadedError,
             fastf1.exceptions.NoLapDataError,
             fastf1.exceptions.InvalidSessionError,
             fastf1.exceptions.ErgastError,
             requests.exceptions.RequestException)


class TelemetryUnavailable(ValueError):
    """A known upstream data/coverage failure, not an unexpected code error."""


def warning(message):
    print(f"WARNING: {message}", file=sys.stderr, flush=True)


def string(value):
    return "" if pd.isna(value) else str(value)


def sec(t):
    return None if pd.isna(t) else round(t.total_seconds(), 3)


def number(x):
    return None if pd.isna(x) else int(x)


def trace(car, pos, start, duration):
    """Resample to 301 fractions of integrated path length. No lookahead for switches."""
    if not duration or duration <= 0 or start is None:
        return
    t, speed, throttle, brake, gear, rpm, drs = car
    a, b = np.searchsorted(t, [start, start + duration])
    if a == 0 or b >= len(t) or b - a < 20:
        return
    part = slice(a-1, b+1)
    clock = np.r_[start, t[a:b], start+duration]
    dt = np.diff(clock)
    pt, x, y = pos
    if len(pt) < 2 or max(dt) > 2 or pt[0] > start or pt[-1] < clock[-1]:
        return
    v = np.interp(clock, t[part], speed[part])
    dist = np.r_[0, np.cumsum(dt * (v[:-1]+v[1:])/7.2)]
    if dist[-1] < 1000 or not np.isfinite(dist[-1]):
        return
    u = np.interp(np.linspace(0, dist[-1], 301), dist, clock)
    idx = np.searchsorted(t, u, side="right") - 1
    data = [(u-start)*1000, np.interp(u, clock, v),
            np.interp(u, t[part], throttle[part]).clip(0, 100), brake[idx],
            gear[idx], np.interp(u, t[part], rpm[part]), np.isin(drs[idx], [10,12,14]),
            np.interp(u, pt, x), np.interp(u, pt, y)]
    if np.isfinite(data).all():
        return [round(dist[-1]), *np.rint(data).astype(int).tolist()]


def channels(frame, fields):
    return [frame.SessionTime.dt.total_seconds().to_numpy(),
            *(frame[key].to_numpy(dtype=float) for key in fields.split())]


def session(year, rnd, kind):
    try:
        s = fastf1.get_session(year, rnd, kind)
    except ValueError as exc:
        # FastF1 raises a generic ValueError for a failed schedule fetch.
        # Limit this translation to its known message; other ValueErrors
        # are programming/input errors and must keep failing.
        if str(exc) == "Failed to load any schedule data.":
            raise TelemetryUnavailable(f"{year}: FastF1 schedule unavailable") from exc
        raise
    s.load()
    drivers = []
    for d in s.results.itertuples():
        code, num = d.Abbreviation, d.DriverNumber
        if num not in s.car_data or num not in s.pos_data:
            continue
        car = channels(s.car_data[num], "Speed Throttle Brake nGear RPM DRS")
        pos = channels(s.pos_data[num], "X Y")
        audit = lap_inclusion(s, code).set_index("LapNumber").Reason.to_dict()
        laps = []
        for row in s.laps.pick_drivers(code).itertuples():
            n, duration = number(row.LapNumber), sec(row.LapTime)
            if n is None:
                continue
            reason = audit.get(n, "Unknown")
            if reason == "Included":
                reason = ""
            tr = None if reason else trace(car, pos, sec(row.LapStartTime), duration)
            laps.append(dict(n=n, time=duration, end=sec(row.Time), compound=string(row.Compound) or "UNKNOWN",
                             age=number(row.TyreLife), stint=number(row.Stint), status=string(row.TrackStatus),
                             pit=sec(row.PitInTime), out=sec(row.PitOutTime), p=number(row.Position),
                             sectors=[sec(row.Sector1Time),sec(row.Sector2Time),sec(row.Sector3Time)],
                             reason=reason, tr=tr))
        drivers.append(dict(code=code, name=string(d.FullName) or code, team=string(d.TeamName), color=string(d.TeamColor),
                            position=number(d.Position), laps=laps))
    if not any(l['tr'] for d in drivers for l in d['laps']):
        raise TelemetryUnavailable(
            f"{year}-{rnd}-{kind}: no valid telemetry (timing, car or position data missing/incomplete)."
        )
    try:
        corners = [[r.Number, round(r.Distance)] for r in s.get_circuit_info().corners.itertuples()
                   if pd.notna(r.Distance)]
    except Exception:
        corners = []
    weather = None
    try:
        w = s.weather_data
        if not w.empty and np.isfinite([w.AirTemp.mean(), w.TrackTemp.mean()]).all():
            weather = dict(air=round(w.AirTemp.mean(),1), track=round(w.TrackTemp.mean(),1),
                           rain=bool(w.Rainfall.any()))
    except fastf1.exceptions.DataNotLoadedError:
        pass
    return dict(year=year, rnd=rnd, kind=kind, name=s.event.EventName,
                drivers=drivers, weather=weather, corners=corners)


def history():
    out = []
    for file in sorted((ROOT/"history").glob("*_results.json")):
        qfile = file.with_name(file.name.replace("results","qualifying"))
        qual = {r["round"]:r["QualifyingResults"] for r in json.loads(qfile.read_text())["races"]} if qfile.exists() else {}
        for race in json.loads(file.read_text())["races"]:
            q = {x["Driver"]["code"]:int(x["position"]) for x in qual.get(race["round"],[])}
            rows = []
            for r in race["Results"]:
                driver = r["Driver"]
                code = driver["code"]
                fl = r.get("FastestLap",{})
                rows.append(dict(code=code,name=driver["givenName"]+" "+driver["familyName"],
                                 team=r["Constructor"]["name"],number=int(r["number"]),points=float(r["points"]),
                                 p=int(r["position"]),q=q.get(code),grid=int(r["grid"]),
                                 status=r["status"],laps=int(r["laps"]),result=r.get("Time",{}).get("time"),
                                 fastest=fl.get("Time",{}).get("time"),rank=fl.get("rank")))
            out.append(dict(year=int(race["season"]), rnd=int(race["round"]),
                            name=race["raceName"], circuit=race["Circuit"]["circuitName"], rows=rows))
    return out


def download(year):
    http = requests.Session()
    http.mount("https://", HTTPAdapter(max_retries=Retry(total=3, backoff_factor=2,
               status_forcelist=[429,502,503,504], respect_retry_after_header=True)))
    folder = ROOT/"history"
    folder.mkdir(exist_ok=True)
    for endpoint, field in [('results','Results'),('qualifying','QualifyingResults')]:
        url = f"https://api.jolpi.ca/ergast/f1/{year}/{endpoint}/"
        races, offset = {}, 0
        while True:
            response = http.get(url,params=dict(limit=100,offset=offset),timeout=30)
            response.raise_for_status()
            data = response.json()["MRData"]
            before = offset
            for r in data["RaceTable"]["Races"]:
                offset += len(r[field])
                if r["round"] in races:
                    races[r["round"]][field].extend(r[field])
                else:
                    races[r["round"]] = r
            if offset >= int(data["total"]):
                break
            if before == offset:
                raise ValueError("Incomplete history download")
            time.sleep(1)
        if races:
            (folder/f"{year}_{endpoint}.json").write_text(json.dumps(dict(source=url,races=list(races.values()))))


def save(key, obj):
    payload = json.dumps(obj, allow_nan=False, separators=(',',':'))
    with sqlite3.connect(DB) as db:
        db.executescript(Path('apex/001.sql').read_text())
        db.execute("INSERT OR REPLACE INTO snapshots(id,payload) VALUES (?,?)", (key,payload))
    print(key,len(payload),flush=True)


def session_key(candidate):
    return '-'.join(map(str, candidate))


def cached_session(candidate):
    """Only reuse a successfully persisted session, never an empty placeholder."""
    if not Path(DB).exists():
        return None
    with sqlite3.connect(DB) as db:
        row = db.execute("SELECT payload FROM snapshots WHERE id=?", (session_key(candidate),)).fetchone()
    if row is None:
        return None
    snapshot = json.loads(row[0])
    if any(lap.get('tr') for d in snapshot['drivers'] for lap in d['laps']):
        return snapshot
    return None


def import_session(candidate, *, attempts=2, reuse=False):
    """Retry expected upstream failures. Unexpected code/schema errors still fail."""
    key = session_key(candidate)
    if reuse and cached_session(candidate) is not None:
        print(f"{key}: reusing validated snapshot", flush=True)
        return key
    for attempt in range(1, attempts + 1):
        print(f"Importing {key} (attempt {attempt}/{attempts})", flush=True)
        try:
            snapshot = session(*candidate)
        except (TelemetryUnavailable, *RETRYABLE) as exc:
            # Explicit HTTP throttling is not a reason to hammer another endpoint.
            if isinstance(exc, requests.exceptions.HTTPError) and exc.response is not None and exc.response.status_code == 429:
                raise fastf1.exceptions.RateLimitExceededError("Upstream HTTP 429") from exc
            warning(f"{key}, attempt {attempt}/{attempts}: {type(exc).__name__}: {exc}")
            if attempt == attempts:
                raise TelemetryUnavailable(f"{key}: upstream telemetry unavailable after {attempts} attempt(s)") from exc
            time.sleep(8 * attempt)
        else:
            save(key, snapshot)
            return key


def import_featured(*, require_all=False):
    """Try one race per season. Keep valid sessions when upstream coverage is incomplete."""
    coverage = {}
    limited = False
    for year, rounds in FEATURED_RACES.items():
        for rnd in rounds:
            candidate = (year, rnd, 'R')
            if limited:
                if cached_session(candidate) is None:
                    continue
                key = session_key(candidate)
                print(f"{key}: reusing validated snapshot", flush=True)
            else:
                try:
                    key = import_session(candidate, reuse=True)
                except TelemetryUnavailable:
                    warning(f"{session_key(candidate)}: trying next race in {year}")
                    continue
                except fastf1.exceptions.RateLimitExceededError as exc:
                    limited = True
                    warning(f"FastF1 rate limit reached ({exc}); keeping cached sessions only")
                    if cached_session(candidate) is None:
                        continue
                    key = session_key(candidate)
            coverage[year] = key
            break
        if year not in coverage:
            warning(f"{year}: race telemetry unavailable; retaining race results and profiles")

    # Qualifying is additional coverage. Do not block a race-capable release on it.
    qualifying = LEGACY_SESSIONS[1]
    if not limited:
        try:
            import_session(qualifying, reuse=True)
        except (TelemetryUnavailable, fastf1.exceptions.RateLimitExceededError) as exc:
            warning(f"Optional qualifying session unavailable: {exc}")

    print("Featured race coverage: " + json.dumps(coverage, sort_keys=True), flush=True)
    if not coverage:
        raise TelemetryUnavailable("No featured race telemetry could be imported or reused; refusing an empty release.")
    if require_all and len(coverage) != len(FEATURED_RACES):
        missing = sorted(set(FEATURED_RACES) - set(coverage))
        raise TelemetryUnavailable(f"Full season coverage requested; missing race telemetry: {missing}")
    return coverage


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--offline',action='store_true')
    p.add_argument('--history-only',action='store_true', help='Import classification without requiring FastF1 telemetry')
    p.add_argument('--session',nargs=3,action='append',metavar=('YEAR','ROUND','TYPE'))
    p.add_argument('--history',type=int,nargs='*')
    p.add_argument('--require-full-coverage', action='store_true', help='Fail if any default season lacks a telemetry race')
    args = p.parse_args()
    ROOT.mkdir(exist_ok=True)
    configure_cache()
    fastf1.Cache.offline_mode(args.offline)
    if not args.offline:
        for year in args.history if args.history is not None else range(2021,2025):
            download(year)
    save("history",history())
    if args.history_only:
        sys.exit(0)
    if args.session or args.offline:
        if args.require_full_coverage:
            p.error('--require-full-coverage applies to the default online import')
        for y, r, k in args.session or LEGACY_SESSIONS:
            if int(y) < 2018 or k not in ('R','Q','FP1','FP2','FP3','S','SQ'):
                p.error('Choose 2018 onward and a FastF1 session code')
            import_session((int(y), int(r), k), attempts=1 if args.offline else 2)
    else:
        import_featured(require_all=args.require_full_coverage)
