# Kenshi

**Buku besar AI untuk bisnis kecil — a calm, AI-native back-office "production line" for small Indonesian businesses. 

Documents go into the AI Box; an agent classifies, reconciles and drafts balanced double-entry journals with
sources and confidence; you approve what matters; an append-only ledger keeps the rest. This repository is a
**working product UI, end to end, in Bahasa Indonesia** — thirteen routes across the original back-office plus a
**SAK EP compliance layer** (financial statements, disclosure drafting with human confirmation, accounting
policies, COA mapping, period close, first-time adoption) — running against a deterministic in-browser mock
backend by default, or the **Go 1.27 + PostgreSQL API** with full parity and a one-command **Docker Compose** stack.
The mock needs zero setup: no server, no database, no API keys. Everything works offline; if you add a Command
Code key to `frontend/.env.local` (optional), the chat can phrase answers through a server-only route while the
deterministic ledger stays the source of truth.

The compliance layer is documented architecture → screen spec → flows in [docs/SAKEP.md](docs/SAKEP.md). It is
mock-first and explicit about limits: statements are “belum diaudit”, tax reconciliation is illustrative, and AI
drafts can never confirm themselves.

Built as proof-of-work for the **Software Engineer (6-month contract)** role at **PT Bayang Teknologi Indonesia**
(the team behind [Keibi](https://www.keibi.id/)). It is an independent demo — not affiliated with Keibi, and every
number in the demo dataset is fictional.

---

## Quick start

Prerequisites: **Node.js 20+** and npm (`npm test` needs Node ≥22.18). Optional: **Docker Desktop** for the
full-stack containers, or **Go 1.27+** to run the API directly.

```bash
cd frontend
npm install
npm run dev            # → http://localhost:3000 (mock browser backend)

# Full stack: Next.js (API mode) + Go API + PostgreSQL 18
make docker-up         # or: docker compose up -d --build
open http://localhost:3000
```

That is the whole setup. In mock mode the app seeds a complete demo company (*CV Kopi Lereng Merbabu*, Jun–Nov 2026)
into the browser's `localStorage` on first load. In Docker/API mode the **Go server migrates and seeds the
PostgreSQL database** on first start (9 documents, 31 journals, 3 drafts; period Okt–Nov 2026) and the UI is built
with `NEXT_PUBLIC_USE_API=1`. Upload a document, run the agent, approve a draft, reverse a journal, ask
the books a question, export the ledger to CSV — it all works offline, in one tab. Reset everything from
**Pengaturan → Reset data demo**.

| Command | What it does |
|---|---|
| `npm run dev` | Development server on `:3000` (mock data by default) |
| `npm run build` | Production build — all routes prerender statically |
| `npm run start` | Serve the production build (works on any static/Node host) |
| `npm run lint` | ESLint (Next.js core-web-vitals + TypeScript + React Compiler rules) |
| `npm test` | Deterministic node tests for the assistant engine, guards, context chips, audit metadata, chat snapshot, Mermaid/system copy, the Panduan guide resolver, document intake (hard text/PDF/OCR parsing, PDF layout, row pagination) and the document library (Node ≥22.18) |
| `npx tsc --noEmit` | Type-check the whole frontend |
| `make docker-up` | Build + start the full stack (`web` → `api` → PostgreSQL) on `:3000` |
| `make docker-ps` / `make docker-down` | Show stack health / stop it (the `kenshi-pg` volume persists) |
| `make test-db-up` / `make test-db-down` | Disposable PostgreSQL on `:55432` for the Go test suite |

> **Full-stack mode (Go + PostgreSQL + Docker).** The Go API now implements the **entire contract** — core accounting
> plus all `/api/compliance/*` endpoints — with persistent decision state and audit in PostgreSQL. The UI adapter
> switches to it when built/started with `NEXT_PUBLIC_USE_API=1` (`KENSHI_API_URL` rewrites `/api/*`). Docker
> Compose (`compose.yaml`) builds the Next.js standalone frontend in API mode, the Go API (auto-seed on an empty
> database, non-root, healthchecks), and a `postgres:18-alpine` container with a named `kenshi-pg` volume. Set
> `KENSHI_DATABASE_URL` to point the API at a managed PostgreSQL such as Neon instead. See
> [docs/FULLSTACK.md](docs/FULLSTACK.md) for the API/Docker reference and the **code map on `/cara-kerja`** for
> which backend function powers which screen.

> **Optional LLM/OCR in Docker.** Keys in `frontend/.env.local` are never baked into images; pass them at runtime:
> `docker compose --env-file frontend/.env.local up -d --build` (Compose forwards `KENSHI_LLM_*` and `KENSHI_OCR_*`
> to the containers as environment variables). Without them the stack runs fully deterministic.

> **Optional AI phrasing via Command Code.** The deterministic engine computes every figure, citation, action
> and refusal; the chat (`/ask`, the Tanya panel and the report drawer) can then have the official answer phrased
> by Command Code through the server-only route `frontend/src/app/llm/chat/route.ts`. Put the key in
> `frontend/.env.local` (gitignored; **never** prefix it with `NEXT_PUBLIC_`):
>
> ```bash
> KENSHI_LLM_BASE_URL=https://api.commandcode.ai/provider/v1
> KENSHI_LLM_API_KEY=...                     # Command Code Provider API key
> KENSHI_LLM_MODEL=deepseek/deepseek-v4.1-flash-fast
> ```
>
> Restart `npm run dev`. The route calls `/provider/v1/chat/completions` with a JSON-object response format and
> sends the question, the official deterministic answer, context details and a compact snapshot of the demo
> ledger; it refuses new numbers, citations or write actions and keeps guard refusals out of the LLM entirely.
> Refined answers show a violet **Command Code** badge in the assistant header (tooltip shows the model); any
> missing key, timeout or upstream error falls back silently to the deterministic answer. With no `.env.local`,
> the app makes zero network calls.
>
> **Optional vision OCR (same key).** Images (PNG/JPG/WebP) and scanned or unparseable PDFs can be read through
> the server-only route `frontend/src/app/llm/ocr/route.ts` (`POST /llm/ocr`). The configured
> `deepseek/deepseek-v4.1-flash-fast` model has vision (verified against a crumpled Typst receipt scan); the route
> asks for faithful transcription only, retries once on empty/5xx, and returns text without storing images.
> `KENSHI_OCR_MODEL` overrides the model (default: `KENSHI_LLM_MODEL`) and `KENSHI_OCR_TIMEOUT_MS` tunes the
> 45 s per-attempt cap. The key is never exposed to the browser. Without a key, image/scanned-PDF uploads show a
> clear Indonesian error while CSV, TXT, JSON, PDF with text, DOC/DOCX and XLS/XLSX keep parsing locally.

---

## The product

Thirteen routes, one loop: **Masukkan dokumen → agen menyusun → Anda memutuskan → buku besar menyimpan → laporan &
kepatuhan → tanya & audit.**

| Screen | Route | What you can actually do |
|---|---|---|
| **Ringkasan** | `/` | Morning headline written from the numbers (“Laba tetap naik, meski margin kotor menipis.”), cash hero with sparkline, **SAK EP compliance strip** (period readiness, pending notes, checks, `Lihat laporan` / `Tinjau kepatuhan`), revenue & margin trend cards, pending-approval callout, keyboard/touch-accessible 6-month revenue-vs-cost chart (focus/hover/tap a month bar for details; inline detail panel on mobile), compact P&L for the last two closed months, pending drafts, latest activity, **Panduan** next-step card (flat deterministic onboarding, see Global UX) and quick-ask chips. |
| **AI Box** | `/box` | A progressive three-zone workspace driven by available container width: **≥1040px** (e.g. 1440 with Tanya closed) shows **Riwayat** 280px default (draggable 232–320px at 1440, up to 360px on wider screens; saved in `kenshi.box.historyWidth.v1`; center keeps ≥360px) · **Unggah & proses** flexible · **Analisis & hasil** 340px; narrower widths (including 1280 and mobile, or when Tanya is docked) switch to `Riwayat | Unggah | Hasil` tabs with panel state preserved. Left **Riwayat** is a compact newest-first document list with selection, a drag/keyboard resize handle (double-click resets 280px), and a quiet tertiary `Semua dokumen` link; row kind icons are neutral muted, only the selected row carries the accent (cream tint + 2px forest rail + white icon tile, chevrons hidden until hover/focus), and on wide layouts all three cards share one equal-height row (at least from the workspace top to 16px above the browser bottom, growing with the workbench if needed — list scrolls inside, handle spans the full rail; center pins the `Agen` footer bottom, right centers its quiet empty prompt and pins preview/result footers), while compact tabs keep the natural scrollers. Center **Unggah & proses** accepts drag/drop or pick **PDF, foto/scan JPG/PNG/WebP (OCR), Word DOC/DOCX, Excel XLS/XLSX** (CSV/TXT/JSON remain accepted for edge uploads, but are not advertised and there is no paste-text form), four realistic quiet underlined **Coba contoh** text links (`Invoice PDF`, `Mutasi PDF`, `Faktur PPN (OCR)`, `Struk foto (OCR)`; 28px desktop / 36px mobile targets) fetching `/samples` PDFs + a JPG receipt, a same-height 201px **success card** after upload (solid soft paper, text-link `Unggah file lain`), quiet inline baseline agent stats, a tertiary text disclosure for the 4 steps/rules, and **one** primary `Jalankan agen · N baris` action (when nothing is queued it is a quiet disabled ghost status). The tinted cream dropzone is the single focal surface on a fresh page; the page-header `Tinjau N draf` link and right `Semua baris` are tertiary text links too. Right **Analisis & hasil** starts as a quiet centered prompt (muted circled icon, 13px ink-soft title, 11.5px description); selecting or uploading a document shows its meta + first 5 borderless preview rows (`Lihat semua baris` ghost footer opens the full raw drawer), and a completed run adds a `Hasil agen` tab with drafted/auto-posted/pending/matched counts and a single primary `Tinjau N draf` link (the center run action reverts to ghost, keeping one primary action per screen). Full tables live on demand in drawers: **Semua dokumen** (search, kind, newest/oldest/name, 6/12/24 per page, pagination, range) and **Baris terbaca** (Semua / Belum diproses / Sudah diproses, 8/16/32 per page, pagination; 760px drawer). Extraction runs in the browser (`pdfjs-dist`, `mammoth`, SheetJS `xlsx`, `@file-viewer/doc`); images, image-only PDFs and unparseable PDFs fall back to optional Command Code vision OCR via `/llm/ocr`. Success card: real `<button>` with icon + extension badge, filename, format/row meta, optional note, `Unggah file lain`; click/drop replaces (OCR stages overlay the card), a failed replacement keeps it, reload resets to dropzone. URL state: `doc` selects the analysis document (auto-opens `Hasil` on compact), `lib=1` / `rows=1` open drawers, and filter/page params (`docQ`, `docKind`, `docSort`, `docPer`, `docPage`, `rowStatus`, `rowPer`, `rowPage`) are written only while their drawer is open; legacy filtered links auto-open the drawer, closing cleans the URL, stale `doc` clears itself. |
| **Persetujuan** | `/review` | Draft cards with line-by-line debit/credit, quoted source documents, “Kenapa begini?” reasoning, confidence ring, and two explicit rule checks (amount vs approval limit, confidence vs threshold). **Setujui & posting**, **Tolak** with reason chips, or edit the rule in a modal (limit presets, slider, live example preview). Tabs for Menunggu / Diposting / Dibatalkan / Ditolak are **deep-linkable** (`?tab=posted` etc; default keeps URL clean). Each draft card is focusable: press **A** to approve and focus jumps to the next draft, **R** opens the reject modal; the clean-queue state offers both `Masukkan dokumen` and `Buka Buku besar`. Posted rows can be **Batalkan** within 24 hours (countdown; creates a reversal journal on the same date). Any row opens a full detail drawer. |
| **Buku besar** | `/ledger` | Four tabs: **Laba rugi** (chart, expense-composition donut from ledger lines, six-month table with totals), **Neraca saldo** (grouped by account type, balanced banner, debit/credit/saldo), **Buku besar** (searchable posting rows with clear button, **sortable columns**—Tanggal/Jurnal/Keterangan/Akun/Debit/Kredit toggles asc/desc with `aria-sort` and ties keeping API order, keyboard-accessible rows (Enter/Space opens the journal drawer), **Ekspor CSV** following the current search + sort), **PPN** (PPN Keluaran, PPN Masukan, position, source journals — empty state explains how to populate it). The running month shows a `berjalan` badge while closed months drive comparisons. |
| **Tanya** | `/ask` | Chat UI with a greeting, quick prompts, free-form input, animated answers and an intent badge. Answers are computed from posted journals only, always cite `JR-…` journals (chips open the journal drawer), show the scope line (`Dihitung dari N jurnal posted · …`) and deep-link actions (`Buka PPN`, `Tinjau 3 draf`), and mention pending drafts. The same thread is available on any page through the collapsible **Tanya buku panel** (sidebar Tanya, `⌘J`/Ctrl+J, mobile top-bar chat icon, ⌘K quick questions); page context tunes its suggestions and chips. Write requests (“tolong setujui draf…”, “buatkan jurnal…”) and unrelated topics are refused read-only. Deep linkable: `/ask?q=Kenapa%20margin%20November%20turun%3F`. Empty-data cases answer “belum ada”, never guess. |
| **Jejak audit** | `/audit` | Full trail by day (Hari ini / Kemarin / dates), filterable by actor (Anda / Agen / Sistem) and free-text search with a clear button; a contextual `Reset filter` appears whenever a search or actor filter is active; each event opens a detail modal with entity, action and technical JSON. |
| **Cara kerja** | `/cara-kerja` | System-design page for reviewers: a **Mermaid LR** accounting workflow (AI Box → agen → gerbang persetujuan → posting/buku besar append-only → laporan/SAK EP/tanya/audit, plus 24h reversal), a second **Mermaid LR** architecture map (UI → typed API adapter → mock vs Go API + PostgreSQL; optional server-only `/llm/chat` + `/llm/ocr` → Command Code), an interactive **code map** (`src/lib/code-map.ts` + `CodeMapCard`: 21 flows, 89 functions/handlers, all 36 Go routes + 2 optional Next routes, filter by group/search with clear + reset, and real **UI links** with tab/query to `/`, `/box`, `/review`, `/settings`, `/laporan?tab=…`, `/kepatuhan?tab=…`, `/kepatuhan/tutup`, `/transisi`, `/audit`, `/ask`, etc.; node tests assert every file/symbol/route/page exists), a **Docker** strip (web + api + postgres volume, commands, optional `--env-file` secrets), plus four honest-limit cards (deterministic first, no LangGraph/RAG, mock + Go parity, server-side key). |
| **Pengaturan** | `/settings` | A responsive **2-column workspace** (container query at ≥860px: main column + fixed 340px rail, no empty grid cells): **“Kerangka & pelaporan”** (SAK EP ↔ SAK EMKM radio cards, purpose, transition date, preparer/penanggung jawab in a 4-up field row, framework notes, links to Laporan/Kepatuhan/Transisi, pinned save footer; saves via `PATCH /api/compliance/profile`) beside **Profil bisnis** (identity card, evenly stretched detail rows, workspace summary Dokumen/Jurnal/Draf menunggu); **Aturan persetujuan** (shared form with Review modal, pinned save row) beside **Data demo** (storage facts, privacy callout, badges, reset button + confirmation modal) — rows stretch to matching card heights and fill their width; **Bagan akun** spans the full width below in five account-type columns with PPN tags. Below 860px the layout flows single-column (Profile first, destructive Data demo last). |
| **Peta jalan** | `/roadmap` | Accounting is live; Penggajian & Persediaan are “soon” previews with a local “Saya tertarik” state — mirroring Keibi's accounting → payroll → inventory roadmap. |
| **Laporan keuangan** | `/laporan` | SAK EP reports computed from posted journals: **Laba rugi, Posisi keuangan, Perubahan ekuitas, Arus kas, Rekonsiliasi fiskal** tabs with tie-out status. Source-count buttons open a line drawer → journal drawer. “Tanya laporan ini” opens a grounded AI drawer with citations. EMKM hides equity and cash-flow tabs. Deep-linkable with `?tab=`. |
| **Kepatuhan** | `/kepatuhan` | **Ringkasan** scorecard + “Perlu perhatian Anda” exception rows with deep links + collapsible “Semua pemeriksaan”; **Catatan** disclosure register (AI draft → edit → human confirm, or not-applicable with reason); **Kebijakan** register (guarded updates; tax regime toggle); **Pemetaan** searchable COA→statement table with clear-icon search and count badge. Period-closed states lock all mutations. |
| **Tutup periode** | `/kepatuhan/tutup` | Blocker callout with links, 4 read-only status cards, and a press-and-hold **HoldButton** (“Tahan untuk tutup periode”) that locks the period, marks statements final, writes `period.closed` to audit and redirects to the locked hub. |
| **Transisi SAK EP** | `/transisi` | First-time adoption (or upgrade from SAK EMKM) summary, 3/6 progress, opening equity reconciliation (Seimbang), and six ordered steps — complete active step, reopen completed step while the period is open; all audited. |

**Global UX:** desktop sidebar with workspace card, live pending badge and a **“Pelaporan SAK EP”** group (Laporan
keuangan, Kepatuhan with blocker badge, Transisi SAK EP) — it **collapses to a 64px icon rail** from the chevron
button in its header (persisted; tooltips + `sr-only` labels, badge dots, search icon), shifting the content
wrapper's left padding from 264px to 64px (a pre-paint inline bootstrap script applies the persisted collapsed
state before hydration, so refreshing a collapsed sidebar never flashes wide). Sidebar collapse/expand, docked
Tanya/Panduan panel open/close and the first-run guide auto-open tween `.app-shell-content`'s insets with the same
240ms `cubic-bezier(0.22,1,0.36,1)` curve, paired with a panel slide/fade, so Ringkasan glides instead of snapping;
reduced motion removes the motion. The sidebar footer has a utility
group with **Cara kerja directly above
Pengaturan** (both 36px rows; icon-only with tooltips in the collapsed rail). On mobile it becomes a sticky top bar
showing the workspace name plus a six-cell bottom bar — **Ringkas, AI Box, Tinjau, Laporan, Kepatuhan, Lainnya** —
where `Lainnya` opens a bottom sheet for Buku besar, Tanya, Jejak audit, Cara kerja, Pengaturan and Transisi. The main
column now fills the screen beside the sidebar (no 1280px cap) and remains responsive down to 390px. **⌘K / Ctrl+K
command palette** jumps to any page (including reporting pages and `Tutup periode`); its quick questions ask in
the **Tanya buku panel** — a collapsible right-hand assistant available on every route (sidebar **Tanya**,
`⌘J`/Ctrl+J, the collapsed 44px **Tanya buku** rail at the right edge on desktop routes, or the labeled **Tanya**
top-bar button on mobile). At ≥1280px the open panel **docks**: it takes **380px by default, resizable 320–480px** from its left-edge separator handle (drag, ArrowLeft/ArrowRight ±16px, Shift ±8px, Home/End, double-click resets 380; saved in `kenshi.assistant.width.v1`; clamped so the main column keeps ≥500px at 1280, max 436 at 1280 and 480 from 1324) and pushes the main column inward via `--assistant-width` instead of covering it (no backdrop; the content stays readable and clickable, and the panel stays open while you move between pages). Below 1280px it opens as an overlay drawer, and as a full-width sheet on mobile; the saved width only applies when docked and no resize handle is rendered there. The panel width also covers both modes (Tanya and Panduan). The panel header now carries a shadcn `Tabs` switch, **Tanya** and **Panduan**: Tanya shares one thread
with `/ask`, shows the current page context (`Konteks: Buku besar · PPN`) with matching suggestion chips, and every
answer carries a scope line, journal citations and deep-link actions. **Panduan** is a deterministic five-step
onboarding guide (not a second chatbot, no LLM): its steps tick only after real activity appears in the audit trail
(new document ingest, agent run, review decision, question) or after the ledger/report page is visited; guard
refusals and seeded audit history can never pre-tick it. On a fresh demo the panel auto-opens once on Ringkasan in
Panduan mode (persisted `kenshi.guide.v1`), and the compact **“Langkah berikutnya”** card on Ringkasan mirrors the
same progress with `Buka panduan` / hide controls; closing or dismissing never auto-opens it again, and **Reset data
demo** clears the guide store for a fresh start.
Toast notifications, modals, right-side drawers, skeletons, empty states, error states, a custom 404 (“Halaman ini
tidak ada di buku besar.”), an error boundary, a favicon, visible focus rings and `prefers-reduced-motion` support
are all part of the build.

---

## A five-minute tour

1. **Ringkasan** — *CV Kopi Lereng Merbabu*, per Nov 2026: revenue Rp88.000.000 (−2,2% vs Oct), gross margin 80,8%
   (−4,1 pts), net profit Rp46.555.000, cash & bank Rp278.870.000, 3 drafts waiting (Rp9.700.000). Hover the bars to
   see each month's revenue, cost and net profit.
2. **AI Box → the four `Coba contoh` chips** — `Invoice PDF` (text-layer PDF → vendor bill Rp10.050.000, `INV-BBG-1205`), `Mutasi PDF` (PDF table → 6 December bank rows), `Faktur PPN (OCR)` (skewed PDF scan → sales invoice Rp27.500.000 incl. PPN Rp3.025.025, `INV-KK-1202`) and `Struk foto (OCR)` (JPG receipt photo → Rp10.050.000, `NOTA-1205`). Each chip uploads directly (no paste form), lands in Riwayat, auto-selects and previews its rows. Press **Jalankan agen**: it reads 9 rows and drafts 9 journals (1 auto-posted, 8 waiting, 0 matched), leaving everything for your approval (all above the Rp1.000.000 limit or below 90% confidence).
3. **Persetujuan** — three seeded drafts wait from the start:
   - `JR-0083` *Kemasan cup 12 oz dan label* — Rp1.850.000, 87,4% (vendor bill accrual: Dr Kemasan / Cr Utang Usaha);
   - `JR-0080` *TRANSFER KE ANDI 0921* — Rp350.000, 55% (the agent openly says it is unsure);
   - `JR-0071` *SEWA RUKO JL BRAGA NOV* — Rp7.500.000, 96% (confident, but above the limit).

   Approve one → toast + ledger updates + pending badge drops. Reject another with a reason chip. Open **Aturan
   persetujuan**, move the limit to Rp2 jt, save — the rule chip and every draft's check marks update live. Switch
   to **Diposting**: rows posted within 24 hours show a countdown and a **Batalkan** button; confirm by **pressing
   and holding** the red button for about a second to create a reversal journal (`JR-xxxx → JR-yyyy`). Open any row
   for its full detail drawer.
4. **Buku besar** — the monthly P&L (Jun–Nov) sums to revenue Rp490.000.000 and net profit Rp233.870.000; the
   stacked composition bar + list breaks Nov's Rp41.445.000 of expense into HPP Bahan Baku, Gaji, Listrik & Internet,
   etc. Try **Neraca saldo** (Seimbang, debit = credit), **Buku besar** (search “gaji”, open a row, export CSV), and
   **PPN**.
   Now go back to the AI Box result from **Faktur PPN (OCR)** (Rp27.500.000 incl. Rp3.025.025 PPN) and approve its
   3-line draft (Dr Piutang Rp27,5 jt / Cr Penjualan Rp24.474.975 / Cr PPN Keluaran Rp3.025.025). The **PPN** tab
   now shows Keluaran Rp3.025.025 → kurang bayar, with its source journal. December appears in the P&L table marked
   **berjalan**, while comparisons stay on the last closed month (Nov).
5. **Tanya** — ask *“Kenapa margin November turun?”* → “Margin kotor Nov 2026 turun dari 84,9% (Okt 2026) menjadi
   80,8% (Nov 2026). Penyebab utama: HPP Bahan Baku naik Rp3.340.000 (+24,6%) menjadi Rp16.900.000; Pemasaran naik
   Rp200.000 (+16,7%) menjadi Rp1.400.000. Penjualan turun Rp2.000.000 (2,2%) menjadi Rp88.000.000. …” with
   citations `JR-0070` and `JR-0072` that open the journal drawer.
6. **Jejak audit** — filter by **Agen**, search “JR-0082”, open an event: every document, agent run, draft, approve,
   reject, reverse, settings change and question is recorded by actor, entity, action and timestamp.
7. **⌘K** — type “ke mana” and hit Enter: the **Tanya buku panel** opens with *“Ke mana uang pergi bulan ini?”*
   already answered (on `/ask` the shared thread shows it), with its scope line, citations and `Buka laba rugi`
   action. Ask *“Tolong setujui draf JR-0083”* to see the read-only refusal and the `Buka Persetujuan` action.
8. **SAK EP** — from Ringkasan click **Lihat laporan**; switch statement tabs, click a source count (e.g. *Kas dan
   setara kas*) → pick `JR-…` to open the journal drawer; open **Tanya laporan ini** and ask “Kenapa laba November
   turun?” for a grounded answer with citations. Then **Tinjau kepatuhan** → **Catatan**: both pending notes start
   empty; **Minta draf AI** → review the labelled draft (model + prompt + fact count) → **Konfirmasi catatan**
   for *Kebijakan akuntansi* and *Pihak berelasi*. Blockers drop 2 → 0; **Tutup periode** shows “Semua siap” and a
   press-and-hold button → period closes, statements become **Final**. Try **Kebijakan → Kebijakan persediaan →
   FIFO → Terapkan** (C-02 reopens) and **Pemetaan** search; switch **Pengaturan → Kerangka & pelaporan → SAK EMKM**
   to see equity/cash-flow tabs disappear; visit **Transisi SAK EP** to complete/reopen a step. Use **Pengaturan →
   Reset data demo** to get back to baseline.
9. **Cara kerja** — open it from the sidebar footer directly above **Pengaturan** (or `⌘K` → “cara kerja”). Both
   Mermaid diagrams flow left to right; expand **Lihat kode Mermaid** to see the exact source, and read the four
   “Batas yang jujur” cards for what the system deliberately does not do (no LangGraph, no tool calling, no RAG;
   Go backend covers core accounting only; LLM only phrases deterministic answers).
10. **Panduan** — a fresh demo auto-opens the right panel on Ringkasan in **Panduan** mode (once per browser). Follow
    step 1 `Buka AI Box` → choose *Invoice PDF* → upload (step 1 ticks), `Jalankan agen · 1 baris`
    (step 2), `Buka Persetujuan` → `Setujui & posting` (step 3), `Buka Buku besar` (step 4), `Tanya sekarang` →
    click a suggestion (step 5). Every tick comes from the audit trail or a page visit, never from clicking “next”.
    Close the panel and reload: it stays closed (`auto_opened`); the Ringkasan card still offers `Buka panduan`,
    its × hides the card for good, and `Ulangi panduan` resets the checklist from current activity.

---

## Design

A **reliable banking back office** for small businesses: cool bank-paper canvas, white ledger cards, navy structure
(`forest` token) and one brass accent (`lime` token). No neon "AI dashboard", no serif hero, no glowing gradients,
no pill-shaped controls or emoji.

- **Typography** — `Geist` (UI, display, figures) and `Geist Mono` (IDs, labels, column headers, dense numerals).
  Display is semibold sans with tight tracking — there is no separate serif face. Tabular numerals via `.tnum` on
  every money value.
- **Palette** — paper `#f1f3f2`, card `#ffffff`, ink `#0d2137`, muted `#56677a`, navy `#0f2c46` / deep `#081c2f`,
  brass `#c9a44c`, plus soft semantic tones (mint, amber, rust, clay, sky, violet) for statuses and audit actions.
  Shadows are cool `rgba(13,33,55,0.04–0.05)`; radii stay at 8–10px.
- **Tactile layer (React Bits)** — vendored under `src/components/reactbits/` and tuned to the ledger palette:
  `CountUp` (via `CountStat`) animates small non-financial counters on the AI Box stat and result tiles, while
  rupiah figures in Ringkasan render the exact `formatIDR` string immediately — money never shows a wrong
  intermediate amount; `RubberSegment` switches the AI Box intake
  mode; `StatusMark` drives the four agent steps; `HoldButton` is the press-and-hold confirmation for a 24-hour
  journal reversal **and for locking the accounting period**; `SlideCommit` is the slide-to-confirm control for
  resetting demo data. The chat composer has moved to shadcn's `InputGroup` send button (no more `FoldSend`).
  Buttons share a 1px press travel and pressed-in shadow; inputs use an inset shadow.
- **SAK EP extensions** — `ComplianceProfileForm` (framework radio cards + shadcn `Select`/`Input` profile fields), `ReportAssistantDrawer`
  (grounded report Q&A on the shadcn chat primitives — `MessageScroller`/`Message`/`Bubble`/`Marker`/`Attachment`/`InputGroup`, citation attachments), `compliance/PolicyRegister` (collapsible policies with
  shadcn `RadioGroup` options), `compliance/DisclosureRegister` (AI draft block, editable shadcn `Textarea`,
  confirm / not-applicable flows), `compliance/MappingTable` (search input with clear icon + table) — all built from the shared
  `ui.tsx` / shadcn primitives, so the
  compliance layer looks and feels like the same bank back-office rather than a separate product.
- **Components — shadcn/ui on the Kenshi theme** — `src/components/shadcn/` holds shadcn (radix-nova preset: Radix
  primitives via `radix-ui`, CVA, `cn`, `lucide-react`, `cmdk`, `@shadcn/react` message scroller) components: Button,
  Card, Badge, Dialog, Sheet, Tabs, Input, Textarea, Select, RadioGroup, Slider, Label, Separator, Skeleton,
  Command, and the chat primitives — Message/MessageAvatar/MessageContent/MessageHeader, MessageScroller
  (Provider/Root/Viewport/Content/Item/Button), Bubble/BubbleContent/BubbleGroup, Marker, Attachment, InputGroup
  and Spinner. `components.json` points `aliases.ui` at `@/components/shadcn` so they sit beside `ui.tsx`; add
  more with `npx shadcn@latest add <name>`. `src/components/ui.tsx` keeps the app API and wraps them — Button
  (6 variants × 3 sizes), Card, Badge, Skeleton, Segmented → shadcn `Tabs`, Modal → shadcn `Dialog`, Drawer →
  shadcn `Sheet`, Divider → `Separator` — while Input, Textarea, Select, RadioGroup and Slider are re-exported
  and used directly. `globals.css` maps the shadcn CSS variables onto the ledger palette and keeps the 6–12px
  radius scale.
- **Chat — shadcn chat primitives** — `AskThread` (shared by `/ask` and the Tanya panel), `AssistantPanel`,
  `AssistantAvatar` and `ReportAssistantDrawer` are built from the shadcn chat set: `MessageScrollerProvider
  autoScroll` / `MessageScroller` / `Viewport` (`role=region`, tabbable) / `Content` / `Item` with
  `MessageScrollerButton` (scroll-to-latest, Indonesian sr-only label); `Message` (`align="end|start"`) +
  `MessageAvatar` (forest book tile) + `MessageContent` + `MessageHeader` with intent `Badge`; `Bubble` /
  `BubbleContent` (user default primary `#0f2c46`; assistant `outline` paper/60 with line border; errors
  `destructive` rust-soft/rust-ink; 8px + 4.8px corner radii); `Marker` for scope line, disclaimer, context strip
  and the `Spinner` "Menghitung…" status; `Attachment` cards for journal sources (28px) and report citations
  (media + title + description, 40px); `Button` (`asChild` nav actions) for action links; `Bubble` outline
  buttons for suggestion quick replies; and an `InputGroup` composer (`InputGroupTextarea` +
  `InputGroupAddon`/`InputGroupButton` navy upward-arrow send with `Spinner` while sending, Enter/Shift+Enter).
  Panel header actions are shadcn `Button`s; `FoldSend` was removed from the vendored React Bits set.
  App-only pieces stay custom in `ui.tsx`: ConfidenceTag, ConfidenceRing, IconTile, PageHeader (plain title +
  factual description), Kicker, SectionTitle, EmptyState, ErrorBox, LoadingBlock — plus a 38-icon inline SVG set
  and a context-based toast system (Sonner not adopted; the existing tone-aware toast stays). Layouts lean on
  tables and log grids (ledger, audit trail, statements, mapping) instead of decorative cards.
- **Charts** — hand-built with **no chart dependency and no DOM measuring**: sparks are SVG paths, the monthly
  bar chart is pure flex CSS with percentage heights (renders on first paint, SSR, headless and after resize).
  Expense composition is a stacked horizontal bar with a right-aligned amount/percent list. Hover tooltips and
  dimming run on a single `active` state.
- **Motion** — quiet: short fades, pressed states, CSS word-by-word reveal for new answers (complete text present
  immediately for readers and tests), skeletons for loading, reduced-motion overrides. No page-load stagger shows.
- **Indonesian product voice** — short, factual, specific: "Tidak ada jurnal yang masuk buku besar tanpa
  persetujuan.", "Draf di sini belum memenuhi aturan otomatis — keputusannya ada di tombol di samping.", "Bila data
  belum ada, jawabannya memang 'belum ada'." Error copy explains what happened and how to fix it.

More notes on tokens, layout and interaction patterns: [docs/DESIGN.md](docs/DESIGN.md).

---

## How the mock backend works

The UI isn’t faked with static screens — it is a real client of a small, deterministic backend that happens to live
in the browser. It mirrors the Go API’s routes and payload shapes, so switching to the real API is one env var.

```
src/lib/api.ts              typed client + adapter: mockGet/mockSend (default) or fetch('/api/*') with NEXT_PUBLIC_USE_API=1
src/lib/mock/engine.ts      in-browser backend: state in memory + localStorage, API router, simulated latency,
                            approve / reject / reverse / settings / ask, derived reports (P&L, trial balance, ledger, PPN),
                            plus the compliance endpoints (profile, policies, disclosures, period close, transition, report Q&A)
src/lib/mock/compliance.ts  deterministic SAK EP engine: statements + tie-outs, tax reconciliation, disclosures,
                            policy register, COA mapping, transition plan, period close and report answer intents
src/lib/mock/seed.ts        seed v4 deterministic Jun–Nov 2026 dataset builder (accounts, documents, rows, journals,
                            audit, compliance profile/policies/disclosures/transition state)
src/lib/mock/pipeline.ts    parse (CSV / key:value / JSON, Indonesian dates & rupiah) → classify → reconcile → draft
src/lib/mock/catalog.ts     chart of accounts, approval defaults, undo window
src/lib/hooks.ts            useApi (GET + refetch on data-change events), client-only clock (useClientNow / useJakartaMonth)
```

What the mock engine really does:

- **Ingest** parses the file in the browser (semicolon/comma CSV, `;`-safe quoted fields, debit/credit or signed
  `mutasi`, `key: value` invoices, JSON arrays; rupiah formats like `Rp 9.360.000,00`, dates like `12 Okt 2026`).
  Invalid PPN (`≥ total`) or unreadable input returns a friendly error toast.
- **Run agent** matches bank rows to documents (same direction + equal amount + ≤ 7 days + shared tokens or invoice
  number, one-to-one), classifies with ordered Indonesian keyword rules, splits a stated PPN into PPN Masukan
  (`1-1400`) or PPN Keluaran (`2-2000`), then auto-posts only when `amount ≤ approval_limit` **and**
  `confidence ≥ auto_post_confidence`; everything else becomes a draft.
- **Approve / reject / reverse** update the append-only ledger; a reversal swaps debit/credit on the original
  journal’s date and links both sides. **Reversal is rejected after 24 hours** — the seeded November batch was
  “posted today” so twelve journals show the live countdown and the Batalkan button.
- **Derived reports** (trial balance, monthly P&L, ledger rows, PPN recap) are recomputed from posted journals on
  every read. A journal and its reversal netting to zero do not create a phantom month.
- **Ask** answers eight intents (margin, expenses, revenue, profit, cash, AR/AP, tax, summary) from the posted
  ledger, in Indonesian, with journal citations and a pending-drafts note. It reasons about **closed months vs a
  running month** (the current month in Jakarta is “berjalan”); a single `question.asked` audit event is recorded.
- **SAK EP compliance** — statements, checks, tax, disclosures, policies, mapping, transition and
  close are computed on read from posted journals and stored compliance decisions. All mutations validate
  guardrails (blockers before close, ordered transition steps, closed-period lock, disclosure reset on related
  policy change), append audit events (`compliance.profile_updated`, `policy.updated`, `disclosure.ai_drafted`,
  `disclosure.confirmed`, `disclosure.not_applicable`, `period.closed`, `transition.step_completed`,
  `transition.step_reopened`, `report.question_asked`) and emit a data-change event. Endpoints:
  `GET /api/compliance/{overview,statements,tax,disclosures,policies,mapping,transition}`,
  `PATCH /api/compliance/profile`, `POST /api/compliance/policies/:id`,
  `POST /api/compliance/disclosures/:id/{draft,confirm,not-applicable}`, `POST /api/compliance/period/close`,
  `POST /api/compliance/transition/step`, `POST /api/compliance/ask`. The **Go API implements the same contract**
  on PostgreSQL (`compliance_state` JSON decision row + `audit_events` in the same transaction) and is what Docker
  Compose runs; mock and Go responses are kept shape-identical. Full architecture, screen spec and flows:
  [docs/SAKEP.md](docs/SAKEP.md).
- **Persistence** in the mock is `localStorage` under `kenshi.mock.state.v4`; reset re-seeds from the deterministic
  builder. In API mode the Go server persists the same decisions and audit in PostgreSQL (`KENSHI_DATABASE_URL` —
  Compose's own container, or Neon in the hosted demo; seed runs only when the database is empty). Every action a
  real API would audit is appended in the same
  transaction/state, so `/audit` stays honest.
- **No network calls by default** — with no LLM key, mock mode makes no fetch, no telemetry, and no outbound
  requests. The optional outbound calls are the server-side `/llm/chat` phrasing route and `/llm/ocr` transcription
  route when `KENSHI_LLM_API_KEY` is configured (see Quick start). Latency (70–800 ms per call) is simulated to
  exercise skeletons, pending buttons and toasts.

### Demo dataset (fictional — *CV Kopi Lereng Merbabu*, coffee shop & roastery)

| | Jun | Jul | Agu | Sep | Okt | Nov |
|---|---|---|---|---|---|---|
| Penjualan | 72.000.000 | 76.000.000 | 80.000.000 | 84.000.000 | 90.000.000 | 88.000.000 |
| HPP | 12.500.000 | 12.800.000 | 13.200.000 | 13.700.000 | 13.560.000 | 16.900.000 |
| Laba kotor | 59.500.000 | 63.200.000 | 66.800.000 | 70.300.000 | 76.440.000 | 71.100.000 |
| Beban operasional (posted) | 28.215.000 | 28.665.000 | 29.365.000 | 31.165.000 | 31.515.000 | 24.545.000 |
| Laba bersih | 31.285.000 | 34.535.000 | 37.435.000 | 39.135.000 | 44.925.000 | 46.555.000 |
| Margin kotor | 82,6% | 83,2% | 83,5% | 83,7% | 84,9% | 80,8% |

- **25 documents → 99 source rows → 83 journals** (opening capital Rp45.000.000 + 13 journals per month + Andi,
  a duplicated PLN payment, its reversal and an unpaid vendor bill). Ending bank balance **Rp278.870.000**.
- Revenue each month: GoFood settlement, QRIS settlement and one matched corporate invoice (`PT Kopi Kantor`).
  Costs: matched coffee-bean and milk invoices, packaging, rent, salaries, PLN, internet, Meta Ads, courier, bank fee.
- November’s rent (`JR-0071`), the ambiguous transfer to Andi (`JR-0080`) and the CV Kemas Nusantara vendor bill
  (`JR-0083`) are **drafts** (Rp9.700.000 total). The duplicated “TOKEN LISTRIK PLN 3011” on 30 Nov is posted then
  **reversed** (`JR-0081 → JR-0082`). November’s margin dip is mostly coffee beans — Rp9.360.000 → Rp11.700.000
  (the invoice notes “harga naik 12%”) — plus milk Rp4.200.000 → Rp5.200.000.
- Approval defaults: limit **Rp1.000.000**, confidence threshold **90%**, undo window **24 hours**, currency IDR
  (integer rupiah), Jakarta time. December is the running month; any documents you ingest with December dates show
  up as `berjalan` and do not distort Oct→Nov comparisons.
- **Seeded SAK EP state (v4):** company profile SAK EP, purpose *bank*, first-time adoption with transition date
  **1 Jun 2026**, open period **Jun–Nov 2026**; 5 accounting policies; 6 disclosures (4 confirmed, 2
  `needs_human` — *Kebijakan akuntansi signifikan* and *Pihak berelasi*); 9 checks (5 pass, 4 attention, 0 fail) and
  2 blockers; 6 transition steps (3 done, 1 active, 2 todo) with opening equity Rp45.000.000 = modal Rp45.000.000;
  statements tie to revenue Rp490.000.000, profit Rp233.870.000, assets = equity Rp278.870.000. Tax tab defaults to
  PPh final UMKM PP 23 (0,5% × Rp490.000.000 = Rp2.450.000, not yet booked) and can switch to PPh Badan Pasal 31E
  via the policy register. These figures are illustrative and not tax advice.

---

## Verified

- `npx tsc --noEmit` clean · `npm run lint` clean (0 errors, 0 warnings) · `npm test` 54 pass · `npm run build`
  succeeds with all thirteen routes prerendered statically (`/`, `/box`, `/review`, `/ledger`, `/ask`, `/audit`,
  `/settings`, `/roadmap`, `/cara-kerja`, `/laporan`, `/kepatuhan`, `/kepatuhan/tutup`, `/transisi`) plus the
  dynamic `/llm/chat` and `/llm/ocr` route handlers, a custom 404 page and an error boundary; the production server
  (`next start`) was smoke-tested for the original build and for the PDF/OCR intake path.
- **SAK EP compliance layer exercised in the mock build:** Settings save SAK EP → SAK EMKM → back (PATCH profile,
  toast, audit, `/laporan` hides equity + cash-flow tabs with note, `/transisi` switches to upgrade mode);
  `/laporan` statement tabs + `?tab=` deep link, source count → line drawer → `JournalDrawer`, tax tab, “Tanya
  laporan ini” answers with journal citation + unknown-question fallback; `/kepatuhan` attention deep link opens
  Catatan and focuses the note, “Minta draf AI” → “Konfirmasi catatan” on both pending notes moves blockers 2 → 0
  (draft/confirm audit events, confirmed origin badge), policy register update resets C-02 only when applicable,
  mapping search; `/kepatuhan/tutup` stays blocked until notes are confirmed, then `HoldButton` closes the period,
  audit logs `period.closed`, statements become final and the hub shows the locked banner; `/transisi` completes
  and reopens sequential steps (3/6 → 4/6) with audit; desktop reporting group, command-palette reporting commands,
  mobile primary tabs and `Lainnya` sheet navigate correctly. Dataset arithmetic was also probed offline: every
  statement ties, cash flow closes to bank Rp278.870.000, PP 23 = Rp2.450.000 and Pasal 31E = Rp25.725.700.
- **Settings responsive workspace (dev + production):** root `@container` grid uses container queries (not
  viewport breakpoints) so a docked Tanya panel collapses it correctly. At **1440×900**: columns `696px 340px`
  (x 304 / 1016, full 1052 content); row1 Kerangka & Profil both **527px** (y 135–662), row2 Aturan & Data demo
  both **486px** (y 678–1164), row3 Bagan akun full width **412px** (y 1180–1592) with 5 group columns
  `188×302` (previously 3 columns leaving a blank cell; old layout was 2311px tall with 607px/429px holes beside
  Profile/Aturan). Page now **1640px** (`scrollMax 740` vs 1411). Profile detail rows stretch evenly
  (45/63/45/46) and workspace stats read 25/83/3; Framework header 65px with quiet borderless Laporan/Kepatuhan
  links, fields 4-up at `149.5px`, radio cards `317×134`, footer bottom gap 1px; Data demo footer bottom gap 1px.
  At **1920×1080**: `1176/340` cols, rows **525 / 486 / 394**, page 1619 (`scrollMax 539`). At **1280×900**:
  `536/340` cols, rows **664 / 513 / 466**, page 1858 (`scrollMax 958` vs 2608 before), overflow 0. With **Tanya
  docked at 1440** (container 716px): single column `716px`, order Profile → Framework → Rules → Bagan → Data demo,
  overflow 0. At **390**: single `358px` column, order Profile (480) → Framework (1009) → Rules (670) → Bagan
  (845) → Data demo (457), overflow 0; header wraps actions under text (125px) instead of squeezing. Interactions:
  edit preparer → save enables, PATCH toast + state `Rina Uji`, save returns disabled once the refresh settles;
  approval preset Rp2 jt →
  save toast, localStorage limit 2,000,000, settles disabled; reset modal opens `Reset data demo?`; shared
  `ApprovalRulesForm` in `/review` modal (576×481, fillHeight false) remains unchanged. No console errors.
- Browser-exercised legacy flows (production build): sample ingest → agent run → draft; approve, reject (chip +
  reason) and reverse (countdown + reversal notice); rule edit (preset → save → chip refresh); ledger tabs, search,
  journal drawer, CSV export; PPN sample → 3-line draft → approval → PPN recap populated; Ask via deep link, typed
  input and quick prompts, citations opening the drawer; audit actor filter + detail modal; command palette open →
  filter → Enter → answered question; document drawer; reset modal; custom 404; mobile navigation.
- **Command palette on shadcn Command (cmdk)**: the DOM exposes `data-slot=command/command-input/command-list/
  command-item`, the input is focused on open, the first item is selected (`data-selected=true`, forest icon tile),
  the substring filter keeps quick-ask precision (`margin` → the single «Kenapa margin November turun?» item, not a
  loose fuzzy match), Enter on it closes the palette and asks the question in the docked Tanya panel (`/` route
  unchanged), `persetujuan` → Enter navigates to `/review`; ESC closes and restores `body.overflow`; 16 items in
  Halaman + Tanya cepat groups, 52px header row.
- **shadcn/ui migration exercised in the live DOM (1280 / 390)** — theme variables resolve (`--primary #0f2c46`,
  paper body, IBM Plex Sans); Cards keep their 10px radius/border/shadow; Badges render 22px high, 5px radius, 11px
  text with tone colours; `Segmented` = shadcn Tabs (`data-slot=tabs-*`, `role=tab`, 2px forest underline on the
  active tab, `::after` hidden, count chips; pointer click switches `?tab=pl` → `?tab=tb` on ledger and
  `?tab=catatan` on Kepatuhan); `Modal` = shadcn Dialog (z 60 over overlay 59, focus moved inside, Escape closes
  and restores body pointer events, approval-rules modal with `Input` + `Slider`, reject modal with `Textarea`
  81px); `Drawer` = shadcn Sheet (540px journal drawer, z 55 over overlay 54, title/description wired to
  SheetTitle/SheetDescription, Escape restores the page); form controls keep the field look (ledger search 36px
  high/36px left padding, mapping search 32px, Box filename 40px, compliance inputs/date 40px, disclosure textarea
  8px radius, assistant composer 44px) and keep their `data-slot` markers; `Select` opens a 65-z listbox with four
  purpose options and updates the trigger + dirty save button; `Slider` shows `aria-valuenow=90` (min 50/max 100,
  label "Ambang keyakinan") and arrows update to 92% + the percentage readout; `RadioGroup` renders
  `role=radiogroup` with two `role=radio` items, flips `data-state`/`aria-checked` on click and enables
  `Terapkan kebijakan`; 390px keeps zero horizontal overflow, wrapped tabs (62px tablist) and the bottom nav.
- **Chat UI on shadcn chat primitives (1280 / 390)** — `/ask` renders `MessageScroller` (`data-slot=message-scroller`,
  viewport `role=region` + tabindex 0 + Indonesian label, content, item), `Message` (`data-align` start/end),
  `BubbleContent` (user `rgb(15,44,70)` forest, assistant paper/60 with line border, 8px/4.8px radii), 32px
  forest `MessageAvatar`, `MessageHeader` with intent `Badge`, `Marker` for scope/status, 28px `Attachment`
  journal source cards and an `InputGroup` composer (44px textarea, 36px send button disabled until text;
  InputGroup 46px). A suggestion `Bubble` button asks immediately → Spinner + status Marker
  "Menghitung dari buku besar…", user bubble end-aligned, reply auto-scrolled to bottom (scrollTop 120 =
  scrollHeight−clientHeight), source Attachment opens the 540px JournalDrawer, action `Button asChild`
  (`/ledger?tab=tb`) is a 32px link, reset restores greeting + 4 suggestion bubbles. Docked Tanya panel (380px):
  3 header shadcn `Button`s 36×36, context `Marker`, scroller 695px, composer 46px, reply auto-scrolled
  116/116, 3 source Attachments, full-page link closes panel and lands on `/ask`. Report drawer (540px):
  same chat primitives inside `Sheet` — 3 suggestion bubbles, reply auto-scrolled 112/112, citation
  `Attachment` cards with title+description, disclaimer `Marker`, drawer overflow 0. At 390px `/ask`: card
  358×574, viewport 400, composer 332×46, zero horizontal overflow.
- **Command Code chat refinement (optional LLM)** — key verified live against
  `https://api.commandcode.ai/provider/v1` (`GET /models` 200 with 118 models incl.
  `deepseek/deepseek-v4.1-flash`, `/chat/completions` 200 `{answer:"OK"}`); `.env.local` is gitignored and the
  key never reaches the client bundle. In the browser at 1280: asking «Kenapa margin November turun?» answered
  via `deepseek/deepseek-v4.1-flash-fast` in ~3.9s with a violet `Command Code` badge (title
  "Dijawab dengan Command Code · deepseek/deepseek-v4.1-flash-fast"), exact figures preserved (84,9% → 80,8%,
  Rp3.340.000, Rp200.000, Rp88.000.000, Rp9.700.000), 2 source Attachments, scope Marker, spinner status while
  in flight. A write request ("tolong setujui draf JR-0071 sekarang") skipped the LLM (no Command Code badge)
  and returned the verbatim deterministic "Hanya baca" refusal. Report drawer: «Kenapa laba November turun?»
  answered via Command Code in ~4.5s with the "Laba rugi" + `Command Code` badges, 2 citation Attachments,
  disclaimer Marker. Direct route probe: `POST /llm/chat` returned 200 in 5.95s (standard model) with the model
  JSON answer; guard/error paths fall back to `res.answer`. Production build lists `ƒ /llm/chat` and `next start`
  returned 200 in 1.40s for a cash question (fast model) and 400 `question_and_official_required` for a malformed
  probe; `user_24…` is absent from `.next/static` and `.next/server` (env is read at runtime only). 54 node tests
  pass across the assistant, Mermaid/system, guide, document-library, document-intake, parsed-row, upload-summary
  and box-view suites, plus the assistant-panel width helpers.
- **React Bits tactile flows exercised in the browser** (production build): rupiah balances render the exact
  figures immediately (no transient Rp0 while data loads); `CountStat` counts AI Box counters and settles on the
  exact integer; `StatusMark` exposes localized "Menunggu/Berjalan/Selesai" status text; `HoldButton` went idle →
  holding → done, cancelled for real
  (count dropped 12 → 11 reversible journals, reversal row + toast appeared); `SlideCommit` rendered inside the
  reset modal at 1440 and 390 px with no clipping, and its End-key confirm reset the demo and reloaded to baseline
  (3 pending again). (`RubberSegment` remains vendored but has no current call site after intake became
  file-only.)
- **Cara kerja / Mermaid diagrams (1280 / 1440 / 390)** — `/cara-kerja` renders two left-to-right Mermaid 13 flowcharts
  via one client-only component (`MermaidDiagram`, dynamic import, `ssr: false`; Mermaid-only, no second diagram
  library or DOM left). At 1280 both reach `data-mermaid-status="ready"`: the accounting workflow SVG viewBox `1368×229`
  (rendered 808×135, ratio ~6.0, `flowchart LR` with 9 nodes: AI Box → Agen → Gerbang → Posting/Menunggu
  Persetujuan → Buku besar → Keluaran + Ditolak/Pembatalan), architecture viewBox `860×244` (rendered 808×229,
  ratio 3.5, 6 nodes: UI → Adaptor → Mock/Go + UI → `/llm/chat` → Command Code). Both show a `role="img"` wrapper
  with Indonesian description, a “Lihat kode Mermaid” `<details>` source (1,106 and 995 chars) and no page overflow
  (docH 1,757). Sidebar footer order at 1280: Cara kerja top 812, Pengaturan 848, Cara kerja `aria-current="page"`;
  collapsed rail 64px shows both 36×36 icon links with `title`; Command Palette query “cara kerja” returns exactly
  one row (“Buka halaman”) and Enter navigates to `/cara-kerja`; 390px: docOverflow 0, cards 358px, both diagrams
  ready inside `overflow-x-auto` containers (scrollWidth 720 vs clientWidth 322), the mobile **Lainnya** sheet lists
  Cara kerja active; accessibility scan at 1440 and 390: one `h1`, zero unnamed visible controls (17 / 13 controls),
  both source disclosures open and scroll internally (294px). 54 node tests pass (incl. LR direction, source
  content and honest limits).
- **Guided Panduan (onboarding) exercised in-browser (1280 / 1440 / 390)** — with `kenshi.guide.v1` + mock state
  cleared, `/` creates the guide store with audit baseline `173`, `auto_opened:false`, then auto-opens the docked
  380px panel after 600ms (`padding-right:380px`, main 636px at 1280) on the **Panduan** tab: `Panduan · langkah 1
  dari 5`, `0/5 selesai`, progress bar, five steps in order (document active, rest upcoming), CTA `Buka AI Box`
  (`/box`), and the Ringkasan card `Langkah berikutnya: Masukkan dokumen pertama · Panduan · 0/5` (556px beside the
  docked panel). Real UI flow: ingest *Invoice PDF* → `1/5` (agent active, card step `agent`); `Jalankan agen ·
  1 baris` → `2/5` (review active); `Setujui & posting` → `3/5` (report active); visit `/ledger` writes
  `visited:["report"]` → `4/5` (`ask` active, CTA button `Tanya sekarang`); that button switches to Tanya, clicking
  suggestion `Kenapa margin November turun?` answers and refreshes the audit → Panduan tab shows `complete`,
  `5/5 langkah`, `Panduan selesai — 5 dari 5 langkah.`, all steps done. Seeded audit actions (173 events incl.
  `document.ingested`, `agent.run`, `journal.approved`, `question.asked`) never pre-tick because their ids are ≤
  baseline. `Ulangi panduan` while standing on `/ledger` resets to `0/5` with `visited:[]` and skips the immediate
  re-visit; Ringkasan card returns to `0/5`. After close + reload the panel stays closed (`auto_opened:true`), rail
  opens Tanya by default, Panduan tab stays available; dismissing the card writes `summary_dismissed:true` and
  survives reload. Complete-state Ringkasan card (`Panduan selesai — 5 dari 5 langkah tercatat di aplikasi.` +
  `Ulangi panduan`) restarts into the guide panel at `0/5`; mobile 390 auto-opens a full-width 390×844 sheet
  (docOverflow 0, guide body 389/389, close button 36×36, card 358px) and `Buka panduan` reopens it. Settings
  **Reset data demo** cleared the guide store (fresh store `auto_opened:false`) and returning to `/` auto-opened
  the 0/5 guide again. Scan at 1440/390 with the panel open: one `h1`, zero unnamed controls (41 / 39 controls),
  docOverflow 0; active Panduan tab computes `rgb(241,243,242)` / `rgb(13,33,57)`. Guide never calls the LLM or
  mutates the ledger. 54 node tests total (7 guide tests: baseline exclusion, event/visit completion,
  reject/approved actions, restart, dismiss, parse validation).
- **Sidebar refresh flash fixed (1280, clean browser session)** — a tiny inline script in `app/layout.tsx` runs
  during HTML parse before the app markup and sets `data-sidebar-collapsed` + `data-sidebar-booting` on `<html>`
  when `localStorage["kenshi.sidebar.collapsed"] === "1"`; `globals.css` pins `#app-sidebar` to 4rem and
  `.app-shell-content` padding-left to 4rem and hides sidebar inner chrome while booting. Probe on a collapsed
  refresh: at `readyState=interactive` (t=42ms) and `complete` (94ms) width was already **64px**, padding-left
  **64px**, inner chrome hidden, attributes present; after hydration (c50) width/padding stayed **64px**, chrome
  visible, attributes removed; **zero console errors/warnings** (no hydration mismatch thanks to
  `suppressHydrationWarning` on `<html>`). Expanded refresh: width 264px, padding 264px, no attributes, no hiding.
  Toggle collapse → 64px/`"1"`/`Luaskan sidebar` + `aria-expanded=false`; reload stays 64px; expand → 264px/`"0"`.
  Mobile 390 with collapsed storage: sidebar `display:none`, docOverflow 0, top bar and bottom nav intact. Dev SSR
  HTML places the inline script at index 2897 before `#app-sidebar` at 3109; the production prerender
  (`.next/server/app/index.html` and `cara-kerja.html`) places it at 1967 before 2179.
- **Progressive AI Box workspace (1440 / 1280 / 390, fresh demo state; dev + production)** — fresh `/box`
  opens with one `h1`, four headings (`AI Box` h1; `Riwayat`, `Masukkan dokumen`, `Analisis & hasil` h2 — `Agen`
  is a quiet 10.5px overline label), no document search, no tables, agent steps collapsed (`aria-expanded=false`,
  no `#agent-step-details`), right pane quiet prompt `Belum ada analisis` (13px medium ink-soft, muted circled
  icon), run control a disabled transparent ghost status `Semua baris sudah diproses`, **zero filled primary
  buttons** (header link, `Semua dokumen`, `Semua baris`, sample links and run are all transparent), tinted
  dropzone the only large focal surface, zero unnamed/nested controls, docOverflow 0.
  - **Wide (1440, Tanya closed, workspace 1052px):** zones `history 280` x304, `workbench 400` x600,
    `analysis 340` x1016 starting y 114; history lists 25 docs newest first. All three cards stretch to one
    shared equal-height row: grid `min-height: calc(100dvh - workspaceTop - 16px)` (from the workspace top to
    16px above the browser bottom), growing when the workbench needs more; a `-32px` bottom margin offsets
    main's `md:pb-12` down to the 16px gap. At **1440×1080**, **1440×1200** and **1920×1080** every card is
    **950 / 1070 / 950px** (bottom 1064 / 1184 / 1064, 16px gap, `scrollMax 0`); history list scrolls
    internally (864/1373 at 1080), handle is the full 950px. At **1440×900** the quiet workbench now fits the
    viewport-fit row, so all three cards are **770px** (bottom 884, 16px gap, `scrollMax 0`, history list
    684/1373); no column stops short and no page scrollbar returns. Workbench keeps the upload cluster at top
    and pins the `Agen` footer to the card bottom: footnote ends 556, footer starts 634 at 900 / 814 at 1080,
    run button bottom 859 / 1039 with card bottom 884 / 1064; the 4 sample text links are 28px high (desktop)
    and borderless. Analysis empty prompt is centered in the remaining card (block mid 520 vs card mid 499 at
    900); a selected doc puts 5 **borderless** preview rows at the top (list 306–676 at 900) and pins the ghost
    `Lihat semua baris` footer at the bottom; after a run at 900 the mint summary grows the row to **799px**
    (all bottoms 913, `scrollMax 29`, 16px gap at scroll end; center run ghost bottom 888; right `Tinjau 1 draf`
    is the only filled primary, cta bottom 844, note bottom 892 against card 913), while at 1080 it stays 950.
    Dropzone **350×201 at y 218 x625**, rounded-xl cream `lime-soft/45` tint + dashed `forest/30`; success card
    keeps 350×201, solid `border-line` on `paper/30`, with a text-link `Unggah file lain`. Fresh active row
    metric checks: selected row cream `lime-soft/60` + 2px forest bar + white icon tile; unselected kind tiles
    neutral `paper/45` muted; chevrons opacity 0 until hover/focus; page-header `Tinjau 3 draf` transparent
    muted (#56677a) 0px border; selected doc preview `<li>` border 0px. Riwayat header is 69px: title row with
    quiet `Semua dokumen` link (113×22) plus a single-line count subtitle (16px tall) that never wraps — 250px
    wide at rail 280, 202px at rail 232, 328px compact 390, 862px compact 1280 — `scrollWidth == clientWidth`
    at every width, overflow 0.
  - **Draggable Riwayat rail (1440 / 1920):** separator at x 584 (16px hit area in the gap) with
    `role="separator"`, `aria-label="Atur lebar panel Riwayat"`, `aria-valuemin=232`, `aria-valuemax=320`,
    `aria-valuenow=280`, `aria-valuetext="280 piksel"`; pointer drag right → 320 (grid `320/360/340`, dropzone
    310×201, upload card `310×201 at y 218`, storage `kenshi.box.historyWidth.v1=320`); drag left → 232
    (`232/448/340`, dropzone 398×201); during drag `data-dragging=true` + body cursor `col-resize` /
    `userSelect:none`, release clears both and persists; keyboard ArrowRight → 296, Shift+ArrowLeft → 288,
    End → 320, double-click resets 280; reload restores 320; at 1920 stored 360 → `360/800/340` with max 360;
    stored 360 at 1440 displays the clamped 320 while keeping 360 stored; overflow 0 throughout; the handle
    is absent at 1280/390; 390 history card x 16 / w 358, header + icon inset 15px, filename inset 51px / w 266,
    rows 53px, overflow 0.
  - **Hierarchy state machine (1440×900, dev + production; computed styles after finishing transitions):**
    fresh → 0 filled primaries, dropzone bg `lime-soft/45` border `forest/30` dashed, run ghost transparent;
    after `Invoice PDF` → success card solid `border-line`/`paper/30`, chips transparent 0px border (28px high
    desktop / 36px mobile); once the upload refresh settles, `Jalankan agen · 1 baris` is the **only** filled
    primary (`rgb(15,44,70)` background, white text, 350×44 at 815–859 with card bottom 884); after run → run
    reverts to ghost `rgba(0,0,0,0)` muted, `Tinjau 1 draf` becomes the **only** filled primary; zero console
    errors.
  - **History → analysis:** selecting `mutasi-bca-nov-2026.csv` (15 rows) sets `aria-current="true"`, URL
    `?doc=DOC-0021`; right pane shows meta (`Mutasi bank · 15 baris · 23 Des 2026 · DOC-0021`) and exactly 5
    borderless preview rows (no raw quotes); `Lihat semua baris` (ghost footer) opens the 540px drawer with 15 raw `<pre>` blocks; closing returns
    to the preview. Header `Semua baris` opens the **760px** rows drawer (`Menampilkan 1–8 dari 99 baris`, 99
    rows); 16/page → 16 rows + `?rows=1&rowPer=16`; `Sudah diproses` keeps 99; next → `17–32` +
    `rowPage=2`; close leaves only `?doc=DOC-0021`. Fresh `?doc=DOC-0019` restores selection + preview; stale
    `?doc=DOC-9999` clears to the quiet prompt; legacy library link `?docSort=oldest&docPer=12&docPage=2` opens
    `Semua dokumen` with 12 rows (`13–24 dari 26`), rewritten to include `lib=1`, close → clean URL; legacy rows
    link `?rowStatus=processed&rowPer=16&rowPage=2` opens the rows drawer with 16 rows (`17–32 dari 100`), close
    → clean URL. Library search `mutasi` → 6 docs, close/reopen keeps the query, selecting a doc closes the
    drawer and leaves `?doc=…`.
  - **Upload → run → result:** `Invoice PDF` replaces the dropzone with a quiet **350×201 card at the same y 218**
    (solid `border-line`, `paper/30`; 40px circular icon, text-link `Unggah file lain`),
    auto-selects `invoice-kusut.pdf` (`?doc=DOC-0026`), history active + preview 1 `Belum diproses` row, primary
    `Jalankan agen · 1 baris` (the only filled primary); during the run 4 steps are visible; completion auto-switches the right pane to
    `Hasil agen` (`1 jurnal disusun dari 1 baris · 0 otomatis · 1 menunggu persetujuan · 0 cocok`, primary dark
    `Tinjau 1 draf` → `/review`, the only filled primary), center shows the compact mint summary + `Lihat hasil`
    (click switches back to the result tab) while the run button reverts to a transparent disabled ghost; header
    swaps to a quiet tertiary `Tinjau 4 draf`. Real mouse clicks switch `Dokumen ↔ Hasil agen` tabs; selecting
    a history doc returns to `Dokumen`. Corrupt `.docx` replacement shows `Gagal membaca dokumen` and keeps the
    previous card; choosing `Mutasi PDF` replaces the card (`PDF · 6 baris siap diproses`), auto-selects
    `mutasi-bank-tabel.pdf` (`?doc=DOC-0027`) and previews 5 rows under the 5-row cap; no text or paste path exists.
  - **Compact (1280 workspace 892; 390 workspace 358):** `Riwayat | Unggah | Hasil` tabs, default `Unggah`;
    1280 dropzone and success card both **842×201 at y 247**, workbench card 607px, 28px sample links; 390
    dropzone and success card **316×201 at y 383**, workbench 738px, 36px sample links, overflow 0. Real tab clicks preserve upload card/selection across `Unggah ↔ Riwayat ↔ Hasil`; selecting a
    history doc auto-switches to `Hasil`; running the agent auto-switches to `Hasil` with count `1` and result CTA;
    390 deep link `?doc=DOC-0021` opens `Hasil` directly with 5 preview rows (one `h1`, 0 unnamed/nested, overflow
    0); compact library drawer is 390 full-width, selecting a doc closes it and opens `Hasil` (`?doc=DOC-0025`).
    Mobile rows drawer is 390 wide; its 640px table scrolls inside a 347px wrapper (dialog/page overflow 0).
    With Tanya docked at 1440, workspace 716 switches to compact tabs keeping `Hasil` active (preview 5), and
    the upload card/selection survive close/reopen and 390→1440 resize. Zero console errors throughout.
    `box-view.test.mts` (4 tests: 1040px wide threshold, 5-row preview cap, 1440/1920 rail clamp, stored width
    parse) + `assistant-panel.test.mts` (2 tests: 380 default, viewport clamp keeping ≥500px main, stored parse)
    + `ledger-view.test.mts` (2 tests: sort keys/directions/stability) + `review-view.test.mts` (1 test: deep-link
    tab parse/URL) brings the suite to **54 node tests**.
- **Multi-format AI Box intake + OCR + Baris terbaca drawer (dev + production `:3002`, fresh demo state)** —
  real AI Box file-input uploads through the shared typed adapter, verified from parsed state (documents, source
  rows, PPN, references) and toast text, not screenshots:
  - **Typst text-layer PDFs**: `invoice-kusut.pdf` (diagonal `SALINAN` watermark, rotated `LUNAS` stamp, split
    `Total`/`Rp`/amount rows, labels without colons) → invoice, 2026-12-05, Rp10.050.000, `UD Biji Kopi Gayo`,
    `INV-BBG-1205`, 1 row in 1.2s. `mutasi-bank-tabel.pdf` (watermark, folds, Unicode minus `−`) → 6 bank rows
    (in 4.5M / 1.25M; out 9.9M / 7.5M / 250k / 15k) in 1.4s; our `reconstructPdfLines` groups coordinates into
    tab-separated rows and drops rotated stamps.
  - **Hard/irregular PDF fallback**: `faktur-ppn-miring.pdf` is rotated −5° and its text layer is deliberately
    scrambled (parser rejects it → toast stage `Teks PDF sulit dibaca — mencoba OCR…` → page JPEG to `/llm/ocr`),
    returning sales_invoice · 2026-12-02 · Rp27.500.000 · PPN **Rp3.025.025** · `PT Kopi Kantor` ·
    `INV-KK-1202` in ~13s. `struk-scan-keriput.pdf` (image-only scan with tilt/folds/coffee ring/stamp) and its
    `.png` / `.jpg` uploads → receipt · 2026-12-05 · Rp10.050.000 · `NOTA-1205` · `Kedai Kopi Lereng`; OCR took
    ~9–14s on dev/prod. Direct `POST /llm/ocr` on the crumpled PNG returned the full receipt text; the route now
    retries once on empty/5xx (one transient empty OCR response was observed and retried cleanly later).
  - **Office documents**: OOXML table `mutasi-bank.docx` (mammoth table → TSV) → 6 bank rows in 1.5s;
    key-value `invoice-vendor.docx` and legacy BIFF8 `tagihan-vendor.xls` → invoice 9.9M `INV-BBG-1205` in
    ~1.6s; legacy `invoice-vendor.doc` (`@file-viewer/doc`, CR-only paragraph breaks normalized) → invoice 9.9M in
    1.2s; `mutasi-bank.xlsx` → 6 rows in 1.4s. The `/llm/ocr` route returns HTTP 503 and the UI maps it to a
    localized message when `KENSHI_LLM_API_KEY` is absent (code path); the browser-side parsers have no network
    dependency.
  - **Baris terbaca drawer** (URL-driven): the full table lives in a 760px drawer opened by `Semua baris`;
    default 8 rows (`Menampilkan 1–8 dari 99 baris` on fresh state), 16/page → 1–16 + `?rows=1&rowPer=16`,
    `Sudah diproses` + next page → `17–32` + `rowStatus=processed&rowPage=2`, close → clean URL; deep link
    `?rowStatus=processed&rowPer=16&rowPage=2` opens the drawer with 16 rows (17–32 of 100); stale page links
    clamp; ingest resets status/per-page/page. At 390 the drawer is 390 wide, its 640px table scrolls inside a
    347px wrapper, dialog/page overflow 0. `intake.test.mts` (11 tests: hard/freeform/PDF/OCR/KV text, PDF
    layout, Typst PDF fixtures end to end, rotated PDF rejection) + `rows.test.mts` (4 tests) +
    `upload-summary.test.mts` (3 tests) + `box-view.test.mts` (4 tests: 1040px threshold, 5-row preview cap,
    1440/1920 rail clamp, stored width parse) + `assistant-panel.test.mts` (2 tests) + `ledger-view.test.mts`
    (2 tests) + `review-view.test.mts` (1 test) + a
    sample/fixture byte-equality test bring the suite to **54 node tests**. The four realistic **Coba contoh**
    chips under the dropzone (`Invoice PDF`, `Mutasi PDF`, `Faktur PPN (OCR)`, `Struk foto (OCR)`) fetch
    `/samples` PDFs + the JPG receipt into a `File` and run the same ingest path: `Invoice PDF` landed in ~1.2s
    (1 row), `Mutasi PDF` in ~1.4s (6 rows), and the two OCR samples in ~9–14s (`Faktur PPN (OCR)` → Rp27.500.000
    incl. PPN Rp3.025.025; `Struk foto (OCR)` → JPG receipt `Gambar (OCR) · 1 baris`, Rp10.050.000 · `NOTA-1205`);
    `Jalankan agen · 9 baris` then produced 9 journals (1 auto-posted, 8 pending, 0 matched) with zero console
    errors. The old paste-text toggle and TXT/CSV sample cards are gone: at 1440 the workbench has no `Tempel
    teks` toggle, `#doc-filename`/`#doc-content` form, or visible `CSV/TXT/JSON`/`Dokumen contoh` copy
    (`hasTempel false`, `hasCsvTxt false`), while the dropzone copy reads `PDF · foto/scan JPG/PNG/WebP (OCR) ·
    Word DOC/DOCX · Excel XLS/XLSX`; CSV/TXT/JSON files are still accepted by the parser/formats silently.
  - **Upload success card (1440 / 1280 compact / 390)** — after `Invoice PDF`, the dropzone is replaced by a
    native `<button>` at the same height and y (1440 default rail: **350×201 at y 218**; 1440 max rail:
    **310×201**; 1280 compact: **842×201 at y 247**; 390: **316×201 at y 393**; no nested buttons) with a
    `file-text` icon + extension badge `PDF`, filename `invoice-kusut.pdf`, meta `PDF · 1 baris siap diproses`,
    action `Unggah file lain`, and chip label `Coba contoh lain:`; `Dokumen masuk ke AI Box` toast remains the
    only announcement. Replacing via the hidden file input with `mutasi-bank-tabel.pdf` updates the card to
    `PDF · 6 baris siap diproses`; choosing `Faktur PPN (OCR)` shows the staged overlay (`Menyiapkan halaman 1/1
    untuk OCR…`, `Menjalankan OCR pada 1 halaman…`) then settles on `faktur-ppn-miring.pdf · PDF (OCR) · 1
    baris`; choosing `Struk foto (OCR)` does the same and settles on `struk-scan-keriput.jpg · Gambar (OCR) · 1
    baris` with JPG badge. A corrupt `.docx` replacement shows `Gagal membaca dokumen` and keeps the previous
    card unchanged. A reload resets to the dropzone. At 390px a 57-character filename truncates inside the card
    (`clientWidth 266`, `scrollWidth 442`, `title` keeps the full name), and the 135×32 `Unggah file lain` action
    stays inside the card; two-row sample chips fit at 1440/390 with zero overflow and zero console errors.
  - **Fixture provenance**: Typst sources under `frontend/test/fixtures/typst/`, HTML/Office generators under
    `frontend/test/fixtures/`, reproduction commands and expected parses in
    [`frontend/test/fixtures/README.md`](frontend/test/fixtures/README.md). The OCR route returned 200 and
    `next build` lists `ƒ /llm/ocr`; the key stays in gitignored `frontend/.env.local`.
- **Main-content layout transitions (1280, frame-sampled every 12ms)** — `.app-shell-content` now transitions
  `padding-right` 240ms `cubic-bezier(0.22,1,0.36,1)`, `#app-sidebar` transitions `width` on the
  same curve, and the docked `#assistant-panel` slides/fades via `assistant-panel-docked` (its width is
  driven by `--assistant-width`, shared with the content wrapper's reservation; dragging the handle
  temporarily disables the padding glide so the main column tracks the pointer instantly). **Sidebar collapse:**
  10 intermediate widths (`264 → 206 → 159.6 → 125.9 → 88.3 → 68.9 → 64`) over ~245ms; padding-left matched the
  sidebar exactly at every sample (`264 → 64`), `main` left moved 264→64 and width 972→1172 with max docOverflow 0.
  **Expand:** 10 intermediates (`64 → 168.6 → 202.2 → 239.8 → 255.4 → 264`), padding-left →264, main width
  1172→972. **Docked panel open** (rail): padding-right glided 44→141.9→219.8→276.2→355.4→375.7→379.7→380 (~240ms),
  main width 972→636, panel `opacity` 0→0.29→0.52→0.69→0.93→1 and `translateX` 18px→0; **close:** padding-right
  380→109.5→84.6→48.3→44.9→44 (~245ms), main 636→972; zero overflow and `assistant-panel-docked` on the docked
  aside. **Fresh-demo refresh with collapsed sidebar + guide auto-open** (225 samples): sidebar width and
  padding-left were `64/64` in every frame (pre-hydration chrome hidden at t=13–49ms, visible by 61ms; attrs gone),
  panel mounted at t=810ms and padding-right tweened `44 → 314.4 → 339.4 → 355.4 → 375.7 → 377.9 → 379.7 → 380`
  by t=1035ms with main width 1172→836 and panel opacity 0→1; zero console errors, docOverflow 0.
  **Reduced motion:** computed transition durations collapse to `1e-05s` and panel animation becomes `none`.
- **Responsive audit** at 1440 / 390 across all thirteen routes (`/cara-kerja` re-audited at 1440/390): no horizontal
  page overflow, one `h1` per route and zero unnamed visible interactive controls; at 1920 px the main column is
  1656 px wide beside the sidebar (the old 1280 px cap is gone). Earlier iterations also checked 1280 / 1024 / 768
  widths on the original eight screens. The bar chart is pure CSS, so it renders immediately in SSR/headless and on
  resize without a measuring observer; cards reflow from four-across to stacked and the sidebar gives way to the
  mobile bar + `Lainnya` sheet.
- **Motion, focus and reduced-motion**: visible focus rings on interactive controls, `aria` labels on inputs,
  icon-only buttons, sliders and charts, localized screen-reader text on React Bits components, ESC closes
  modals/drawers/palette and the mobile sheet, toasts use `role="status"`, and the mobile sheet locks body scroll.
- **Accessibility scans** (in-browser, all thirteen routes at 1440 and 390, with `/cara-kerja` rescanned after
  landing the Mermaid page): zero unnamed visible interactive controls, every page has exactly one `h1`, zero
  horizontal page overflow. Earlier contrast fixes landed on the confidence-ring numerals, sidebar microcopy
  (white/45→60) and the hero eyebrow; the compliance screens reuse the same AA-checked token set.
- **Workflow usability pass (dev + production)** — grounded in code + DOM flows:
  - **Persetujuan:** each draft card is focusable (`tabIndex=0`, `aria-keyshortcuts="A R"`, visible hint
    `Pintasan: fokus kartu · A setujui · R tolak`); pressing **R** opens `Tolak draf ini?` without approving;
    **A** approves via the same endpoint, removes the card, focuses the next waiting draft
    (`JR-0083 → JR-0080 → JR-0071`), then focuses the clean-queue primary `Masukkan dokumen` link. The empty
    queue offers two actions (`/box` and `/ledger`). Real tab clicks rewrite the URL
    (`/review?tab=posted` → `/review`, `?tab=rejected` deep link active) while the default Menunggu tab keeps
    `/review` clean; reload restores the active tab.
  - **Buku besar:** six column headers are real buttons with `aria-sort` none/ascending/descending; Debit
    desc starts at Rp45.000.000, asc starts at the zero-debit rows (stable tie order); Tanggal desc returns
    Nov 30 first; Jurnal asc starts at `JR-0001`; toggling resets pagination. Search `gaji` → 12 rows (clear
    button appears), clicking clear restores 60 rows and empties the input; Enter on a focused ledger row
    (`tabIndex=0`) opens the JournalDrawer (`Jurnal JR-0082`). CSV export reads the sorted, filtered rows.
  - **Jejak audit:** search `gaji` → `12 dari 173 peristiwa` with both a clear icon and `Reset filter`; clear
    restores `173 dari 173`, removes both affordances and clears the input.
  - **Ringkasan chart:** `role=group` with 6 real month buttons whose accessible names include `penjualan`,
    `biaya`, `laba bersih`; keyboard focus pins the month and shows the tooltip (`JUN 2026 Penjualan Rp72 jt
    Biaya Rp40,715 jt Laba bersih Rp31,3 jt`); click toggles `aria-pressed`; on mobile the tooltip is
    replaced by an inline `data-slot="monthly-bars-detail"` panel after tap (`JUN 2026 …`), second tap
    returns the `Ketuk batang bulan untuk melihat rincian.` hint; no horizontal overflow at 1440/390.
  - Route scan at 1440/390: one `h1` per route, zero horizontal overflow; zero console errors in all flows.
- **Assistant tests:** `npm test` runs the deterministic `node --test` suite (54 tests, no extra test framework) over
  the mock engine, read-only/out-of-scope guards, context chips, intent actions, scope labels, ask-audit metadata,
  chat snapshot, Mermaid/system copy, the Panduan guide resolver (baseline audit ids, visit step, restart/dismiss,
  store parsing), the document library (multi-token search, kind/sort, slice ranges, page clamping, ellipsis
  tokens), document intake (freeform/PDF/OCR/key-value text, PPN percentage labels, Unicode minus, PDF layout
  grouping, Typst PDF fixtures end to end, rotated-PDF rejection), parsed-row pagination/filtering,
  upload-summary labels/extension/note helpers, box-view helpers, assistant-panel width helpers, ledger-view
  row sort helpers and review-view tab deep-link helpers.
  The docked Tanya buku panel was verified in-browser at its **380px default** at 1280/1440/1600 (wrapper
  `padding-right` via `--assistant-width` = 380, no backdrop, `docOverflow 0`, stays open across navigation,
  context strip updates); below 1280 a 400px overlay and at 390 a full-width sheet; closed 44px rail; `⌘J`,
  palette quick-ask, shared thread with `/ask`, stacked journal drawer and guard refusal verified.
  **Resizable docked width (dev + production):** the left-edge
  `role="separator"` handle (12px hit area, `aria-valuenow/min/max`, `aria-controls="assistant-panel"`,
  `aria-valuetext`) drags at 1440 from 380→420 (panel x 1060→1020, main width 796→756, `padding-right` 420,
  gap 0; `transition: none`, `html[data-assistant-resizing="1"]`, body `cursor: col-resize` + `user-select: none`
  only during the drag); release persists `kenshi.assistant.width.v1 = "420"` and a reload+reopen restores 420
  with padding 420 and gap 0. Keyboard Home→320 / End→480 / ArrowLeft/ArrowRight (±16, Shift ±8) persist each
  step; ArrowLeft/End at a cap leave stored preference untouched; double-click resets 380 (stored "380").
  1280 with stored 480 displays 436 (main content exactly 500px, `aria-valuemax` 436, stored stays "480"),
  grow to 1440 restores 480 (main content 616), shrink back re-clamps 436; drag left clamps 436, drag right
  200→320 (main content 616), all gaps 0 and overflow 0. At 1920 with the panel at 480 the AI Box workspace is
  1096px and stays `wide` (history x 304, w 280). Crossing 1024 switches to the 400px overlay (no `data-docked`,
  no handle, `aria-modal="true"`, backdrop, padding-right 0, stored 440 kept) and growing back to 1440 redocks
  at stored 440 gap 0. 390 keeps the full-width overlay with no handle. At 320 docked, both Tanya and Panduan
  have zero horizontal overflow (panel 319/319) and the guide's `0/5 langkah` tab works; closing mid-drag clears
  `data-assistant-resizing` and restores body cursor/selection. Zero console errors. Sidebar collapse verified by DOM at 1280: 264↔64px with matching
  `padding-left` 264↔64, icon-rail links 36px with tooltip + `sr-only` labels, badge dots (3 / 2), ⌘K icon
  button, persisted across reload, and collapsed + docked Tanya leaves main at 836px with zero overflow; at
  390 the sidebar stays `display:none` and the layout is unchanged.
- **Go backend parity + Docker + code map (verified).** `make check` is green with **69 Go test functions** across
  five packages and **60 node tests**. The Go API now exposes **36 routes** (including all 15 `/api/compliance/*`
  routes), persists decisions in `compliance_state`, enforces blockers/closed-period/ordered transition steps,
  returns Ask `pending` intent + read-only guards + `scope_label`/`actions` with audited context, and keeps the
  source-of-truth statements/figures identical to the mock engine. `compose.yaml` builds `kenshi-api` (Go 1.27
  alpine, non-root UID 10001, healthcheck, read-only root + `/data` volume) and `kenshi-web` (Next 16 standalone
  API mode, non-root UID 1001, healthcheck); both containers reach `(healthy)` and the web proxy serves
  `/api/health` + seeded `/api/overview` (9 docs / 31 journals / 3 drafts) on `:3000`. The interactive code map on
  `/cara-kerja` renders 21 flows / 89 functions / 36 Go + 2 optional Next endpoints / 23 linked screens; group
  filter narrows to 9 SAK EP flows, search `complianceTax` → 1 flow (`GET /api/compliance/tax`), empty-state reset
  works, a UI link opens `/laporan?tab=tax` (PPh final UMKM / Rp890.000), and 390px has `overflowX 0`; 6 new
  code-map node tests assert every referenced file, function symbol, Go route, Next route and App Router page
  exists. (Docker/API seed uses the 2-month Go dataset: Okt–Nov 2026; the browser mock keeps its 6-month Jun–Nov
  seed.)

---

## Repository layout

```
frontend/
  src/app/                 / (Ringkasan) · /box · /review · /ledger · /ask · /audit · /settings · /roadmap
                           · /laporan · /kepatuhan · /kepatuhan/tutup · /transisi · /cara-kerja
                           + not-found.tsx, error.tsx, icon.svg, globals.css design tokens, llm/chat + llm/ocr routes
  components.json          shadcn config (aliases.ui → @/components/shadcn, Tailwind v4 CSS vars)
  src/components/          AppShell, CommandPalette (shadcn Command), AssistantPanel, AssistantAvatar, AskThread
                           (shadcn chat primitives), GuidePanel, GuideSummaryCard (Panduan onboarding),
                           Pagination (accessible prev/pages/next with ellipsis), ui.tsx (app wrappers + custom
                           primitives), shadcn/ (Button, Card, Dialog, Sheet, Tabs, Input, Select, RadioGroup,
                           Slider, Command, Message, MessageScroller, Bubble, Marker, Attachment, InputGroup,
                           Spinner, …), charts.tsx (CSS/SVG), JournalDetail, ApprovalRulesForm,
                           ComplianceProfileForm, ReportAssistantDrawer, toast.tsx, icons.tsx
  src/components/box/      BoxHistory.tsx (Riwayat rail) · BoxWorkbench.tsx (upload + success card + agent) ·
                           BoxAnalysis.tsx (preview + agent result tabs)
  src/components/compliance/  DisclosureRegister.tsx · PolicyRegister.tsx · MappingTable.tsx
  src/components/system/   MermaidDiagram.tsx (client-only Mermaid LR renderer for /cara-kerja) ·
                           CodeMap.tsx (filterable backend→UI code map card + Docker strip on /cara-kerja)
  src/components/reactbits/  vendored React Bits tactile components + license/usage notes
  src/lib/                 api.ts adapter + types, hooks.ts, format.ts, labels.ts, nav.ts, assistant.ts, llm.ts,
                           guide.ts (deterministic Panduan resolver + local store), documents.ts (document library
                           search/kind/sort/slice), box-view.ts (1040px wide-layout threshold, 5-row preview cap,
                           draggable Riwayat rail width clamp/storage helpers), ledger-view.ts (ledger column
                           sort directions + stable ties), review-view.ts (review `?tab=` deep-link helpers),
                           assistant-panel.ts (docked Tanya
                           panel width default/limits, 500px main guard and stored-width parse),
                           document-intake.ts (PDF/DOCX/DOC/XLS/XLSX/image extraction + OCR client), pdf-layout.ts
                           (pdf.js text-item row/tab rebuilder), rows.ts (parsed-row status filter/page slice),
                           upload-summary.ts (upload success card format labels, extension badge and note),
                           pagination.ts (clamp + ellipsis tokens), system-diagram.ts (Mermaid sources + limits
                           copy), code-map.ts (21-flow backend→UI code map data, filter/query/stats helpers),
                           utils.ts (re-exports cn)
  src/lib/mock/            engine.ts · compliance.ts · seed.ts · pipeline.ts · catalog.ts   (the in-browser backend)
  test/                    register.mjs (TS import loader) + assistant.test.mts + system-diagram.test.mts +
                           code-map.test.mts (verifies every code-map file/symbol/route/page) +
                           guide.test.mts + documents.test.mts + intake.test.mts + rows.test.mts +
                           upload-summary.test.mts + box-view.test.mts + assistant-panel.test.mts +
                           ledger-view.test.mts + review-view.test.mts
                           (node --test, no extra test framework) +
                           fixtures/ (Typst, DOCX/DOC, XLS/XLSX sources & binaries; see fixtures/README.md)
  next.config.ts           /api/* rewrite (API mode) + Cache Components + standalone output + security headers
  Dockerfile               multi-stage Next 16 standalone runtime (non-root, healthcheck)
backend/                   Go 1.27 API + PostgreSQL (pgx): agents, ledger, store, HTTP API, SAK EP compliance parity
                           — see docs/FULLSTACK.md; Dockerfile builds the API + seed binary
compose.yaml               Docker stack: web (API mode) → api (Go) → postgres (kenshi-pg volume); optional env-file keys
docs/DESIGN.md             design system, tokens, layout & interaction notes
docs/ASK_PANEL.md          PRD — Tanya buku in-context ask panel: context, guards, actions, tests
docs/SAKEP.md              SAK EP architecture, screen spec, function flows, implementation map
docs/FULLSTACK.md          full-stack notes: Go API, compliance parity, Docker, API reference, walkthrough
README.md                  this file
```

---

## Deliberately not built

- **Real LLM calls for accounting judgement in the mock demo.** The classification / reconciliation / drafting
  pipeline stays deterministic on purpose: keyword rules, invoice matching, confidence and written reasoning. The
  optional Command Code calls are limited to chat phrasing and OCR transcription of images/scans; the optional Go
  backend can still plug an OpenAI-compatible model in for low-confidence category suggestions.
- **Automatic tax rates / e-Faktur.** The tax tab (mock and Go) is a transparent reconciliation from the policy
  register (PPh final UMKM PP 23 vs PPh Badan Pasal 31E) shown as a memo, not booked and not tax advice. No PPh
  21/23, no e-Faktur export, no rate guessing. PPN is split only from an amount written on the document.
- **Real compliance guarantees.** SAK EP compliance is a functional product layer on fictional data: no audit
  assurance, no signed statements, no PDF/XLSX export, no official SAK EP chapter text. The Go API implements the
  full compliance contract for the single-tenant demo (and Docker Compose runs it), but it has no authentication,
  roles, multi-tenant isolation or external audit storage; contracts are documented in `docs/SAKEP.md`.
- **Payroll & inventory** — roadmap previews only (`/roadmap`), matching Keibi's published roadmap.
- **A generative assistant / vector-store RAG.** “Tanya buku” stays deterministic intent routing over posted
  journals with citations or an explicit “belum ada”; the optional Command Code layer only rephrases that official
  answer (under a strict prompt + ledger snapshot), with no embeddings/vector store, no tool use, no streaming and
  no write actions from chat — write requests are refused deterministically and never sent to the LLM
  (docs/ASK_PANEL.md).
- Server-side PDF/Office/OCR ingestion for the Go backend (binary decoding and OCR run in the browser, which sends
  extracted text/CSV), bank/accounting integrations, multi-user roles/auth, multi-tenant isolation, real-time
  collaboration. The dataset is fictitious and the demo is single-company.

---

Built by Okihita H. Sihaloho · [okihita.com](https://okihita.com) · [github.com/okihita](https://github.com/okihita)
