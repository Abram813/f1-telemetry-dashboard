"""Build compact, versioned session snapshots from FastF1 and Jolpica."""
import argparse
import json
import os
import sqlite3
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
# Same circuit across seasons makes year-to-year comparisons useful.
FEATURED_SESSIONS = [(2021, 4, 'R'), (2021, 10, 'Q'), (2022, 6, 'R'),
                     (2023, 7, 'R'), (2024, 10, 'R')]
LEGACY_SESSIONS = FEATURED_SESSIONS[:2]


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
    s = fastf1.get_session(year, rnd, kind)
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
        raise ValueError("No valid telemetry. Check cache, timing coverage or network.")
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
                                 team=r["Constructor"]["name"],points=float(r["points"]),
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


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--offline',action='store_true')
    p.add_argument('--session',nargs=3,action='append',metavar=('YEAR','ROUND','TYPE'))
    p.add_argument('--history',type=int,nargs='*')
    args = p.parse_args()
    ROOT.mkdir(exist_ok=True)
    configure_cache()
    fastf1.Cache.offline_mode(args.offline)
    if not args.offline:
        for year in args.history if args.history is not None else range(2021,2025):
            download(year)
    save("history",history())
    for y,r,k in args.session or (LEGACY_SESSIONS if args.offline else FEATURED_SESSIONS):
        if int(y)<2018 or k not in ('R','Q','FP1','FP2','FP3','S','SQ'):
            p.error('Choose 2018 onward and a FastF1 session code')
        save(f"{y}-{r}-{k}",session(int(y),int(r),k))
