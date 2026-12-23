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

```bash
npm install
npm run dev      # http://localhost:3000  (mock data, zero config)
npm run lint
npm run build
npm run start    # production build, still works without a backend
```

Optional `.env.local` (server only, gitignored):

```bash
KENSHI_LLM_BASE_URL=https://api.commandcode.ai/provider/v1
KENSHI_LLM_API_KEY=...
KENSHI_LLM_MODEL=deepseek/deepseek-v4.1-flash-fast
# KENSHI_LLM_TIMEOUT_MS=20000
```

The route reads `KENSHI_LLM_*` at runtime and calls Command Code's OpenAI-compatible `/provider/v1/chat/completions`.
See [`../docs/ASK_PANEL.md`](../docs/ASK_PANEL.md) §6.9 for the prompt contract, snapshot fields and fallback rules.

| Pages | Path |
|---|---|
| Ringkasan (dashboard; includes Panduan “Langkah berikutnya” card + first-run auto-open guide) | `/` |
| AI Box (ingest + agent run + paginated/filterable document library + rows) | `/box` |
| Persetujuan (drafts, rules, posted history, 24h undo) | `/review` |
| Buku besar (Laba rugi, Neraca saldo, Buku besar, PPN) | `/ledger` |
| Tanya (grounded Q&A with journal citations) | `/ask` |
| Jejak audit | `/audit` |
| Cara kerja (Mermaid LR accounting flowchart + system map, Mermaid source disclosure, honest limits) | `/cara-kerja` |
| Pengaturan (profile, SAK EP/EMKM framework card, rules, chart of accounts, reset) | `/settings` |
| Peta jalan (accounting live; payroll & inventory soon) | `/roadmap` |
| Laporan keuangan (SAK EP statements, tie-outs, tax reconciliation, report AI drawer) | `/laporan` |
| Kepatuhan (scorecard, Catatan AI drafts, Kebijakan, Pemetaan) | `/kepatuhan` |
| Tutup periode (blockers, 4 steps, press-and-hold close) | `/kepatuhan/tutup` |
| Transisi SAK EP (first-time adoption steps + equity reconciliation) | `/transisi` |

The SAK EP compliance endpoints are mock-only in this pass (`/api/compliance/*`); the original eight routes also
work against the Go API with `NEXT_PUBLIC_USE_API=1`.

Plus a custom 404 and error boundary. Global **⌘K / Ctrl+K** command palette (now includes reporting pages and
`Tutup periode`), toasts, modals, drawers, skeletons, full-width desktop layout with a sidebar reporting group, and
a mobile bottom bar (Ringkas, AI Box, Tinjau, Laporan, Kepatuhan, Lainnya sheet).

## Inside `src/`

```
app/            pages, layout (IBM Plex Sans + Mono), globals.css (bank-ledger design tokens + shadcn mapping),
                llm/chat/route.ts (server-only Command Code phrasing bridge)
components/     AppShell, CommandPalette, AssistantPanel, AssistantAvatar, AskThread, GuidePanel,
                GuideSummaryCard, Pagination, ui.tsx wrappers, shadcn/ (shadcn/ui radix-nova components incl.
                chat primitives), charts.tsx (CSS/SVG, no chart libs), JournalDetail (lines/sources/drawer),
                ApprovalRulesForm, ComplianceProfileForm, ReportAssistantDrawer, toast.tsx, icons.tsx
components/compliance/  DisclosureRegister (AI draft/edit/confirm), PolicyRegister, MappingTable
components/system/  MermaidDiagram.tsx (client-only Mermaid LR diagrams for /cara-kerja)
components/reactbits/  CountUp/CountMoney, RubberSegment, StatusMark, HoldButton, SlideCommit (+ README)
lib/            api.ts (typed adapter: mock default ↔ NEXT_PUBLIC_USE_API=1 real API), hooks.ts, format.ts,
                labels.ts (semantic tones), nav.ts (primary + SAK EP reporting items), llm.ts (optional
                Command Code refinement client), guide.ts (deterministic Panduan steps + local store),
                documents.ts (AI Box document search/kind/sort/slice + page sizes), pagination.ts (clamp +
                ellipsis tokens), system-diagram.ts (Mermaid LR sources + limits copy)
lib/mock/       engine.ts (in-browser backend + API router), compliance.ts (SAK EP statements/tax/disclosures/
                mapping/transition/close/ask), seed.ts (Jun–Nov 2026 dataset + seed v4 compliance state),
                pipeline.ts (parse → classify → reconcile → draft), catalog.ts (accounts, defaults)
test/           register.mjs (TS loader) + assistant.test.mts + system-diagram.test.mts + guide.test.mts +
                documents.test.mts
```

- **Design system:** [`../docs/DESIGN.md`](../docs/DESIGN.md) — tokens, typography, layout rules, components,
  motion, accessibility, copy voice.
- **SAK EP compliance design:** [`../docs/SAKEP.md`](../docs/SAKEP.md) — architecture, screen spec, flows, mock
  endpoint contracts, implementation map and verification notes.
- **Full story + walkthrough:** [`../README.md`](../README.md).
- **Real Go API + SQLite backend:** [`../docs/FULLSTACK.md`](../docs/FULLSTACK.md) — start the frontend with
  `NEXT_PUBLIC_USE_API=1 npm run dev` to hit the Go API through `/api/*` rewrites (`KENSHI_API_URL`, default
  `http://127.0.0.1:8080`).
