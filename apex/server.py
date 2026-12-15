"""Read-only API. Serve the same build that can be opened offline."""
import os
import sqlite3
from starlette.applications import Starlette
from starlette.responses import JSONResponse, Response
from starlette.routing import Route, Mount
from starlette.staticfiles import StaticFiles
from apex.ingest import DB


def index(request):
    if os.getenv('APEX_POSTGRES_URL'):
        from apex.postgres import snapshot_index
        return JSONResponse(snapshot_index())
    with sqlite3.connect(DB) as db:
        rows = db.execute("SELECT id,updated_at FROM snapshots ORDER BY id")
        return JSONResponse([dict(id=k,updated=t) for k,t in rows])


def snapshot(request):
    key = request.path_params['key']
    if os.getenv('APEX_POSTGRES_URL'):
        from apex.postgres import read
        payload = read(key)
    else:
        with sqlite3.connect(DB) as db:
            row = db.execute("SELECT payload FROM snapshots WHERE id=?", (key,)).fetchone()
            payload = row[0] if row else None
    if payload is None:
        return JSONResponse({"error":"Session unavailable. Run ingestion first."},404)
    return Response(payload,media_type="application/json",
                    headers={"Cache-Control":"private, max-age=300"})


app = Starlette(routes=[
    Route('/api/snapshots',index),
    Route('/api/snapshots/{key}',snapshot),
    Mount('/',app=StaticFiles(directory='dist',html=True,check_dir=False))
])
