FROM node:24-bookworm-slim AS node
FROM python:3.14-slim-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm
WORKDIR /app
COPY requirements.txt package*.json ./
RUN pip install --no-cache-dir -r requirements.txt && npm ci
COPY . .
EXPOSE 8000
CMD ["sh","-ec","if [ ! -f cache/apex.db ]; then python -m apex.ingest; fi; python -m apex.models; npm run build; exec python -m uvicorn apex.server:app --host 0.0.0.0 --port 8000"]
