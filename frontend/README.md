# Kenshi — frontend

Next.js 16 (App Router, React 19, Tailwind v4, TypeScript) product UI for **Kenshi**, the AI-native back-office for
small Indonesian businesses. Designed in Bahasa Indonesia, Rupiah-first, and built to be demoed with zero setup.

By default the app talks to an **in-browser mock backend** (`src/lib/mock/`): deterministic seed data, an agent
pipeline that really parses/classifies/matches/drafts, append-only ledger behaviour, grounded Q&A, audit trail,
**SAK EP compliance** (statements, AI-drafted disclosures with human confirmation, policy register, COA mapping,
period close, first-time adoption) and thirteen fully interactive routes — all persisted to `localStorage`. No
server, no database, no LLM key, no network calls required. Reset anytime from **Pengaturan → Reset data demo**. The
compliance layer's architecture, screen spec and flows live in [`../docs/SAKEP.md`](../docs/SAKEP.md).

Optionally, a **Command Code** API key in `.env.local` (gitignored, server-only — never `NEXT_PUBLIC_`) lets the
chat phrase its deterministic answer through the server route `src/app/llm/chat/route.ts`; guard refusals stay
verbatim, figures/citations/actions stay deterministic, and any missing key or upstream error falls back silently.
The same key enables **vision OCR** for images, scanned/image-only PDFs and PDFs whose text layer fails to parse
through `src/app/llm/ocr/route.ts` (`POST /llm/ocr`, session header, one retry on empty/5xx, images never stored).
The configured `deepseek/deepseek-v4.1-flash-fast` model was verified with vision on a crumpled Typst receipt scan.
CSV, TXT, JSON, PDF with text, DOC/DOCX and XLS/XLSX extraction is fully browser-side and needs no key.

Optionally, the UI runs against the **Go 1.27 + PostgreSQL API** (full parity, including `/api/compliance/*`) or the
one-command **Docker Compose** stack in [`../compose.yaml`](../compose.yaml):

```bash
# local API mode (API on :8080)
NEXT_PUBLIC_USE_API=1 KENSHI_API_URL=http://127.0.0.1:8080 npm run dev
# full stack with Docker (web :3000 → api :8080 → volume /data)
make docker-up
```

```bash
npm install
npm run dev      # http://localhost:3000  (mock data, zero config)
npm run lint
npm run build    # Next 16 standalone output when built in Docker
npm run start    # production build, still works without a backend
```

Optional `.env.local` (server only, gitignored):

```bash
KENSHI_LLM_BASE_URL=https://api.commandcode.ai/provider/v1
KENSHI_LLM_API_KEY=...
KENSHI_LLM_MODEL=deepseek/deepseek-v4.1-flash-fast
# KENSHI_LLM_TIMEOUT_MS=20000
# KENSHI_OCR_MODEL=deepseek/deepseek-v4.1-flash-fast   # default: KENSHI_LLM_MODEL
# KENSHI_OCR_TIMEOUT_MS=45000                          # per OCR attempt (5–45 s)
```

The routes read `KENSHI_LLM_*` / `KENSHI_OCR_*` at runtime and call Command Code's OpenAI-compatible
`/provider/v1/chat/completions`. See [`../docs/ASK_PANEL.md`](../docs/ASK_PANEL.md) §6.9 for the prompt contract,
snapshot fields and fallback rules; OCR limits and fixture provenance are in
[`test/fixtures/README.md`](test/fixtures/README.md).

| Pages | Path |
|---|---|
| Ringkasan (dashboard; keyboard/touch-accessible monthly chart with inline mobile detail; includes Panduan “Langkah berikutnya” card + first-run auto-open guide) | `/` |
| AI Box (progressive `Riwayat | Unggah & proses | Analisis & hasil` workspace at ≥1040px with draggable, saved 232–360px Riwayat rail and equal-height columns—upload top/Agen footer bottom, centered quiet empty analysis, pinned preview/result footers; single-focal-point hierarchy: cream dropzone / one filled primary at a time / borderless tertiary links, muted kind icons with only the selected row accented, borderless sample links 28px desktop & 36px mobile, quiet success card; compact tabs below that; realistic file-only ingest incl. PDF/DOC/DOCX/XLS/XLSX/images + OCR fallback, four `Coba contoh` PDF/JPG sample links (no paste-text form) + upload success card; collapsible agent steps/result tabs; `Semua dokumen` + `Baris terbaca` drawers) | `/box` |
| Persetujuan (drafts with A/R focus shortcuts + focus handoff, URL-backed `?tab=` tabs, clean-queue actions, rules, posted history, 24h undo) | `/review` |
| Buku besar (Laba rugi, Neraca saldo, Buku besar with sortable columns + keyboard rows + search clear, PPN) | `/ledger` |
| Tanya (grounded Q&A with journal citations; docked ≥1280, 380px default resizable 320–480px saved in `kenshi.assistant.width.v1`, overlay/mobile below 1280) | `/ask` |
| Jejak audit (day trail, actor tabs + search with clear and Reset filter, detail modal) | `/audit` |
| Cara kerja (Mermaid LR accounting flowchart + system map, interactive filterable/searchable **backend→UI code map** with real UI links, Docker stack cards, Mermaid source disclosure, honest limits) | `/cara-kerja` |
| Pengaturan (container-query 2-column workspace: Kerangka & Profile / Aturan & Data demo equal-height rows, 5-column Bagan akun, workspace stats, pinned save/reset footers) | `/settings` |
| Peta jalan (accounting live; payroll & inventory soon) | `/roadmap` |
| Laporan keuangan (SAK EP statements, tie-outs, tax reconciliation, report AI drawer) | `/laporan` |
| Kepatuhan (scorecard, Catatan AI drafts, Kebijakan, Pemetaan) | `/kepatuhan` |
| Tutup periode (blockers, 4 steps, press-and-hold close) | `/kepatuhan/tutup` |
| Transisi SAK EP (first-time adoption steps + equity reconciliation) | `/transisi` |

`NEXT_PUBLIC_USE_API=1` switches the adapter to the Go API for **all** routes — the core accounting endpoints and
every `/api/compliance/*` endpoint (both return the same shapes as the browser mock; Go stores decisions in
`compliance_state` + audit). Docker builds the frontend with `NEXT_PUBLIC_USE_API=1` and proxies `/api/*` to the
`api` service (`KENSHI_API_URL=http://api:8080`).

Plus a custom 404 and error boundary. Global **⌘K / Ctrl+K** command palette (now includes reporting pages and
`Tutup periode`), toasts, modals, drawers, skeletons, full-width desktop layout with a sidebar reporting group, and
a mobile bottom bar (Ringkas, AI Box, Tinjau, Laporan, Kepatuhan, Lainnya sheet).

## Inside `src/`

```
app/            pages, layout (IBM Plex Sans + Mono), globals.css (bank-ledger design tokens + shadcn mapping),
                llm/chat/route.ts (server-only Command Code phrasing bridge),
                llm/ocr/route.ts (server-only Command Code vision OCR bridge, retry + no-store)
components/     AppShell, CommandPalette, AssistantPanel (resizable docked panel + PanelResizer), AssistantAvatar, AskThread, GuidePanel,
                GuideSummaryCard, Pagination, ui.tsx wrappers, shadcn/ (shadcn/ui radix-nova components incl.
                chat primitives), charts.tsx (CSS/SVG, no chart libs), JournalDetail (lines/sources/drawer),
                ApprovalRulesForm, ComplianceProfileForm, ReportAssistantDrawer, toast.tsx, icons.tsx
components/compliance/  DisclosureRegister (AI draft/edit/confirm), PolicyRegister, MappingTable
components/box/  BoxHistory (Riwayat rail), BoxWorkbench (upload + success card + agent), BoxAnalysis (preview + result tabs); resize handle lives in app/box/page.tsx
components/system/  MermaidDiagram.tsx (client-only Mermaid LR diagrams for /cara-kerja),
                    CodeMap.tsx (searchable/group-filtered backend→UI code map + Docker cards)
components/reactbits/  CountUp/CountMoney, RubberSegment, StatusMark, HoldButton, SlideCommit (+ README)
lib/            api.ts (typed adapter: mock default ↔ NEXT_PUBLIC_USE_API=1 real API), hooks.ts, format.ts,
                labels.ts (semantic tones), nav.ts (primary + SAK EP reporting items), llm.ts (optional
                Command Code refinement client), guide.ts (deterministic Panduan steps + local store),
                code-map.ts (21 code-map flows, stats/filter/query helpers; verified by code-map.test.mts),
                documents.ts (AI Box document search/kind/sort/slice + page sizes), ledger-view.ts (ledger column
                sort directions + stable ties), review-view.ts (review `?tab=` deep-link helpers), box-view.ts (1040px wide-layout
                threshold, 5-row preview cap, draggable Riwayat rail clamp + stored-width parse), assistant-panel.ts
                (docked Tanya width default 380, 320–480 clamp keeping ≥500px main at 1280, stored-width parse), rows.ts (Baris terbaca
                status filter + page slice), document-intake.ts (PDF/DOCX/DOC/XLS/XLSX/image extraction +
                OCR client), pdf-layout.ts (pdf.js text-item row/tab rebuilder), pagination.ts (clamp +
                ellipsis tokens), upload-summary.ts (format labels, extension badge + upload-card note),
                system-diagram.ts (Mermaid LR sources + limits copy)
lib/mock/       engine.ts (in-browser backend + API router), compliance.ts (SAK EP statements/tax/disclosures/
                mapping/transition/close/ask), seed.ts (Jun–Nov 2026 dataset + seed v4 compliance state),
                pipeline.ts (parse → classify → reconcile → draft), catalog.ts (accounts, defaults)
test/           register.mjs (TS loader) + assistant.test.mts + system-diagram.test.mts +
                code-map.test.mts (checks every mapped file/symbol/Go route/Next route/page) +
                guide.test.mts + documents.test.mts + intake.test.mts + rows.test.mts +
                upload-summary.test.mts + box-view.test.mts + assistant-panel.test.mts +
                ledger-view.test.mts + review-view.test.mts + fixtures/ (Typst/DOCX/DOC/XLS/XLSX hard-parse files;
                reproduction + expected results in fixtures/README.md)
```

- **Design system:** [`../docs/DESIGN.md`](../docs/DESIGN.md) — tokens, typography, layout rules, components,
  motion, accessibility, copy voice.
- **SAK EP compliance design:** [`../docs/SAKEP.md`](../docs/SAKEP.md) — architecture, screen spec, flows, mock
  endpoint contracts, implementation map and verification notes.
- **Full story + walkthrough:** [`../README.md`](../README.md).
- **Real Go API + PostgreSQL backend:** [`../docs/FULLSTACK.md`](../docs/FULLSTACK.md) — full parity, Docker Compose,
  API reference. Start with `NEXT_PUBLIC_USE_API=1 npm run dev` to hit a local Go API through `/api/*` rewrites
  (`KENSHI_API_URL`, default `http://127.0.0.1:8080`), or `make docker-up` from the repo root.
