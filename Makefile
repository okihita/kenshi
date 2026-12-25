# Kenshi — make targets. Override GO if your toolchain lives elsewhere:
#   make test GO=$HOME/sdk/go1.27.5/bin/go

GO ?= go
API_PORT ?= 8080
WEB_PORT ?= 3000
TEST_DB_PORT ?= 55432
POSTGRES_IMAGE ?= postgres:18-alpine

.PHONY: help setup seed server web test test-db-up test-db-down vet eval check build clean docker-build docker-up docker-down docker-logs docker-ps

# Load backend/.env.local (KENSHI_DATABASE_URL) when present — used by seed/server.
with-env = set -a && if [ -f .env.local ]; then . ./.env.local; fi && set +a &&
help:
	@echo "Kenshi — available targets"
	@echo "  make setup   install frontend deps + download Go modules"
	@echo "  make seed    load the demo dataset into PostgreSQL (only if empty)"
	@echo "  make server  run the Go API on :$(API_PORT) (auto-seeds an empty DB)"
	@echo "  make web     run the Next.js app on :$(WEB_PORT) (proxies /api → :$(API_PORT))"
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
