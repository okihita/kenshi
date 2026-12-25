# SAK EP compliance layer — architecture, screen spec, and flows

Scope: make Kenshi's UI prototype *SAK EP–compliant in function* (standards-aware, auditable, truthful about
assurance) while keeping the AI as a non-authoritative drafting layer and keeping default screens calm through
progressive disclosure. Implemented mock-first; the Go API can adopt the same contracts later.

**Status:** implemented end to end in the UI, released as `v0.2.0-sak-ep` on `main` (merged from `develop`, mock
backend, seed v4). Verified with type-check, lint, production build and in-browser DOM flows at 1440 px and 390 px.

> **SAK EP** = Standar Akuntansi Keuangan Entitas Privat (IFRS for SMEs adoption, effective 1 Jan 2025, replacing
> SAK ETAP). SAK EMKM remains the lighter framework for micro/small/medium entities. SAK EP compliance belongs to
> the deterministic accounting core; the AI never chooses standards, posts journals, or edits numbers.

## 1. Architecture

```
┌────────────────────────────── UI (Next.js client) ───────────────────────────────┐
│  Ringkasan (outcome strip)   /laporan (statements + AI ask)   /kepatuhan (hub)  │
│  /kepatuhan/tutup (close wizard)   /transisi (first-time adoption)   /settings  │
└───────────────────────────────────┬──────────────────────────────────────────────┘
                                    │ typed adapter (src/lib/api.ts)
┌───────────────────────────────────▼──────────────────────────────────────────────┐
│  Deterministic core (mock backend now, Go API parity later)                      │
│  seed journal (append-only) ──► statement mapper ──► reporting engine            │
│  policy register ─────────────► validation suite ──► compliance state            │
│  disclosure register ─────────► period close / transition state                  │
└───────────────────────────────────┬──────────────────────────────────────────────┘
                                    │ tools only (read statements/journal/policy/disclosure)
┌───────────────────────────────────▼──────────────────────────────────────────────┐
│  AI services (mock; LLM later) — draft notes, explain report lines, answer with  │
│  citations. Proposes only; every output is `draf AI` until a human confirms.     │
└──────────────────────────────────────────────────────────────────────────────────┘
```

Principles:
1. **One source of truth:** posted/reversed journals only. Statements and validations are recomputed on read;
   compliance state stores only decisions (profile, policies, disclosure texts/status, period/transition state).
2. **Standard as configuration:** framework profile + COA→statement-line mapping + policy register + disclosure
   register + validation suite. Switching `SAK EP ↔ SAK EMKM` changes applicable statements/notes, not the ledger.
3. **Append-only ledger:** no deletion; corrections are reversals. Every compliance mutation appends an audit event
   with actor, action, entity, entity_id, summary and JSON detail (including AI metadata).
4. **Truthful claims:** copy says "disusun berdasarkan SAK EP" and "belum diaudit"; the app never implies audit
   assurance or certification. The demo dataset is fictional and labelled `Mode demo · data fiktif`.

### Data model (types in `src/lib/api.ts`)

| Type | Shape (summary) | Purpose |
|---|---|---|
| `AccountingFramework` | `"SAK_EP" \| "SAK_EMKM"` | Reporting framework selector |
| `ComplianceProfile` | framework, framework_label, purpose (`bank\|investor\|internal\|tax`), year_end, first_time_adoption, transition_date, preparer, approver, period {key,label,start,end,status,closed_at,closed_by} | Company-level compliance settings and period state |
| `ComplianceOverview` | profile, status counts (`blockers`, `warnings`, checks pass/warn/fail, disclosures total/confirmed/pending), attention list, ready_to_close, closed | Powers Ringkasan strip + Kepatuhan scorecard |
| `ComplianceCheck` | id, label, detail, status (`pass\|warn\|fail\|todo`), blocking, area | Validation suite rows; only `blocking` items stop close |
| `FinancialStatements` | framework, period, generated_at, status (`draft\|final`), validation[], statements[] | Statement report payload |
| `Statement` / `StatementBlock` / `StatementLine` | id, title, standard_ref, basis, blocks[{label, lines[{key,label,amount,level,memo,source_journal_ids}]}], total; tie_out | Four statements (three for EMKM): posisi keuangan, laba rugi, perubahan ekuitas, arus kas |
| `TaxReconciliation` | regime, laba_komersial, corrections[{label,amount,kind}], pkp, tax_due, memo lines, notes | Fiscal reconciliation tab (PPh final PP 23 vs PPh Badan Pasal 31E) |
| `AccountingPolicy` | id, area, title, standard_ref, options[{value,label,summary}], value, applies_to, updated_at/by | Policy register; notes cite it |
| `Disclosure` | id, ref, section, title, requirement, applies_to, status (`confirmed\|needs_human\|ai_draft\|not_applicable`), origin (`ledger\|template\|ai\|human`), facts[], draft?, text?, ai_meta{model,prompt_version,generated_at,fact_count}, confirmed_at/by | Notes register and AI drafting workflow |
| `MappingRow` | account_code/name/type, statement, line, note_ref, tax_tag, frameworks | COA → statement mapping table |
| `TransitionPlan` | status, mode (`first_time\|upgrade\|adopted`), transition_date, steps[{id,order,title,body,status,evidence}], reconciliation rows, completion | First-time adoption workflow |

### Endpoints (mock + Go API parity, same shapes; PostgreSQL-backed in Docker)

The Go backend implements every route below with the same payloads (`compliance_state` JSON decision row +
`audit_events` in one transaction; AI draft label `kenshi-compliance-drafter (server)` vs `(mock)` in the browser).
The browser mock and Go period labels follow their seeded datasets (Jun–Nov 2026 vs Okt–Nov 2026).

| Method | Path | Effect |
|---|---|---|
| GET | `/api/compliance/overview` | Profile + aggregated status + checks + attention list |
| GET | `/api/compliance/statements` | Statements for current framework/period + validation + status |
| GET | `/api/compliance/tax` | Fiscal reconciliation for current tax policy |
| GET | `/api/compliance/disclosures` | Disclosure register |
| GET | `/api/compliance/policies` | Policy register |
| GET | `/api/compliance/mapping` | COA→statement mapping |
| GET | `/api/compliance/transition` | Transition steps + equity reconciliation |
| PATCH | `/api/compliance/profile` | Edit framework, purpose, transition date, roles; audit `compliance.profile_updated` |
| POST | `/api/compliance/policies/:id` | Choose policy option; resets `kebijakan-akuntansi` note to `needs_human` if already confirmed; audit |
| POST | `/api/compliance/disclosures/:id/draft` | Mock AI drafts note from ledger facts + policies; status `ai_draft`; audit actor `agent`, action `disclosure.ai_drafted` |
| POST | `/api/compliance/disclosures/:id/confirm` | Save confirmed text; status `confirmed`; audit `disclosure.confirmed` |
| POST | `/api/compliance/disclosures/:id/not-applicable` | Mark not applicable with reason; audit |
| POST | `/api/compliance/period/close` | Lock period when blockers = 0; status `closed`; statements become `final`; audit |
| POST | `/api/compliance/transition/step` | Complete/reopen a transition step (reopen only while period open); audit |
| POST | `/api/compliance/ask` | Contextual report Q&A (grounded, cited); audit `report.question_asked` |

Seed version bumps to `4` so stale localStorage resets. Seeded company: CV Kopi Lereng Merbabu, `SAK_EP`,
first-time adoption, transition date **1 Jun 2026**, purpose **bank**, period **Jun–Nov 2026** open, 5 policies,
6 disclosures (4 confirmed, 2 `needs_human`), 9 checks (5 pass, 4 attention, 0 fail) in 5 attention rows
(2 blocking + 3 warnings), 6 transition steps (3 done, 1 active, 2 todo), June–November ledger unchanged
(25 docs, 99 rows, 83 journals, 3 drafts, bank Rp278.870.000).

### Derived statement numbers (from seeded posted journals, Jun–Nov 2026 YTD)

- Revenue Rp490.000.000; COGS Rp82.660.000; gross profit Rp407.340.000; opex Rp173.470.000; profit before tax
  Rp233.870.000 (equals net profit because no tax expense booked yet).
- Statement of financial position: cash & equivalents Rp278.870.000; other asset lines Rp0 (Piutang, Persediaan,
  PPN Masukan); total assets Rp278.870.000. Liabilities Rp0. Equity: Modal Pemilik Rp45.000.000 + saldo laba
  Rp233.870.000 = Rp278.870.000. Tie-out passes.
- Changes in equity: opening capital Rp45.000.000; profit Rp233.870.000; closing total Rp278.870.000.
- Cash flows (direct, derived from bank account journals): receipts from customers Rp490.000.000; supplier
  payments (Rp82.660.000); operating expense payments (Rp173.470.000); net operating Rp233.870.000; financing
  (owner capital) Rp45.000.000; net increase Rp278.870.000; opening Rp0; closing Rp278.870.000 — ties to bank.
- Tax (default PP 23/2018 final UMKM): 0,5% × Rp490.000.000 = Rp2.450.000 (memo, not yet booked; warning).
  General regime option (PPh Badan, Pasal 31E): 22% × 50% × PKP Rp233.870.000 = Rp25.725.700 with 0 corrections.
  Notes explicitly say demo, verify eligibility with a tax consultant; PPN stays in Buku besar → PPN.

### Progressive disclosure model

| Level | Where | What the user sees | What stays hidden until asked |
|---|---|---|---|
| 1 — Outcome | Ringkasan (default) | One compact compliance strip: badge `SAK EP`, status `Periode Jun–Nov 2026 belum siap ditutup · 2 catatan perlu dikonfirmasi · 5/9 pemeriksaan lulus · 3 peringatan`, actions `Lihat laporan`, `Tinjau kepatuhan` | Statements, note texts, policies, mapping, checks |
| 2 — Attention | `/kepatuhan` default tab, `/kepatuhan/tutup`, `/laporan` tabs | Scorecard (4 numbers), "Perlu perhatian Anda" exception rows only, toggle "Semua pemeriksaan", summary statements with totals, collapsed notes, tax reconciliation | Full note texts, policy options, account mapping, JSON detail |
| 3 — Deep | `/laporan` statement lines + drawers, `/kepatuhan` tabs Catatan/Kebijakan/Pemetaan, `/transisi`, `/settings` | Line→journal drilldown, tie-out detail, standard references, full disclosure editor with AI draft meta, policy options, mapping rows, transition steps, audit history | — |

Rules:
- Default page states must fit without scrolling on desktop: strip/scorecard first, no standard chapter explorer.
- Exceptions are the only content surfaced by default; "semua pemeriksaan" is one click away.
- Buttons on deep pages never compete: one primary action per screen (`Tutup periode`, `Konfirmasi catatan`,
  `Tandai selesai`, `Simpan kerangka pelaporan` excepted as the one save in Settings).
- Mobile: the compliance strip stacks its two buttons; `/laporan` tabs wrap; tables scroll inside
  `overflow-x-auto`; drawers become bottom sheets (existing `Drawer`/`Modal` behaviour); bottom nav uses five
  primary tabs (`Ringkas`, `AI Box`, `Tinjau`, `Laporan`, `Kepatuhan`) plus `Lainnya` sheet.

## 2. Screen spec

### 2.1 Ringkasan — compliance strip (level 1)
Between the pending-draft alert and the dashboard grid. White card, left: navy square badge (`SAK EP` / `SAK EMKM`)
+ status dot + line "Periode Jun–Nov 2026 belum siap ditutup" with detail "2 catatan perlu dikonfirmasi ·
5/9 pemeriksaan lulus · 3 peringatan" (amber dot while blockers exist; mint when clean; navy when closed).
Right: `Lihat laporan` (secondary link) + `Tinjau kepatuhan` (primary). When closed: "Periode Jun–Nov 2026 ditutup ·
laporan final", primary `Lihat laporan`; `Tinjau kepatuhan` is hidden.

### 2.2 Laporan keuangan — `/laporan` (level 2/3)
- Header: `PageHeader title="Laporan keuangan"`, plain description "Disusun berdasarkan SAK EP dari jurnal yang
  sudah diposting · Jun–Nov 2026 · belum diaudit. Klik baris dengan sumber untuk melihat jurnal asalnya." Actions:
  `Tanya laporan ini` (secondary, opens AI drawer) and `Kepatuhan` link.
- Status strip: framework badge, `Draf · belum ditutup` / `Final · periode ditutup` badge, period label,
  "Belum diaudit", and a link with pending-note count when notes still need confirmation. Tie-out status appears
  in each statement header/footer.
- Underline tabs (wrap on mobile): **Laba rugi · Posisi keuangan · Perubahan ekuitas · Arus kas · Rekonsiliasi
  fiskal**. EMKM hides Perubahan ekuitas/Arus kas with a plain note "Tidak diwajibkan untuk SAK EMKM".
- Each statement card: title + standard reference + basis line; blocks as table rows (amount right aligned,
  tabular, source count button `n jurnal` on lines with journals, hidden text on mobile shows only the count);
  total row highlighted; footer tie-out message. Clicking a line with sources opens a `Drawer` listing source
  journals → each opens `JournalDrawer` (the line drawer closes first so only one dialog is open).
- Right rail beside the statement: **Pemeriksaan laporan** card (validation rows with pass/warn/fail dots and
  `Lihat semua pemeriksaan` link to `/kepatuhan`) and **Standar & catatan** card (framework, period, status,
  links to `/kepatuhan?tab=catatan` with pending count and `/kepatuhan?tab=kebijakan`).
- Drilling from `Catatan` link goes to `/kepatuhan?tab=catatan`; status strip link with pending count does too.
- Tax tab: explanatory card (regime from policy register), reconciliation table, calculation memo, "perlu
  ditinjau sebelum laporan final" note, button `Lihat n jurnal sumber` opening the source drawer, links to
  `/kepatuhan?tab=kebijakan` and `/ledger` (PPN).

### 2.3 Tanya laporan ini — AI drawer (level 3, on demand)
Opened from `/laporan`. `Drawer` title "Tanya laporan ini", subtitle framework + period + "belum diaudit"; context
badges `Konteks: laporan Jun–Nov 2026` and `Hanya data posted`. Three suggested chips, chat history on the shadcn
chat primitives (MessageScroller/Message/Bubble) with citation `Attachment` cards, and a shadcn `InputGroup`
composer (`InputGroupTextarea` + navy send button; Enter sends, Shift+Enter newline). If the server has
`KENSHI_LLM_API_KEY`, the answer text is additionally phrased by Command Code via `/llm/chat` (violet Command Code
badge; citations and disclaimer stay deterministic). Answers are short, cite
statement lines and journal IDs; citation buttons either open `JournalDrawer`, switch the statement tab, or
navigate to a compliance page — the drawer closes as the target opens. Footer disclaimer "Dihitung dari laporan
periode ini. Bukan nasihat pajak, audit, atau hukum." Mock questions: "Kenapa laba November turun?", "Bagaimana
posisi kas?", "Apa yang perlu saya konfirmasi?"; unknown → "Belum ada data untuk pertanyaan itu di laporan periode
ini." Every question logs `report.question_asked`.

### 2.4 Kepatuhan — `/kepatuhan` (level 2 hub)
- Header: `Kepatuhan`, description "Status SAK EP untuk periode Jun–Nov 2026: pemeriksaan, catatan wajib,
  kebijakan, dan pemetaan akun. Hanya hal yang perlu keputusan Anda yang muncul di depan."
- Scorecard grid (4 tiles, 2×2 on tablet, 4-across at xl): **Status periode** (siap ditutup / ditutup / ada
  hambatan, blockers/warnings), **Pemeriksaan** (lulus/total + pass/attention/fail), **Catatan** (konfirmasi/total
  with pending count and "Tinjau catatan" button that switches tab), **Kebijakan** (ditetapkan/total + "Lihat
  register kebijakan" button).
- Primary actions: `Tutup periode` (primary when blockers = 0; secondary with `· N hambatan` label when blocked —
  both open the wizard, which explains remaining blockers), `Laporan` secondary, `Transisi` secondary. When closed:
  `Lihat laporan final` primary + `Transisi` secondary.
- Underline tabs (Segmented, with pending/policy counts): **Ringkasan · Catatan · Kebijakan · Pemetaan**.
  - Ringkasan: "Perlu perhatian Anda" list (engine-provided rows with blocking/penghambat marker or warning,
    deep link each row). `/kepatuhan?tab=catatan&item=<id>` links switch tab and expand the target note in place;
    other links navigate normally. When closed, mint locked banner replaces the active state and the heading
    becomes "Peringatan terbuka". "Semua pemeriksaan" toggle reveals all 9 checks with status, detail and link.
  - Catatan: list of disclosure cards collapsed by default; header: ref, title, status badge (`Terkonfirmasi`,
    `Perlu dikonfirmasi`, `Draf AI — perlu konfirmasi`, `Tidak relevan`) and section. Expanded: requirement, ledger
    facts chips, AI draft block (badge "Draf AI · perlu konfirmasi Anda", model/prompt meta, facts count,
    timestamp), editable textarea when draft/needs human (shows character counter and min 20 rule), actions
    `Minta draf AI` / `Buat ulang draf AI`, `Konfirmasi catatan` (primary; disabled while period closed),
    `Tandai tidak relevan` (opens inline reason textarea + save). After confirm: status badge updates, origin
    label (`Dikonfirmasi dari draf AI` / manual / ledger / template), overview pending count drops, audit event
    logged. Confirmed and not-applicable cards show locked text read-only.
  - Kebijakan: policy cards (collapsed summary: title, active option, standard ref, "memengaruhi pajak" tag for
    tax policy). Expanded: shadcn `RadioGroup` radio options with summaries, `Terapkan kebijakan` button (disabled until
    changed/closed). On change: toast `${policy.title} diperbarui`; `kebijakan-akuntansi` note resets to
    `needs_human` for policies that affect the note; `tax_regime` changes `/laporan` tax tab and does not reopen
    C-02. Closed policies show lock copy and no apply button.
  - Pemetaan: search by account code/name/line/statement/note/tax tag + count badge; 21-account table (Akun,
    Tipe, Laporan, Baris penyajian, Catatan, Pajak) inside `overflow-x-auto`, empty state with reset button.
- When period closed: mint locked banner, all mutating buttons hidden/disabled, statements final.

### 2.5 Tutup periode — `/kepatuhan/tutup` (level 2 wizard)
- Back link to `/kepatuhan`; title "Tutup periode"; description names period + framework and explains locking.
- Blocker summary: amber callout "N hal perlu diselesaikan sebelum periode dapat ditutup" listing only blocking
  attention rows with deep links; when clean, mint "Semua siap" strip noting informative warnings stay recorded.
- Stepper (4 read-only cards): **1 Periksa pembukuan** (checks summary, links to `/kepatuhan`), **2 Konfirmasi
  catatan** (counts + link to `/kepatuhan?tab=catatan`), **3 Tinjau laporan** (link to `/laporan`), **4 Kunci
  periode** (status only, action card below).
- Action card: `HoldButton` labelled `Tahan untuk tutup periode`, hint Indonesian, hold ~1.1s, wave; disabled
  while blockers > 0. On hold: POST close, toast, HoldButton done; redirect to `/kepatuhan` after ~1.2s with
  locked banner. If already closed: mint confirmation panel + `Buka laporan final` and `Status kepatuhan` links;
  no close action.

### 2.6 Transisi SAK EP — `/transisi` (level 2/3)
- Header `Transisi SAK EP`, description mode + transition date; actions `Laporan` and `Kepatuhan` secondary.
- Summary card: framework/status badges, "Berikutnya: <active step>" or "Transisi ke SAK EP selesai",
  transition date **1 Jun 2026**, progress `n/6` with bar, mode explanation (first-time adoption vs upgrade from
  SAK EMKM). When closed, mint lock banner replaces active controls.
- Step list (xl:8) — 6 ordered steps: number tile, title, status badge (Selesai / Sedang dikerjakan / Belum
  dimulai), body, evidence line, last updated; active step highlighted with `Tandai selesai` primary (last step
  label `Selesaikan transisi`); completed steps show `Buka kembali` while period open; future steps muted with
  "Menunggu langkah sebelumnya".
- Right rail (xl:4): **Rekonsiliasi ekuitas** card (opening statement rows: Kas Rp45.000.000; Total aset
  Rp45.000.000; Liabilitas Rp0; Modal pemilik Rp45.000.000; Saldo laba Rp0; Total Rp45.000.000; "Seimbang"
  badge; note "Laporan posisi keuangan pada tanggal transisi") + **Prinsip transisi** card.
- Completing steps is enforced server-side (order; reopen only while open); toasts and audit
  `transition.step_completed` / `transition.step_reopened`. Footer/principles copy states demo data is
  illustrative and not an audit-ready first-time adoption report.

### 2.7 Pengaturan — "Kerangka & pelaporan" card
Card above approval rules, implemented as `ComplianceProfileForm`: framework selector (2 role-radio cards: SAK EP
— default; SAK EMKM — lighter), reporting purpose select, transition date (date input), read-only period/year-end
row, preparer & approver text inputs, `Simpan kerangka pelaporan` button (disabled until dirty/valid/closed).
State syncs by remounting on profile changes rather than effects; arrow keys move between framework radios. Save
sends PATCH profile, shows toast "Kerangka pelaporan diperbarui", emits data-change event so `/laporan` and
`/kepatuhan` recompute, and reloads the profile. Closed periods show a mint lock banner and disable the fieldset.
Links to `/laporan`, `/kepatuhan`, and `/transisi` sit in the card header/help copy.

### 2.8 Navigation and command palette
- Desktop sidebar: existing primary (Ringkasan, AI Box, Persetujuan with pending badge, Buku besar, Tanya, Jejak
  audit) plus a **"Pelaporan SAK EP"** group: **Laporan keuangan**, **Kepatuhan** (blocker badge while open),
  **Transisi SAK EP**. Settings stays below. No brand block, agent-status card, profile block, or "Segera hadir"
  Penggajian/Persediaan menu.
- Mobile bottom bar (six equal cells): **Ringkas, AI Box, Tinjau (pending badge), Laporan, Kepatuhan (blocker
  badge), Lainnya**. `Lainnya` opens a bottom sheet: **Kerja** (Buku besar, Tanya, Jejak audit, Pengaturan) and
  **Pelaporan SAK EP** (Transisi SAK EP). The sheet closes on backdrop, close button, Escape or
  navigation; body scroll locks while open; the tab shows an active bar when a sheet destination is current.
- Command palette (`CommandPalette`) gets Laporan keuangan, Kepatuhan, Transisi SAK EP and `Tutup periode`.
- Main column no longer caps at 1280px: it fills the viewport beside the 264px sidebar (`lg:px-8 xl:px-10`), so
  the SAK EP tables and dashboards use the full screen width, while content grids still collapse cleanly below
  `xl`. Settings framework card links to `/laporan`, `/kepatuhan`, `/transisi`.

## 3. Function flows

### F1 — Inspect statements and drill down
Ringkasan compliance strip → `Lihat laporan` → `/laporan` (default tab Laba rugi) → line with `n jurnal` → Drawer
lists source journals → choose journal → `JournalDrawer` detail (lines, sources, reasoning) → close returns to
statement. Zero-source lines show no button. Tie-out footer always visible.

### F2 — Draft and confirm a disclosure (AI + human)
`/kepatuhan` → scorecard `Catatan` or attention row → Catatan tab → expand `Kebijakan akuntansi` →
`Minta draf AI` → loading → status `Draf AI`; text appears with meta "kenshi-compliance-drafter (mock) ·
sakep-notes-v1 · 4 fakta"; edit if needed → `Konfirmasi catatan` → toast, badge `Terkonfirmasi`, overview pending
2→1, audit `disclosure.ai_drafted` + `disclosure.confirmed`. Repeat for `Pihak berelasi` → pending 0; blockers 0;
`Tutup periode` enabled. If period is closed all mutation buttons are disabled with lock copy.

### F3 — Change an accounting policy and re-review the note
Kepatuhan → Kebijakan → expand `Kebijakan persediaan` → choose FIFO → `Terapkan kebijakan` → toast; policy
register updates; `kebijakan-akuntansi` disclosure becomes `needs_human` again (draft invalidated); compliance
status pending +1 and blockers recalculated; audit `policy.updated`. Tax regime policy changes `/laporan` tax tab.

### F4 — Close the period
`/kepatuhan` → `Tutup periode` (opens wizard; when blockers exist the wizard lists only blockers with links) →
`/kepatuhan/tutup` → review the 4 status cards → when clean, press-and-hold `HoldButton` ≥1.1s → POST close →
period closed, statements `final`, audit `period.closed`, redirect `/kepatuhan` locked view. Ringkasan strip
changes to closed/final. Releasing, blurring, or hiding the tab cancels a hold.

### F5 — First-time adoption (transition)
`/kepatuhan` → `Transisi SAK EP` → `/transisi` → active step highlighted → `Tandai selesai` → status + evidence +
audit `transition.step_completed`; complete all → summary completed. Reopen allowed only while period open
(`transition.step_reopened`). When framework is SAK EMKM, page shows upgrade plan mode and statements hide
equity/cash-flow tabs.

### F6 — On-demand AI explanation of a report
`/laporan` → `Tanya laporan ini` → Drawer; click suggested question or type → POST `/api/compliance/ask` →
answer with statement citations + journal source chips; click citation → JournalDrawer; unknown question → plain
"belum ada data" answer; every question audited. Drawer footer discloses limits (not audit/tax advice).

### F7 — Switch framework in Settings
Settings → Kerangka & pelaporan → choose SAK EMKM (or back to SAK EP), purpose, roles → save → PATCH profile; audit
`compliance.profile_updated`; toast; `/laporan` now shows required statements only (equity/cash flow hidden under
SAK EMKM); `/kepatuhan` disclosures filter by framework; `/transisi` changes mode.

### F8 — Reset demo
Settings reset (SlideCommit) → seed version 4 rebuilds baseline (period Jun–Nov open, 2 notes pending, 5
policies, 9 checks, 3/6 transition steps done, 3 pending drafts).

## 4. AI guardrails visible in the UI

- Every AI output is labelled `Draf AI` with model + prompt version + number of ledger facts; confirm required.
- AI copy never claims to have chosen a policy or posted a journal; it cites facts from the deterministic engine.
- Statement Q&A answers cite statement line keys and journal IDs that open real records; unknown questions answer
  "belum ada data"; disclaimers state not audit/tax advice.
- Policy register and disclosures cannot be edited when period is closed.
- Audit trail records actor `agent` for drafts and `user` for confirmations/policy changes/close/profile changes.

## 5. Implementation branches (Git Flow)

All feature branches were cut from `develop`, committed in small steps, and merged back with `--no-ff` (branch
deleted after merge). No direct commits were made to `main`.

| Branch | Scope | Status |
|---|---|---|
| `docs/sak-ep-blueprint` | This document (architecture, screen spec, flows) | merged (`a0b0ea8`) |
| `feature/compliance-core` | Types, seed v4 compliance state, mock endpoints, statement/tax generators, policy/disclosure/period/transition mutations, report Q&A contract | merged |
| `feature/accounting-profile-settings` | Settings "Kerangka & pelaporan" card | merged |
| `feature/financial-statements` | `/laporan` page + tabs + line→journal drilldowns + tax tab | merged |
| `feature/report-ai-assistant` | "Tanya laporan ini" drawer + `/api/compliance/ask` integration + citations | merged |
| `feature/compliance-hub` | `/kepatuhan` scorecard, checks, policies, mapping, `/kepatuhan/tutup` close flow with HoldButton | merged |
| `feature/disclosure-ai-drafts` | Catatan tab: disclosure register, AI draft/confirm/not-applicable flow | merged |
| `feature/first-time-adoption` | `/transisi` stepper + transition step mutation UI | merged |
| `feature/compliance-ia-nav` | Sidebar reporting group, mobile sheet, palette, full-width layout | merged |
| `feature/dashboard-compliance-strip` | Ringkasan level-1 compliance strip | merged |
| `feature/mobile-compliance-nav` | Mobile bottom tabs lead with Laporan + Kepatuhan; expanded `Lainnya` sheet | merged |
| `docs/sakep-documentation` | README, DESIGN, frontend README cross-links and verification notes | merged |
| `release/v0.2.0` | Release branch: frontend version 0.2.0, docs status update; merged to `main` with `--no-ff`, merged back to `develop`, tagged `v0.2.0-sak-ep` | merged + tagged |

Each feature branch ran `npx tsc --noEmit`, `npm run lint` and `npm run build` where UI changed. Final repo-wide
check: `make check` (Go + frontend). UI was verified from code and DOM-level browser checks at 1440 px, 1920 px and
390 px — no new screenshots were taken.

### 5.1 Implemented UI map

| Surface | Files |
|---|---|
| Ringkasan compliance strip | `frontend/src/app/page.tsx` (`ComplianceStrip`) |
| Laporan keuangan + tax tab + source drawers | `frontend/src/app/laporan/page.tsx` |
| Report AI drawer | `frontend/src/components/ReportAssistantDrawer.tsx` |
| Kepatuhan hub + tabs | `frontend/src/app/kepatuhan/page.tsx` |
| Catatan register | `frontend/src/components/compliance/DisclosureRegister.tsx` |
| Kebijakan register | `frontend/src/components/compliance/PolicyRegister.tsx` |
| Pemetaan table | `frontend/src/components/compliance/MappingTable.tsx` |
| Tutup periode wizard | `frontend/src/app/kepatuhan/tutup/page.tsx` |
| Transisi SAK EP | `frontend/src/app/transisi/page.tsx` |
| Settings framework card | `frontend/src/components/ComplianceProfileForm.tsx` + `frontend/src/app/settings/page.tsx` |
| Nav, full-width shell, palette | `frontend/src/components/AppShell.tsx`, `CommandPalette.tsx`, `src/lib/nav.ts` |

### 5.2 Verification performed

- `npx tsc --noEmit`, `npm run lint`, `npm run build` clean; all thirteen routes prerender statically (Mermaid
  diagrams are client-only via `next/dynamic`, `ssr: false`)
  (`/`, `/box`, `/review`, `/ledger`, `/ask`, `/audit`, `/settings`, `/roadmap`, `/cara-kerja`, `/laporan`,
  `/kepatuhan`, `/kepatuhan/tutup`, `/transisi`).
- In-browser DOM scan at **1440 px and 390 px** across all thirteen routes: zero page overflow, exactly one `h1` per
  route, zero unnamed visible interactive controls. At 1920 px the main column measured 1656 px beside the
  sidebar (no 1280 px cap).
- Flows: Settings SAK EP → SAK EMKM save and back; `/laporan` tabs + deep link (`?tab=`), source count → line
  drawer → JournalDrawer, tax regime view, AI drawer answers + journal citation + unknown answer; `/kepatuhan`
  attention deep link opens Catatan and focuses the note, AI draft → confirm for both pending notes drops blockers
  2 → 0, policy change updates register/audit, mapping search; `/kepatuhan/tutup` blockers gate + HoldButton
  closes the period and redirects to the locked hub; `/transisi` complete/reopen step and progress updates;
  desktop reporting group, palette entries, mobile primary tabs and `Lainnya` sheet.
- Go backend untouched and still green (`go test ./...` / `make check`).

## 6. Deliberate scope limits

- Mock-only compliance endpoints; Go API parity and real PDF/XLSX export, e-signatures, multi-user roles, bank
  feeds, audit-grade evidence vault, and an LLM provider are out of scope for this UI pass.
- Numbers are illustrative for the demo dataset; no assurance, no official SAK EP text excerpts beyond references
  and no tax advice. SAK EP chapters are referenced by statement/disclosure name, not paragraph text.
- Line drilldowns link to existing journal drawer; they do not render source documents inline.
