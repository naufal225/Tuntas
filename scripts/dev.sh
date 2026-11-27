#!/usr/bin/env bash
# Runs the whole stack for local development: Postgres (Docker), API, queue,
# scheduler and the Vite frontend. Ctrl+C stops everything.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
API_PORT="${API_PORT:-8000}"

cd "$ROOT"
if command -v docker >/dev/null 2>&1; then
  docker compose up -d postgres >/dev/null
  echo "Postgres: localhost:5433 (docker)"
fi

cd "$ROOT/backend"
[ -f .env ] || { cp .env.example .env; php artisan key:generate --force; }
[ -d vendor ] || composer install --no-interaction
[ -L public/storage ] || php artisan storage:link >/dev/null 2>&1 || true

cd "$ROOT/frontend"
[ -f .env ] || cp .env.example .env
[ -d node_modules ] || npm install

pids=()
cleanup() { echo; echo "Stopping..."; kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

cd "$ROOT/backend"
php artisan serve --port="$API_PORT" & pids+=($!)
php artisan queue:work --tries=1 --quiet & pids+=($!)
php artisan schedule:work & pids+=($!)
cd "$ROOT/frontend"
npx vite --port "$FRONTEND_PORT" & pids+=($!)

echo "API      http://localhost:$API_PORT/api"
echo "Frontend http://localhost:$FRONTEND_PORT"
echo "First run? cd backend && php artisan migrate:fresh --seed"
wait
