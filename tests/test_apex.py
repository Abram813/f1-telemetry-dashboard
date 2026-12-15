"""Fast offline unit checks plus real-data checks after ingestion."""
import asyncio
import json
import sqlite3
from pathlib import Path
import numpy as np
import pytest
from apex.ingest import DB, trace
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
            if key=='2021-10-Q':
                assert (times['HAM'],times['VER'])==(86.023,86.209)
            if key=='2021-4-R':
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
