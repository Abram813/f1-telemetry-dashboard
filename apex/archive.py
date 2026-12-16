"""Import historical race timing without downloading full car traces at build time.

RaceData is a public non-commercial Jolpica-derived CSV release. Raw data stays
in cache; no inferred tyre compounds, sectors or green-flag labels are stored.
"""
import argparse
import csv
import io
import json
import sqlite3
import zipfile
from collections import defaultdict
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from apex import ingest

URL = "https://github.com/TracingInsights/RaceData/releases/latest/download/data.zip"
RAW = "https://raw.githubusercontent.com/TracingInsights/RaceData/main/data/"
CACHE = Path("cache/race-data.zip")
TABLES = ("races", "drivers", "lap_times", "pit_stops")
COLORS = {"Mercedes": "00D2BE", "Red Bull": "3671C6", "Ferrari": "E8002D",
          "McLaren": "FF8000", "Alpine F1 Team": "FF87BC", "Aston Martin": "229971",
          "Williams": "64C4FF", "Haas F1 Team": "B6BABD", "AlphaTauri": "5E8FAA",
          "Alfa Romeo": "C92D4B", "RB F1 Team": "6692FF", "Sauber": "52E252"}


def rows(z, table):
    matches = [name for name in z.namelist() if name.rsplit("/", 1)[-1] == table + ".csv"]
    if len(matches) != 1:
        raise ValueError(f"RaceData: missing or duplicate {table}.csv")
    with z.open(matches[0]) as raw:
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))


def integer(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def snapshots(path, history):
    """Join recorded timing to the same race/driver identifiers as classification."""
    with zipfile.ZipFile(path) as z:
        keys = {(int(r["year"]), int(r["round"])): r["raceId"] for r in rows(z, "races")}
        codes = {r["driverId"]: r["code"] for r in rows(z, "drivers")}
        wanted = {keys[(r["year"], r["rnd"])] for r in history if (r["year"], r["rnd"]) in keys}
        timings, stops = defaultdict(dict), defaultdict(dict)
        for r in rows(z, "lap_times"):
            if r["raceId"] not in wanted:
                continue
            n, ms, pos = (integer(r[k]) for k in ("lap", "milliseconds", "position"))
            if n and ms and ms > 0:
                timings[r["raceId"], codes.get(r["driverId"])][n] = (ms, pos)
        for r in rows(z, "pit_stops"):
            if r["raceId"] not in wanted:
                continue
            n, ms = integer(r["lap"]), integer(r["milliseconds"])
            if n:
                stops[r["raceId"], codes.get(r["driverId"])][n] = ms / 1000 if ms is not None and ms >= 0 else None
    for race in history:
        year, rnd = race["year"], race["rnd"]
        race_id = keys.get((year, rnd))
        drivers = []
        for d in race["rows"]:
            laps, elapsed, last = [], 0, 0
            pit = stops[race_id, d["code"]]
            for n, (ms, pos) in sorted(timings[race_id, d["code"]].items()):
                elapsed = elapsed + ms if elapsed is not None and n == last + 1 else None
                last = n
                laps.append(dict(n=n, time=ms / 1000, end=None if elapsed is None else elapsed / 1000,
                                 compound="UNKNOWN", age=None, stint=None, status="", pit=None, out=None,
                                 pitStop=n in pit, pitDuration=pit.get(n), p=pos, sectors=[None]*3,
                                 reason="", tr=None))
            drivers.append(dict(code=d["code"], name=d["name"], team=d["team"],
                                color=COLORS.get(d["team"], "999999"), position=d["p"], laps=laps))
        if any(d["laps"] for d in drivers):
            yield dict(year=year, rnd=rnd, name=race["name"], kind="R", drivers=drivers,
                       weather=None, corners=[], source="RaceData", archive=True)


def download(path):
    """Download one bounded, validated zip. Reuse an existing cache if offline."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        return
    tmp = path.with_suffix(".part")
    http = requests.Session()
    http.mount("https://", HTTPAdapter(max_retries=Retry(total=2, backoff_factor=2,
        status_forcelist=[429, 502, 503, 504], respect_retry_after_header=True)))
    try:
        try:
            with http.get(URL, timeout=(15, 90), stream=True) as response:
                response.raise_for_status()
                with tmp.open("wb") as f:
                    for chunk in response.iter_content(65536):
                        f.write(chunk)
                        if f.tell() > 100_000_000:
                            raise ValueError("RaceData archive exceeds 100 MB")
        except requests.RequestException as exc:
            ingest.warning(f"RaceData release download unavailable ({exc}); trying raw CSV files")
            with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED) as z:
                for table in TABLES:
                    with http.get(RAW + table + ".csv", timeout=(15, 90), stream=True) as response:
                        response.raise_for_status()
                        with z.open(table + ".csv", "w") as f:
                            size = 0
                            for chunk in response.iter_content(65536):
                                size += len(chunk)
                                if size > 100_000_000:
                                    raise ValueError(f"{table} exceeds 100 MB")
                                f.write(chunk)
        with zipfile.ZipFile(tmp) as z:
            for table in TABLES:
                if not any(n.rsplit("/", 1)[-1] == table + ".csv" for n in z.namelist()):
                    raise ValueError(f"RaceData missing {table}.csv")
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def run(path=CACHE, offline=False):
    with sqlite3.connect(ingest.DB) as db:
        history = json.loads(db.execute("SELECT payload FROM snapshots WHERE id='history'").fetchone()[0])
    if not offline:
        download(path)
    count, driver_count, lap_count = 0, 0, 0
    for s in snapshots(path, history):
        key = (s["year"], s["rnd"], "R")
        # Preserve richer local FastF1 traces and metadata.
        old = ingest.cached_session(key)
        if old:
            known = {d["code"] for d in old["drivers"]}
            old["drivers"].extend(d for d in s["drivers"] if d["code"] not in known)
            s = old
        ingest.save(ingest.session_key(key), s)
        count += 1
        driver_count += sum(bool(d["laps"]) for d in s["drivers"])
        lap_count += sum(len(d["laps"]) for d in s["drivers"])
    print(f"Race timing coverage: {count}/{len(history)} weekends; {driver_count} timed driver entries; {lap_count} recorded laps.")
    if not count:
        raise ValueError("RaceData contained no matching race timing")
    return count


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--file", type=Path, default=CACHE)
    p.add_argument("--offline", action="store_true")
    p.add_argument("--allow-unavailable", action="store_true", help="Keep results and browser archive fallback when source unreachable")
    args = p.parse_args()
    try:
        run(args.file, args.offline)
    except (requests.RequestException, FileNotFoundError, zipfile.BadZipFile) as exc:
        if not args.allow_unavailable:
            raise
        ingest.warning(f"Bulk timing unavailable: {exc}. Browser archive fallback remains available.")
