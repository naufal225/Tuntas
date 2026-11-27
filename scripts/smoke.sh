#!/usr/bin/env bash
# Smoke test of the core API after a deploy. Usage: scripts/smoke.sh https://api.example.ac.id/api
set -uo pipefail
API="${1:-http://localhost:8000/api}"
fail=0
check() { # name, expected status, curl args...
  local name="$1" expected="$2"; shift 2
  local code; code=$(curl -s -o /tmp/tuntas-smoke.json -w '%{http_code}' -H 'Accept: application/json' "$@")
  if [ "$code" = "$expected" ]; then echo "ok   $name ($code)"; else echo "FAIL $name (got $code, want $expected)"; fail=1; fi
}
check "meta"                 200 "$API/meta"
check "public accountability" 200 "$API/public/accountability"
check "public reports"       200 "$API/public/reports"
check "resolve QR"           200 "$API/resolve/AC-PUT204-01"
check "triage (rules or AI)" 200 -X POST -H 'Content-Type: application/json' -d '{"description":"Lampu kelas mati semua"}' "$API/reports/triage"
check "duplicates"           200 -X POST -H 'Content-Type: application/json' -d '{"description":"AC bocor"}' "$API/reports/check-duplicates"
check "report needs consent" 422 -X POST -H 'Content-Type: application/json' -d '{"type":"facility"}' "$API/reports"
check "unknown tracking"     404 "$API/track/XXXX-XXXX"
check "admin requires login" 401 "$API/admin/reports"
check "bad task token"       404 "$API/task/not-a-token"
exit $fail
