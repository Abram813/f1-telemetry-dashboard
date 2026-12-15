import base64
import gzip
import json
import sqlite3
from pathlib import Path
from plotly.offline import get_plotlyjs
from apex.ingest import DB

def pack():
    with sqlite3.connect(DB) as db:
        entries = dict(db.execute('SELECT id,payload FROM snapshots'))
    sessions = [json.loads(v) for k,v in entries.items() if '-' in k]
    payload = dict(sessions=sessions,history=json.loads(entries['history']),
                   models=json.loads(entries.get('models','{}')))
    dest = Path('dist')
    dest.mkdir(exist_ok=True)
    raw = json.dumps(payload,separators=(',',':')).encode()
    (dest/'data.txt').write_bytes(base64.b64encode(gzip.compress(raw,compresslevel=4,mtime=0)))
    (dest/'plot.js').write_text(get_plotlyjs())

if __name__ == '__main__':
    pack()
