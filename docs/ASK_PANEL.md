# Tanya buku — in-context ask panel (PRD)

Status: implemented on `feature/ask-panel`. Scope: the ledger assistant (`/api/ask`), its full-page
home (`/ask`), the new global panel in `AppShell`, and the deterministic test suite that guards them.

## 1. Decision

Add a collapsible **right-side "Tanya buku" panel** available on every route, backed by the existing
grounded `/api/ask` engine. It is **not** a new chatbot and **not** a vector-store RAG feature. It turns
the existing ledger assistant into the app's single grounded lens: one shared thread, page-aware
context, citation-first answers with deep-link actions, and hard refusal to touch data.

Why this shape (see DESIGN.md §1 "Ledger first, chat second"): the product's promise is *no number
without a source; no change without approval*. A generic "AI assistant that can do anything" would
break both promises. The panel therefore only reads posted journals, reuses the deterministic answer
engine, and every answer cites journals or says "belum ada".

## 2. Problem

- Asking today means leaving the page: `/ask` is a separate route in the sidebar; only `/laporan` has
  in-context chat (`ReportAssistantDrawer`, statement-scoped). A user looking at a draft, a ledger table
  or the compliance hub has no way to ask "kenapa begini?" without losing their place.
- Adding a *second* chat next to `/ask` would add a fifth entry point to "Tanya" (sidebar, page,
  dashboard quick-ask card, ⌘K quick asks) — the exact redundancy we removed for page-header buttons.
- The existing `/api/ask` answer carries prose + journal sources. It carries no next step: a user must
  figure out which page to open after the answer.

## 3. Goals / non-goals

**Goals**

1. Ask from any route without leaving it: `⌘J` / Ctrl+J, the sidebar **Tanya** item, the mobile top-bar
   chat icon, or ⌘K quick questions.
2. One conversation: questions asked in the panel on `/review` are still there in `/ask` (expanded
   view) and vice versa, across route changes, until reset or reload.
3. Context-aware: every page passes a typed `AskContext` (route, ledger/report tab, month, journal id,
   draft id). Suggestions and the panel's context line reflect where the user is.
4. Trust by construction: scope line (`N jurnal posted · Jun–Nov 2026`) on every answer, journal
   citation chips that open the existing `JournalDrawer`, `actions` deep links, pending-draft notices,
   visible refusals for write requests and out-of-scope questions.
5. No layout regressions: overlay by default; pinning only where the content column still fits tuned
   tables (≥1600 px); mobile becomes a full-height sheet from the top bar (never a FAB over the bottom
   tabs).
6. Deterministic, dependency-free tests (`node --test`) over the answer engine, context/suggestion
   mapping, guardrails, actions, audit metadata, and scope labels.

**Non-goals (this pass)**

- No LLM, embeddings, or vector store in the mock; no "RAG" wording in the UI. The deterministic intent
  router stays the single source of answers.
- No write actions from the assistant (approve, reject, post, delete, close period). It may only
  explain and navigate.
- No server persistence of threads (in-memory per session; cleared on reload or "Percakapan baru").
- No changes to the Go API's answer contract beyond ignoring/passing optional context (parity later).
- `ReportAssistantDrawer` keeps its statement-scoped conversation and citation model this pass; it
  stays the `/laporan` "Tanya laporan ini" drawer.

## 4. Users and jobs

| User | Job | How the panel serves it |
|---|---|---|
| Owner / bookkeeper | "I'm looking at this figure — what does it mean and where is it from?" | Ask in place, read a computed answer, open the cited journal / the right page in one click. |
| Reviewer (hiring manager) | "Is AI here grounded, or is it a chatbot bolted on?" | Visible scope line, citations or explicit "belum ada", refusal of write requests, read-only stance. |
| Mobile user | "Give me the answer without hunting the Lainnya sheet." | Chat icon in the top bar opens a full-height sheet; threads persist into `/ask`. |

## 5. Principles

1. **Read-only lens.** The panel never mutates; mutation requests are refused with the correct
   destination (AI Box, Persetujuan, Tutup periode, Pengaturan).
2. **Answers are computations, not generations.** Same `buildAnswer` engine as `/ask`; no new retrieval
   layer, no un-cited numerals. Anything not computable answers "belum ada …" with the reason.
3. **One thread, two sizes.** `/ask` is the expanded workspace view of the same thread; the panel is the
   compact in-place view. The sidebar "Tanya" item opens the panel instead of navigating (on `/ask` it
   navigates normally).
4. **Space is borrowed, never taken.** The panel overlays by default; pinning is an explicit,
   persisted preference allowed only at ≥1600 px where the main column keeps its tuned geometry.
5. **Calm chrome.** Same forest/paper tokens, compact answer cards (not floating chat bubbles), no
   glow, no sparkle icons; motion is fade/press as elsewhere.

## 6. Experience specification

### 6.1 Entry points

| Entry | Desktop | Mobile (<768) |
|---|---|---|
| Panel | Sidebar **Tanya** row → opens panel (active row highlighted while open). Row shows a subtle `⌘J` hint. | Bottom bar `Lainnya` → **Tanya** closes the sheet and opens the full-width panel. |
| Collapsed rail | 44px right-edge rail on every desktop route except `/ask`: forest book tile, vertical "Tanya buku", `⌘J` hint. The whole strip is a `<button aria-controls="assistant-panel" aria-expanded="false">`; clicking it opens the panel. | — (hidden below 768px) |
| Shortcut | `⌘J` / `Ctrl+J` toggles the panel. | — |
| Top bar | — | Labeled **Tanya** pill (chat icon + text, aria-label "Tanya buku") beside search/settings; hidden on `/ask`. |
| Command palette | Quick questions ("Tanya cepat") open the panel and ask immediately; page list still navigates to `/ask`. | Same. |
| Full page | Panel header has "Buka halaman penuh" → `/ask` (closes the panel). | Same. |

Sidebar **Tanya** on `/ask` behaves as a normal link to `/ask` (no duplicate panel over the full page); the rail
is also hidden on `/ask`.

### 6.2 Panel modes and breakpoints

| Viewport / state | Assistant UI | Reserved space | Backdrop |
|---|---|---|---|
| `< 640` | Closed: labeled top-bar pill only. Open: full-width sheet (`inset-y-0 right-0 w-full`). | none | only when open |
| `640–1599` | Closed: 44px collapsed rail (hidden on `/ask`). Open: right drawer, 400 px wide (rail hidden while open). | closed: `padding-right: 44px` on the content wrapper; open: none (overlay) | open: yes |
| `≥ 1600`, pin **off** (default) | Closed: 44px rail. Open: right drawer, 400 px wide. | closed: 44px; open: none | open: yes |
| `≥ 1600`, pin **on** | Open only: right rail, 380 px wide (collapsed rail hidden while open). | `padding-right: 380px` replaces the 44px reservation | no |

- The collapsed rail is a persistent trigger, not a second panel: its only action is `openPanel()`. It is
  rendered only when the panel is closed and `railVisibleForPath(pathname)` is true (`/` … all routes except
  `/ask`); at ≥768px it is `display:flex` (hidden below 768, where the labeled top-bar pill is the trigger).
- Panel header's close control is a collapse affordance on desktop (`chevron-right` icon, ≥md) and `x` on
  mobile; both call `closePanel()` and return to the rail state (or nothing on `/ask`).

- Pin is a header icon button (visible ≥1600 only, `aria-pressed`, label "Sematkan panel" /
  "Lepas sematan panel"), persisted in `localStorage` under `kenshi.assistant.pinned`.
- Pin state does not apply below 1600: the panel falls back to overlay behaviour automatically while
  keeping the preference for when the viewport is wide again.
- Navigating (clicking a link/action) closes the panel unless it is currently pinned at ≥1600; navigating to
  `/ask` always closes it (the full-page thread takes over).
- `Escape` closes the panel only when no other dialog (JournalDrawer, Modal, palette) is stacked on top;
  focus returns to the element that had it before opening.
- The composer autofocuses on open (desktop and mobile).

### 6.3 Thread model

- `AssistantProvider` (mounted by `AppShell`) owns: `messages`, `sending`, `ask()`, `reset()`, panel
  `open`, `pinned`, the persisted pin preference, current `AskContext`, and the global `⌘J` listener. The
  collapsed rail is derived UI (`!open && railVisibleForPath(pathname)`), not extra state.
- Initial thread: one assistant greeting (same copy as `/ask` today).
- `ask(question)` appends the user turn immediately, posts `{ question, context }` to `/api/ask`,
  appends the assistant turn with `answer`, `intent`, `sources`, `actions`, `scope_label`. Errors render
  as an error bubble ("Maaf, pertanyaan belum bisa dijawab. …") and never claim success.
- `reset()` ("Percakapan baru", ghost refresh button in page header and panel header, shown only once a
  user turn exists) clears back to the greeting.
- State survives client-side route changes (AppShell persists); reload starts fresh in memory.

### 6.4 Context and suggestions

`AskContext` fields: `route`, `route_label`, `tab`, `month`, `journal_id`, `draft_id` (all optional
except route/route_label which the provider derives from `usePathname()`). Pages enrich it via
`usePageAskContext(patch)`:

- `/ledger` → `{ tab }` (`pl` | `tb` | `ledger` | `tax`) — also deep-linkable via `/ledger?tab=`.
- `/laporan` → `{ tab }` statement id (`profit_loss`, `financial_position`, `equity`, `cash_flow`, `tax`).
- Other pages: route label only this pass (journal/draft ids reserved for a later pass).

The panel shows `Konteks: <contextLabelFor(context)>` (e.g. "Buku besar · Laba rugi", "Kepatuhan") and
offers up to four suggestion chips when no user turn exists:

| Route | Suggestions (all answerable by existing intents) |
|---|---|
| `/` | `Kenapa margin November turun?` · `Ke mana uang pergi bulan ini?` · `Berapa laba bersih November?` · `Berapa saldo kas dan bank?` |
| `/box`, `/review` | `Berapa draf yang menunggu persetujuan?` · `Berapa laba bersih November?` · `Berapa saldo kas dan bank?` |
| `/ledger` | tab-aware: `pl` → margin / expenses; `tb` → `Berapa saldo kas dan bank?`; `ledger` → `Berapa utang dan piutang?`; `tax` → `Berapa pajak bulan ini?` |
| `/laporan` | `Kenapa laba November turun?`-style equivalents: `Berapa laba bersih November?` · `Berapa pajak bulan ini?` · `Bagaimana kas dan bank?` — all map to ledger intents. |
| `/kepatuhan*` | `Berapa pajak bulan ini?` · `Berapa draf yang menunggu persetujuan?` · `Berapa laba bersih November?` |
| `/ask`, others | dashboard defaults |

### 6.5 Answer anatomy

Each assistant message renders:

1. Book avatar (or alert avatar for errors) + "Asisten" + intent badge (`intentLabel`).
2. Answer card (paper-tinted, `whitespace-pre-line`, progressive word reveal for fresh answers).
3. Scope line (captions, `lock` icon): `Dihitung dari 38 jurnal posted · Jun 2026–Nov 2026` from
   `scope_label`.
4. Citation chips (`Sumber jurnal`): journal id, label, amount → opens `JournalDrawer` on top.
5. Action row (`actions`): secondary small links (`Tinjau 3 draf → /review`, `Buka PPN → /ledger?tab=tax`,
   …). Actions are plain links; navigating through them closes an overlay panel.

`actionsForIntent(intent, pendingCount)` is the single mapping:

| Intent | Action(s) |
|---|---|
| `margin`, `expenses`, `revenue`, `profit` | `Buka laba rugi` → `/ledger?tab=pl` |
| `cash`, `receivables_payables` | `Buka neraca saldo` → `/ledger?tab=tb` |
| `tax` | `Buka PPN` → `/ledger?tab=tax` |
| `pending` | `Tinjau N draf` / `Buka persetujuan` → `/review` |
| `summary` | `Buka buku besar` → `/ledger` |
| `guard_action` | destination(s) inferred from the request (see 6.6) |
| `guard_scope` | `Buka ringkasan` → `/` |

### 6.6 Guardrails (refusals are a feature)

`guardQuestion(question)` runs before intent matching:

- **Write requests** (`guard_action`) — imperative or capability phrasing that asks the assistant to
  change data: "Tolong setujui draf JR-0083", "Bisa kamu memposting jurnal ini?", "saya ingin setujui
  draf", "buatkan jurnal untuk sewa", "hapus jurnal yang salah", "tutup periode sekarang", "reset data".
  Deterministic patterns: imperative verb at the start (optionally prefixed by tolong/silakan/coba),
  or a capability+action pairing (`bisa|boleh|mau|ingin … menyetujui|memposting|membuat|…`). Read
  questions that merely mention the same words ("Apakah saya harus setujui draf ini?", "Berapa draf yang
  menunggu persetujuan?", "Siapa yang menyetujui draf ini?") must **not** trigger the guard.
  - Answer: "Saya hanya membaca buku besar — saya tidak bisa membuat, mengubah, menyetujui, menolak,
    membatalkan, atau memposting jurnal. …" plus destination guidance.
  - Actions: `/review` for approve/reject/cancel/posting verbs; `/box` for create/upload/schedule verbs;
    `/kepatuhan/tutup` for close/lock; `/settings` for reset. Deduplicated, relevant only, at most three;
    empty when no destination is obvious (e.g. "hapus jurnal yang salah").
- **Out-of-scope** (`guard_scope`) — clearly unrelated asks (caption, poem, recipe, weather, news, song,
  code, politics, film, game, crypto, etc.). Answer: "Saya hanya menjawab pertanyaan tentang pembukuan
  dan angka di buku besar …". No citations; action `Buka ringkasan`.
- Both guards are deterministic keyword/pattern rules with explicit positive and negative tests.

**Pending drafts policy.** Pending drafts are never counted in postings answers (`pendingNote` already
says so). New `pending` intent answers count, total, and top three drafts (`JR-…`, description, amount,
confidence) with the `Tinjau N draf` action; zero drafts answers "antrean bersih".

### 6.7 Pending intent (`/api/ask`)

New intent `pending` matched after guards and before other intents (keywords: `draf`, `menunggu`,
`persetujuan`, `pending`, `antrian`, `antrean`, `approval`, `setujui`, `disetujui`). Read-only; sources
are empty (drafts are not posted), but the answer states the count/total or that the queue is clean.

### 6.8 `scope_label`

Computed for every answer including guards:
`Dihitung dari ${postedCount} jurnal posted · ${firstLabel}–${lastLabel}` (or single month; zero months →
`Belum ada jurnal posted`). Month labels come from posted journal dates (`Jun 2026` style).

## 7. API contract

```ts
export interface AskContext {
  route?: string;        // "/review"
  route_label?: string;  // "Persetujuan"
  tab?: string;          // "pl" | "profit_loss" | "catatan" …
  month?: string;        // "2026-11"
  journal_id?: string;   // "JR-0070"
  draft_id?: string;     // "JR-0083"
}

export interface AskAction {
  label: string;         // "Tinjau 3 draf"
  href: string;          // "/review" | "/ledger?tab=tax" …
}

export interface AskResult {
  question: string;
  intent: string;
  answer: string;
  sources: AnswerSource[];
  scope_label?: string;  // new, optional (Go API may omit)
  actions?: AskAction[]; // new, optional
}
```

- Request: `POST /api/ask` body `{ question: string, context?: AskContext }`. Unknown/missing context is
  ignored; only whitelisted keys are read and sanitized to strings.
- Audit: `question.asked` detail gains `route`, `tab`, `month`, `journal_id`, `draft_id` when present;
  summary stays `Pertanyaan dijawab (intent): question…`. Guards are logged too, with their intent.
- Backward compatible: fields are optional for existing clients; the Go API remains valid (it ignores
  `context`, omits the new fields; the UI copy works without them).

## 8. Layout and geometry rules

Measurements used to set the pin threshold (DESIGN.md §4: no max-width cap; wide tables use extra
width):

- Fixed desktop sidebar 264 px. Main padding `lg:px-8` (32) / `xl:px-10` (40).
- Ledger trial-balance and Kepatuhan mapping tables have `min-w: 820px`; cards add 24 px padding each
  side → inner needed ≥ 868 px.
- Collapsed rail: 44 px wide, fixed right edge, shown ≥768 px except `/ask`; content wrapper reserves
  `padding-right: 44px` (`md:pr-11`). At 1280: `1280 − 264 − 80 − 44 = 892` content (card inner 844 ≥ 820);
  at 1440: 1052. Verified by DOM: no document/main overflow and no `overflow-x-auto` table overflowing at
  1280/1440.
- Content width with the 380 px pin: `viewport − 264 − 380 − 80` ≥ 868 ⇒ `viewport ≥ 1592` ⇒ threshold
  **1600 px**; the pinned panel **replaces** the 44 px reservation (`md:pr-11` off, `min-[1600px]:pr-[380px]` on).
- Below 1600 the open panel never reserves width (overlay), so `/ledger` and `/kepatuhan` do not gain
  horizontal scroll at 1280/1440. At 1600+ pinned, verified by DOM (`scrollWidth <= clientWidth` on
  `main`) and no table horizontal overflow.
- z-index: sidebar 40, collapsed rail 30 < backdrop 44 < panel 45 < JournalDrawer 55 < Modal 60 < command
  palette 70 < toast 80. Citation drawers therefore open above the panel and return to it on close.
- Sheet on mobile: `w-full`, header has close; panel content scrolls; no changes to bottom tabs
  (still six cells) or `pb-28`. Rail is `hidden` below 768px; the labeled **Tanya** pill (79 px wide)
  sits in the sticky top bar and was DOM-verified to fit at 756 and 390 (top-bar overflow 0, workspace name
  truncates).

## 9. Accessibility and keyboard

- `role="dialog"`, `aria-label="Tanya buku"`; `aria-modal={true}` only in overlay modes.
- Toggle: `⌘J` / `Ctrl+J`; `Escape` closes when no dialog is stacked above; focus returns to the
  previously focused element; composer receives focus on open.
- Textarea labelled "Tulis pertanyaan"; Enter sends, Shift+Enter newline (existing behaviour).
- Suggestion chips, citation chips, action links are native buttons/links with visible focus rings
  (existing `buttonStyles`/utility classes).
- Pin toggle uses `aria-pressed`; sidebar Tanya row uses `aria-current="page"` on `/ask` and
  `aria-expanded` when it controls the panel. The collapsed rail is a native button with
  `aria-label="Buka Tanya buku"`, `aria-controls="assistant-panel"`, `aria-expanded="false"` and full-height
  44 px hit target; the panel itself is `<aside id="assistant-panel">`. The mobile trigger is a labeled pill
  (`Tanya`) with `aria-label="Tanya buku"`.
- Panel header's collapse control is a `chevron-right` at ≥md (an `x` below md), `aria-label="Tutup Tanya buku"`;
  sidebar Tanya row also carries `aria-controls="assistant-panel"` when it opens the panel.
- Motion respects `prefers-reduced-motion` (existing word-in/fade utilities).

## 10. Audit and telemetry

- No new analytics; the existing `question.asked` audit event now records the panel/page route and tab
  so Jejak audit shows *where* a question was asked.
- Guard refusals write the same `question.asked` event with `guard_action` / `guard_scope` intent.

## 11. Deterministic tests

Runner: `npm test` → `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test --import ./test/register.mjs test/*.test.mts`
(Node ≥22.18 native type stripping; zero dependencies). The loader (`test/register.mjs`) resolves `@/` and
extensionless TS imports. 11 tests in `test/assistant.test.mts` (pure functions in `src/lib/assistant.ts` plus
the mock engine):

1. `routeLabelForPath` / `contextLabelForContext` / `railVisibleForPath`: route labels, trailing slash,
   `/kepatuhan/tutup` before the `/kepatuhan` prefix, ledger tab labels, laporan `tax` → "Rekonsiliasi
   fiskal", null → "Ringkasan"; the rail shows on `/` and `/ledger`, not on `/ask` or `/ask/`.
2. `suggestionsForContext`: every route group returns 3–4 non-empty suggestions; ledger tabs map distinctly;
   unknown route and null fall back to `DEFAULT_SUGGESTIONS`.
3. `guardQuestion` positives: approve/reject/cancel/posting/upload/create/close/reset phrasings return
   `guard_action`, the right destination action, unique hrefs, ≤3 actions; a request with no obvious
   destination (`hapus jurnal yang salah`) still refuses.
4. `guardQuestion` negatives: read-only questions mentioning the same verbs (pending queue, "apakah saya
   harus setujui", "siapa yang menyetujui", "berapa jurnal diposting", "boleh minta ringkasan", "bisa
   jelaskan margin") return null.
5. Out-of-scope guard positive ("buat caption instagram", "tulis puisi", "bagaimana cuaca") → `guard_scope`
   with `Buka ringkasan`; negative ("berapa pajak bulan ini?", "buatkan ringkasan kondisi bisnis").
6. `actionsForIntent`: every intent mapping + pending count label (`Tinjau 3 draf` vs `Buka persetujuan`
   when zero) + guards/unknown → `[]`.
7. `formatScopeLabel`: range, single month, deduped months, empty → "Belum ada jurnal posted".
8. `buildAnswer` on the deterministic seed (`buildSeedState`, fixed `todayMonth = "2026-12"`):
   - intent, `scope_label` prefix/range, answers, action href and valid `JR-\d{4}` sources for nine intent
     samples (margin, expenses, profit, revenue, tax, cash, receivables_payables, summary, pending);
   - `margin` answer matches the computed `/Margin kotor Nov 2026 (turun|naik|stabil) dari/` and cites ≥1
     journal; `cash` cites bank/cash journals; `profit` carries the pending-draft caveat;
   - read-only question "Apakah saya harus setujui draf ini?" lands on `pending`, not the guard;
   - `pending` lists the exact draft count/total, the first three `• JR-… — description` lines, the
     "…dan N draf lain." tail when >3, zero sources; cleared-queue state answers "Tidak ada draf yang
     menunggu persetujuan" with `Buka persetujuan`;
   - write request → `guard_action` with `Buka Persetujuan` action and no sources; out-of-scope →
     `guard_scope` with the `Buka ringkasan` action; both still carry `scope_label`.
9. `POST /api/ask` via `mockSend` (integration): `{ question, context }` is accepted; result carries
   `scope_label` + `Buka PPN` action; `GET /api/audit?limit=1` returns the `question.asked` event whose
   summary names `tax · /ledger (tax)` and whose detail copies `route`, `tab`, `journal_id` while dropping
   blank `month` and unknown keys.

DOM/browser checks (recorded in the delivery report): collapsed 44 px rail at 1280/1440 (vertical label,
`aria-controls`, wrapper `padding-right: 44px`, doc/main overflow 0, ledger tables non-scrolling); rail click
opens the 400 px overlay (rail hidden, backdrop, composer focused) and header collapse returns to the rail; ⌘J
and Esc round-trip to rail; `/ask` hides the rail and reserves no padding (`padding-right: 0`) and ⌘J does not
open a panel; 756/390 show the labeled **Tanya** pill (79 px, top-bar overflow 0, 6 bottom tabs, workspace name
truncates) which opens the panel; 1600 collapsed reserves 44 px and pinned swaps to 380 px with no table
overflow; pinned panel navigating to `/ask` closes the panel and drops both reservations; citation opens
JournalDrawer above the panel; action nav closes the overlay panel; thread shared panel ↔ `/ask`; guard answer
visible; audit detail visible in `/audit`.

## 12. Rollout

Feature branch `feature/ask-panel` (merged as `b3df475`):

1. `docs(assistant): add PRD for the Tanya buku panel`
2. `feat(assistant): add context-aware ask contract, guards and actions`
3. `test(frontend): add dependency-free node tests for the ask engine`
4. `feat(ui): extract shared AskThread and assistant thread provider`
5. `feat(shell): add collapsible Tanya buku panel with pin and shortcuts`
6. `feat(pages): publish ask context and deep-link ledger tabs`
7. `docs: document the Tanya buku panel` (+ DESIGN.md §4/§6, README, FULLSTACK notes)

Discoverability follow-up on `feature/ask-rail`:

8. `feat(shell): add collapsed Tanya rail and labeled mobile trigger` (44px rail + 44px reservation,
   `railVisibleForPath`, `/ask` hides rail and always closes the panel, labeled mobile **Tanya** pill)
9. `docs: document the collapsed Tanya rail` (DESIGN.md, README, this PRD)

Merge `--no-ff` into `develop`; no push.

## 13. Risks and follow-ups

- **Answer context is advisory**: `context` enriches audit and suggestions; answers stay
  ledger-global. A later pass can scope answers per journal/draft id ("jurnal ini untuk apa?").
- **Go parity**: add `context`/`scope_label`/`actions` to the Go API and its LLM path (LLM may only
  paraphrase retrieved facts and must keep citations).
- **ReportAssistantDrawer** can adopt `AskThread` once compliance citations and ledger citations share
  a shape.
- **Saved threads** (session persistence) is explicitly out of scope; add only with a privacy story.
