"""Fast offline unit checks plus real-data checks after ingestion."""
import asyncio
import json
import sqlite3
from pathlib import Path
import numpy as np
import pytest
from apex.ingest import DB, trace
from apex import ingest
from apex.models import examples


def test_distance_switches_and_edges():
    t = np.arange(0., 42., .25)
    v = np.full_like(t, 144.)
    data = trace([t,v,v,t>=11,t*0+4,v,t*0+12],[t,t,-t],1.,30.)
    assert data[0] == 1200
    assert data[1][0] == 0 and data[1][-1] == 30000
    assert data[4][99:101] == [0,1]
    assert set(data[7]) == {1}
    assert max(data[3]) == 100


def test_missing_data():
    t = np.arange(100.)
    assert trace([t]*7,[t]*3,0,26) is None
    assert trace([t]*7,[t]*3,10,None) is None


def test_horizon_and_pit_exclusion():
    laps = [dict(n=i, time=80+i*.2, end=85*i, stint=1, age=i, p=3,
                 reason='', status='1',compound='MEDIUM',pit=None) for i in range(1,9)]
    laps[-1].update(reason='Pit in/out lap',pit=669)
    samples = examples([dict(laps=laps)])
    assert len(samples['Next lap'])==6
    assert samples['Pit next lap'][-1][-1]==1
    assert len(samples['Five-lap trend'])==2
    assert samples['Five-lap trend'][0][:2]==[85,510]
    assert samples['Five-lap trend'][0][-1]==pytest.approx(.2)


@pytest.fixture
def isolated_import(monkeypatch, tmp_path):
    # Use a temporary SQLite archive; fixtures are never included in releases.
    monkeypatch.setattr(ingest, 'DB', str(tmp_path / 'test.sqlite'))
    monkeypatch.setattr(ingest.time, 'sleep', lambda _: None)
    ingest.save('history', [])
    return ingest


def fake_snapshot(candidate):
    year, rnd, kind = candidate
    return dict(year=year, rnd=rnd, kind=kind, drivers=[dict(laps=[dict(tr=[1])])])


def test_transient_failure_retries_and_saves(isolated_import, monkeypatch):
    attempts = []
    candidate = (2023, 7, 'R')
    def load(*args):
        attempts.append(args)
        if len(attempts) == 1:
            raise ingest.TelemetryUnavailable('temporary missing timing')
        return fake_snapshot(args)
    monkeypatch.setattr(ingest, 'session', load)
    assert ingest.import_session(candidate) == '2023-7-R'
    assert len(attempts) == 2
    assert ingest.cached_session(candidate) == fake_snapshot(candidate)
    # Valid snapshots are reused without making more upstream requests.
    assert ingest.import_session(candidate, reuse=True) == '2023-7-R'
    assert len(attempts) == 2


def test_season_fallback_and_partial_coverage(isolated_import, monkeypatch):
    calls = []
    def load(*args):
        calls.append(args)
        year, rnd, _ = args
        if (year, rnd) == (2023, 7) or year == 2024:
            raise ingest.TelemetryUnavailable('missing data')
        return fake_snapshot(args)
    monkeypatch.setattr(ingest, 'session', load)
    coverage = ingest.import_featured()
    assert coverage == {2021:'2021-4-R', 2022:'2022-6-R', 2023:'2023-10-R'}
    assert calls.count((2023, 7, 'R')) == 2
    assert calls.count((2023, 10, 'R')) == 1
    assert len([c for c in calls if c[0] == 2024]) == 6  # bounded
    assert ingest.cached_session((2023, 7, 'R')) is None
    assert ingest.cached_session((2023, 10, 'R')) is not None
    assert ingest.cached_session((2021, 10, 'Q')) is not None
    with pytest.raises(ingest.TelemetryUnavailable, match=r'missing race telemetry: \[2024\]'):
        ingest.import_featured(require_all=True)


def test_rate_limit_preserves_cached_seasons(isolated_import, monkeypatch):
    ingest.save('2024-10-R', fake_snapshot((2024, 10, 'R')))
    calls = []
    def load(*args):
        calls.append(args)
        if args[0] == 2022:
            raise ingest.fastf1.exceptions.RateLimitExceededError('slow down')
        return fake_snapshot(args)
    monkeypatch.setattr(ingest, 'session', load)
    assert ingest.import_featured() == {2021:'2021-4-R', 2024:'2024-10-R'}
    assert calls == [(2021, 4, 'R'), (2022, 6, 'R')]


def test_no_races_rejects_empty_release(isolated_import, monkeypatch):
    def unavailable(*args):
        raise ingest.TelemetryUnavailable('missing data')
    monkeypatch.setattr(ingest, 'session', unavailable)
    with pytest.raises(ingest.TelemetryUnavailable, match='refusing an empty release'):
        ingest.import_featured()


def test_missing_schedule_is_retryable(isolated_import, monkeypatch):
    def unavailable(*args):
        raise ValueError('Failed to load any schedule data.')
    monkeypatch.setattr(ingest.fastf1, 'get_session', unavailable)
    with pytest.raises(ingest.TelemetryUnavailable, match='2023: FastF1 schedule unavailable'):
        ingest.session(2023, 7, 'R')


def test_unexpected_errors_not_silenced(isolated_import, monkeypatch):
    def defective(*args):
        raise ValueError('unexpected invalid calculation')
    monkeypatch.setattr(ingest, 'session', defective)
    with pytest.raises(ValueError, match='unexpected invalid calculation'):
        ingest.import_featured()


@pytest.mark.skipif(not Path(DB).exists(),reason='ingest first')
def test_real_sessions():
    with sqlite3.connect(DB) as db:
        for key,raw in db.execute("SELECT id,payload FROM snapshots WHERE id LIKE '%-%'"):
            drivers=json.loads(raw)['drivers']
            times={}
            for d in drivers:
                valid=[l for l in d['laps'] if l['tr']]
                if valid:
                    times[d['code']]=min(l['time'] for l in valid)
                for lap in valid:
                    t=lap['tr']
                    assert not lap['reason']
                    assert all(len(v)==301 for v in t[1:])
                    assert all(np.diff(t[1])>=0)
                    assert t[1][-1]==round(1000*lap['time'])
                    assert set(t[4]+t[7]) <= {0,1}
            if key=='2021-10-Q' and times:
                assert (times['HAM'],times['VER'])==(86.023,86.209)
            if key=='2021-4-R' and times:
                assert times['VER']==78.149


def test_api(monkeypatch,tmp_path):
    from apex import server
    monkeypatch.setattr(server,'DB',str(tmp_path/'test.db'))
    with sqlite3.connect(server.DB) as db:
        db.executescript(Path('apex/001.sql').read_text())
        db.execute("INSERT INTO snapshots(id,payload) VALUES ('history','[]')")
    async def run(path):
        messages=[]
        async def send(m):
            messages.append(m)
        async def receive():
            return {'type':'http.request','body':b''}
        await server.app(dict(type='http',path=path,method='GET',headers=[],query_string=b''),receive,send)
        return messages[0]['status'],json.loads(messages[1]['body'])
    assert asyncio.run(run('/api/snapshots'))[1][0]['id']=='history'
    assert asyncio.run(run('/api/snapshots/history'))==(200,[])
    assert asyncio.run(run('/api/snapshots/missing'))[0]==404
