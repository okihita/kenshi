# Kenshi — design notes

Working design system behind the Kenshi UI prototype: *why* things look the way they do, and how to extend them
without breaking the whole.

## 1. Design intent

Kenshi is bookkeeping software for a warung, a coffee roaster, a small distributor — people who are careful with
money and tired of tools that feel either like a 2009 ERP or like a crypto dashboard. The interface must feel like a
**reliable banking back office**, not a generic AI product page:

1. **Institutional and calm.** Cool bank-paper canvas, white cards, navy structure, a single brass accent and
   muted semantic status tones. The loudest thing on the page is the number that matters, never a gradient, glow
   or decorative illustration.
2. **Ledger first, chat second.** Navigation, tables and journals carry the product. AI is present where it helps
   (drafts, confidence, cited answers) but is labelled in plain Bahasa Indonesia instead of sparkle icons, chat
   bubbles everywhere, or "magic" copy.
3. **Explainable by construction.** Every draft shows *why* (classification reason), *from where* (quoted raw lines
   with filenames), *how sure* (confidence ring/percent) and *what it will do* (debit/credit lines plus both rule
   checks). Trust is part of the layout, not a dialog you have to open.
4. **Tactile, not animated for show.** Buttons press down 1px with an inset shadow; segmented switches have a
   rubbery thumb; a destructive commit is **press-and-hold** or **slide-to-confirm**; the agent's four steps carry
   real status marks. Motion is short, reduced-motion aware and communicates state.

Copy is **Bahasa Indonesia** throughout (English technical docs). Voice: short, factual, concrete — "Tidak ada
jurnal yang masuk buku besar tanpa persetujuan", not "Supercharge your workflow".

## 2. Visual language

### Tokens (`src/app/globals.css`, `@theme inline`)

Legacy token names are kept so existing call-sites re-skin cleanly: `forest` is now the **bank navy**, `lime` is
the **brass accent**.

| Token | Value | Used for |
|---|---|---|
| `paper` / `paper-deep` | `#f1f3f2` / `#e3e8e7` | Cool grey canvas, control tracks, quiet insets |
| `card` | `#ffffff` | Surfaces, modals, drawers, inputs |
| `ink` / `ink-soft` | `#0d2137` / `#2b4055` | Primary / secondary text |
| `muted` | `#56677a` | Metadata, captions |
| `line` / `line-strong` | `#dde3e8` / `#bcc8d2` | Hairlines, table rules, control outlines |
| `forest` / `forest-deep` / `forest-soft` | `#0f2c46` / `#081c2f` / `#1e4767` | Sidebar, primary actions, the account panel |
| `lime` / `lime-soft` | `#c9a44c` / `#f6edd9` | Brass accent: active indicator, one "good news" highlight |
| `mint`, `amber`, `rust`, `clay`, `sky`, `violet` (+ `-soft`, `-ink`, `-line`) | e.g. `amber #b3701a` | Semantic badge tones: success / waiting / rejected / reversed / document / AI-derived |

Semantic tones always go through `toneBadge`, `toneDot` and `toneSoftBg` in `src/lib/labels.ts`; never hand-pick
a colour for a status.

Radii are deliberately restrained: `--radius-md` 6px, `--radius-lg` 8px, `--radius-xl/2xl` 10px, `--radius-3xl`
12px. Work surfaces use **8–10px corners**, controls 8px; nothing is a pill except tiny status dots.

### Type scale

- **Display and UI:** `Geist` 400–600 everywhere; there is no separate serif face. `font-display` is an alias that
  adds weight/tight tracking, used on figures and legacy display spots.
- Page title `24px → 27px` semibold; section titles `15px`; body `12.5–13.5px`; metadata `11–12px`; buttons `13px`.
- **Mono:** `Geist Mono` for IDs, column headings, timestamps, JSON, field hints and tabular figures. Headings are
  sentence case with no wide tracking; table headers are small (`10px`), uppercase and `0.08em` tracked.
- All money uses `font-variant-numeric: tabular-nums` (`.tnum`). Negative money uses `−` from `formatIDR`, never a
  hyphen; percentages use Indonesian decimal comma with no space (`80,8%`).

### Shape and depth

- Cards: `rounded-lg`/`rounded-2xl` (8–10px), 1px cool-grey border, `rgba(13,33,55,0.04)` shadow. No lime glow.
- Inputs: 8px radius, strong border, `inset 0 1px 2px rgba(13,33,55,0.05)` pressed-in feel, focus ring `forest/15`.
- Buttons: 8px radius, 1px border, inset top highlight, `active:translate-y-px` and pressed shadow; sizes 32/36/44px.
- Dark surfaces (sidebar, account panel, roadmap "Akuntansi" card) use `forest-deep` with white/65+ body copy.

### Iconography

38 hand-written inline SVG icons (`src/components/icons.tsx`, 24×24 grid, 1.7 stroke, round caps). No icon font, no
emoji in the interface. The AI assistant is marked by a square **K** monogram rather than a sparkles glyph.

## 3. React Bits components (tactile layer)

Five components from [React Bits](https://reactbits.dev) (vendored under `src/components/reactbits/`, license notes
there) provide physical-feeling micro-interactions while staying inside the ledger palette (`RubberSegment` is
still vendored but has no current call site after AI Box intake became file-only):

| Component | Where | Interaction |
|---|---|---|
| `CountUp` via `CountStat` | AI Box: inline baseline stats (siap diproses / menunggu Anda) and agent result tiles | Integer counters count up on mount, then settle on the exact number by wall clock even in headless/reduced-motion contexts |
| `CountMoney` | Ringkasan: balance hero, revenue, COGS, net profit | Renders the exact `formatIDR` string on first paint — rupiah never animates through wrong intermediate figures |
| `StatusMark` | AI Box agent steps | Animated pending/run/done/fail marks with localized screen-reader text |
| `HoldButton` | Persetujuan reverse modal | Press and hold ~1.1s to confirm a journal reversal; releasing or blurring cancels |
| `SlideCommit` | Pengaturan reset modal | Slide handle to the end to confirm resetting the demo; shows success state before reload |

Colours, radii and sizes are passed at the call site to match the banking tokens. Only two additive props were
added for Indonesian accessibility copy (`HoldButton.hint`, `StatusMark.texts`); vendored files are excluded
from the React Compiler lint rule in `eslint.config.mjs`. `FoldSend` was retired when the chat composer moved to
shadcn's `InputGroup` send button (see §5).

## 4. Layout and responsive behaviour

- **Desktop (≥ 768px):** fixed 264px `forest-deep` sidebar — workspace card ("Mode demo · data fiktif"), ⌘K search
  trigger, six primary pages with counts, a **"Pelaporan SAK EP"** group (Laporan keuangan, Kepatuhan with blocker
  badge, Transisi SAK EP), and a footer utility group with **Cara kerja directly above Pengaturan**. No brand block, agent-status card, profile block, or "Segera hadir" menu (removed as
  fluff). **The sidebar collapses** via a chevron button in its header to a 64px icon rail (state persisted under
  `kenshi.sidebar.collapsed`): workspace card and text labels are replaced by icons + `sr-only` labels + `title`
  tooltips, the ⌘K trigger becomes a search icon button, sections get a hairline divider, and the pending/blocker
  badges become small corner dots. The content wrapper's left padding follows (`md:pl-[264px]` ↔ `md:pl-16`), and the
  toggle exposes `aria-expanded` / `aria-controls="app-sidebar"`. Mobile (<768px) is unchanged (sidebar hidden).
  **No refresh flash:** `app/layout.tsx` prints a tiny inline script before the app markup that reads
  `kenshi.sidebar.collapsed` and, when `"1"`, sets `data-sidebar-collapsed` + `data-sidebar-booting` on `<html>`
  during parse; `globals.css` pins `#app-sidebar` to `4rem`, `.app-shell-content` `padding-left` to `4rem` and
  hides the sidebar's inner chrome while booting. `AppShell` restores the same state from localStorage, removes
  both bootstrap attributes once React owns the layout, and `<html suppressHydrationWarning>` keeps the intentional
  pre-hydration attributes from logging a hydration warning. Expanded workspaces see no attributes and hydrate
  264px directly.
  Main column is **full width** beside the sidebar (`lg:px-8 xl:px-10`, no max-width cap), 12-column grid,
  gap 16px.
- **Navigation lives in the shell only.** Sidebar, ⌘K palette and mobile tabs/sheet own every route; page headers never
  repeat a bare link to a sidebar destination. Header `actions` either do something on the current page (modal, drawer)
  or carry state into the next workflow step (AI Box `Tinjau N draf`, Kepatuhan `Tutup periode` / closed-state
  `Lihat laporan final`). Contextual in-card links ("Tinjau semua", "Rincian", empty-state → AI Box) stay.
- **Tanya buku panel.** One shared assistant thread (`AssistantProvider`) serves `/ask` and a global right-side
  panel. Closed, desktop routes (≥768px, except `/ask`) show a 44px collapsed rail at the right edge — book icon,
  vertical "Tanya buku", `⌘J` hint — and the content wrapper reserves `padding-right: 44px`; the rail itself opens
  the panel. Open at **≥1280px** the panel is **docked**: **380px by default, user-resizable 320–480px**
  from its left-edge separator handle (drag, ArrowLeft/ArrowRight ±16px, Shift ±8px, Home/End, double-click
  resets 380), and the wrapper reserves exactly the same `--assistant-width` via `padding-right` so the main
  column is pushed inward — no backdrop, content stays visible and interactive, and the panel stays open
  across page navigation (the rail disappears while open). Width is saved in
  `kenshi.assistant.width.v1`; it clamps dynamically so the main column keeps ≥500px at 1280 (max 436 at
  1280, 480 from 1324) without overwriting a wider stored preference when the viewport shrinks; the handle and
  saved width apply only when docked (overlay/mobile stay fixed — 400px drawer below 1280, full-width sheet
  below 768). Tanya and Panduan share the width. Below 1280px (768–1279) it is an overlay
  drawer 400px with backdrop; below 768 a full-width sheet with backdrop. Navigating to `/ask` always closes the
  panel. The sidebar **Tanya** row opens the panel (normal link on `/ask`), `⌘J`/`Ctrl+J` toggles it, mobile has a
  labeled **Tanya** top-bar button, ⌘K quick questions ask in the panel. Answer anatomy: intent badge → answer →
  scope line → journal citation chips → action links. Read-only guard intents refuse write requests and
  out-of-scope questions; page context (`Buku besar · PPN`) tunes the chips. The header has a shadcn `Tabs` switch
  **Tanya | Panduan**: Tanya is the grounded chat; **Panduan** is a deterministic five-step onboarding checklist
  rendered by `GuidePanel` (no LLM, no ledger writes). `AssistantProvider` derives it from `/api/audit?limit=400`
  events after a baseline `event.id`, plus one recorded visit to Buku besar/Laporan; a fresh demo auto-opens the
  panel once on Ringkasan in Panduan mode (`kenshi.guide.v1`, `auto_opened`), and Ringkasan mirrors it with a
  compact **“Langkah berikutnya”** `GuideSummaryCard`. Full spec: [`ASK_PANEL.md`](ASK_PANEL.md) §6.10.
- **Sidebar breakpoint is `md` (768px)**; content grids stay 1–2 columns until `xl` (1280). Two-pane Review cards
  use `lg`. Big figures never overflow: amounts are `20–36px` sans tabular figures. At 1920px the main column
  measures 1656px; statement/tax tables and the Kepatuhan tables use the extra width instead of leaving gutters.
- **Mobile (< 768px):** sticky top bar (workspace name, Demo chip, search → command palette, settings) plus a
  six-cell bottom bar — **Ringkas, AI Box, Tinjau, Laporan, Kepatuhan, Lainnya** — with a 2px active bar and amber
  pending/blocker badges; `main` reserves `pb-28` for it. `Lainnya` opens a bottom sheet: **Kerja** (Buku besar,
  Tanya, Jejak audit, Cara kerja, Pengaturan) and **Pelaporan SAK EP** (Transisi SAK EP); backdrop/close/Escape/navigation closes
  it and body scroll locks while open. Verified at 390px.
- Tables live in `overflow-x-auto` wrappers with a sensible `min-w` (trial balance 820px, mapping 820px); numeric
  columns are right-aligned, tabular and `whitespace-nowrap`. Ledger/log rows are CSS grids with fixed time/actor
  columns so values line up across days. Compliance statement rows use flex-wrap so labels wrap instead of
  overflowing at 390px.

## 5. Components — shadcn/ui foundation + `src/components/ui.tsx` wrappers

- **shadcn/ui foundation** (`src/components/shadcn/`, `components.json`) — radix-nova preset components built on
  `radix-ui`, CVA, `cn`, `lucide-react`, `cmdk`, `@shadcn/react` and `tw-animate-css`: Button, Card, Badge, Dialog,
  Sheet, Tabs, Input, Textarea, Select, RadioGroup, Slider, Label, Separator, Skeleton, Command, and the chat set
  Message/MessageAvatar/MessageContent/MessageHeader, MessageScroller (Provider/Root/Viewport/Content/Item/Button),
  Bubble/BubbleContent/BubbleGroup, Marker, Attachment, InputGroup and Spinner. `components.json` maps
  `aliases.ui` to `@/components/shadcn` so generated files sit beside — not inside — `ui.tsx`; add more with
  `npx shadcn@latest add <name>`. `globals.css` maps shadcn's CSS variables onto the ledger palette (`--primary`
  `#0f2c46`, `--background` `#f1f3f2`, `--card` `#fff`, `--foreground` `#0d2137`, `--muted-foreground` `#56677a`,
  `--border` `#dde3e8`, `--input` `#bcc8d2`, `--destructive` `#b02a1c`, `--ring` `#0f2c46`) and keeps Kenshi's
  restrained 6–12px radius scale. **Token gotcha:** `bg-muted` is the pre-existing text colour (`--color-muted:
  #56677a`), so shadcn surfaces use `bg-paper` / `bg-paper-deep` (the generated components were edited accordingly);
  the Command palette chrome, dialog/overlay z-indices (Dialog 60/59, Sheet 55/54) and field look live in those
  files too.
- **Wrappers in `ui.tsx` (stable app API)** — **Button** (shadcn Button + CVA-backed `buttonStyles`: `primary` navy,
  `accent` brass, `secondary` white card, `outline`, `ghost`, `danger` rust; `sm` 32px, `md` 36px, `lg` 44px; 8px
  radius; links use `buttonStyles()`), **Card** (shadcn Card, 10px radius), **Badge** (shadcn Badge + tone/dot/icon
  classes), **Skeleton** (shadcn Skeleton + `.skeleton` shimmer), **Segmented** (shadcn `Tabs`/`TabsList`/
  `TabsTrigger` with 2px forest underline + count chips and Radix arrow-key roving — review tabs, audit actors,
  ledger tabs, statement tabs, Kepatuhan hub), **Modal** → shadcn
  `Dialog` (role dialog, focus trap, scroll lock, ESC/backdrop close, sticky footer), **Drawer** → shadcn `Sheet`
  (540px right sheet, same footer, z 55), **Divider** → `Separator`. **Forms:** Input, Textarea, Select,
  RadioGroup/RadioGroupItem, Slider and Label are re-exported shadcn components used directly across the app and
  compliance layer (Box library search, ledger/audit/mapping search, settings profile, Reject modal, policy options,
  confidence threshold, assistant composer). **CommandPalette** is shadcn `Command`/`CommandInput`/`CommandList`/
  `CommandGroup`/`CommandItem` (cmdk) keeping the existing substring filter, quick-ask Enter flow (opens the Tanya
  panel and asks), `persetujuan` navigation, ESC/backdrop close and body-scroll lock.
- **Chat surfaces on shadcn chat primitives** — `AskThread` (shared `/ask` + panel), `AssistantPanel`,
  `AssistantAvatar` and `ReportAssistantDrawer` compose the shadcn chat set: `MessageScrollerProvider autoScroll` +
  `MessageScroller`/`Viewport` (`role="region"`, tabindex 0)/`Content`/`Item` and `MessageScrollerButton`
  ("Gulir ke pesan terbaru"), `Message` (`align` start/end) with `MessageAvatar` (forest book tile, 28/32px),
  `MessageContent`, `MessageHeader` (Asisten + intent `Badge`), `Bubble`/`BubbleContent` (user default primary
  navy; assistant `outline` paper/60 + line border; error `destructive` rust-soft/rust-ink; 8px dialog corner +
  4.8px grouped corner), `Marker` (scope line, report disclaimer, panel context strip, "Menghitung…" status with
  `Spinner`), `Attachment` cards (journal sources with ID/label/amount; report citations with media + title +
  description), `Button asChild` action links, `Bubble` outline buttons for suggestion quick replies, and the
  `InputGroup` composer (`InputGroupTextarea` + right `InputGroupAddon` with 36×36 navy `InputGroupButton` send:
  `ArrowUpIcon`, `Spinner` while sending, disabled until text; Enter sends / Shift+Enter newline). Panel header
  actions are shadcn `Button`s (36×36 white outline). `FoldSend` is retired from `reactbits/`.
- **Optional Command Code phrasing** (`src/lib/llm.ts` + `src/app/llm/chat/route.ts`) — after the deterministic
  answer is computed, `refineGroundedAnswer` posts `{mode, question, official, details, snapshot}` to the
  same-origin server route (never exposing `KENSHI_LLM_API_KEY`; the key lives in gitignored
  `frontend/.env.local`). The route calls the OpenAI-compatible Command Code Provider API
  (`/provider/v1/chat/completions`, default model `deepseek/deepseek-v4.1-flash-fast`, JSON-object response,
  `CommandCode-Session-Id`, 20s timeout) with strict Indonesian prompts: only the official answer + context +
  compact mock-ledger snapshot (`buildChatSnapshot`: months, balances, VAT, 18 recent posted journals with lines,
  pending drafts, totals) may be used; no new numbers/IDs, preserve refusals/disclaimers, ≤110 words. Only the
  answer text is replaced — sources, citations, actions, scope and intent stay deterministic. `guard_*` intents
  never call the LLM. Refined replies show a violet **Command Code** `Badge` in `MessageHeader` (tooltip names
  the model). Any 503/502/timeout/parse failure returns null and the UI keeps `res.answer`; 503 disables the
  refinement for the page session. `/ask`, the docked Tanya panel and `ReportAssistantDrawer` all share the helper.
- **Optional vision OCR** (`src/lib/document-intake.ts` + `src/app/llm/ocr/route.ts`) — images, image-only PDFs
  and PDFs whose text layer fails deterministic parsing are rasterised in the browser (JPEG, ≤1600px) and posted
  to the server-only `POST /llm/ocr` route; the Command Code vision model transcribes text only (no analysis), the
  route retries once on empty/5xx, and neither images nor OCR text are persisted. The key never reaches the
  browser; a missing key returns 503 and the AI Box shows a localized error while text PDF/DOC/DOCX/XLS/XLSX/CSV
  intake still works offline. Unparseable OCR output falls through to the same deterministic parser and error paths.
- **App-only primitives (still in `ui.tsx`)** — **Kicker** (small mono label, sentence case), **SectionTitle** (`h2`,
  15px semibold, optional aside), **ConfidenceTag** (≥90% mint, ≥75% amber, else rust), **ConfidenceRing** (SVG arc
  with darker AA-safe numerals), **IconTile**, **PageHeader** (`h1` + plain description; optional right-aligned
  `meta` line above actions for date/context, as on Ringkasan; the deprecated `kicker` prop is ignored),
  **EmptyState**, **ErrorBox**, **LoadingBlock**, **Toast** (role status, auto-dismiss 4.6s — Sonner not adopted;
  the tone-aware context provider stays). These have no shadcn counterpart or are layout-specific.
- **Assistant components** — `AskThread` (shadcn MessageScroller/Message/Bubble/Marker/Attachment/InputGroup
  thread: messages, citation attachments, action links, suggestion bubbles and composer; `page` | `panel`
  variants), `AssistantProvider` (shared thread state, open/docked viewport state, docked width preference
  + viewport clamp + `--assistant-width` source, ⌘J, page ask
  context via `usePageAskContext`), `AssistantAvatar` (shadcn `MessageAvatar`), `AssistantPanel` (collapsed 44px
  rail, docked/overlay panel, left-edge `PanelResizer` separator handle, shadcn header buttons, shadcn Tabs
  mode switch, Marker context strip, JournalDrawer;
  `GuidePanel` is the Panduan tab body with progress bar, ordered step cards, inline `ErrorBox`/skeleton states and
  footer restart/Tanya actions; `GuideSummaryCard` is the Ringkasan “Langkah berikutnya” card with progress bar,
  `Buka panduan` and `Sembunyikan kartu panduan`). `AssistantProvider` owns BOTH the shared thread and the guide
  store/view: it hydrates `kenshi.guide.v1`, captures the audit baseline on first visit, auto-opens the guide once
  on Ringkasan, records the `/ledger` + `/laporan` visit step, refreshes the audit on questions/data changes, and
  exposes `panelMode`, `openGuide`, `restartGuide`, `dismissGuideSummary`. `/ask` renders the same thread in the
  page layout; `ReportAssistantDrawer` keeps its statement-scoped conversation on the same chat primitives.
- **SAK EP compliance components** (`src/components/compliance/`) — `PolicyRegister` (collapsible cards, shadcn
  `RadioGroup` options, apply button), `DisclosureRegister` (cards with facts, AI draft block, shadcn `Textarea`,
  confirm / not-applicable), `MappingTable` (search with clear icon + table). `ComplianceProfileForm` (in `src/components/`) uses
  role-radio cards with arrow-key support plus shadcn `Select`/`Input` fields. `ReportAssistantDrawer` reuses
  `Drawer` + the shadcn chat primitives (MessageScroller/Message/Bubble/Attachment/InputGroup). `HoldButton`
  (React Bits) is reused for press-and-hold **Tutup periode**. The dashboard compliance strip is a server-safe
  section in `app/page.tsx`; it renders only after the mock overview resolves.
- **Charts** (`src/components/charts.tsx`) — `Sparkline`, `MonthlyBarsChart` (pure CSS/SVG columns, zero measuring
  observers so it renders in prerender/SSR; each month is a real `<button>` with an accessible name including
  penjualan/biaya/laba bersih, `aria-pressed` pinning for click/keyboard focus, hover tooltip on desktop and an
  inline detail panel on mobile), and a residual `DonutChart` (no page currently uses it). Ledger expense
  composition is a horizontal **stacked bar** + list, not a donut. **System-design diagrams** use Mermaid 13 only
  (`mermaid` dep, lazily imported by `src/components/system/MermaidDiagram.tsx`, sources in
  `src/lib/system-diagram.ts`) — Mermaid only, no graph library or chart runtime.

## 6. Screen decisions worth preserving

- **Ringkasan:** plain title "Ringkasan" with the today date at the header top right and one primary `Masukkan
  dokumen` header action (workspace name lives in the shell, not repeated here; no period subtitle; Tanya is not
  repeated in the header — it lives in the sidebar and the quick-ask card); amber queue alert, a **level-1 SAK EP
  compliance strip**
  (framework badge, status dot, readiness line, `Lihat laporan` / `Tinjau kepatuhan`), then a 12-column dashboard:
  navy account panel (BCA ·•••• 4821, saldo kas & bank as exact `formatIDR`, brass sparkline, monthly profit line), a
  four-cell period summary strip (Penjualan / HPP / Laba bersih / Margin kotor with delta arrows), premium chart
  and compact P&L table, then "Menanti keputusan Anda" (confidence tags, amounts, total waiting footer) beside
  activity log, plus quick questions. Closed-month logic compares against the last closed month; the running month
  is flagged `berjalan`.
- **AI Box (progressive workspace):** three zones on a wide container (≥1040px, e.g. 1440 with Tanya closed):
  **Riwayat** 280px default (draggable 232–360px, clamped so the workbench keeps ≥360px and the right pane keeps
  340px), **Unggah & proses** flexible, **Analisis & hasil** 340px, all top-aligned and calm on first paint.
  Container width is measured (`box-view.ts` + `ResizeObserver` + window-resize fallback), not viewport,
  because sidebar/Tanya change available width. The rail's right edge carries a 16px hit-area `role="separator"`
  grab handle in the gap (4px line pill, hover/focus/drag forest colour, `aria-label="Atur lebar panel Riwayat"`,
  `aria-valuemin/max/now/valuetext`): pointer drag resets `data-dragging`, sets body cursor `col-resize` and
  `userSelect:none`, clamps live, and persists on release to `kenshi.box.historyWidth.v1`; keyboard
  ArrowLeft/Right ±16px (Shift ±8px), Home/End to limits, double-click resets to 280px; the stored value is
  restored before paint on load, and on narrower screens the displayed width clamps to the current workspace
  while the preference is kept for wider screens. Below 1040px the same three panels become `Riwayat | Unggah |
  Hasil` `Segmented` tabs with inactive panels hidden (upload mode/card/content and selection survive tab and
  layout switches, no handle shown); narrowing while a document/result is focused opens `Hasil`, and a
  deep-linked `?doc=` opens `Hasil` on compact. The wide grid falls back to one column below `lg:` before
  measurement so small screens never overflow. **Visual hierarchy — one focal point at a time:** fresh `/box`
  has **zero filled primary buttons**; the only large focus surface is the cream-tinted dropzone
  (`lime-soft/45`, dashed `forest/30`, rounded-xl, white circular icon). The page-header `Tinjau N draf` link,
  `Semua dokumen` / `Semua baris` header links, `Lihat semua baris`, and the sample-upload controls are all
  borderless transparent tertiary text links. When rows are ready, `Jalankan agen · N baris` becomes the single
  filled primary; after a run it reverts to a transparent disabled ghost (`Semua baris sudah diproses`), so
  the right pane's `Tinjau N draf` is the only filled primary. **Riwayat** is a compact newest-first list
  (filename; `Kind · n baris · short date`); kind icons are neutral muted (no per-kind colour tiles), only the
  selected row carries the accent (cream `lime-soft/60` background, 2px forest rail, white icon tile,
  `aria-current="true"`), and row chevrons stay opacity 0 until hover/focus (active row visible); header title
  row pairs `Riwayat` with the quiet `Semua dokumen` text link, and the count subtitle (`N dokumen · terbaru
  dulu`) sits on its own single-line truncated row so it never wraps when the rail narrows to 232px; on wide layouts **all three cards** (Riwayat, Unggah & proses, Analisis &
  hasil) stretch to one equal-height grid row of at least `calc(100dvh - workspace top - 16px)` — the row grows
  with the workbench if its content needs more height, and a `-32px` bottom margin turns main's `md:pb-12` into
  a 16px gap. Riwayat's list is `flex-1 min-h-0` scrolling internally and its resize handle spans the full rail;
  Unggah & proses is a full-height flex column that keeps the upload cluster at the top and pins the `Agen`
  footer to the bottom (the footnote gains a matching bottom gap); Analisis & hasil centers its quiet empty
  prompt in the free space, while document preview and agent result content keep the top and pin their footer
  actions (`Lihat semua baris`, `Tinjau N draf` + note) to the bottom. In compact tabs all three keep their
  natural height and capped scrollers (no handle). Internal spacing is tight and aligned: header/icon
  inset 15px, 28px icon tile, 8px gap, list `p-1.5`,
  rows `px-2 py-2` (filename 12px, meta 11px), giving a 51px filename inset and 188px filename column at the
  default 280px rail (266px column at 390px). The full library lives in a 540px
  drawer: search (`Cari nama, ID, atau jenis…`, multi-token, clear button + Esc), kind filter with counts,
  newest/oldest/name sort, 6 / 12 / 24 per page, range + accessible pagination, filtered-empty state with
  `Hapus filter`; selecting a row selects the document, closes the drawer and leaves `?doc=`.
  **Unggah & proses** combines intake and agent in one card. Intake is file-only and realistic: four
  quiet underlined **Coba contoh** text-link buttons (`Invoice PDF`, `Mutasi PDF`, `Faktur PPN (OCR)`,
  `Struk foto (OCR)`; no borders or fills, 28px desktop / 36px mobile tap targets) fetch `/samples`
  PDFs + a JPG receipt (no paste-text toggle or TXT/CSV sample cards; CSV/TXT/JSON remain accepted by the
  parser/extractor for edge uploads but are not advertised), and
  browser-side extraction (`pdfjs-dist` via `pdf-layout.ts`, `mammoth`, SheetJS `xlsx`, `@file-viewer/doc`);
  images, image-only PDFs and unparseable PDFs fall back to the server-only Command Code vision
  `POST /llm/ocr` (JPEG ≤1600px, transcription-only prompt, one retry, no image persistence, 503 + localized
  message without a key). The handling caption below the links is a single muted paragraph (10.5px, no border
  or icons). Dropzone and success card share **min-height 201px**
  so nothing jumps: the empty dropzone is the focal tinted surface; the success card is the quieter counterpart
  — solid `border-line` on `paper/30`, a 40px white circular icon with uppercase extension badge (`PDF`, `DOCX`,
  `XLSX`…), truncated filename (full in `title`), format label + row count (`PDF (OCR) · 1 baris
  siap diproses`), optional filtered extraction note, and a borderless text-link `Unggah file lain`; it is a
  real `<button>` and clicking/dropping replaces the upload (staged overlay/spinner runs on the card), a failed
  replacement keeps the previous card, and reload resets to the dropzone. Agent footer: a quiet `Agen`
  overline (Kicker, uppercase 10.5px), a short muted sentence, and two inline baseline stats (20px numbers,
  11.5px muted labels; pending number is amber only when > 0), then one tertiary text disclosure
  (`4 langkah agen & aturan otomatis`) holding the four `StatusMark` rows and the auto-post rule sentence;
  the steps expand automatically only while the run is in flight. One action button: filled primary
  `Jalankan agen · N baris` when rows are ready, restrained disabled ghost `Semua baris sudah diproses` when 0.
  A completed run shows only a compact mint summary (`N jurnal disusun · auto · menunggu` + `Lihat hasil`),
  avoiding a duplicate big result card.
  **Analisis & hasil** starts as a quiet centered prompt: muted 36px circle icon, 13px medium `ink-soft`
  `Belum ada analisis`, 11.5px muted description; a selected/uploaded document shows meta badges + `DOC-…`
  and a **5-row preview** of borderless `paper/40` rows (date, journal/unprocessed marker, amount,
  description, reference; `+ N baris lainnya`), with a ghost footer `Lihat semua baris` opening the 540px
  detail drawer with raw `<pre>` quotes. The quiet header link `Semua baris` opens the **760px Baris terbaca
  drawer** (status filter, 8 / 16 / 32 per page, range, min-w 640 table, pagination, clamping; mobile drawer
  full-width with the table scrolling inside its own wrapper). After a run, a `Dokumen | Hasil agen`
  `Segmented` switch appears in the right pane; the result view shows the mint counts (auto-posted / pending /
  matched), the source-explanation note and the single primary `Tinjau N draf` link to `/review`. Clicking a
  history row returns to `Dokumen`. Fresh `/box` exposes no global
  search/table/filter controls. URL state: `doc` selects the analysis document; `lib=1` / `rows=1` open drawers;
  `docQ/docKind/docSort/docPer/docPage` and `rowStatus/rowPer/rowPage` are mirrored only while their drawer is
  open. Legacy deep links (`?docSort=oldest&docPer=12&docPage=2`, `?rowStatus=processed&rowPer=16&rowPage=2`) open
  the respective drawer with filters restored and add the `lib`/`rows` flag; closing cleans their params; stale
  `doc` clears itself. A fresh ingest clears old filters/pages and any prior run summary, auto-selects the new
  document (`?doc=`), and keeps the workbench visible. Fixtures and parser shapes live in
  `frontend/test/fixtures/README.md`.
- **Persetujuan:** header "Persetujuan" with one factual sentence explaining the approval + 24h reversal rule, a
  compact rules bar ("Otomatis jika nominal ≤ Rp… dan keyakinan ≥ 90%", "Ubah aturan", pending count & total,
  reversible count), underline tabs backed by `?tab=drafts|posted|reversed|rejected` (`drafts` keeps URL clean),
  then draft cards in two panes: evidence (ID chip, date, reasoning box labelled "Dasar klasifikasi", proposed
  lines, source quotes) and decision rail (ring, amount, two threshold checks, why, primary/secondary buttons).
  Each card is focusable (`aria-keyshortcuts="A R"`): A approves and moves focus to the next draft (clean queue
  focuses its primary link), R opens the reject modal; the visible rail hint documents both. The clean-queue
  empty state offers `Masukkan dokumen` (`/box`) and `Buka Buku besar` (`/ledger`). Reject opens a modal with reason chips + textarea; reverse opens a modal with
  append-only explanation, amount + countdown tiles and a press-and-hold **HoldButton**. Rejected and reversed
  tabs render compact history rows with reversal links and reverse buttons.
- **Buku besar:** title + plain subtitle, underline tabs (Laba rugi / Neraca saldo / Buku besar / PPN) with a
  caption line. P&L: chart card (legend, net profit badge, three totals) + composition card (stacked bar, total,
  six expense rows with amount & percent) + monthly table (columns, latest row highlighted, running month badge).
  Trial balance: balanced banner + grouped sticky-thead table. Ledger: search box with clear icon, account filter, export CSV,
  **sortable column headers** (Tanggal / Jurnal / Keterangan / Akun / Debit / Kredit buttons with `aria-sort` and
  asc/desc chevron; ties keep API order; sorting resets pagination and drives CSV order), keyboard-focusable rows
  (`tabIndex=0`, Enter/Space opens the drawer with a visible ring), row drawer. PPN: three metric cards (Keluaran / Masukan / Posisi) or an explanatory empty state with steps.
- **Tanya buku:** chat card with a book icon header (`AssistantAvatar` + "Asisten buku besar", unbranded) and
  status dot, shadcn message thread: user bubbles navy right-aligned, assistant bubbles paper-tint outline with
  intent badge, book avatar and "Asisten" header, scope Marker (`Dihitung dari … jurnal posted · Jun 2026–Nov
  2026`), source `Attachment` cards opening the journal drawer, `Button asChild` action links (`Buka PPN`,
  `Tinjau 3 draf`, …), suggestion `Bubble` buttons, and an `InputGroup` composer (`InputGroupTextarea` + navy
  upward-arrow send button, Spinner while calculating, Enter/Shift+Enter behaviour). `MessageScroller` handles
  auto-scroll and offers a scroll-to-latest button when reading back. When `KENSHI_LLM_API_KEY` is set on the
  server, the answer text is phrased by Command Code against the deterministic official answer + ledger snapshot
  and marked with a violet `Command Code` badge; sources, actions, refusals and scope stay deterministic, and
  any LLM failure keeps the original answer.
  Right rail: **Cakupan data** (documents / posted journals / pending drafts plus three "what counts" rules) and
  **Cara menjawab** (numbered, cited, no invented numbers). Deep link `?q=` asks immediately. The same thread
  powers the global **Tanya buku panel** (§4) with page-context chips, read-only guard refusals
  (`guard_action`, `guard_scope`) and the `pending` intent; full PRD in [`ASK_PANEL.md`](ASK_PANEL.md).
- **Jejak audit:** underline actor tabs + search with clear icon and contextual `Reset filter`, grouped day cards where each day is a **log table**: time column,
  actor column, event badge + summary + `action · entity/id` meta, chevron; clicking opens a modal with summary,
  four metadata tiles and a dark JSON block. Default 60 events with a "Tampilkan 60 lagi" footer.
- **Pengaturan:** responsive 2-column workspace driven by a root `@container` query (`@min-[860px]` →
  `minmax(0,1fr) 340px`, single column below; `@min-[1000px]` fields 4-up and accounts 5-up). Explicit `order`
  classes keep mobile reading order Profile → “Kerangka & pelaporan” → Aturan persetujuan → Bagan akun → Data
  demo, while the wide grid places **“Kerangka & pelaporan”** (main left, 1fr) beside **Profile** (340px rail),
  **Aturan persetujuan** beside **Data demo**, and **Bagan akun** full width below — no empty grid cells and
  rows stretch to equal heights. Profile card: K tile, identity rows in a `flex-1` `dl` whose rows grow evenly to
  fill the card, data-source badge, and a bottom **Ringkasan ruang kerja** block (Dokumen / Jurnal / Draf menunggu
  from `/api/overview`, amber pending only when > 0) separated by a hairline. **“Kerangka & pelaporan”**
  (`ComplianceProfileForm`, `className` hook): header uses `flex-1` text + quiet borderless Laporan/Kepatuhan
  links + SAK badge; framework radio cards SAK EP / SAK EMKM sit full width; the purpose/transition/preparer/
  approver fields use a 2-up grid that becomes 4-up in a ≥1000px container; year-end/period facts, note and
  Transisi link follow; fieldset is a flex column with a spacer and `mt-auto` footer pinning the save row to the
  bottom (no trailing dead space). Shared `ApprovalRulesForm` gains optional `fillHeight` (Settings only: flex
  column + `mt-auto` save row; Review modal stays `space-y-5`): limit field + presets, confidence slider,
  live-before/after preview. **Data demo** in the 340px rail: localStorage facts paragraph, bordered privacy
  callout with shield (no-key vs `KENSHI_LLM_API_KEY` behaviour), three neutral badges, and a `mt-auto` footer
  with full-width reset button + reload note. Chart of accounts grouped by type in 5 equal columns (5-up at
  ≥860px container, 3/2/1 below) with 12px rows, compact 10px codes and PPN tags; demo data reset button →
  confirmation modal using **SlideCommit** (“Geser untuk reset”) and explicit replacement counts.
- **Peta jalan:** navy "Akuntansi · Fase 01" card listing shipped features; two white "Segera hadir" cards for
  Penggajian (BPJS, PPh 21 TER) and Persediaan (FIFO/avg, opname) with interest buttons; closing card states the two
  product invariants (no number without a source; no change without approval).
- **Panduan (guided onboarding):** calm progress, not game-show gamification — five ordered steps in the existing
  right panel (`Panduan` tab): Masukkan dokumen pertama → Jalankan agen → Tinjau satu draf → Lihat angka di Buku
  besar → Tanyakan sesuatu. The active step is a white card with a forest number tile and one primary CTA link;
  upcoming steps are faded with “Menunggu langkah sebelumnya.”; done steps are mint-tinted with a check tile and
  `Selesai` badge. Ticks are evidence-only: audit actions (`document.ingested`, `agent.run`,
  `journal.approved`/`journal.rejected`, `question.asked`/`report.question_asked`) with `id > baseline_event_id`,
  or a recorded `/ledger` or `/laporan` visit for step 4. Completion shows a mint “Panduan selesai — 5 dari 5
  langkah.” card (no confetti/points/streak/leaderboard). Ringkasan has a compact “Langkah berikutnya” card with
  the same progress bar, `Buka panduan`, and a quiet × dismiss; the guide auto-opens the panel once on a fresh demo
  on `/`, remembers `auto_opened` and `summary_dismissed` in `kenshi.guide.v1`, restarts from current activity
  (`Ulangi panduan`) without immediately re-ticking a read step, and resets when demo data is reset.
- **Cara kerja:** reviewer-facing system-design page (`/cara-kerja`, directly above Pengaturan in the sidebar
  footer). Two **Mermaid 13 `flowchart LR`** diagrams rendered client-only by `MermaidDiagram` (dynamic import,
  `ssr: false`, Kenshi `themeVariables` + `classDef` node styles, `role="img"` with Indonesian description):
  (1) **Alur akuntansi** — AI Box → Agen → Gerbang (≤ batas & ≥ ambang) → Posting otomatis / Menunggu Persetujuan
  / Ditolak → Buku besar append-only → Keluaran (laba rugi, PPN, SAK EP, Tanya, audit) + Pembatalan ≤ 24 jam;
  (2) **Peta sistem** — UI Browser → Adaptor API → Mock browser (default) / Go API + PostgreSQL
  (`NEXT_PUBLIC_USE_API=1`, full parity incl. `/api/compliance/*`, Docker Compose), plus the dotted optional path
  UI → `/llm/chat` · `/llm/ocr` → Command Code; each keeps its source under **Lihat kode Mermaid**; the card
  header has no Mermaid badge.
  **Code map (`CodeMapCard`, data in `src/lib/code-map.ts`)**: a filterable/searchable card of 21 flows across four
  groups (AI Box & agen · Persetujuan & buku besar · SAK EP & pelaporan · Tanya, opsional & platform), 89
  functions/handlers, 36 Go routes + 2 optional Next routes. Each row shows endpoint chips (method tone), the
  backend chain (`HTTP` / `APP` / `AGENT` / `STORE` / `ROUTE` layer pill, symbol + shortened file path, one-line
  function description) and a right-hand **Tautan UI** panel with real Next `Link`s (full href + screen/action
  detail) to `/`, `/box`, `/review`, `/settings`, `/laporan?tab=…`, `/kepatuhan?tab=…`, `/kepatuhan/tutup`,
  `/transisi`, `/audit`, `/ask`, `/cara-kerja`. Header has four stat tiles, a search input with clear ×, group
  `aria-pressed` chips with counts, a live `role="status"` result line, empty state with `Reset saringan`, and
  `node:test` (`test/code-map.test.mts`) verifies every file/symbol/route/page and that all 36 Go routes are
  mapped once. The **Docker** card below shows services (`web` standalone API mode `:3000` → `api` Go `-seed`
  `:8080` → volume `/data`), `make docker-up`/`docker compose` commands, and `--env-file frontend/.env.local`.
  Four **Batas yang jujur** cards state deterministic-first rules, no LangGraph/tool-calling/RAG, mock + Go parity
  incl. Docker (single tenant, no auth/multi-tenant), and the server-only `KENSHI_LLM_API_KEY` for `/llm/chat` and
  `/llm/ocr`. Internal `overflow-x-auto` containers carry the wide LR diagrams on mobile (min 720px, zero page
  overflow at 390). Single diagram library only (Mermaid 13); no second diagram dependency.
- **SAK EP surfaces** (full spec: [`SAKEP.md`](SAKEP.md)):
  - **Laporan keuangan** — 12-column card + right rail: status strip, Segmented statement tabs with wrap, blocks
    with right-aligned `.tnum` money, highlighted total rows, source-count buttons (mobile shows count only),
    tie-out footer, right-rail validation/standards cards, tax reconciliation tab, line→journal drawer chain.
  - **Kepatuhan** — 4-tile scorecard, Segmented tabs with pending/policy counts, exception-only attention list,
    collapsible checks, disclosure register, policy register, mapping table; closed period shows a mint lock banner.
  - **Tutup periode** — blocker callout, 4 status cards, press-and-hold `HoldButton` in a paper panel; closed
    state replaces the action with a mint confirmation panel.
  - **Transisi SAK EP** — summary card with progress bar, active/highlighted step in a full-width list (xl:8),
    reconciliation card in the right rail (xl:4).
- **404 / error:** plain language ("Halaman ini tidak ada di buku besar."), no emoji or serif hero.

## 7. Motion and feedback

- Hover/active feedback is tactile: 1px press travel, inset pressed shadows on buttons; rows/links hover with a
  subtle paper tint; no hover translation tricks on text.
- No page-load stagger carousels; surfaces settle with a quiet fade (`fade-in 0.16s`); drawers slide in; modals
  fade/scale minimally. `prefers-reduced-motion: reduce` collapses durations.
- Shell geometry shares one curve: `#app-sidebar` width and `.app-shell-content` left/right insets tween
  `240ms cubic-bezier(0.22, 1, 0.36, 1)`, paired with the docked panel's `dock-panel-in` (translateX 18px→0,
  opacity 0→1 over 240ms) so Ringkasan content glides when the sidebar collapses/expands, the Tanya/Panduan panel
  docks or closes, or the fresh-demo guide auto-opens. The pre-hydration width pin prevents any refresh animation;
  reduced motion (and the global 0.01ms rule) disables the transition and panel animation. Dragging the panel's
  resize handle sets `html[data-assistant-resizing="1"]` (transition `none`) and locks body `cursor: col-resize`
  / `user-select: none`, so the main column tracks the pointer instantly instead of trailing 240ms.
- Agent run: four status marks cycle pending → running → done; result panel summarises drafted/pending/matched.
- Ask answers reveal word-by-word with CSS animation; full text is in the DOM immediately.
- Hold/Slide/Fold components cancel or recover safely: blur/visibility change cancels a hold, slide springs back
  when released early, failed send offers retry. Toasts reflect data changes via a `kenshi:data-changed` event.
- `CountStat` settles by wall clock so screenshots/headless always show the final integer; `CountMoney` never
  shows anything but the final Rupiah figure.

## 8. Accessibility & content

- Contrast checked with the WCAG formula across tones; sidebar microcopy bumped from white/45→60 and labels from
  white/35→50+; confidence-ring numerals use dark inks (`#74490d`, `#7f1d13`, `#0c5741`) on their light tracks.
- In-browser scan across **all thirteen routes** at 1440 and 390 (the `/cara-kerja` Mermaid page rescanned at both
  widths): **zero unnamed visible interactive controls**, exactly one `h1` per page, zero horizontal page overflow
  (the original eight screens were scanned in the earlier pass; the four SAK EP pages + dashboard strip + Cara kerja
  were added to the same scan).
- Inputs and icon-only controls have `aria-label`s or labels; tabs use `role="tab"` + `aria-selected`; framework
  radios use `role="radiogroup"`/`role="radio"` + `aria-checked` with arrow-key switching; policy options use a
  shadcn/Radix `RadioGroup` in a `fieldset`/`legend`; nav links use `aria-current="page"`; modals/drawers use
  shadcn `Dialog`/`Sheet` (`role="dialog"` + `aria-modal` + focus trap); the command palette is cmdk
  (`role="combobox"` input + `role="listbox"` options); charts expose a labelled `role="group"` of month buttons
  on Ringkasan (Mermaid diagrams keep `role="img"` + an Indonesian description); toasts
  and React Bits status regions use `role="status"`.
- Keyboard: ESC closes modal/drawer/palette and the mobile `Lainnya` sheet; palette supports ↑↓/Enter/ESC; dropzone
  responds to Enter/Space; `HoldButton` also supports Space/Enter hold (keyup confirms after the hold threshold),
  reused for closing the period; `SlideCommit` is a slider with arrow-key control; the chat send button is an
  `InputGroupButton` with `aria-label="Kirim pertanyaan"` (disabled until text, `Spinner` while sending);
  `MessageScrollerViewport` is a tabbable `role="region"` with an Indonesian label and the scroll-to-latest
  button carries sr-only "Gulir ke pesan terbaru"; the Kepatuhan attention rows intercept
  internal deep links when already on the page so the tab state updates without a reload.
- Formatting: `formatIDR` → `Rp46.555.000` (`−Rp…`), `formatPct(0.808)` → `80,8%`, dates → `30 Nov 2026`,
  timestamps → `23 Des 2026, 02.37 WIB` (Asia/Jakarta); IDs are mono (`JR-0071`, `DOC-0022`, `INV-BBG-1142`).
- Client clock reads "now" only through `useClientNow / useJakartaMonth / useTodayLabel` so production prerenders
  without freezing a date.

## 9. Extending safely

- New API call? Add the route to `src/lib/mock/engine.ts` + a typed helper in `src/lib/api.ts`, then use `useApi`
  or `sendJSON` + `notifyDataChanged()`. Keep mock and Go API shapes identical.
- New screen? Add it to `src/lib/nav.ts`; the desktop sidebar, command palette and desktop-to-mobile sheet pick
  it up. Mobile **primary** tabs are a fixed list (`MOBILE_PRIMARY_HREFS` in `AppShell.tsx`: Ringkas, AI Box,
  Tinjau, Laporan, Kepatuhan) plus the `Lainnya` sheet — register new pages in the appropriate sheet group rather
  than adding a seventh bottom cell.
- Compliance UI? Add endpoints to `src/lib/mock/engine.ts` + types in `src/lib/api.ts`, keep computation in
  `src/lib/mock/compliance.ts` pure over posted journals + state decisions, and verify with `npx tsc --noEmit`,
  `npm run lint`, `npm run build`; route-level design rules are in [`SAKEP.md`](SAKEP.md).
- New tone/status? Add to `Tone` and the lookup maps in `src/lib/labels.ts`; no inline hex outside chart series.
- New chart? Prefer CSS/SVG without size observers (see `MonthlyBarsChart`); use viewBox + percentages for geometry.
- New tactile interaction? Reuse the vendored React Bits set first; keep copy Indonesian and test reduced motion.

### Ideas not built yet

Approve-all-above-threshold bulk action with undo snackbar; month-over-month overlay chart; saved Ask threads;
real file preview (PDF/image); English UI toggle; dark theme; e-mail/WA sharing of monthly reports.
