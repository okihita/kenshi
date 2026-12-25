# Kenshi — Verification Log

Detailed browser, layout, responsive, and API smoke-test transcripts archived from the root README.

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

