#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Render builds with Python and Node. Keep the telemetry cache out of the repo.
python3 -m venv .venv
.venv/bin/python -m pip install --disable-pip-version-check -r requirements.txt
npm ci --no-audit --no-fund
.venv/bin/python -m apex.ingest
.venv/bin/python -m apex.models
npm run build
# Publish only the built dashboard (no intermediate archives or caches).
mkdir -p dist/site
cp dist/index.html dist/site/index.html
