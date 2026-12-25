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
5. No layout regressions and no occlusion: at ≥1280px the open panel is **docked** and pushes the main
   column inward (380px default, user-resizable 320–480px from its left-edge separator, saved in
   `kenshi.assistant.width.v1`, clamped so the main column keeps ≥500px at 1280; content stays readable
   and interactive beside it); below 1280px it is an overlay drawer / full-width mobile sheet (never a FAB
   over the bottom tabs) and the saved width/handle do not apply. The closed state keeps a 44px collapsed
   rail on desktop routes.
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
4. **The content stays visible.** At ≥1280px opening the panel shifts/shrinks the main column by its
   current width — 380px default, user-resizable 320–480px (`padding-right: var(--assistant-width, 380px)`)
   — instead of laying the panel on top of it; no backdrop, the page stays clickable, and the panel remains
   open across navigation. Below 1280px (where docking would leave the content too narrow) it falls back to
   an overlay drawer/sheet and ignores the saved width.
5. **Calm chrome on shadcn chat primitives.** Same forest/paper tokens; answers are compact shadcn
   `Bubble` surfaces (user navy right, assistant paper-tint outline left) inside a `MessageScroller` —
   not oversized floating chat bubbles — with no glow, no sparkle icons; motion is fade/press as elsewhere.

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
| `640–1279` | Closed: 44px collapsed rail (hidden on `/ask`). Open: overlay drawer, 400 px wide (rail hidden while open). | closed: `padding-right: 44px` on the content wrapper; open: none (overlay) | open: yes |
| `≥ 1280` | Closed: 44px rail. Open: **docked** side panel, 380px default, resizable 320–480px (dynamic max keeps ≥500px main; 436 max at 1280, 480 from 1324; rail hidden while open). | closed: `padding-right: 44px`; open: `padding-right: var(--assistant-width, 380px)` — the main column is pushed/shrunk inward for **all** widths ≥1280 | no |

- The collapsed rail is a persistent trigger, not a second panel: its only action is `openPanel()`. It is
  rendered only when the panel is closed and `railVisibleForPath(pathname)` is true (`/` … all routes except
  `/ask`); at ≥768px it is `display:flex` (hidden below 768, where the labeled top-bar pill is the trigger).
- Docking is tracked by `matchMedia("(min-width: 1280px)")` in `AssistantProvider` (`dockedViewport`). When
  docked: no backdrop button is rendered, `aria-modal` is omitted, and the content is not dimmed — the user
  can keep clicking tabs, rows and links in main while the panel stays open. A citation `JournalDrawer` (z-55)
  still stacks above the panel (z-45).
- Below 1280 the open panel is an overlay drawer with backdrop; mobile (<640) is a full-width sheet with
  backdrop. Both are `aria-modal`.
- The docked width is a **persisted user preference** (`kenshi.assistant.width.v1`, read on mount; the panel
  opens closed so there is no pre-paint width flash). The left-edge handle is a focusable
  `role="separator"` (`aria-orientation="vertical"`, `aria-controls="assistant-panel"`,
  `aria-valuenow/min/max`, `aria-valuetext="N piksel"`, `data-slot="assistant-resizer"`): pointer drag (left
  widens), ArrowLeft/ArrowRight ±16px (Shift ±8px), Home = 320, End = current max, double-click resets 380.
  Width commits to localStorage on pointer release / keyboard step (not on every pointer move); if the
  viewport clamps a wider stored value (e.g. 480 → 436 at 1280) the stored preference is preserved and
  restored when the viewport grows. `--assistant-width` on the shell root drives both the panel width and the
  content wrapper reservation; while dragging, `html[data-assistant-resizing="1"]` disables the 240ms
  padding transition and body `cursor`/`user-select` lock to `col-resize`/`none`. Below 1280 the handle is not
  rendered and overlay width (400px / full-width) is unaffected.
- Panel header's close control is a collapse affordance on desktop (`chevron-right` icon, ≥md) and `x` on
  mobile; both call `closePanel()` and return to the rail state (or nothing on `/ask`). There is no pin
  toggle or persisted open preference — docking is the default at ≥1280, and the width preference lives in
  `kenshi.assistant.width.v1`.
- Navigating (clicking a link, an action link, or the sidebar) **keeps a docked panel open** and simply
  re-scopes its context line to the new page; an overlay panel closes on navigation. Navigating to `/ask`
  always closes the panel and drops both reservations (the full-page thread takes over).
- `Escape` closes the panel only when no other dialog (JournalDrawer, Modal, palette) is stacked on top;
  focus returns to the element that had it before opening.
- The composer autofocuses on open (desktop and mobile).

### 6.3 Thread model

- `AssistantProvider` (mounted by `AppShell`) owns: `messages`, `sending`, `ask()`, `reset()`, panel
  `open`, `dockedViewport` (matchMedia ≥1280), current `AskContext`, and the global `⌘J` listener. The
  collapsed rail is derived UI (`!open && railVisibleForPath(pathname)`), not extra state.
- Initial thread: one assistant greeting (same copy as `/ask` today).
- `ask(question)` appends the user turn immediately, posts `{ question, context }` to `/api/ask`,
  appends the assistant turn with `answer`, `intent`, `sources`, `actions`, `scope_label`. Errors render
  as an error bubble ("Maaf, pertanyaan belum bisa dijawab. …") and never claim success.
- `reset()` ("Percakapan baru", ghost refresh button in page header and shadcn outline button in panel
  header, shown only once a user turn exists) clears back to the greeting.
- The thread is built on the shadcn chat components: `MessageScroller` (auto-scroll + scroll-to-latest
  button, `role="region"` viewport), `Message`/`MessageAvatar`/`MessageContent`/`MessageHeader` with intent
  `Badge`, `Bubble`/`BubbleContent` (user primary navy, assistant outline, error destructive),
  `Marker` for the scope line/status, `Attachment` cards for journal sources (opening `JournalDrawer`),
  `Bubble` outline suggestion buttons, and an `InputGroup` composer (`InputGroupTextarea` + navy send
  `InputGroupButton` with `Spinner` while sending).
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
   …). Actions are plain links; navigating through them keeps a docked panel open (context re-scopes) and
   closes an overlay panel.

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

### 6.9 Optional Command Code phrasing (server-only LLM)
- The deterministic `buildAnswer` result is computed first and remains the source of truth. After it resolves,
  `src/lib/llm.ts` (`refineGroundedAnswer`) calls the same-origin server route `POST /llm/chat` with the
  question, official answer, context details (`intent`, sources, actions, scope/context — or report citations and
  disclaimer) and, in mock mode, a compact ledger snapshot (`buildChatSnapshot`: monthly P&L, balances, VAT,
  recent 18 posted journals with lines, pending drafts, totals, roster counts). In `NEXT_PUBLIC_USE_API=1` mode
  the snapshot is omitted; the official answer + details are still sent.
- Guard intents (`guard_action`, `guard_scope`) **never** call the LLM: the verbatim deterministic refusal is
  shown (no Command Code badge).
- `src/app/llm/chat/route.ts` holds the key (`.env.local`: `KENSHI_LLM_BASE_URL`
  default `https://api.commandcode.ai/provider/v1`, `KENSHI_LLM_API_KEY`, `KENSHI_LLM_MODEL` default
  `deepseek/deepseek-v4.1-flash-fast`, `KENSHI_LLM_TIMEOUT_MS` default 20s) and calls
  `POST /provider/v1/chat/completions` with `response_format: json_object`, temperature 0.2, max 1200 tokens and
  a `CommandCode-Session-Id` header. The Indonesian system prompt allows only facts from the official answer,
  context and snapshot; forbids new numbers/percentages/journal IDs; preserves refusals and disclaimers; caps the
  answer at ~110 words; requires `{"answer":"..."}` and nothing else.
- Only the answer text is replaced in the UI. `sources`, `citations`, `actions`, `scope_label`, `intent` and the
  report disclaimer stay deterministic, so citation attachments, action links and scope markers never come from
  the model. Refined assistant messages carry `provider: "commandcode"` + `model` and show a violet
  **Command Code** badge in `MessageHeader` (tooltip: "Dijawab dengan Command Code · <model>").
- Failure is silent: 503 (`llm_not_configured`) disables refinement for the page session; 502 (upstream error,
  timeout, invalid JSON) or a network error returns null and the caller keeps `res.answer`. The API key is read
  only in the server route, never exposed via `NEXT_PUBLIC_*`; `.env.local` is gitignored. The route is outside
  `/api/*` so it does not collide with the Go API rewrite in `next.config.ts`.
- The same server-only key/model also powers AI Box vision OCR (`POST /llm/ocr`); see the root README Quick start
  and `frontend/test/fixtures/README.md` for limits, retry and fixture provenance. OCR never participates in chat
  answers, citations, actions or ledger writes.

### 6.10 Panduan mode (onboarding guide)
- The right panel header becomes a shadcn `Tabs` switch: **Tanya** (grounded chat, default when opening from the
  rail/`⌘J`/mobile pill) and **Panduan** (deterministic onboarding). Switching tabs preserves the shared chat
  thread; closing the panel resets mode to Tanya, so the rail always opens chat unless the user clicks `Buka
  panduan` on Ringkasan or the Panduan tab.
- **Five steps** (`src/lib/guide.ts` `GUIDE_STEPS`): `document` Masukkan dokumen pertama → `/box`; `agent` Jalankan
  agen → `/box`; `review` Tinjau satu draf → `/review`; `report` Lihat angka di Buku besar → `/ledger`; `ask`
  Tanyakan sesuatu → button switches the panel to Tanya (not a route link). Each active step shows one primary CTA
  and the line “Langkah dicentang otomatis setelah Anda melakukannya.”
- **Evidence-only completion.** On first use the guide store captures `baseline_event_id = max(audit ids)` from
  `GET /api/audit?limit=400`, so seeded audit activity (173 events in the demo seed) never pre-ticks anything.
  `document`, `agent`, `review` and `ask` complete only when an audit event with `id > baseline_event_id` matches
  `GUIDE_STEP_ACTIONS` (`document.ingested`; `agent.run`; `journal.approved` or `journal.rejected`;
  `question.asked` or `report.question_asked`). `report` completes from a recorded page visit (`visited:["report"]`)
  when the pathname is `/ledger*` or `/laporan*`. No step is checked by clicking “next” and the guide never mutates
  the ledger or calls the LLM.
- **State & persistence.** `GuideStore { version:1, started_at, baseline_event_id, visited, auto_opened,
  summary_dismissed }` in `localStorage["kenshi.guide.v1"]` (validated by `parseGuideStore`; malformed data is
  ignored). `resolveGuide(store, events)` returns ordered steps with `done/active/upcoming`, `completed/total`,
  `activeStep` and `allDone`; first incomplete step is active. `restartGuide` captures current activity as the new
  baseline, clears `visited` and `summary_dismissed`, keeps `auto_opened:true`, and skips re-marking the current
  read path if restarted while on `/ledger`/`/laporan`. `dismissGuideSummary` only hides the Ringkasan card.
  `resetDemoData()` clears the guide store with the mock state.
- **Entry points.** `AssistantProvider` (already mounted globally) fetches the audit list via `useApi`, hydrates
  the store after mount, creates the baseline on first visit, and reloads the audit after chat questions
  (`ask()` calls the hook’s reload) or any page broadcast (`notifyDataChanged`, including report drawer questions)
  so step state updates without a reload. On a fresh demo, once audit data is ready and the path is `/`, it waits
  600ms, sets `auto_opened:true`, and opens the panel with `panelMode="guide"` (docked at its saved/default
  width at ≥1280, 320–480px; overlay/sheet below). It never auto-opens again on that browser; only Ringkasan triggers auto-open. `GuideSummaryCard`
  on `/` mirrors `guide` (“Langkah berikutnya: …”, `Panduan · n/5`, progress bar, `Buka panduan`, quiet ×); after
  completion it shows a mint strip “Panduan selesai — 5 dari 5 langkah tercatat di aplikasi.” with `Ulangi panduan`.
- **Presentation.** Calm progress, not game mechanics: no points, streaks, leaderboards, confetti or badges
  collection. Header toolbar shows `Panduan · langkah n dari 5` + `n/5 selesai` (or `n/5 langkah` next to the
  tabs); `Role="progressbar"` with Indonesian label; done steps mint with check tile + `Selesai` badge; active
  step forest-bordered white card; upcoming steps faded with “Menunggu langkah sebelumnya.”; footer
  `Ulangi panduan` + `Tanya buku`. Loading skeleton while audit/store hydrates; `ErrorBox` with retry when
  `/api/audit` fails. No new API endpoints; in Go API mode the same audit actions are read from `/api/audit`.
- **Tests:** `test/guide.test.mts` covers baseline exclusion, event/visit completion, rejected + approved drafts,
  `question.asked`/`report.question_asked`, path mapping, restart, dismiss persistence and `parseGuideStore`
  validation. DOM flow verified at 1280/1440/390 (see README Verified).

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

Measurements behind the dock threshold (DESIGN.md §4: no max-width cap; wide tables use extra
width):

- Fixed desktop sidebar 264 px. Main padding `lg:px-8` (32) / `xl:px-10` (40).
- Ledger trial-balance and Kepatuhan mapping tables use `overflow-x-auto` wrappers with a sensible
  `min-w` (820px documented; the trial balance renders ~680px); cards add 24 px padding each side.
- **Closed rail**: 44 px wide, fixed right edge, shown ≥768 px except `/ask`; content wrapper reserves
  `padding-right: 44px` (`md:pr-11`). At 1280: `1280 − 264 − 80 − 44 = 892` content (card inner 844 ≥ 820);
  at 1440: 1052. Verified by DOM: no document/main overflow and no `overflow-x-auto` table overflowing at
  1280/1440. The desktop sidebar itself can collapse from 264px to a 64px icon rail (`kenshi.sidebar.collapsed`);
  the wrapper's `padding-left` follows (264 ↔ 64), so all content-width numbers here are conservative — a
  collapsed sidebar only widens the content (1280 collapsed + docked panel: main 836px, zero overflow).
- **Overlay range (768–1279)**: the open panel is a 400 px right drawer with backdrop and reserves no width
  (the `.assistant-open` padding rule only matches inside `@media (min-width: 1280px)`, and `md:pr-11` is off
  while open); the saved docked width is ignored and no resize handle renders. At 1024 the main column keeps
  696 px and `docOverflow 0`.
- **Docked (≥1280)**: the open panel is fixed right with width `var(--assistant-width, 380px)` (from
  `kenshi.assistant.width.v1`, 380 default, 320–480 user range) and the content wrapper reserves exactly the
  same `--assistant-width` via `padding-right` — the main column is pushed/shrunk inward instead of covered,
  gap 0, no backdrop, `aria-modal` omitted. The dynamic max is
  `viewport − 264 sidebar − 80 main padding − 500 main minimum` → 1280: **436**; 1324+: **480**.
  At the 380 default, content width `viewport − 264 − 380 − 80` → 1280: 556 px; 1440: 716 px; 1600: 876 px;
  1920: 1196 px. At the 320 minimum: 616 px at 1280/1440; at the 480 max: 616 px at 1440, 1096 px at 1920.
  `docOverflow 0`, `mainOverflow 0` at 1280/1440/1600/1920. Drag/keyboard persist the width; viewport
  clamping never overwrites a wider stored preference.
  - Consequence at 1280–1440: at the default 380px width the ledger trial-balance table scrolls **inside its
    own** `overflow-x-auto` wrapper (DOM at 1280: 680/554) while the rest of the page stays visible; by 1440 the
    table fits (DOM `hOverflow []`) and 1600 keeps the 820px mapping table inside its card without scroll.
    That internal table scroll at 1280 default is accepted to keep the panel useful by default; the user can
    narrow the panel to 320px (main 616px at 1280) or collapse it to the 44px rail.
  - Why not dock below 1280: at 1024 even the 320px minimum plus sidebar/padding leaves only 360px of content;
    docking would be too cramped, so 768–1279 uses the overlay drawer.
- z-index: sidebar 40, collapsed rail 30 < backdrop 44 < panel 45 < JournalDrawer 55 < Modal 60 < command
  palette 70 < toast 80. Citation drawers therefore open above the panel and return to it on close.
- Sheet on mobile: `w-full`, header has close; panel content scrolls; no changes to bottom tabs
  (still six cells) or `pb-28`. Rail is `hidden` below 768px; the labeled **Tanya** pill (79 px wide)
  sits in the sticky top bar and was DOM-verified to fit at 756 and 390 (top-bar overflow 0, workspace name
  truncates).
- Navigation: a docked panel survives route changes (the wrapper keeps the `--assistant-width` reservation,
  `usePageAskContext` re-scopes the context strip); an overlay panel closes on navigation; `/ask` always
  closes the panel and drops both the 44px and `--assistant-width` reservations (`padding-right: 0`).

## 9. Accessibility and keyboard

- `role="dialog"`, `aria-label="Tanya buku"`; `aria-modal={true}` only in overlay modes — a docked panel
  omits `aria-modal` and renders no backdrop so the page behind remains operable.
- Toggle: `⌘J` / `Ctrl+J`; `Escape` closes when no dialog is stacked above; focus returns to the
  previously focused element; composer receives focus on open.
- Textarea labelled "Tulis pertanyaan"; Enter sends, Shift+Enter newline (existing behaviour).
- Suggestion chips, citation chips, action links are native buttons/links with visible focus rings
  (existing `buttonStyles`/utility classes).
- Sidebar Tanya row uses `aria-current="page"` on `/ask` and `aria-expanded` when it controls the panel. The
  collapsed rail is a native button with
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
extensionless TS imports. 54 tests total: `test/assistant.test.mts` (12 tests over pure functions in
`src/lib/assistant.ts`, the mock engine and chat snapshot), `test/system-diagram.test.mts` (2 tests),
`test/guide.test.mts` (7 tests for the Panduan resolver), `test/documents.test.mts` (5 tests for the AI Box
document library search/filter/sort/pagination helpers), `test/intake.test.mts` (11 tests for multi-format
document intake + PDF fixtures), `test/rows.test.mts` (4 tests for Baris terbaca filtering/paging),
`test/upload-summary.test.mts` (3 tests for the upload success card helpers), `test/box-view.test.mts` (4 tests
for the progressive AI Box layout threshold, preview cap, draggable Riwayat rail clamp and stored width parse),
`test/assistant-panel.test.mts` (2 tests for the docked Tanya panel width default 380 / 320–480 clamp keeping
≥500px main at 1280–1920 and stored-width parse), `test/ledger-view.test.mts` (2 tests for ledger column sort
directions/stability) and `test/review-view.test.mts` (1 test for review tab deep-link parsing) and a fixture
byte-equality test. Assistant coverage:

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

DOM/browser checks (recorded in the delivery report): closed 44 px rail at 1280/1440 (vertical label,
`aria-controls`, wrapper `padding-right: 44px`, doc/main overflow 0, ledger tables non-scrolling); rail click
at 1280/1440/1600 opens the **docked** panel (380 px default; no backdrop, no `aria-modal`, wrapper
`padding-right: 380px` via `--assistant-width`, `docOverflow 0`, `mainOverflow 0`, main right edge = panel left
edge (`gap 0`)); **resizable width** — the separator handle at the panel's left edge (12px hit area,
`aria-valuenow 380/min 320/max 480`, `aria-controls="assistant-panel"`) drags 380→420 at 1440 with the panel
reflowing to x 1020 / main 756 / padding 420 / gap 0, `html[data-assistant-resizing="1"]`, body
`col-resize` + `user-select:none`, padding transition `none` during the drag; release stores
`kenshi.assistant.width.v1="420"` and reload+reopen restores 420 (padding 420, gap 0). Home→320 / End→480 /
ArrowLeft/ArrowRight (±16, Shift ±8) each persist; ArrowLeft at the cap leaves the stored width untouched;
double-click resets 380 (stored "380"). At 1280 a stored 480 clamps to 436 (`aria-valuemax 436`, main content
500px, stored "480" preserved), growing to 1440 restores 480, shrinking back re-clamps 436; dragging clamps
436 max / 320 min. At 1920 with panel 480 the AI Box workspace 1096px remains `wide`; at 320 docked Tanya and
Panduan have zero horizontal overflow (panel 319/319). Crossing 1024 live switches to the 400px overlay (no
`data-docked`, no handle, `aria-modal="true"`, backdrop, padding-right 0, stored width kept) and back to 1440
redocks at the stored width; 390 keeps the full-width overlay with no handle; closing mid-drag clears
`data-assistant-resizing` and restores body cursor/selection;
ledger trial balance scrolls only inside its wrapper at 1280 default (680/554), fits by 1440/1600; clicking a ledger
tab in main while docked still works (SWR to `?tab=tb`, context becomes "Buku besar · Neraca saldo");
sidebar navigation keeps the docked panel open and re-scopes context (`/review` → "Persetujuan",
`--assistant-width` reservation preserved); header collapse / Esc / ⌘J return to the rail; below 1280 (1024) the panel is the 400 px
overlay with backdrop + `aria-modal="true"` and no reserved width; `/ask` hides the rail, reserves
`padding-right: 0`, and ⌘J does not open a panel; 756/390 show the labeled **Tanya** pill (79 px, top-bar
overflow 0, 6 bottom tabs, workspace name truncates) which opens the 400 px/full-width overlay sheet with
backdrop, and backdrop/Esc close it; `⌘K` quick question opens the panel docked at 1280; citation opens
JournalDrawer above the panel; thread shared panel ↔ `/ask`; guard answer visible; audit detail visible in
`/audit`.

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

Dock follow-up on `feature/ask-dock`:

10. `feat(shell): dock the Tanya panel and push the content column` (≥1280 docked 380px + `padding-right:
    380px`, no backdrop/`aria-modal`; docked panel survives navigation; overlay below 1280 unchanged; pin
    toggle, `kenshi.assistant.pinned` and the pin icon removed)
11. `docs: document the docked Tanya panel` (DESIGN.md, README, this PRD)

Resizable-width follow-up on `feature/assistant-resizable-panel`:

12. `feat(shell): make the docked Tanya panel resizable and persisted` (left-edge separator 320–480px,
    default 380, dynamic max keeping ≥500px main at 1280, `kenshi.assistant.width.v1`,
    `--assistant-width` shared by panel + content reservation, drag/keyboard/double-click reset,
    transition/cursor lock during drag, overlay untouched)
13. `docs: document the resizable Tanya panel` (DESIGN.md, README, this PRD, frontend README)

Merge `--no-ff` into `develop`; no push.

## 13. Risks and follow-ups

- **Answer context is advisory**: `context` enriches audit and suggestions; answers stay
  ledger-global. A later pass can scope answers per journal/draft id ("jurnal ini untuk apa?").
- **Go parity**: add `context`/`scope_label`/`actions` to the Go API and its LLM path (LLM may only
  paraphrase retrieved facts and must keep citations).
- **ReportAssistantDrawer** can adopt `AskThread` once compliance citations and ledger citations share
  a shape.
- **Saved threads** (session persistence) is explicitly out of scope; add only with a privacy story.
- **Docked width at 1280–1440**: docking reserves the user's panel width (380px default), so data tables
  (ledger trial balance) still scroll horizontally inside their own wrapper at those widths. Accepted to keep
  the panel useful by default; the resizable handle lets users reclaim space down to 320px (main 616px at
  1280) and the dynamic max never lets main drop below 500px at 1280.
