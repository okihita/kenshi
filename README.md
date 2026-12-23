# Kenshi

**Buku besar AI untuk bisnis kecil — a calm, AI-native back-office "production line" for small Indonesian businesses. 

Documents go into the AI Box; an agent classifies, reconciles and drafts balanced double-entry journals with
sources and confidence; you approve what matters; an append-only ledger keeps the rest. This repository is a
**working product UI, end to end, in Bahasa Indonesia** — eight real screens backed by a deterministic
in-browser mock backend, so the whole experience runs with zero setup: no server, no database, no API keys, no LLM.

Built as proof-of-work for the **Software Engineer (6-month contract)** role at **PT Bayang Teknologi Indonesia**
(the team behind [Keibi](https://www.keibi.id/)). It is an independent demo — not affiliated with Keibi, and every
number in the demo dataset is fictional.

![Kenshi — Ringkasan dashboard](docs/screenshots/dashboard.png)

---

## Quick start

Prerequisites: **Node.js 20+** and npm. Nothing else.

```bash
cd frontend
npm install
npm run dev            # → http://localhost:3000
```

That is the whole setup. The app seeds a complete demo company (*CV Kopi Lereng Merbabu*, Jun–Nov 2026) into the
browser's `localStorage` on first load. Upload a document, run the agent, approve a draft, reverse a journal, ask
the books a question, export the ledger to CSV — it all works offline, in one tab. Reset everything from
**Pengaturan → Reset data demo**.

| Command | What it does |
|---|---|
| `npm run dev` | Development server on `:3000` (mock data by default) |
| `npm run build` | Production build — all routes prerender statically |
| `npm run start` | Serve the production build (works on any static/Node host) |
| `npm run lint` | ESLint (Next.js core-web-vitals + TypeScript + React Compiler rules) |
| `npx tsc --noEmit` | Type-check the whole frontend |

> **Optional full-stack mode.** The original Go API + SQLite backend still lives in `backend/`. The UI adapter
> switches to the real API when the frontend is built/started with `NEXT_PUBLIC_USE_API=1`
> (see [docs/FULLSTACK.md](docs/FULLSTACK.md) for API reference, agent internals and Go test details). The demo
> above — and everything documented here — runs entirely on the in-browser mock backend.

---

## The product

Eight screens, one loop: **Masukkan dokumen → agen menyusun → Anda memutuskan → buku besar menyimpan → tanya & audit.**

| Screen | Route | What you can actually do |
|---|---|---|
| **Ringkasan** | `/` | Morning headline written from the numbers (“Laba tetap naik, meski margin kotor menipis.”), cash hero with sparkline, revenue & margin trend cards, pending-approval callout, interactive 6-month revenue-vs-cost chart (hover for details), compact P&L for the last two closed months, pending drafts, latest activity, quick-ask chips. |
| **AI Box** | `/box` | Drag-and-drop or pick a CSV/TXT/JSON file, or paste text. Three built-in samples (bank statement, vendor bill, sales invoice *with PPN*). Real parsing happens in the browser; rows land in “Baris terbaca”. “Jalankan agen” animates four stages, then reports journals drafted / auto-posted / pending / matched. Click any document to open a drawer with the exact rows that were read. |
| **Persetujuan** | `/review` | Draft cards with line-by-line debit/credit, quoted source documents, “Kenapa begini?” reasoning, confidence ring, and two explicit rule checks (amount vs approval limit, confidence vs threshold). **Setujui & posting**, **Tolak** with reason chips, or edit the rule in a modal (limit presets, slider, live example preview). Tabs for Menunggu / Diposting / Dibatalkan / Ditolak. Posted rows can be **Batalkan** within 24 hours (countdown; creates a reversal journal on the same date). Any row opens a full detail drawer. |
| **Buku besar** | `/ledger` | Four tabs: **Laba rugi** (chart, expense-composition donut from ledger lines, six-month table with totals), **Neraca saldo** (grouped by account type, balanced banner, debit/credit/saldo), **Buku besar** (searchable posting rows, journal detail drawer, **Ekspor CSV**), **PPN** (PPN Keluaran, PPN Masukan, position, source journals — empty state explains how to populate it). The running month shows a `berjalan` badge while closed months drive comparisons. |
| **Tanya** | `/ask` | Chat UI with a greeting, quick prompts, free-form input, animated answers and an intent badge. Answers are computed from posted journals only, always cite `JR-…` journals (chips open the journal drawer), and mention pending drafts. Deep linkable: `/ask?q=Kenapa%20margin%20November%20turun%3F`. Empty-data cases answer “belum ada”, never guess. |
| **Jejak audit** | `/audit` | Full trail by day (Hari ini / Kemarin / dates), filterable by actor (Anda / Agen / Sistem) and free-text search; each event opens a detail modal with entity, action and technical JSON. |
| **Pengaturan** | `/settings` | Company profile, approval rules (same shared form as the review modal), the 21-account chart with PPN tags, and “Reset data demo” with confirmation. |
| **Peta jalan** | `/roadmap` | Accounting is live; Penggajian & Persediaan are “soon” previews with a local “Saya tertarik” state — mirroring Keibi's accounting → payroll → inventory roadmap. |

**Global UX:** desktop sidebar with workspace card, live pending badge and an agent-status card; on mobile it becomes
a sticky top bar plus a six-tab bottom navigation. **⌘K / Ctrl+K command palette** jumps to any page or launches a
quick question. Toast notifications, modals, right-side drawers, skeletons, empty states, error states, a custom 404
(“Halaman ini tidak ada di buku besar.”), an error boundary, a brand icon, visible focus rings and
`prefers-reduced-motion` support are all part of the build.

### Screens

| | |
|---|---|
| ![AI Box](docs/screenshots/box.png) **AI Box** — intake on the left, agent on the right, documents + parsed rows below | ![Persetujuan](docs/screenshots/review.png) **Persetujuan** — sources, confidence, rule checks, approve / reject |
| ![Buku besar](docs/screenshots/ledger.png) **Buku besar** — P&L chart, expense composition bar, monthly table, trial balance, ledger search | ![Tanya](docs/screenshots/ask.png) **Tanya** — grounded answer with clickable journal citations and a FoldSend composer |
| ![Jejak audit](docs/screenshots/audit.png) **Jejak audit** — day-grouped log tables, filter by actor, JSON detail | ![Pengaturan](docs/screenshots/settings.png) **Pengaturan** — profile, approval rules, chart of accounts, slide-to-reset demo data |
| ![Peta jalan](docs/screenshots/roadmap.png) **Peta jalan** — what is live, what is next | ![Mobile](docs/screenshots/dashboard-mobile.png) **Mobile** — bottom tabs, stacked cards, 390 px |

---

## A five-minute tour

1. **Ringkasan** — *CV Kopi Lereng Merbabu*, per Nov 2026: revenue Rp88.000.000 (−2,2% vs Oct), gross margin 80,8%
   (−4,1 pts), net profit Rp46.555.000, cash & bank Rp278.870.000, 3 drafts waiting (Rp9.700.000). Hover the bars to
   see each month's revenue, cost and net profit.
2. **AI Box → Tempel teks → “Mutasi bank” → Masukkan ke AI Box.** Four December rows are parsed (GoFood settlement,
   a transfer to the coffee-bean supplier, rent, an ambiguous transfer to Andi). Add **“Tagihan vendor”** too, then
   press **Jalankan agen**. It reads 5 rows, drafts 4 journals, matches the supplier invoice to its bank line and
   leaves everything for your approval (all amounts are above the Rp1.000.000 limit or below 90% confidence).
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
   Now go back to AI Box, ingest the **“Faktur + PPN”** sample (Rp27.500.000 incl. Rp3.025.000 PPN), run the agent
   and approve the resulting 3-line draft (Dr Piutang Rp27,5 jt / Cr Penjualan Rp24,475 jt / Cr PPN Keluaran
   Rp3,025 jt). The **PPN** tab now shows Keluaran Rp3.025.000 → kurang bayar, with its source journal. December
   appears in the P&L table marked **berjalan**, while comparisons stay on the last closed month (Nov).
5. **Tanya** — ask *“Kenapa margin November turun?”* → “Margin kotor Nov 2026 turun dari 84,9% (Okt 2026) menjadi
   80,8% (Nov 2026). Penyebab utama: HPP Bahan Baku naik Rp3.340.000 (+24,6%) menjadi Rp16.900.000; Pemasaran naik
   Rp200.000 (+16,7%) menjadi Rp1.400.000. Penjualan turun Rp2.000.000 (2,2%) menjadi Rp88.000.000. …” with
   citations `JR-0070` and `JR-0072` that open the journal drawer.
6. **Jejak audit** — filter by **Agen**, search “JR-0082”, open an event: every document, agent run, draft, approve,
   reject, reverse, settings change and question is recorded by actor, entity, action and timestamp.
7. **⌘K** — type “ke mana” and hit Enter: you land on `/ask` with *“Ke mana uang pergi bulan ini?”* already answered.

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
  journal reversal; `SlideCommit` is the slide-to-confirm control for resetting demo data; `FoldSend` is the
  paper-plane composer button in Tanya buku. Buttons share a 1px press travel and pressed-in shadow; inputs use an
  inset shadow.
- **Components** — one small primitive library (`src/components/ui.tsx`): Button (6 variants × 3 sizes), Card,
  Badge, ConfidenceTag, ConfidenceRing, IconTile, PageHeader (plain title + factual description), Segmented,
  Modal, Drawer, Skeleton, EmptyState, ErrorBox, Kicker, SectionTitle — plus a 38-icon inline SVG set and a
  context-based toast system. Layouts lean on tables and log grids (ledger, audit trail) instead of decorative
  cards.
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
                            approve / reject / reverse / settings / ask, derived reports (P&L, trial balance, ledger, PPN)
src/lib/mock/seed.ts        deterministic Jun–Nov 2026 dataset builder (accounts, documents, source rows, journals, audit)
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
- **Persistence** is `localStorage` under `kenshi.mock.state.v3`; reset re-seeds from the deterministic builder.
  Every action a real API would audit is appended to `audit[]` in the same state, so `/audit` stays honest.
- **No network calls** are made in mock mode — no fetch, no LLM, no telemetry. Latency (70–800 ms per call) is
  simulated to exercise skeletons, pending buttons and toasts.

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

---

## Verified

- `npx tsc --noEmit` clean · `npm run lint` clean (0 errors, 0 warnings) · `npm run build` succeeds with all eight
  pages prerendered statically (plus a custom 404 page and an error boundary); the production server (`next start`)
  was smoke-tested.
- Browser-exercised flows (production build): sample ingest → agent run → draft; approve, reject (chip + reason) and
  reverse (countdown + reversal notice); rule edit (preset → save → chip refresh); ledger tabs, search, journal
  drawer, CSV export; PPN sample → 3-line draft → approval → PPN recap populated; Ask via deep link, typed input
  and quick prompts, citations opening the drawer; audit actor filter + detail modal; command palette open →
  filter → Enter → answered question; document drawer; reset modal; custom 404; mobile navigation.
- **React Bits tactile flows exercised in the browser** (production build): rupiah balances render the exact
  figures immediately (no transient Rp0 while data loads); `CountStat` counts AI Box counters and settles on the
  exact integer; `RubberSegment` toggles AI Box to paste mode; `StatusMark` exposes localized "Menunggu/Berjalan/
  Selesai" status text; `HoldButton` went idle → holding → done, cancelled for real (count dropped 12 → 11
  reversible journals, reversal row + toast appeared); `FoldSend` went ready → fold → fly → done, labelled
  "Menghitung" then "Terjawab", and reset to "Kirim"; `SlideCommit` rendered inside the reset modal at 1440 and
  390 px with no clipping, and its End-key confirm reset the demo and reloaded to baseline (3 pending again).
- **Responsive audit** at 1440 / 1280 / 1024 / 768 / 390 px across all eight screens: no horizontal page overflow
  and no text clipped by an `overflow-hidden` ancestor. The bar chart is pure CSS, so it renders immediately in
  SSR/headless and on resize without a measuring observer; cards reflow from four-across to stacked, and the
  sidebar gives way to a six-tab bottom bar.
- **Motion, focus and reduced-motion**: visible focus rings on interactive controls, `aria` labels on inputs,
  icon-only buttons, sliders and charts, localized screen-reader text on React Bits components, ESC closes
  modals/drawers/palette, toasts use `role="status"`.
- **Accessibility scans** (in-browser, all eight screens at 1440 and 390): zero unnamed visible interactive
  controls, every page has exactly one `h1`, and contrast fixes landed on the confidence-ring numerals, the
  sidebar microcopy (white/45→60) and the hero eyebrow. Earlier scan iteration also produced zero computed
  text-vs-background contrast failures.
- The optional Go backend is untouched and still green: **61 test functions** across five packages
  (`make check` runs both sides). The UI adapter was also smoke-tested against that live API
  (`NEXT_PUBLIC_USE_API=1` + `go run ./cmd/server -seed`): all eight pages load from real endpoints, asking
  answers with journal citations, the trial balance is balanced (Rp314.870.000 = Rp314.870.000 in the seeded
  state) and approving a draft updates the queue, badge and ledger.

---

## Repository layout

```
frontend/
  src/app/                 / (Ringkasan) · /box · /review · /ledger · /ask · /audit · /settings · /roadmap
                           + not-found.tsx, error.tsx, icon.svg, globals.css design tokens
  src/components/          AppShell, CommandPalette, ui.tsx primitives, charts.tsx (CSS/SVG), JournalDetail,
                           ApprovalRulesForm, toast.tsx, icons.tsx
  src/components/reactbits/  vendored React Bits tactile components + license/usage notes
  src/lib/                 api.ts adapter + types, hooks.ts, format.ts, labels.ts, nav.ts
  src/lib/mock/            engine.ts · seed.ts · pipeline.ts · catalog.ts   (the in-browser backend)
  next.config.ts           /api/* rewrite (for API mode) + Cache Components
backend/                   optional Go 1.27 API + SQLite (agents, ledger, store, HTTP API) — see docs/FULLSTACK.md
docs/screenshots/          the images used above (captured from the production build)
docs/DESIGN.md             design system, tokens, layout & interaction notes
docs/FULLSTACK.md          full-stack notes: Go API, agent internals, API reference, legacy walkthrough
README.md                  this file
```

---

## Deliberately not built

- **Real LLM calls in the mock demo.** “AI” here is a transparent pipeline: Indonesian keyword rules, invoice
  matching, confidence and written reasoning. The optional Go backend can plug an OpenAI-compatible model in for
  low-confidence items; the browser demo stays deterministic on purpose.
- **Automatic tax rates / e-Faktur / PPh.** Kenshi only splits a PPN amount *written on the document* into PPN
  Masukan/Keluaran and recaps it. No rate guessing, no PPh 21/23, no e-Faktur export.
- **Payroll & inventory** — roadmap previews only (`/roadmap`), matching Keibi's published roadmap.
- PDF/scan OCR, bank/accounting integrations, multi-user roles/auth, multi-tenant isolation, real-time
  collaboration. The dataset is fictitious and the demo is single-company.

---

Built by Okihita H. Sihaloho · [okihita.com](https://okihita.com) · [github.com/okihita](https://github.com/okihita)
