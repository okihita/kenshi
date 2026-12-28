# Kenshi

**Live demo:** [https://kenshi-ai.web.app](https://kenshi-ai.web.app) · **Architecture:** Next.js 16 (Cloud Run) → Go 1.27 API (Cloud Run) → Neon PostgreSQL 18

**Buku besar AI untuk bisnis kecil** — an AI-native back-office prototype for Indonesian SMBs in Bahasa Indonesia. Documents enter the AI Box; the engine classifies, reconciles, and drafts balanced double-entry journals with sources and confidence scores; humans approve what matters; an append-only ledger stores the rest.

Built as proof-of-work for the **Software Engineer (6-month contract)** role at **PT Bayang Teknologi Indonesia** (the team behind [Keibi](https://www.keibi.id/)). Independent demo — not affiliated with Keibi; all dataset figures are fictional (*CV Kopi Lereng Merbabu*).

> **Shared public demo notice:** The live site runs against a single-tenant Neon PostgreSQL database without authentication. Changes made during review (approvals, reversals, uploads) persist for other visitors; reset back to baseline anytime via **Pengaturan → Reset data demo**.

---

## Screenshots

| Ringkasan | AI Box |
|---|---|
| ![Ringkasan](docs/screenshots/ringkasan.png) | ![AI Box](docs/screenshots/ai-box.png) |

| Persetujuan | Buku besar |
|---|---|
| ![Persetujuan](docs/screenshots/persetujuan.png) | ![Buku besar](docs/screenshots/buku-besar.png) |

---

## Architecture & Highlights

- **Deterministic core, AI at the edge:** Ledger balance invariants (`debits == credits`), idempotency, 24-hour journal reversals, PPN splitting (`1-1400` / `2-2000`), and audit trails are enforced strictly in Go + PostgreSQL. Real binary artifacts (PDF/JPG/DOCX/XLSX) are stored in **Google Cloud Storage** (`KENSHI_GCS_BUCKET`) on Cloud Run or **IndexedDB** in mock mode, validated with **magic-byte sniffing** + SHA-256 checksums + per-IP upload rate limits (`10/min`), and compared side-by-side against AI extraction on `/review` and `/box` (`ArtifactViewerModal`, with `DOMPurify`-sanitized `mammoth` DOCX previews). Optional LLM phrasing (`/llm/chat`) and vision OCR (`/llm/ocr`) run server-side only (never `NEXT_PUBLIC_*`) and are protected by per-IP sliding-window rate limits (`15/min` chat, `6/min` OCR).
- **Full-stack parity (61 Go endpoints + 2 Next LLM routes):** Every screen works both in **API mode** (`NEXT_PUBLIC_USE_API=1`, live on `kenshi-ai.web.app` with Neon PostgreSQL + GCS artifacts) and zero-setup **browser mock mode** (`localStorage` + `IndexedDB`).
- **Verification & Evals:**
  - **71 Go test functions** across 5 packages (`go vet` + PostgreSQL 18 integration tests).
  - **Reconciliation eval harness** (`make eval`, 25 golden Indonesian SMB cases): `25/25 (100.0%)` classification accuracy, `25/25 (100.0%)` direction-valid accounts, `25/25 (100.0%)` balanced drafts, `2/2 (100.0%)` PPN split accuracy, `2/2 (100.0%)` low-confidence fallback calibration.
  - Detailed browser, responsive, and API smoke logs live in [docs/VERIFICATION.md](docs/VERIFICATION.md).

---

## Routes

| Screen | Route | Purpose |
|---|---|---|
| **Ringkasan** | `/` | Cash hero, SAK EP compliance strip, Nov KPIs, pending approvals, 2-month P&L comparison, Panduan onboarding |
| **AI Box** | `/box` | Multi-format intake (PDF, JPG/PNG/WebP OCR, DOC/DOCX, XLS/XLSX), sample files, preview rows, agent run |
| **Persetujuan** | `/review` | Draft approval queue (`A` approve / `R` reject), rule checks, 24-hour reversal via journal reversal |
| **Buku besar** | `/ledger` | Laba rugi, Neraca saldo, searchable/sortable postings + CSV export, PPN summary |
| **Tanya** | `/ask` | Grounded read-only Q&A with `JR-…` citations and strict write-action refusals (also docked via `⌘J`) |
| **Jejak audit** | `/audit` | Day-grouped immutable audit log with actor/search filters and raw JSON inspection |
| **Laporan keuangan** | `/laporan` | SAK EP statements (Laba rugi, Posisi keuangan, Perubahan ekuitas, Arus kas, Rekonsiliasi fiskal) |
| **Kepatuhan** | `/kepatuhan` | Compliance scorecard, disclosure drafting with human confirmation, policies, COA mapping |
| **Tutup periode** | `/kepatuhan/tutup` | Period-close blocker checks and press-and-hold period lock |
| **Transisi SAK EP** | `/transisi` | First-time adoption / SAK EMKM upgrade checklist with balanced opening equity check |
| **Bantuan** | `/bantuan` | User-oriented guide, FAQ, and quick workflows |
| **System Design** | `/system-design` | Architecture & folder dependency Mermaid diagrams, filterable Go-to-UI code map, deployment topology |
| **Pengaturan** | `/settings` | Reporting framework, business profile, approval rules, chart of accounts, demo reset |
| **Peta jalan** | `/roadmap` | Accounting live; Penggajian & Persediaan previews |

---

## Quick Start

Prerequisites: **Node.js 20+** (`npm test` requires Node ≥22.18), **Go 1.27+**, and **Docker Desktop** (for local PostgreSQL).

```bash
git clone https://github.com/okihita/kenshi.git && cd kenshi
make setup
```

### Choose a Local Mode

| Mode | Command | Database | Raw Uploaded Files | Use Case |
|---|---|---|---|---|
| **Blank state (recommended for testing)** | `make dev-blank` | Disposable local Postgres 18 (`:5433`, empty ledger, no `-seed`) | `/tmp/kenshi-blank-artifacts` | Test first-run onboarding, uploads, OCR, and empty states safely |
| **Demo / Prod DB** | `make dev-demo` | `KENSHI_DATABASE_URL` in `backend/.env.local` (no `-seed`) | `/tmp/kenshi-demo-artifacts` (or `KENSHI_GCS_BUCKET`) | Inspect or test against a Neon branch (or live demo DB — use care) |
| **Full Docker Compose** | `make docker-up` | Local Postgres 18 container (`kenshi-pg` volume, auto-seeded) | `kenshi-artifacts` Docker volume | Self-contained full-stack containers on `:3000` |
| **Browser mock (no Go/DB)** | `cd frontend && npm run dev` | Browser `localStorage` | Browser `IndexedDB` | Offline UI preview only |

On startup, the Go API logs a credential-free target banner so you always know which database and artifact store are active:

```text
=== KENSHI API TARGET: LOCAL POSTGRES (127.0.0.1:5433/kenshi_blank) | seed=false | artifacts=local:/tmp/kenshi-blank-artifacts ===
```

| Command | Purpose |
|---|---|
| `make dev-blank` | Start blank Postgres (`:5433`) + Go API (`:8081`, no `-seed`) + Next.js (API mode) on `:3100` |
| `make free-ports` | Stop orphaned processes listening on `:3100` and `:8081` |
| `make reset-blank` | Delete `kenshi-blank-pg` and `/tmp/kenshi-blank-artifacts` so the next `make dev-blank` starts fresh |
| `make dev-demo` | Start Go API against `backend/.env.local` (`:8081`, no `-seed`) + Next.js (API mode) on `:3100` |
| `make eval` | Run the 25-case golden classification, PPN split, and double-entry eval harness |
| `make test` | Start disposable PostgreSQL (`:55432`), run `go test ./...`, frontend node tests, and ESLint |
| `make check` | Full gate: `go vet`, `go test ./...`, `make eval`, node tests, ESLint, and `next build` |
| `make docker-up` / `make docker-down` | Start / stop `web` → `api` → `postgres` Compose stack |

> **Safety tip for `make dev-demo`:** Point `backend/.env.local` at a **Neon dev branch** forked from `main` rather than the live database serving `https://kenshi-ai.web.app`. If `KENSHI_GCS_BUCKET` is unset locally, uploaded binary files stay in `/tmp/kenshi-demo-artifacts` on your machine while DB rows go to `KENSHI_DATABASE_URL`.

### Optional Server-Side LLM & OCR

Without keys, the app runs deterministically with zero external calls. To enable optional phrasing (`/llm/chat`) and vision OCR (`/llm/ocr`), set server-only variables in `frontend/.env.local` (never prefix with `NEXT_PUBLIC_`):

```bash
KENSHI_LLM_BASE_URL=https://api.commandcode.ai/provider/v1
KENSHI_LLM_API_KEY=...
KENSHI_LLM_MODEL=deepseek/deepseek-v4.1-flash
```

Both routes enforce payload caps, request timeouts, and per-IP sliding-window rate limits (`15/min` chat, `6/min` OCR). Pair with a hard spend cap on your upstream API provider dashboard.

---

## Deployment

Hosted on Google Cloud + Neon + Firebase Hosting (`asia-southeast1` / `aws-ap-southeast-1`):
- **Frontend:** `kenshi-web` on Cloud Run (Next.js standalone, `NEXT_PUBLIC_USE_API=1`, `/api/*` rewrite to `kenshi-api`).
- **Backend:** `kenshi-api` on Cloud Run (Go 1.27, auto-migrate + seed when empty).
- **Database:** Neon PostgreSQL 18 (`KENSHI_DATABASE_URL`).
- **Edge domain:** Firebase Hosting (`firebase.json`) rewriting `https://kenshi-ai.web.app` to `kenshi-web`.

---

## Repository Layout & Module Relations

Start with [ARCHITECTURE.md](ARCHITECTURE.md) for the 1-page mental model and "Where do I change X?" lookup table.

```mermaid
flowchart LR
  subgraph FE["frontend/src"]
    APP_FE["app/ (pages & /llm/*)"]
    CMP["components/ (ui, box, ledger, review, compliance, system)"]
    LIB["lib/ (api.ts, hooks, format, system-diagram)"]
    MOCK["lib/mock/ (engine, compliance, pipeline, seed)"]
  end

  subgraph BE["backend/internal"]
    HTTP["httpapi/ (api, middleware, respond, handlers_*)"]
    SVC["app/ (journals, ingest, analytics, compliance_*)"]
    AG["agent/ (parse, classify, match, draft)"]
    LDG["ledger/ (accounts, balance invariants)"]
    PDF["reportpdf/ (Typst PDF export)"]
    STR["store/ (PostgreSQL, additive migrations)"]
  end

  APP_FE --> CMP --> LIB
  APP_FE --> LIB
  LIB -->|mock| MOCK
  LIB -->|"/api/*"| HTTP --> SVC
  SVC --> AG
  SVC --> LDG
  SVC --> PDF
  SVC --> STR
```

```text
frontend/src/
  app/                     App Router screens + rate-limited /llm/{chat,ocr} server routes
  components/
    box/                   AI Box workbench & manual entry panel
    ledger/                6 focused accounting tabs (P&L, Trial Balance, Ledger, Aging, Tax, Recon)
    review/                DraftCard & HistoryRow extracted from /review
    settings/              AccountingPoliciesCard & CounterpartiesCard
    compliance/            Disclosure register & SAK EP UI
    system/                MermaidDiagram & filterable CodeMap
  lib/
    api.ts, hooks.ts       Typed HTTP adapter, SWR-style invalidation, client hooks
    mock/                  Browser-only localStorage + IndexedDB parity engine
backend/
  cmd/                     server, seed, eval (25 golden cases)
  internal/
    httpapi/               api.go (route table), middleware.go, respond.go,
                           handlers_{company,documents,journals,counterparties,reports}.go,
                           compliance.go, analytics.go, power_features.go
    app/                   app.go, journals.go, ingest.go, artifact_store.go, artifacts.go,
                           counterparties.go, analytics.go,
                           compliance_{core,statements,tax_mapping,queries,disclosures,mutate,overview,store,seed,types}.go
    agent/                 Pure deterministic pipeline (parse, classify, match, draft, required_docs)
    ledger/                Chart of accounts & debit == credit double-entry invariants
    reportpdf/             Typst financial statement PDF generator
    store/                 PostgreSQL connection & idempotent additive migrations
compose.yaml               Full-stack Docker Compose (web -> api -> postgres:18-alpine)
firebase.json              Firebase Hosting rewrite config for kenshi-ai.web.app
docs/DESIGN.md             Design system, tokens, layout, and interaction notes
docs/FULLSTACK.md          Go API contract, compliance parity, Docker, and API reference
docs/SAKEP.md              SAK EP architecture, screen spec, and flows
docs/ASK_PANEL.md          Grounded Q&A panel PRD, guards, and citation spec
docs/VERIFICATION.md       Archived browser, responsive, and API smoke-test transcripts
docs/screenshots/          Live production screenshots captured from kenshi-ai.web.app
```

---

## Deliberately Not Built

- **Authentication & multi-tenancy:** Single-company public demo without RBAC or tenant isolation.
- **Automated tax filing / e-Faktur:** Tax reconciliation is an illustrative memo (PP 23 vs Pasal 31E); PPN is split only when explicitly printed on the source document.
- **Vector RAG / write actions from chat:** Tanya buku uses deterministic intent routing over posted journals with citations; write requests are refused deterministically.
- **Payroll & inventory:** Roadmap previews only (`/roadmap`).
- **Signed audit assurance:** Statements are marked *"belum diaudit"* with fictional data.

---

Built by Okihita H. Sihaloho · [okihita.com](https://okihita.com) · [github.com/okihita](https://github.com/okihita)
