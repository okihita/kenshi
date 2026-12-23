# Kenshi — frontend

Next.js 16 (App Router, React 19, Tailwind v4, TypeScript) product UI for **Kenshi**, the AI-native back-office for
small Indonesian businesses. Designed in Bahasa Indonesia, Rupiah-first, and built to be demoed with zero setup.

By default the app talks to an **in-browser mock backend** (`src/lib/mock/`): deterministic seed data, an agent
pipeline that really parses/classifies/matches/drafts, append-only ledger behaviour, grounded Q&A, audit trail and
eight fully interactive screens — all persisted to `localStorage`. No server, no database, no LLM key, no network
calls. Reset anytime from **Pengaturan → Reset data demo**.

```bash
npm install
npm run dev      # http://localhost:3000  (mock data, zero config)
npm run lint
npm run build
npm run start    # production build, still works without a backend
```

| Pages | Path |
|---|---|
| Ringkasan (dashboard) | `/` |
| AI Box (ingest + agent run + documents/rows) | `/box` |
| Persetujuan (drafts, rules, posted history, 24h undo) | `/review` |
| Buku besar (Laba rugi, Neraca saldo, Buku besar, PPN) | `/ledger` |
| Tanya (grounded Q&A with journal citations) | `/ask` |
| Jejak audit | `/audit` |
| Pengaturan (profile, rules, chart of accounts, reset) | `/settings` |
| Peta jalan (accounting live; payroll & inventory soon) | `/roadmap` |

Plus a custom 404 and error boundary. Global **⌘K / Ctrl+K** command palette, toasts, modals, drawers, skeletons,
responsive sidebar → bottom tab bar.

## Inside `src/`

```
app/            pages, layout (Geist + Geist Mono), globals.css (bank-ledger design tokens)
components/     AppShell, CommandPalette, ui.tsx primitives, charts.tsx (CSS/SVG, no chart libs),
                JournalDetail (lines/sources/drawer), ApprovalRulesForm, toast.tsx, icons.tsx
components/reactbits/  CountUp/CountMoney, RubberSegment, StatusMark, HoldButton, SlideCommit, FoldSend (+ README)
lib/            api.ts (typed adapter: mock default ↔ NEXT_PUBLIC_USE_API=1 real API), hooks.ts, format.ts,
                labels.ts (semantic tones), nav.ts
lib/mock/       engine.ts (in-browser backend + API router), seed.ts (Jun–Nov 2026 dataset),
                pipeline.ts (parse → classify → reconcile → draft), catalog.ts (accounts, defaults)
```

- **Design system:** [`../docs/DESIGN.md`](../docs/DESIGN.md) — tokens, typography, layout rules, components,
  motion, accessibility, copy voice.
- **Full story + walkthrough:** [`../README.md`](../README.md).
- **Real Go API + SQLite backend:** [`../docs/FULLSTACK.md`](../docs/FULLSTACK.md) — start the frontend with
  `NEXT_PUBLIC_USE_API=1 npm run dev` to hit the Go API through `/api/*` rewrites (`KENSHI_API_URL`, default
  `http://127.0.0.1:8080`).
