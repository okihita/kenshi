# Kenshi — make targets. Override GO if your toolchain lives elsewhere:
#   make test GO=$HOME/sdk/go1.27.5/bin/go

GO := $(shell command -v go 2>/dev/null || ls -d $$HOME/sdk/go*/bin/go 2>/dev/null | sort -V | tail -n1 || echo go)
API_PORT ?= 8081
WEB_PORT ?= 3100
TEST_DB_PORT ?= 55432
BLANK_DB_PORT ?= 5433
BLANK_DB_DSN ?= postgres://kenshi:kenshi@127.0.0.1:$(BLANK_DB_PORT)/kenshi_blank?sslmode=disable
BLANK_ARTIFACT_DIR ?= /tmp/kenshi-blank-artifacts
DEMO_ARTIFACT_DIR ?= /tmp/kenshi-demo-artifacts
POSTGRES_IMAGE ?= postgres:18-alpine

.PHONY: help setup seed server web dev-demo dev-blank free-ports blank-db-up blank-db-down reset-blank test test-db-up test-db-down vet eval check build clean docker-build docker-up docker-down docker-logs docker-ps

# Load backend/.env.local (KENSHI_DATABASE_URL) when present — used by seed/server.
with-env = set -a && if [ -f .env.local ]; then . ./.env.local; fi && set +a &&
help:
	@echo "Kenshi — available targets"
	@echo "  make setup   install frontend deps + download Go modules"
	@echo "  make seed    load the demo dataset into PostgreSQL (only if empty)"
	@echo "  make server  run the Go API on :$(API_PORT) (auto-seeds an empty DB)"
	@echo "  make web     run the Next.js app on :$(WEB_PORT) (proxies /api → :$(API_PORT))"
	@echo "  make dev-demo   run Go API (backend/.env.local, NO -seed) on :$(API_PORT) + Next.js on :$(WEB_PORT)"
	@echo "  make dev-blank  run blank Postgres (:$(BLANK_DB_PORT)) + Go API on :$(API_PORT) + Next.js on :$(WEB_PORT)"
	@echo "  make free-ports stop processes listening on :$(WEB_PORT) and :$(API_PORT)"
	@echo "  make reset-blank wipe the blank Postgres container and $(BLANK_ARTIFACT_DIR)"
	@echo "  make blank-db-up / blank-db-down  manage the blank local Postgres container"
	@echo "  make test-db-up / test-db-down  disposable PostgreSQL on :$(TEST_DB_PORT) for Go tests"
	@echo "  make test    go test ./... + frontend node tests + eslint"
	@echo "  make eval    run the golden-dataset classification & ledger eval harness"
	@echo "  make check   go vet + go test + eval + node tests + eslint + next build"
	@echo "  make build   compile the API binary to backend/bin/kenshi-server"
	@echo "  make clean   remove frontend build output and Go binaries"
	@echo "  make docker-build  build the Go API and Next.js images"
	@echo "  make docker-up     start the stack on :$(WEB_PORT) (API :$(API_PORT))"
	@echo "  make docker-down   stop the stack (volume data persists)"
	@echo "  make docker-logs   follow stack logs"
	@echo "  make docker-ps     show stack status and health"

setup:
	cd backend && $(GO) mod download
	cd frontend && npm install

seed:
	cd backend && $(with-env) $(GO) run ./cmd/seed

server:
	cd backend && $(with-env) PORT=$(API_PORT) $(GO) run ./cmd/server -seed

web:
	cd frontend && npm run dev -- --port $(WEB_PORT)

free-ports:
	@pids=$$(lsof -ti :$(WEB_PORT),:$(API_PORT) 2>/dev/null || true); \
	if [ -n "$$pids" ]; then \
		echo "Stopping PIDs on ports $(WEB_PORT)/$(API_PORT): $$pids"; \
		kill $$pids 2>/dev/null || true; \
	else \
		echo "Ports $(WEB_PORT) and $(API_PORT) are already free."; \
	fi

blank-db-up:
	@docker start kenshi-blank-pg >/dev/null 2>&1 || docker run -d --name kenshi-blank-pg \
		-e POSTGRES_USER=kenshi -e POSTGRES_PASSWORD=kenshi -e POSTGRES_DB=kenshi_blank \
		-p 127.0.0.1:$(BLANK_DB_PORT):5432 $(POSTGRES_IMAGE) >/dev/null
	@until docker exec kenshi-blank-pg pg_isready -U kenshi -d kenshi_blank >/dev/null 2>&1; do sleep 1; done
	@echo "Blank PostgreSQL ready on 127.0.0.1:$(BLANK_DB_PORT) (database: kenshi_blank)"

blank-db-down:
	-docker rm -f kenshi-blank-pg

reset-blank: blank-db-down
	rm -rf $(BLANK_ARTIFACT_DIR)
	@echo "Blank state wiped (kenshi-blank-pg + $(BLANK_ARTIFACT_DIR)). Next 'make dev-blank' starts empty."

# Run both Go API (connected to backend/.env.local, NO -seed) and Next.js in API mode.
dev-demo:
	@test -f backend/.env.local || { echo "Missing backend/.env.local (set KENSHI_DATABASE_URL)."; exit 1; }
	@mkdir -p $(DEMO_ARTIFACT_DIR)
	@bash -c 'set -euo pipefail; \
		set -a; source backend/.env.local; set +a; \
		if [ -f frontend/.env.local ]; then while IFS="=" read -r k v; do case "$$k" in KENSHI_LLM_BASE_URL|KENSHI_LLM_MODEL|KENSHI_LLM_API_KEY) export "$$k=$${v}";; esac; done < frontend/.env.local; fi; \
		export PORT=$(API_PORT); \
		export KENSHI_ARTIFACT_DIR="$${KENSHI_ARTIFACT_DIR:-$(DEMO_ARTIFACT_DIR)}"; \
		(cd backend && $(GO) run ./cmd/server) & API_PID=$$!; \
		(cd frontend && NEXT_PUBLIC_USE_API=1 KENSHI_API_URL=http://127.0.0.1:$(API_PORT) npm run dev -- --port $(WEB_PORT)) & WEB_PID=$$!; \
		trap "kill $$API_PID $$WEB_PID 2>/dev/null || true; wait $$API_PID $$WEB_PID 2>/dev/null || true" EXIT INT TERM; \
		wait'

# Run both Go API (blank local Postgres, NO -seed) and Next.js in API mode.
dev-blank: blank-db-up
	@mkdir -p $(BLANK_ARTIFACT_DIR)
	@bash -c 'set -euo pipefail; \
		if [ -f frontend/.env.local ]; then while IFS="=" read -r k v; do case "$$k" in KENSHI_LLM_BASE_URL|KENSHI_LLM_MODEL|KENSHI_LLM_API_KEY) export "$$k=$${v}";; esac; done < frontend/.env.local; fi; \
		export PORT=$(API_PORT); \
		export KENSHI_DATABASE_URL="$(BLANK_DB_DSN)"; \
		export KENSHI_GCS_BUCKET=""; \
		export KENSHI_ARTIFACT_DIR="$(BLANK_ARTIFACT_DIR)"; \
		(cd backend && $(GO) run ./cmd/server) & API_PID=$$!; \
		(cd frontend && NEXT_PUBLIC_USE_API=1 KENSHI_API_URL=http://127.0.0.1:$(API_PORT) npm run dev -- --port $(WEB_PORT)) & WEB_PID=$$!; \
		trap "kill $$API_PID $$WEB_PID 2>/dev/null || true; wait $$API_PID $$WEB_PID 2>/dev/null || true" EXIT INT TERM; \
		wait'

test-db-up:
	@docker start kenshi-test-pg >/dev/null 2>&1 || docker run -d --name kenshi-test-pg \
		-e POSTGRES_USER=kenshi -e POSTGRES_PASSWORD=kenshi -e POSTGRES_DB=kenshi_test \
		-p 127.0.0.1:$(TEST_DB_PORT):5432 $(POSTGRES_IMAGE) >/dev/null
	@until docker exec kenshi-test-pg pg_isready -U kenshi -d kenshi_test >/dev/null 2>&1; do sleep 1; done
	@echo "PostgreSQL test database ready on 127.0.0.1:$(TEST_DB_PORT)"

test-db-down:
	-docker rm -f kenshi-test-pg

test: test-db-up
	cd backend && $(GO) test ./...
	cd frontend && npm test && npm run lint

vet:
	cd backend && $(GO) vet ./...

eval:
	cd backend && $(GO) run ./cmd/eval

eval-e2e:
	node eval/run_eval.mjs

check: test-db-up
	cd backend && $(GO) vet ./... && $(GO) test ./... && $(GO) run ./cmd/eval
	cd frontend && npm test && npm run lint && npm run build

build:
	cd backend && $(GO) build -o bin/kenshi-server ./cmd/server

clean:
	rm -rf frontend/.next backend/bin

docker-build:
	docker compose build

docker-up:
	docker compose up -d --build

docker-down:
	docker compose down

docker-logs:
	docker compose logs -f

docker-ps:
	docker compose ps
