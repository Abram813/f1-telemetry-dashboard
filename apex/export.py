import base64
import gzip
import json
import sqlite3
import hashlib
from pathlib import Path
from plotly.offline import get_plotlyjs
from apex.ingest import DB

def compress(payload):
    raw = json.dumps(payload, separators=(',', ':')).encode()
    return gzip.compress(raw, compresslevel=4, mtime=0)


def pack():
    with sqlite3.connect(DB) as db:
        entries = dict(db.execute('SELECT id,payload FROM snapshots'))
    sessions = [json.loads(v) for k,v in entries.items() if '-' in k]
    payload = dict(sessions=sessions,history=json.loads(entries['history']),
                   models=json.loads(entries.get('models','{}')))
    dest = Path('dist')
    dest.mkdir(exist_ok=True)
    (dest/'data.txt').write_bytes(base64.b64encode(compress(payload)))
    # Hosted builds load a lightweight catalog first, then just the chosen
    # telemetry session. The offline HTML retains every session inline.
    hosted = dest/'site'
    assets = hosted/'sessions'
    assets.mkdir(parents=True, exist_ok=True)
    catalog, urls = [], {}
    for s in sessions:
        key = f"{s['year']}-{s['rnd']}-{s['kind']}"
        binary = compress(s)
        # Versioned assets avoid cached data matching a different release.
        filename = f"{key}-{hashlib.sha256(binary).hexdigest()[:12]}.bin"
        (assets/filename).write_bytes(binary)
        urls[key] = 'sessions/' + filename
        catalog.append({**s, 'drivers': [], 'hasTelemetry': any(l.get('tr') for d in s['drivers'] for l in d['laps'])})
    manifest = {**payload, 'sessions': catalog, 'sessionAssets': urls}
    (dest/'manifest.txt').write_bytes(base64.b64encode(compress(manifest)))
    for asset in assets.glob('*.bin'):
        if 'sessions/' + asset.name not in urls.values():
            asset.unlink()
    (dest/'plot.js').write_text(get_plotlyjs())

if __name__ == '__main__':
    pack()
