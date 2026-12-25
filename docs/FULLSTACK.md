# Kenshi — full-stack notes (Go API + PostgreSQL + Docker)

> **Context:** the frontend defaults to an in-browser mock backend (see the root [README](../README.md)).
> This document describes the **Go 1.27 API + PostgreSQL** implementation, which now has **full parity** with the mock —
> core accounting plus all `/api/compliance/*` endpoints — and the Docker Compose stack that runs it.
> To run the UI against this API:
>
> ```bash
> # terminal 1
> cd backend && go run ./cmd/server -seed
> # terminal 2 — the frontend must be started with the API adapter enabled
> cd frontend && NEXT_PUBLIC_USE_API=1 npm run dev
> ```
>
> Or one command with Docker Desktop: `make docker-up` (`docker compose up -d --build`) → web on
> `http://localhost:3000` in API mode, API on `127.0.0.1:8080`, PostgreSQL 18 container on `127.0.0.1:5432`
> (volume `kenshi-pg`). Point the API at Neon or any other PostgreSQL with `KENSHI_DATABASE_URL`.
> Optional LLM/OCR keys: `docker compose --env-file frontend/.env.local up -d --build` (never baked into images).
>
> The Go suite (`69` test functions) lives in `backend/` and passes with `make check`. The backend→UI code map lives
> on `/cara-kerja` (data in `frontend/src/lib/code-map.ts`, verified by `frontend/test/code-map.test.mts`).

---

**An AI-native back-office "production line" for small Indonesian businesses.**
Documents go into the AI Box; an agent classifies, reconciles and drafts balanced double-entry journals
with sources and confidence scores; a human approves what matters; an append-only ledger keeps the rest.

Built as proof-of-work for the **Software Engineer (6-month contract)** role at **PT Bayang Teknologi Indonesia**
(the team behind [Keibi](https://www.keibi.id/)). It is an independent demo — not affiliated with Keibi, and every
number in the demo dataset is fictional.

---

## The production line

```
 AI Box                Agent run                         Gate                     Ledger                   Undo
┌──────────┐   ┌──────────────────────────────┐   ┌────────────────────┐   ┌──────────────────┐   ┌────────────────┐
│ CSV bank │──▶│ 1. classify (rules / LLM)    │──▶│ auto-post when     │──▶│ append-only      │──▶│ 24h: reversal  │
│ invoice  │   │ 2. match bank ↔ invoice      │   │ amount ≤ limit     │   │ double-entry     │   │ entry (never   │
│ receipt  │   │ 3. draft journal + sources   │   │ AND confidence     │   │ ledger, integer  │   │ delete)        │
│ JSON     │   │ 4. confidence + reasoning    │   │ ≥ threshold        │   │ rupiah           │   └────────────────┘
└──────────┘   └──────────────────────────────┘   │ otherwise → draft  │   └──────────────────┘
                                                   │ for human approval │     Reports · Ask · Audit trail
                                                   └────────────────────┘
```

| Stage | What happens | Where |
|---|---|---|
| **AI Box** | Upload realistic documents — PDFs, photos/scans (OCR), Word and Excel — of bank statements, vendor bills/receipts and sales invoices; the UI offers four built-in PDF/JPG sample chips (`Invoice PDF`, `Mutasi PDF`, `Faktur PPN (OCR)`, `Struk foto (OCR)`). The API/parser still accepts CSV/TXT/JSON or pasted key-value text for edge cases. Indonesian date and rupiah formats are parsed (`9.360.000`, `Rp 9.360.000,00`, `12 Okt 2026`, `12/10/2026`, debit/credit columns or signed `Mutasi`). The Next.js frontend extracts PDF/DOC/DOCX/XLS/XLSX and image text in the browser and posts `{filename, content}` (see the note below the environment table). | `POST /api/documents`, `/box` |
| **Agent** | Classifies each line into the chart of accounts, reconciles bank lines against invoices (same direction + exact amount + ≤ 7 days + shared tokens or invoice number), drafts a balanced journal with quoted sources, confidence and reasoning (optional stated PPN is split into PPN Masukan/Keluaran). Optional LLM only for items the rules are unsure about. | `POST /api/agent/run`, `/box` |
| **Gate** | Auto-posts only when **amount ≤ approval limit AND confidence ≥ confidence threshold**. Everything else waits as a draft for a human. | `/review`, `PATCH /api/company` |
| **Ledger** | Posted journals become append-only ledger lines. Every journal is re-validated (≥ 2 lines, known accounts, one-sided lines, total debit = total credit) before posting. | `internal/ledger`, `/ledger` |
| **Undo (24h)** | A posted journal can be cancelled within 24 hours: a reversal journal is posted (debit/credit swapped, dated on the original entry's date so it nets in the same period), the original is linked and marked `reversed` — nothing is deleted. | `POST /api/journals/{id}/reverse` |
| **Reports** | Trial balance (must balance), monthly income statement (revenue − HPP = gross profit; − opex = net profit), and the raw ledger. | `/api/reports/*`, `/ledger` |
| **Ask** | Natural-language questions answered by SQL over the posted ledger. Every answer includes the numbers, journal citations and a note about drafts that are still pending. No hallucinated figures. The browser mock adds a `pending` intent, read-only/out-of-scope guard intents (`guard_action`, `guard_scope`), `scope_label` and `actions` deep links (see `docs/ASK_PANEL.md`). | `POST /api/ask`, `/ask`, Tanya buku panel |
| **Audit** | Every document, agent run, draft, approval, rejection, posting, reversal, settings change and answered question is recorded in the same transaction as the change. | `GET /api/audit`, `/audit` |

---

## Quick start

Prerequisites: **Go 1.27+** (see `backend/go.mod`), **Node.js 20+** (tested on 26), npm.

```bash
# 1) API — PostgreSQL is required: start Compose's postgres, or point KENSHI_DATABASE_URL
#    (e.g. in backend/.env.local) at Neon. Migrations run on open; -seed fills an empty DB.
docker compose up -d postgres     # or: make docker-up (full stack)
cd backend && go run ./cmd/server -seed   # http://localhost:8080

# 2) Web (second terminal) — Next.js proxies /api/* to the API
cd frontend
npm install
npm run dev                      # http://localhost:3000
```

Or with make: `make setup`, `make server`, `make web` (in two terminals). If `go` is not on your `PATH`, pass
`GO=$HOME/sdk/go1.27.5/bin/go` or export it.

**Docker (recommended for the full stack):**

```bash
make docker-up          # docker compose up -d --build
make docker-ps          # postgres, api and web should report (healthy)
# optional LLM polishing + OCR: forward frontend/.env.local at runtime
docker compose --env-file frontend/.env.local up -d --build
make docker-down        # data stays in the kenshi-pg volume
```

`compose.yaml` builds two images and runs one database container: **postgres** (`postgres:18-alpine`, volume
`kenshi-pg`, `pg_isready` healthcheck), **api** (Go 1.27 alpine, non-root UID 10001, read-only root with tmpfs `/tmp`,
`-seed` only fills an empty database, healthcheck `/api/health`, `KENSHI_DATABASE_URL` defaults to the compose
postgres and can be overridden with Neon) and **web** (Next.js 16 standalone built with
`NEXT_PUBLIC_USE_API=1` + `KENSHI_API_URL=http://api:8080`, non-root UID 1001, healthcheck through `/api/health`,
depends on api healthy). The web service publishes `:3000`; the API is bound to `127.0.0.1:8080` and PostgreSQL to
`127.0.0.1:5432` for local curl/debug (`KENSHI_PG_PORT`, `KENSHI_API_PORT`, `KENSHI_WEB_PORT`).

The Docker/API seed is the two-month Go dataset (Oct–Nov 2026: 9 documents, 31 journals, 3 drafts) while the browser
mock keeps its six-month Jun–Nov 2026 seed; both use the same contracts and compliance engine.

**No LLM key is needed.** Parsing, classification, reconciliation, drafting, approval, reports, compliance and Ask
are deterministic and covered by tests. An optional OpenAI-compatible model can be enabled for category suggestions
when the keyword rules have low confidence.

### Environment variables

| Variable | Default | Used by | Meaning |
|---|---|---|---|
| `PORT` | `8080` | backend | HTTP port |
| `KENSHI_DATABASE_URL` | `postgres://kenshi:kenshi@127.0.0.1:5432/kenshi?sslmode=disable` (local) · `postgres://kenshi:kenshi@postgres:5432/kenshi?sslmode=disable` (Compose) | backend | PostgreSQL DSN — point it at Neon (`backend/.env.local`, gitignored) or another managed Postgres in production; migrations run on open |
| `KENSHI_LLM_BASE_URL` | `https://api.openai.com/v1` (backend) · `https://api.commandcode.ai/provider/v1` (frontend) | backend + frontend `/llm/chat` | OpenAI-compatible base URL |
| `KENSHI_LLM_API_KEY` | *(empty)* | backend + frontend | enables the optional LLM; backend classifier and/or frontend chat phrasing (Next loads `frontend/.env.local`) |
| `KENSHI_LLM_MODEL` | `gpt-4o-mini` (backend) · `deepseek/deepseek-v4.1-flash-fast` (frontend) | backend + frontend | model name |
| `KENSHI_LLM_TIMEOUT_MS` | `20000` | frontend `/llm/chat` | upstream timeout (3–45 s clamp) |
| `KENSHI_OCR_MODEL` | *(falls back to `KENSHI_LLM_MODEL`)* | frontend `/llm/ocr` | vision model override for OCR |
| `KENSHI_OCR_TIMEOUT_MS` | `45000` | frontend `/llm/ocr` | per-attempt OCR timeout (5–45 s clamp; route retries once) |
| `KENSHI_API_URL` | `http://127.0.0.1:8080` (local) · `http://api:8080` (Docker build/runtime) | frontend | rewrite target for `/api/*` |

The frontend chat refinement lives outside `/api/*` (`frontend/src/app/llm/chat/route.ts`) so it does not collide
with the Go rewrite; it reads `KENSHI_LLM_*` from `frontend/.env.local` (server-only, gitignored). With no key the
route returns 503 and the UI falls back to the deterministic answer without any network calls. See
`docs/ASK_PANEL.md` §6.9 for the prompt contract, snapshot fields and badge/fallback behaviour.

The frontend **document intake** is also browser-side and works with either backend: `frontend/src/lib/document-intake.ts`
decodes PDF text (`pdfjs-dist`), DOCX (`mammoth`), DOC (`@file-viewer/doc`), XLS/XLSX (SheetJS) and CSV/TXT/JSON,
then POSTs `{filename, content}` with the extracted text to `/api/documents`. Images, image-only PDFs and PDFs whose
text layer cannot be parsed are rasterised and transcribed through the server-only `frontend/src/app/llm/ocr/route.ts`
(`POST /llm/ocr`, Command Code vision model via the same `KENSHI_LLM_API_KEY`, one retry, no image persistence,
503 + localized error without a key); the OCR text is then sent as `content`. The Go API itself still stores text
and parses `.json` / `.csv` / key-value text — it does not decode binary files server-side or parse arbitrary PDF
table layouts. The committed hard-parse fixtures and regeneration commands are in `frontend/test/fixtures/README.md`.

---

## Five-minute walkthrough

1. **Ringkasan** — seeded company *CV Kopi Lereng Merbabu*: revenue Rp88.0M in Nov vs Rp90.0M in Oct, gross margin
   80.8% vs 84.9%, bank balance Rp136.48M, 3 drafts pending (Rp9.7M), recent audit entries.
2. **AI Box** — progressive workspace: **Riwayat** on the left (280px default; drag its handle to resize, saved in
   `kenshi.box.historyWidth.v1`, double-click resets), **Unggah & proses** in the middle, **Analisis & hasil** on
   the right at ≥1040px container width; below that the same panels become `Riwayat | Unggah | Hasil` tabs. In
   **Unggah**, click the realistic `Coba contoh` PDF/JPG chips — `Invoice PDF` (vendor bill Rp10.050.000), `Mutasi
   PDF` (6 bank rows), `Faktur PPN (OCR)` (Rp27.5M including Rp3.025.025 PPN) and `Struk foto (OCR)` (JPG receipt
   photo) — each uploads directly (no paste-text form) and is auto-selected in Riwayat/right preview
   (`?doc=DOC-…`); press **Jalankan agen · N baris**. While running the four steps expand; on completion the right
   pane switches to **Hasil agen** with drafted / auto-posted / pending / matched counts and a primary
   `Tinjau N draf` link, while the workbench collapses to a compact summary (`Lihat hasil`). The right preview
   shows the first 5 parsed rows; `Lihat semua baris` opens raw source quotes. `Semua dokumen` opens the
   searchable/filterable library drawer and `Semua baris` opens the full paginated Baris terbaca drawer. The
   Faktur PPN (OCR) sample produces a 3-line accrual draft (Dr Piutang Usaha / Cr Penjualan / Cr PPN Keluaran):
   approve it and the *Rekap PPN* card in `/ledger` shows Rp3.025.025 PPN Keluaran — kurang bayar. (In the seeded
   state every row is already processed; new December samples create new drafts.)
3. **Persetujuan** — three drafts wait for you:
   - `INV-KN-3390` vendor bill (Rp1.85M, confidence 87%) — accrual: Dr Kemasan & Perlengkapan / Cr Utang Usaha;
   - `TRANSFER KE ANDI 0921` (Rp350k, confidence 55%) — the agent openly flags what it does not know;
   - `SEWA RUKO JL BRAGA NOV` (Rp7.5M, confidence 96%) — confident but above the approval limit.
   Approve one (posted to the ledger), reject another, or change the approval limit/threshold. Draft cards are
   keyboard-friendly: focus a card and press **A** to approve (focus jumps to the next waiting draft) or **R**
   to open the reject modal; the queue tabs are deep-linkable (`?tab=posted` etc). In the posted table,
   rows show **Batalkan** while their 24-hour window is open.
4. **Buku besar** — monthly income statement, trial balance (must show *Seimbang*), and the posting rows. In the
   **Buku besar** tab, click a column header (Tanggal/Jurnal/Keterangan/Akun/Debit/Kredit) to sort asc/desc with
   `aria-sort`, filter with search and clear it via the × button, and press Enter on a focused row to open its
   journal drawer. Reversal journals appear as their own rows with offsetting amounts.
5. **Tanya** — try `Kenapa margin November turun?` → *"Margin kotor Nov 2026 turun dari 84,9% (Okt 2026) menjadi
   80,8% (Nov 2026). Penyebab utama: HPP Bahan Baku naik Rp3.340.000 (+24,6%) menjadi Rp16.900.000…"* with citations
   to the journals that make up the HPP (e.g. `JR-0018`, `JR-0020`). Other intents: expenses (`Ke mana uang pergi
   bulan ini?`), revenue, net profit, AR/AP, cash, tax, summary.
6. **Jejak audit** — every action with actor (`Anda` / `Agen`), entity and summary, including the seeded reversal
   (`JR-0029` cancelled by `JR-0031` inside the 24h window).

---

## The demo dataset (fictional)

`CV Kopi Lereng Merbabu` — a coffee shop & roastery. All data is invented. Seed: `backend/internal/app/seed.go`
(`make seed`, or `POST /api/demo/seed`, which only runs on an empty database).

| | Oct 2026 | Nov 2026 |
|---|---|---|
| Revenue | Rp90.000.000 (GoFood 38.4M + QRIS 22.5M + PT Kopi Kantor 29.1M) | Rp88.000.000 (36.8M + 21.3M + 29.9M) |
| HPP Bahan Baku | Rp13.560.000 (biji kopi 9.36M, susu 4.2M) | Rp16.900.000 (biji kopi 11.7M — price +12%, susu 5.2M) |
| Gross profit / margin | Rp76.440.000 / 84,9% | Rp71.100.000 / 80,8% |
| Operating expenses (posted) | Rp31.515.000 | Rp24.545.000 |
| Net profit | Rp44.925.000 | Rp46.555.000 |

Documents ingested (9): October & November bank statements, 6 matched invoices/faktur (biji kopi ×2, susu ×2, sales
invoice ×2) and 1 unpaid vendor bill (`CV Kemas Nusantara`, Rp1.85M, left as a draft because no bank line matches).

How the seed ends (31 journals): opening capital Rp45M (bank/equity), October fully posted, November fully posted
except rent (pending), the ambiguous transfer to Andi (pending), and the vendor bill above (pending); one duplicated
electricity payment on 30 Nov is posted and then **reversed** to demonstrate the 24h undo. Settings: approval limit
Rp1.000.000, confidence threshold 90%. The only auto-posted items in the seed are the bank admin fees and courier
payments (≤ limit, confidence ≥ 90%).

---

## How the agent works

Code lives in `backend/internal/agent` (pure functions, unit-tested).

**1. Parsing.**
- Bank CSV: sniffs `,` or `;`, scans up to 15 rows for a header with a date column and either debit/credit columns or
  a signed amount column (`mutasi`, `amount`, `jumlah`, `nominal`, …), plus optional `tipe` (`DB/CR`) and reference.
  Positive signed `mutasi` = money in, negative = money out.
- Invoices / receipts / sales invoices: `key: value` text (`vendor`, `customer`, `invoice_no`, `date`/`tanggal`,
  `total`, `description`) or JSON (single object or array). Presence of `customer` makes it a sales invoice (`in`).
- Indonesian dates and rupiah amounts are normalised to `YYYY-MM-DD` and positive integer rupiah.

**2. Classification** (`classify.go`). Ordered keyword rules, e.g. `gaji` → Gaji & Tunjangan (0.97), `biji kopi` /
`susu` → HPP Bahan Baku (0.93), `sewa` → Sewa (0.96), `listrik`/`internet` → Listrik & Internet (0.95), `iklan` →
Pemasaran (0.92), `kurir`/`grab` → Transportasi (0.90), `kemasan` → Kemasan (0.92), `biaya admin` → Biaya Bank (0.90),
`pajak`/`ppn` → Pajak & Retribusi (0.90). Incoming `gofood`/`qris`/`penjualan`/`transfer masuk` → Penjualan; `bunga`
→ Pendapatan Lain-lain. No keyword hit → `Biaya Lain-lain` / `Pendapatan Lain-lain` with **confidence 0.55** and a
"needs review" reasoning, so it never auto-posts. `TestClassificationEval` is a small labelled eval set (17 examples,
≥ 90% accuracy required; currently 100%).

**3. LLM (optional, `llm.go`).** When `KENSHI_LLM_API_KEY` is set, only items whose rule confidence is below 0.80 are
sent to an OpenAI-compatible `/chat/completions` endpoint with a strict JSON contract (`account_code`, `confidence`,
`reasoning`). The answer is validated (account exists, direction is plausible: out → expense/asset, in →
revenue/liability) and only replaces the rule suggestion if its confidence is higher. Network/HTTP/parse failure
silently keeps the deterministic suggestion. Tests use `httptest` for valid replies, code-fenced JSON, wrong-direction
accounts and error paths.

**4. Reconciliation** (`match.go`). Bank lines and supporting documents are paired when direction matches, the rupiah
amount is identical, the date gap is ≤ 7 days and the token sets intersect (stopwords such as `transfer`, `pt`, `ud`,
`pembayaran` removed; invoice numbers add +2 score). Greedy best-score assignment, one-to-one. A match raises the
draft's confidence to ≥ 0.97, adopts the invoice description, cites both source documents and marks the invoice as
consumed so a later agent run never drafts it twice.

**5. Drafting** (`draft.go`). Bank lines produce two-line journals: money out → Dr category / Cr Bank BCA; money in →
Dr Bank BCA / Cr category. Unmatched documents produce accruals: vendor bill → Dr category / Cr Utang Usaha; sales
invoice → Dr Piutang Usaha / Cr Penjualan. Every draft is validated by `ledger.ValidateLines` before it is stored.

**5b. PPN (tax basics).** A document may state the PPN included in its total with a `ppn:` line (key-value text) or a
`ppn`/`tax` field (JSON). The stated amount is split out of the base: vendor bills / matched outgoing payments debit
**PPN Masukan (1-1400)** and credit Bank/Utang Usaha for the gross; sales invoices / matched incoming payments credit
**PPN Keluaran (2-2000)** and credit Penjualan for the base only. The rate is never computed by Kenshi (no legal
guessing) and PPh/e-Faktur export is out of scope — but the ledger, trial balance and a **PPN recap** (`GET
/api/reports/tax`, the *Rekap PPN* card in `/ledger`, and the `pajak` intent in Ask) all work off those postings:
PPN Keluaran − PPN Masukan = kurang/lebih bayar, with journal citations. The chart of accounts lives in
`backend/internal/ledger/ledger.go`: assets `1-1000` Kas, `1-1100` Bank BCA, `1-1200` Piutang Usaha, `1-1300`
Persediaan, `1-1400` PPN Masukan; liabilities `2-1000` Utang Usaha, `2-2000` PPN Keluaran; equity `3-1000` Modal
Pemilik; revenue `4-1000` Penjualan, `4-9000` Pendapatan Lain-lain; expenses `5-1000` HPP Bahan Baku, `6-1000` Sewa,
`6-2000` Gaji & Tunjangan, `6-3000` Listrik & Internet, `6-4000` Pemasaran, `6-5000` Transportasi & Pengiriman,
`6-6000` Kemasan & Perlengkapan, `6-7000` Perawatan & Peralatan, `6-8000` Biaya Bank & Administrasi, `6-8100` Pajak &
Retribusi, `6-9000` Biaya Lain-lain.

**6. Auto-post rule.** `amount ≤ approval_limit && confidence ≥ auto_post_confidence` → posted immediately
(`auto_posted = true`). Otherwise it stays a `draft` and waits for a human in `/review`. Approve → posted with a human
audit event; reject → `rejected` with a reason; nothing reaches `ledger_lines` except through posting.

**7. Ask** (`backend/internal/app/ask.go`). Intent routing over Indonesian keywords (margin, expenses, revenue,
profit, AR/AP, cash, tax, summary) → SQL aggregations over posted ledger lines only. The answer text is assembled
from query results in Indonesian, citing the journals behind the top figures; pending drafts are reported as a note
("N draf senilai RpX masih menunggu persetujuan dan belum masuk buku besar"). The LLM is never used to produce
numbers; with no data the answer says so instead of guessing.

---

## Invariants & design decisions

- **Money is `int64` rupiah everywhere** — no floats in the money path. Percentages are rounded for display only.
- **Double-entry is enforced twice**: when the agent builds a draft and again when a human approves it. A journal must
  have ≥ 2 lines, known accounts from the chart, exactly one non-zero side per line, non-negative values, and total
  debit = total credit.
- **The posted ledger is append-only.** There is no UPDATE/DELETE path on `ledger_lines`. Undo is a reversal entry
  (`debit ↔ credit`) linked via `reverse_of` / `reversed_by`; the original stays visible with status `reversed`. The
  reversal is booked on the original journal's date so both net out in the same reporting period. Reversal is allowed
  only within 24 hours (clock-injectable for tests), only once, never for a reversal of a reversal.
- **Human approval is explicit.** Auto-posting is a bounded, configurable delegation (amount limit + confidence
  threshold). Rejected drafts never touch the ledger.
- **Idempotent agent runs.** Source items carry `processed`, `journal_id`, `match_status`; matched invoices/receipts
  are marked processed in the same transaction as the journal. A second `POST /api/agent/run` with no new input is a
  no-op (tested).
- **One transaction per change.** Journal + lines + citations + ledger lines + source-item flags + audit event commit
  atomically. If the write fails, no audit entry or partial journal remains.
- **Traceability.** Every draft carries confidence, reasoning (Indonesian keywords / match / LLM), and quoted source
  snippets (file name + raw row or invoice text). Numbers in Ask answers map to journal IDs.
- **PostgreSQL via `pgx/v5`** (pure Go, no CGO), small connection pool; migrations are idempotent DDL in
  `internal/store/store.go` and run on every open. All multi-step writes stay inside one transaction; the service
  layer serialises mutations in-process. Works unchanged against Neon's pooled endpoint or a local container.
- **Next.js** calls the API through same-origin `/api/*` rewrites, so there is no CORS handling in the browser and the
  API origin is a single env var. The Go API also sends permissive CORS headers for direct curl/API use.

---

## Repository layout

```
backend/
  Dockerfile                multi-stage Go 1.27 alpine image, non-root, healthcheck, `-seed` entrypoint
  cmd/server/main.go        HTTP server (flags: -port, -dsn, -seed; env config; timeouts; graceful shutdown)
  cmd/seed/main.go          loads the demo dataset into an empty PostgreSQL database
  scripts/test-go.sh        starts the disposable test PostgreSQL and runs go test
  internal/ledger/          chart of accounts, Line, ValidateLines, Reverse, JournalAmount
  internal/store/           PostgreSQL open (pgx) + schema migrations (incl. compliance_state)
  internal/testdb/          per-test PostgreSQL schema provisioning (src, dropped on cleanup)
  internal/agent/           parse, classify, match, draft, llm, eval tests
  internal/app/             service layer: ingest, run agent, journals, reports, ask, seed, SAK EP compliance
                            (compliance_store.go persistence/transactions · compliance_mutate.go decisions ·
                            compliance_compute.go/overview.go pure models · compliance_seed.go default state)
  internal/httpapi/         HTTP routes, JSON/err mapping, middleware, handler tests (api.go + compliance.go)
frontend/
  Dockerfile                multi-stage Node 24 alpine Next 16 standalone runtime, non-root, healthcheck
  src/app/                  pages: /, /box, /review, /ledger, /ask, /audit, /settings, /laporan, /kepatuhan,
                            /kepatuhan/tutup, /transisi, /cara-kerja, /roadmap
  src/components/           AppShell, ui.tsx + shadcn/, compliance registers, system/CodeMap.tsx
  src/lib/                  api.ts (typed client), code-map.ts (backend→UI map), format.ts, mock/ (browser backend)
compose.yaml                web + api + postgres containers + kenshi-pg volume (healthchecks, non-root, log rotation)
Makefile                    setup / seed / server / web / test-db-up / test / check / docker-up / docker-ps / docker-down
```

## API reference

All responses are JSON; errors are `{"error": "..."}` with 400 (invalid input), 404 (not found), 409 (conflict /
undo window expired / already seeded).

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | liveness |
| `GET` | `/api/overview` | dashboard payload: company, metrics, monthly P&L, pending drafts, recent audit |
| `GET` | `/api/company` / `PATCH /api/company` | read/update `approval_limit` and `auto_post_confidence` (0–1) |
| `GET` | `/api/accounts` | chart of accounts |
| `POST` | `/api/documents` | ingest a document: multipart `file` or JSON `{filename, content}` → 201 |
| `GET` | `/api/documents` | documents in the AI Box |
| `GET` | `/api/source-items?limit=200` | parsed rows with processed/match/journal status |
| `POST` | `/api/agent/run` | classify + match + draft for unprocessed rows → `{processed_items, drafts_created, auto_posted, pending_approval, matched, journal_ids}` |
| `GET` | `/api/journals?status=` | journals (all, or `draft`/`posted`/`rejected`/`reversed`) with lines, sources, `can_reverse`, `reversible_until` |
| `GET` | `/api/journals/{id}` | one journal |
| `POST` | `/api/journals/{id}/approve` | draft → posted (re-validated, ledger lines, audit) |
| `POST` | `/api/journals/{id}/reject` | draft → rejected, optional `{reason}` |
| `POST` | `/api/journals/{id}/reverse` | posted → reversed + reversal journal, within 24h |
| `GET` | `/api/ledger?limit=300` | posted ledger rows with journal context |
| `GET` | `/api/reports/trial-balance` | every account's debit/credit movement, totals, `balanced` |
| `GET` | `/api/reports/income-statement` | monthly revenue, COGS, opex, gross/net profit, margins |
| `GET` | `/api/reports/tax` | PPN recap: output VAT (PPN Keluaran), input VAT (PPN Masukan), net payable and journal sources |
| `GET` | `/api/audit?limit=100` | audit trail, newest first |
| `POST` | `/api/ask` | `{question, context?}` → `{intent, answer, sources[{journal_id, label, amount}], scope_label, actions}` — parity with the mock: pending-drafts intent, read-only/out-of-scope guards (`guard_action`/`guard_scope`), sanitised context (`route`, `route_label`, `tab`, `month`, `journal_id`, `draft_id`) recorded in `question.asked` audit detail |
| `POST` | `/api/demo/seed` | load demo data (409 if the DB already has documents); CLI/Docker use `-seed` instead |
| `GET` | `/api/compliance/overview` | profile, period, 9 checks, blockers/warnings summary, attention list, pending note titles |
| `GET` | `/api/compliance/statements` | SAK EP 4 statements / SAK EMKM 2 (+ validations, tie-outs, omitted note; status final when closed) |
| `GET` | `/api/compliance/tax` | fiscal reconciliation (PP 23 final or PPh Badan 31E per `tax_regime` policy) |
| `GET` | `/api/compliance/disclosures` | applicable disclosures with live ledger/template facts + AI draft/text/status |
| `PATCH` | `/api/compliance/profile` | `{framework?, purpose?, transition_date?, preparer?, approver?, first_time_adoption?}` — validated, audited, refused when period closed |
| `POST` | `/api/compliance/policies/{id}` | `{value}` — updates an accounting policy; invalidates confirmed/drafted C-02 when `affects_disclosure` |
| `POST` | `/api/compliance/disclosures/{id}/draft` | empty body — deterministic AI draft (`ai_draft`, server model label, `ai_meta`) |
| `POST` | `/api/compliance/disclosures/{id}/confirm` | `{text?}` — ≥ 20 chars; origin ai/human/ledger; audit |
| `POST` | `/api/compliance/disclosures/{id}/not-applicable` | `{reason}` — ≥ 5 chars; audit |
| `GET` | `/api/compliance/policies` | applicable policies + options + selected values |
| `GET` | `/api/compliance/mapping` | 21 account→statement line/note/PPN tags |
| `GET` | `/api/compliance/transition` | 6 ordered adoption steps + opening equity reconciliation |
| `POST` | `/api/compliance/transition/step` | `{id, done}` — complete active step or reopen a completed one; ordering enforced (409) |
| `POST` | `/api/compliance/period/close` | closes the period only when blockers = 0 (409 otherwise), statements become final, `period.closed` audit |
| `POST` | `/api/compliance/ask` | `{question}` → grounded `{answer, intent, citations, disclaimer}` + `report.question_asked` audit |

Example (after seeding / starting the server):

```bash
curl -s localhost:8080/api/ask -H 'Content-Type: application/json' \
  -d '{"question":"Kenapa margin November turun?"}' | python3 -m json.tool
```

## Testing

```bash
make test-db-up          # disposable PostgreSQL 18 on 127.0.0.1:55432 (or: backend/scripts/test-go.sh)
cd backend && go vet ./... && go test ./...
cd frontend && npm run lint && npm run build
# or: make check    (starts the test database, then runs the same gates)
```

The Go suite currently holds **69 test functions** across five tested packages (unit tests for the domain and agent,
service-level tests against real PostgreSQL schemas, and end-to-end `httptest` API tests). Each test gets its own
schema from `internal/testdb` and drops it on cleanup, so tests never share rows. The LLM client is tested with an
`httptest` fake; the classification eval runs inside `go test` and logs its accuracy.

| Package | What the tests pin down |
|---|---|
| `internal/ledger` | chart integrity, balanced/unbalanced journals, one-sided lines, unknown accounts, zero/negative amounts, reversal symmetry |
| `internal/agent` | Indonesian date & money parsing; bank CSV variants (BOM, `;`, debit/credit columns, DB/CR, skipped opening balance); invoice/sales-invoice key-value and JSON; optional stated `ppn` parsing + invalid-PPN rejection; classification table + labelled eval; reconciliation (direction/amount/window/one-to-one/shared invoice token); draft construction & confidence rules (incl. 3-line PPN splits for vendor and sales invoices); LLM validation over `httptest` (auth, path, model, bad JSON, wrong account, HTTP errors) |
| `internal/app` | seeded books reproduce the exact Oct/Nov figures; second seed refused; second agent run is a no-op; matched invoices are consumed; full ingest → run → approve → reverse flow (ledger nets to zero, reversal links, conflicts); rejection; auto-post needs both limit and confidence; 24-hour reversal expiry with a fake clock; settings validation; PPN: 3-line drafts, tax report before/after approval, matched vendor PPN, reversal nets out, Ask `tax` intent; Ask intents and grounded answers incl. empty books and audit events; **SAK EP compliance**: statements/validations/tie-outs (EP 4 + EMKM 2), PP 23/31E tax, disclosures facts/draft/confirm/not-applicable, policy invalidation of C-02, ordered transition steps/reopen, close blockers + final lock, audit actions, profile validation/unchanged no-audit, Ask default/guard/pending/scope/actions/context, seed resetting compliance state |
| `internal/httpapi` | route/status behaviour end to end via `httptest`: health, overview empty/seed, JSON + multipart ingest, bad input, agent run, approve/reject/reverse + 409 conflicts, reports (incl. `/api/reports/tax` after a PPN invoice), ask + guards/actions, accounts, documents, source items; **all 15 `/api/compliance/*` routes** — empty-body draft, profile/policy validation errors, 404/409 mapping, close conflict, Ask guards |

## Deploying (Docker Compose)

- **One command:** `docker compose up -d --build` (or `make docker-up`). Two images, one database container and one
  named volume:
  - `postgres` — `postgres:18-alpine`, user/db `kenshi` (password `kenshi`, demo-only defaults), volume
    `kenshi-pg` mounted at `/var/lib/postgresql`, `pg_isready` healthcheck, published on `127.0.0.1:5432`.
  - `api` — multi-stage `golang:1.27-alpine` build (`CGO_ENABLED=0`, pure-Go pgx), runtime `alpine:3.22` +
    `ca-certificates`, non-root UID 10001, read-only root + tmpfs `/tmp`, `KENSHI_DATABASE_URL` pointing at the
    compose postgres (override with a Neon DSN), `-seed` CMD (no-op when the database already has documents),
    `HEALTHCHECK /api/health`.
  - `web` — multi-stage `node:24-alpine`, `npm ci`, `next build` with `NEXT_PUBLIC_USE_API=1` and
    `KENSHI_API_URL=http://api:8080`, standalone runtime copying `.next/standalone`, `.next/static`, `public`;
    non-root UID 1001, `HEALTHCHECK http://127.0.0.1:3000/api/health` (proxied to api), `depends_on: api healthy`.
- **Secrets:** `frontend/.env.local` is in `.dockerignore` and never baked. Forward keys only at runtime:
  `docker compose --env-file frontend/.env.local up -d --build` (Compose forwards `KENSHI_LLM_*`, `KENSHI_OCR_*`;
  unset keys are empty strings and the deterministic fallback applies). The Go API accepts `KENSHI_LLM_*` env for
  optional category suggestions.
- **Hardening included:** Next `poweredByHeader: false` + nosniff/frame/referrer/permissions headers; Go API
  `nosniff`, read-header/read/write/idle timeouts + `MaxHeaderBytes`; container `no-new-privileges`, log rotation
  (`10 MB × 3`), `init` for web, graceful stop windows; healthchecks for both services. API is published only on
  `127.0.0.1:${KENSHI_API_PORT:-8080}` while web is public `:3000`; change the web port with `KENSHI_WEB_PORT`.
- **Code map:** `/cara-kerja` renders the curated backend→UI map from `frontend/src/lib/code-map.ts`; node tests
  verify all 38 Go routes (and 2 optional Next routes), function symbols/files and App Router pages. Update the map
  when adding a route; the test fails on drift.
- **Still demo-grade:** no authentication/roles, permissive CORS on the API (single-tenant demo), no TLS
  termination, and the demo credentials are fixed. Put auth, tenant isolation and a managed database/proxy in
  front before touching real books.
- **Without Docker / hosted:** build the API with `make build` and run it with `KENSHI_DATABASE_URL` pointing at a
  managed PostgreSQL — this repo's demo instance lives on **Neon** (`ep-red-glitter-brv2mggv.c-6.ap-southeast-1.aws.neon.tech`,
  db `kenshi`, DSN in gitignored `backend/.env.local`; migrate + seed with `go run ./cmd/seed`). A minimal split is
  API on Railway/Fly.io/VPS and the Next.js `frontend/` on Vercel with `NEXT_PUBLIC_USE_API=1` and
  `KENSHI_API_URL` pointing at the API (the `/api/*` rewrite proxy handles CORS).

## Not built (deliberate scope)

- **Server-side binary ingestion for the Go backend.** PDF/DOC/DOCX/XLS/XLSX/image decoding and OCR run in the
  browser (`frontend/src/lib/document-intake.ts` + optional `/llm/ocr`), which sends extracted text to the API; the Go
  API does not decode binary files itself. Also not built: PPN/PPh rate calculation and e-Faktur export (documents may
  state a `ppn:` amount, which is posted to PPN Masukan/Keluaran and recapped), payroll/BPJS and inventory modules,
  multi-user roles and authentication, bank/accounting integrations, multi-tenant data isolation, scheduled
  auto-reconciliation, and production authentication hardening. The roadmap on [keibi.id](https://www.keibi.id/) (accounting → payroll
  → inventory) is the natural extension; the ledger, approval gate, reversal, audit and VAT-account design already
  leave room for it.

---

Built by Okihita H. Sihaloho · [okihita.com](https://okihita.com) · [github.com/okihita](https://github.com/okihita)
