# Kenshi

**Live demo:** [https://kenshi-ai.web.app](https://kenshi-ai.web.app) · **Stack:** Next.js 16 (Cloud Run) -> Go 1.27 API (Cloud Run) -> Neon PostgreSQL 18

AI-native accounting back-office for Indonesian SMBs in Bahasa Indonesia. Documents enter the AI Box; a deterministic engine parses, classifies, reconciles, and drafts balanced double-entry journals with sources and confidence scores; humans approve what matters; an append-only ledger stores the rest.

Built as proof-of-work for the **Software Engineer** role at **PT Bayang Teknologi Indonesia** ([Keibi](https://www.keibi.id/)). Independent demo using fictional data (*CV Kopi Lereng Merbabu*).

> Public single-tenant demo (no auth). Changes persist for other visitors; browser mock mode supports reset via **Pengaturan -> Reset data demo**.

---

## Screenshots

| Ringkasan | AI Box |
|---|---|
| ![Ringkasan](docs/screenshots/ringkasan.png) | ![AI Box](docs/screenshots/ai-box.png) |

| Persetujuan | Buku besar |
|---|---|
| ![Persetujuan](docs/screenshots/persetujuan.png) | ![Buku besar](docs/screenshots/buku-besar.png) |

---

## Engineering Highlights

- **Deterministic core, AI at the edge:** Double-entry (`debit == credit`), idempotency, 24h reversals, PPN splitting (`1-1400` / `2-2000`), and audit trails are enforced strictly in Go + PostgreSQL. Optional `/llm/chat` and `/llm/ocr` run server-side only (never `NEXT_PUBLIC_*`) with per-IP rate limits.
- **Closed-loop vendor memory:** Approving a draft in `/review` teaches `counterparties` the default account; future uploads from the same vendor/alias auto-match before keyword heuristics or LLM fallback.
- **Full-stack parity (61 Go endpoints + 2 Next LLM routes):** Every screen runs against either the real Go API + Neon PostgreSQL (`NEXT_PUBLIC_USE_API=1`) or zero-setup browser mock mode (`localStorage` + `IndexedDB`).
- **Verification & quality gates:** `cmd/eval` (`25/25` classification, `25/25` balanced, `2/2` PPN split, `7/7` required-doc rules), `66/66` frontend node tests (including `code-map.test.mts` drift checks), `.golangci.yml`, and ESLint `max-lines` guardrails.

---

## Quick Start

Prerequisites: **Node.js 22.18+**, **Go 1.27+**, and **Docker Desktop** (for local Postgres).

```bash
git clone https://github.com/okihita/kenshi.git && cd kenshi
make setup
make dev-blank
```

<details>
<summary><strong>More run modes, commands & optional LLM config</strong></summary>

| Mode | Command | Database | Raw Artifacts |
|---|---|---|---|
| **Blank state** | `make dev-blank` | Local Postgres 18 (`:5433`, empty) | `/tmp/kenshi-blank-artifacts` |
| **Demo / Neon branch** | `make dev-demo` | `KENSHI_DATABASE_URL` in `backend/.env.local` | `/tmp/kenshi-demo-artifacts` or `KENSHI_GCS_BUCKET` |
| **Docker Compose** | `make docker-up` | Postgres 18 container (`kenshi-pg`) | `kenshi-artifacts` volume |
| **Browser mock** | `cd frontend && npm run dev` | `localStorage` | `IndexedDB` |

| Command | Purpose |
|---|---|
| `make eval` | Run the 25-case golden classification, PPN split, and double-entry eval |
| `make test` | Run Go tests (disposable Postgres `:55432`), frontend node tests, and ESLint |
| `make check` | Full gate: `go vet`, `go test`, `make eval`, node tests, ESLint, `next build` |
| `make free-ports` | Stop orphaned processes on `:3100` and `:8081` |
| `make reset-blank` | Reset local blank Postgres and `/tmp/kenshi-blank-artifacts` |

Optional server-only env vars in `frontend/.env.local` (never prefix with `NEXT_PUBLIC_`):

```bash
KENSHI_LLM_BASE_URL=https://api.commandcode.ai/provider/v1
KENSHI_LLM_API_KEY=...
KENSHI_LLM_MODEL=deepseek/deepseek-v4.1-flash
```

</details>

---

## Architecture

Start with [ARCHITECTURE.md](ARCHITECTURE.md) for the 1-page mental model and `"Where do I change X?"` lookup table.

```mermaid
flowchart LR
  subgraph FE["frontend/src"]
    PAGES["app/ (routes & /llm/*)"]
    COMP["components/ (ui, box, ledger, review, settings, compliance, system)"]
    LIB["lib/ (api/{types,client}.ts, hooks, mock/)"]
  end

  subgraph BE["backend/internal"]
    HTTP["httpapi/ (api, middleware, respond, handlers_*)"]
    APP["app/ (journals, ingest, artifact_store, counterparties, compliance_*)"]
    AGENT["agent/ (pure pipeline)"]
    LEDGER["ledger/ (pure invariants)"]
    STR["store/ (PostgreSQL + migrations)"]
  end

  PAGES --> COMP --> LIB
  PAGES --> LIB
  LIB -->|"/api/*"| HTTP --> APP
  APP --> AGENT
  APP --> LEDGER
  APP --> STR
```

<details>
<summary><strong>All screens & reference docs</strong></summary>

| Screen | Route | Purpose |
|---|---|---|
| **Ringkasan** | `/` | Cash hero, runway metric, SAK EP status strip, KPIs, P&L comparison |
| **AI Box** | `/box` | Multi-format intake (PDF, image OCR, Word, Excel), 2-column raw vs structured draft |
| **Persetujuan** | `/review` | Draft approval queue, quick-triage filters, inline debit/credit editor, 24h reversal |
| **Buku besar** | `/ledger` | Laba rugi, Neraca saldo, Buku besar, Piutang/Utang aging, PPN, Rekonsiliasi |
| **Tanya** | `/ask` | Grounded read-only Q&A with `JR-...` citations (also docked via `Cmd+J`) |
| **Jejak audit** | `/audit` | Paginated immutable audit trail with actor avatars and CSV export |
| **Laporan keuangan** | `/laporan` | SAK EP statements, Typst PDF / `.typ` / CSV export |
| **Kepatuhan** | `/kepatuhan` | Compliance scorecard, disclosures, policies, COA mapping |
| **Tutup periode** | `/kepatuhan/tutup` | Period-close blocker checks and period lock |
| **Transisi SAK EP** | `/transisi` | First-time adoption / SAK EMKM upgrade checklist |
| **Pengaturan** | `/settings` | Company profile, approval rules, **Kebijakan akuntansi**, **Pemasok & pelanggan** |
| **Bantuan** | `/bantuan` | User-oriented guide and FAQ |
| **System Design** | `/system-design` | Architecture & folder dependency Mermaid diagrams, filterable code map |
| **Peta jalan** | `/roadmap` | Accounting live; Penggajian & Persediaan previews |

Docs: [ARCHITECTURE.md](ARCHITECTURE.md) · [docs/DESIGN.md](docs/DESIGN.md) · [docs/FULLSTACK.md](docs/FULLSTACK.md) · [docs/SAKEP.md](docs/SAKEP.md) · [docs/ASK_PANEL.md](docs/ASK_PANEL.md) · [docs/VERIFICATION.md](docs/VERIFICATION.md)

</details>

---

## Deliberately Not Built

- **Authentication & multi-tenancy:** Single-company public demo without RBAC or tenant isolation.
- **Automated tax filing / e-Faktur:** Tax reconciliation is illustrative; PPN is split only when printed on source documents.
- **Vector RAG / write actions from chat:** Tanya uses deterministic intent routing with citations; write requests are refused.
- **Payroll & inventory:** Roadmap previews only (`/roadmap`).

---

Built by Okihita H. Sihaloho · [okihita.com](https://okihita.com) · [github.com/okihita](https://github.com/okihita)
