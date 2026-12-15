"""Optional serving mirror. Keep ingestion and model computation local."""
import os
import sqlite3
from functools import lru_cache
from pathlib import Path

from sqlalchemy import create_engine, text
from apex.ingest import DB


@lru_cache(maxsize=1)
def engine():
    return create_engine(os.environ['APEX_POSTGRES_URL'], pool_pre_ping=True)


def snapshot_index():
    with engine().connect() as conn:
        return [dict(id=k,updated=str(t)) for k,t in conn.execute(
            text("SELECT id,updated_at FROM snapshots ORDER BY id"))]


def read(key):
    with engine().connect() as conn:
        return conn.execute(text("SELECT payload FROM snapshots WHERE id=:key"),
                            {"key":key}).scalar_one_or_none()


def sync():
    with sqlite3.connect(DB) as src, engine().begin() as dest:
        dest.execute(text(Path('apex/001.sql').read_text()))
        for k,payload,updated in src.execute('SELECT id,payload,updated_at FROM snapshots'):
            dest.execute(text("""
                INSERT INTO snapshots(id,payload,updated_at) VALUES (:id,:payload,:updated)
                ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload, updated_at=EXCLUDED.updated_at
            """),dict(id=k,payload=payload,updated=updated))


if __name__=='__main__':
    sync()
