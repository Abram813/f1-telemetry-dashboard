#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [[ ! -f dist/index.html ]]; then
  .venv/bin/python -m apex.ingest
  .venv/bin/python -m apex.models
  npm run build
fi
exec .venv/bin/python -m uvicorn apex.server:app --host 127.0.0.1 --port 8000
