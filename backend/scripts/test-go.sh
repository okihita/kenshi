#!/usr/bin/env bash
# Run the Go test suite against a disposable PostgreSQL on 127.0.0.1:55432.
# Each test gets its own schema via internal/testdb and drops it afterwards.
# Override the server with KENSHI_TEST_DATABASE_URL (e.g. a Neon branch) to skip Docker.
set -euo pipefail

cd "$(dirname "$0")/.."
GO="${GO:-go}"

if [[ -z "${KENSHI_TEST_DATABASE_URL:-}" ]]; then
  if ! docker start kenshi-test-pg >/dev/null 2>&1; then
    docker run -d --name kenshi-test-pg \
      -e POSTGRES_USER=kenshi -e POSTGRES_PASSWORD=kenshi -e POSTGRES_DB=kenshi_test \
      -p 127.0.0.1:55432:5432 postgres:18-alpine >/dev/null
  fi
  until docker exec kenshi-test-pg pg_isready -U kenshi -d kenshi_test >/dev/null 2>&1; do
    sleep 1
  done
fi

exec "$GO" test "$@" ./...
