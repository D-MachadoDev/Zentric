# Zentric Isolated Load & Saturation Suite (k6 + Docker)

Isolated load testing environment that runs `zentric:latest` against an ephemeral `tmpfs` PostgreSQL 16.15 instance with configurable CPU and RAM limits (`API_MEM_LIMIT`, `API_CPUS`), leaving dev and production databases untouched.

## Modes

- `smoke`: ~15s sanity check (low VUs + concurrency idempotency race check).
- `stress`: ramps up to 200 browse VUs + 40 auth VUs + 40 checkout VUs.
- `extreme`: ramps up to 450 browse VUs + 80 auth VUs + 80 checkout VUs + 20-way idempotency race.

## Quick Start

From `tests/load`:

```powershell
# 1. Start isolated Postgres + resource-capped API (default: 1 GB RAM, 0.5 vCPU)
docker compose -f docker-compose.loadtest.yml up -d db-loadtest api-loadtest

# 2. Run smoke verification
$env:LOAD_MODE="smoke"
docker compose -f docker-compose.loadtest.yml run --rm k6 run /scripts/k6-saturation.js

# 3. Run extreme saturation test simulating Render Free (512 MB RAM / 0.25 vCPU)
$env:API_MEM_LIMIT="512m"; $env:API_CPUS="0.25"; $env:LOAD_MODE="extreme"
docker compose -f docker-compose.loadtest.yml up -d --force-recreate api-loadtest
docker compose -f docker-compose.loadtest.yml run --rm k6 run /scripts/k6-saturation.js

# 4. Tear down everything cleanly
docker compose -f docker-compose.loadtest.yml down -v --remove-orphans
```

Summary metrics are written to `tests/load/results/summary.json`.
