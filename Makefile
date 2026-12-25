# Kenshi — make targets. Override GO if your toolchain lives elsewhere:
#   make test GO=$HOME/sdk/go1.27.5/bin/go

GO ?= go
API_PORT ?= 8080
WEB_PORT ?= 3000

.PHONY: help setup seed server web test vet check build clean docker-build docker-up docker-down docker-logs docker-ps

help:
	@echo "Kenshi — available targets"
	@echo "  make setup   install frontend deps + download Go modules"
	@echo "  make seed    load the demo dataset into backend/kenshi.db (only if empty)"
	@echo "  make server  run the Go API on :$(API_PORT) (auto-seeds an empty DB)"
	@echo "  make web     run the Next.js app on :$(WEB_PORT) (proxies /api → :$(API_PORT))"
	@echo "  make test    go test ./... + frontend node tests + eslint"
	@echo "  make check   go vet + go test + node tests + eslint + next build"
	@echo "  make build   compile the API binary to backend/bin/kenshi-server"
	@echo "  make clean   remove the demo database and frontend build output"
	@echo "  make docker-build  build the Go API and Next.js images"
	@echo "  make docker-up     start the stack on :$(WEB_PORT) (API :$(API_PORT))"
	@echo "  make docker-down   stop the stack (volume data persists)"
	@echo "  make docker-logs   follow stack logs"
	@echo "  make docker-ps     show stack status and health"

setup:
	cd backend && $(GO) mod download
	cd frontend && npm install

seed:
	cd backend && $(GO) run ./cmd/seed

server:
	cd backend && PORT=$(API_PORT) $(GO) run ./cmd/server -seed

web:
	cd frontend && npm run dev -- --port $(WEB_PORT)

test:
	cd backend && $(GO) test ./...
	cd frontend && npm test && npm run lint

vet:
	cd backend && $(GO) vet ./...

check:
	cd backend && $(GO) vet ./... && $(GO) test ./...
	cd frontend && npm test && npm run lint && npm run build

build:
	cd backend && $(GO) build -o bin/kenshi-server ./cmd/server

clean:
	rm -f backend/kenshi.db backend/kenshi.db-shm backend/kenshi.db-wal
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
