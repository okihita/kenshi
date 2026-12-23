# SAK EP compliance layer — architecture, screen spec, and flows

Scope: make Kenshi's UI prototype *SAK EP–compliant in function* (standards-aware, auditable, truthful about
assurance) while keeping the AI as a non-authoritative drafting layer and keeping default screens calm through
progressive disclosure. Implemented mock-first; the Go API can adopt the same contracts later.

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

### Mock endpoints (new, mock-only; same shapes intended for Go later)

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
first-time adoption, transition date **1 Jan 2026**, purpose **bank**, period **Jan–Nov 2026** open, 5 policies,
7 disclosures (5 confirmed, 2 `needs_human`), 6 transition steps (3 done, 1 active, 2 todo), July–November ledger
unchanged (25 docs, 99 rows, 83 journals, 3 drafts, bank Rp278.870.000).

### Derived statement numbers (from seeded posted journals, Jan–Nov 2026 YTD)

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
| 1 — Outcome | Ringkasan (default) | One compact compliance strip: badge framework, "Periode Nov 2026 siap ditutup · 2 catatan perlu dikonfirmasi · 0 error", actions `Tinjau kepatuhan`, `Lihat laporan` | Statements, notes, checks, policies, mapping |
| 2 — Attention | `/kepatuhan` default tab, `/kepatuhan/tutup`, `/laporan` tabs | Scorecard (4 numbers), "Perlu perhatian Anda" exception rows only, toggle "Lihat semua pemeriksaan", summary statements with totals, collapsed notes | Full note texts, policy options, account mapping, JSON detail |
| 3 — Deep | `/laporan` statement lines + drawer, `/kepatuhan` tabs Catatan/Kebijakan/Pemetaan, `/transisi`, `/settings` | Line→journal drilldown, tie-out detail, standard references, full disclosure editor, policy options, mapping rows, transition steps, audit history | — |

Rules:
- Default page states must fit without scrolling on desktop: strip/scorecard first, no standard chapter explorer.
- Exceptions are the only content surfaced by default; "semua pemeriksaan" is one click away.
- Buttons on deep pages never compete: one primary action per screen (`Tutup periode`, `Konfirmasi catatan`,
  `Selesaikan langkah`, `Simpan profil`).
- Mobile: Ringkasan strip stacks buttons; `/laporan` tabs wrap; tables scroll inside `overflow-x-auto`; drawers
  become bottom sheets (existing `Drawer`/`Modal` behaviour); bottom nav uses primary five + `Lainnya` sheet.

## 2. Screen spec

### 2.1 Ringkasan — compliance strip (level 1)
Between the existing pending-draft alert and the dashboard grid. White card, left: small square badge (`SAK EP` /
`SAK EMKM`) + line "Periode Nov 2026 siap ditutup · 2 catatan perlu dikonfirmasi · 0 error" (amber dot when
attention required; mint when clean; navy/neutral when closed). Right: `Lihat laporan` (secondary link) +
`Tinjau kepatuhan` (primary). When closed: "Periode Nov 2026 ditutup · laporan final", link `Lihat laporan`.

### 2.2 Laporan keuangan — `/laporan` (level 2/3)
- Header: `PageHeader title="Laporan keuangan"`, plain description "Disusun berdasarkan SAK EP dari jurnal yang
  sudah diposting · Jan–Nov 2026 · belum diaudit." Actions: `Tanya laporan ini` (secondary, opens AI drawer) and
  `Kepatuhan` link.
- Status strip: framework badge, period, `Tie-out: seimbang` chips, statement status `Draf`/`Final`.
- Underline tabs (wrap on mobile): **Laba rugi · Posisi keuangan · Perubahan ekuitas · Arus kas · Rekonsiliasi
  fiskal**. EMKM hides Perubahan ekuitas/Arus kas with a plain note "Tidak diwajibkan untuk SAK EMKM".
- Each statement card: title + standard reference + basis line; blocks as table rows (amount right aligned,
  tabular, source count button `n jurnal` on lines with journals); total row highlighted; footer tie-out message.
  Clicking a line with sources opens a `Drawer` listing source journals → each opens `JournalDrawer`.
- Validation strip below: tie-out chips with status dots; "Lihat pemeriksaan lengkap" link to `/kepatuhan`.
- Drilling from `Catatan` link goes to `/kepatuhan?tab=catatan`.
- Tax tab: explanatory card (regime from policy register), reconciliation table, calculation memo, "perlu
  konfirmasi konsultan" note, link to `/kepatuhan?tab=kebijakan`, PPN link to `/ledger?tab=tax` (or `/ledger`).

### 2.3 Tanya laporan ini — AI drawer (level 3, on demand)
Opened from `/laporan`. `Drawer` title "Tanya tentang laporan ini", subtitle period + framework; context badge
"Konteks: Laporan Jan–Nov 2026". Suggested chips (3), free-text input + send button (reuse FoldSend if practical;
small button accepted). Answers are short, cite statement lines and journal IDs (chips open JournalDrawer or switch
statement tab); footer disclaimer "Dihitung dari laporan periode ini, bukan nasihat pajak atau audit." Mock
questions: "Kenapa laba November turun?", "Bagaimana posisi kas?", "Apa yang perlu saya konfirmasi?"; unknown →
"Belum ada data untuk pertanyaan itu di laporan periode ini." Every question logs `report.question_asked`.

### 2.4 Kepatuhan — `/kepatuhan` (level 2 hub)
- Header: `Kepatuhan`, description "Status SAK EP, catatan, kebijakan, dan pemetaan akun untuk periode berjalan."
- Scorecard grid (4 tiles, link/click sets tab): **Status periode** (siap ditutup / ditutup / ada hambatan),
  **Pemeriksaan** (lulus · perhatian · gagal), **Catatan** (terkonfirmasi/total · sisa perlu konfirmasi),
  **Kebijakan** (jumlah ditetapkan · terakhir diubah).
- Primary actions: `Tutup periode` (disabled with hint when blockers exist, links to blocker section on click) or
  `Lihat laporan` when closed; `Transisi SAK EP` secondary link.
- Tabs: **Ringkasan · Catatan · Kebijakan · Pemetaan**.
  - Ringkasan: "Perlu perhatian Anda" list (pending disclosures, blocking checks, transition active step); link
    each row to its tab/page. "Semua pemeriksaan" collapsed (`<details>`-like toggle) with compact table.
  - Catatan: list of disclosure cards collapsed by default; header: ref, title, status badge (`Terkonfirmasi`,
    `Perlu dikonfirmasi`, `Draf AI`, `Tidak relevan`). Expanded: requirement, ledger facts chips, AI draft block
    (badge "Draf AI · perlu konfirmasi Anda", model/prompt meta, facts count), editable textarea when draft/needs
    human, actions `Minta draf AI` (agent), `Konfirmasi catatan` (primary; disabled while period closed),
    `Tandai tidak relevan` (secondary, opens inline reason? minimal prompt via textarea/modal). After confirm:
    status badge updates, progress in scorecard/overview changes, audit event logged.
  - Kebijakan: policy cards (collapsed summary: title, current option, standard ref). Expanded: option radios
    with summaries, `Terapkan kebijakan` button (disabled until changed/closed). On change: toast "Kebijakan
    diperbarui · catatan kebijakan perlu ditinjau ulang"; `kebijakan-akuntansi` disclosure resets to
    needs_human; checks/status update.
  - Pemetaan: filter/search + table (Akun, Tipe, Laporan, Baris penyajian, Catatan, Pajak); grouped or plain
    table with `overflow-x-auto`; note "Semua akun dipetakan ke baris laporan; akun nol tetap ditampilkan."
- When period closed: mint locked banner, all mutating buttons disabled, statements final.

### 2.5 Tutup periode — `/kepatuhan/tutup` (level 2 wizard)
- Back link to `/kepatuhan`; title "Tutup periode Nov 2026".
- Stepper (4 steps, read-only statuses): **1 Periksa pembukuan** (checks summary), **2 Konfirmasi catatan**
  (remaining disclosure list linking to `/kepatuhan?tab=catatan`), **3 Tinjau laporan** (links to tabs), **4 Kunci
  periode** (action). Only blockers listed.
- Primary `Tahan untuk tutup periode` (`HoldButton`, hint Indonesian, hold ~1.1s) disabled while blockers > 0;
  when blocks exist, show amber callout "Selesaikan N hal berikut" with deep links. On hold: POST close, toast,
  redirect to `/kepatuhan` with locked banner. If already closed: locked confirmation panel + link to statements.

### 2.6 Transisi SAK EP — `/transisi` (level 2/3)
- Header `Transisi SAK EP`, description first-time adoption.
- Summary card: framework mode (Penerapan pertama kali / Peningkatan dari SAK EMKM), transition date
  `1 Jan 2026`, opening equity reconciliation table (Aset Rp45.000.000 at transition date? seeded demonstrative:
  Kas/bank Rp45.000.000 = Modal Rp45.000.000; saldo laba Rp0), status.
- Vertical step list (6 steps): number, title, body, status badge (Selesai / Sedang dikerjakan / Belum), evidence
  line; current step expanded with `Tandai selesai` primary button; completed steps show small reopen option only
  while period open; future steps muted. Completing last step sets transition status completed, toast, audit.
- Footer note "Data demo ilustratif — bukan laporan penerapan pertama kali yang siap diaudit."

### 2.7 Pengaturan — "Kerangka & pelaporan" card
Add compact card above approval rules: framework selector (2 radio cards: SAK EP — default; SAK EMKM —
lighter), reporting purpose select, transition date (date input), year-end (31 Des fixed display), preparer &
approver text inputs, `Simpan kerangka pelaporan` button. Helper copy explains effect on statements/notes and that
changes are recorded in audit. On save PATCH profile; toast "Kerangka pelaporan diperbarui"; `/laporan` and
`/kepatuhan` recompute.

### 2.8 Navigation and command palette
- Sidebar primary: Ringkasan, AI Box, Persetujuan, **Laporan** (`/laporan`), **Kepatuhan** (`/kepatuhan`), Buku
  besar, Tanya, Jejak audit; "Segera hadir" stays; agent card; settings/profile.
- Mobile bottom bar: Ringkas, AI Box, Tinjau, Laporan, Kepatuhan, Lainnya (opens sheet with Buku besar, Tanya,
  Jejak audit, Peta jalan, Pengaturan). Keep existing badge behaviour on Persetujuan.
- Command palette (`src/lib/nav.ts` command list or palette build) gets Laporan/Kepatuhan/Transisi commands.
- Settings adds `Transisi SAK EP` link inside framework card.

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
`/kepatuhan` → `Tutup periode` (blocked if blockers > 0; wizard lists blockers with links) → `/kepatuhan/tutup` →
confirm 3 item groups → press-and-hold `HoldButton` ≥1.1s → POST close → period closed, statements `final`, audit
`period.closed`, redirect `/kepatuhan` locked view. Ringkasan strip changes to closed/final. `Slide`/`Hold` cancel
on release/blur.

### F5 — First-time adoption (transition)
`/kepatuhan` → `Transisi SAK EP` → `/transisi` → current step expanded → `Tandai selesai` → status + evidence +
audit `transition.step_completed`; complete all → summary completed. Reopen allowed only while period open. When
framework is SAK EMKM, page shows upgrade plan mode and statements hide equity/cash-flow tabs.

### F6 — On-demand AI explanation of a report
`/laporan` → `Tanya laporan ini` → Drawer; click suggested question or type → POST `/api/compliance/ask` →
answer with statement citations + journal source chips; click citation → JournalDrawer; unknown question → plain
"belum ada data" answer; every question audited. Drawer footer discloses limits (not audit/tax advice).

### F7 — Switch framework in Settings
Settings → Kerangka & pelaporan → choose SAK EMKM (or back to SAK EP), purpose, roles → save → PATCH profile; audit
`compliance.profile_updated`; toast; `/laporan` now shows required statements only (equity/cash flow hidden under
SAK EMKM); `/kepatuhan` disclosures filter by framework; `/transisi` changes mode.

### F8 — Reset demo
Settings reset (SlideCommit) → seed version 4 rebuilds baseline (Nov open, 2 notes pending, 3 active steps).

## 4. AI guardrails visible in the UI

- Every AI output is labelled `Draf AI` with model + prompt version + number of ledger facts; confirm required.
- AI copy never claims to have chosen a policy or posted a journal; it cites facts from the deterministic engine.
- Statement Q&A answers cite statement line keys and journal IDs that open real records; unknown questions answer
  "belum ada data"; disclaimers state not audit/tax advice.
- Policy register and disclosures cannot be edited when period is closed.
- Audit trail records actor `agent` for drafts and `user` for confirmations/policy changes/close/profile changes.

## 5. Implementation branch plan (Git Flow)

| Branch | Scope |
|---|---|
| `docs/sak-ep-blueprint` | This document (architecture, screen spec, flows) |
| `feature/compliance-core` | Types, seed v4 compliance state, mock endpoints, statement/tax generators, policy/disclosure/period/transition mutations, report Q&A contract |
| `feature/accounting-profile-settings` | Settings "Kerangka & pelaporan" card |
| `feature/financial-statements` | `/laporan` page + tabs + line→journal drilldowns + tax tab |
| `feature/report-ai-assistant` | "Tanya laporan ini" drawer + `/api/compliance/ask` integration + citations |
| `feature/compliance-hub` | `/kepatuhan` scorecard, checks, policies, mapping, `/kepatuhan/tutup` close flow with HoldButton |
| `feature/disclosure-ai-drafts` | Catatan tab: disclosure register, AI draft/confirm/not-applicable flow |
| `feature/first-time-adoption` | `/transisi` stepper + transition step mutation UI |
| `feature/progressive-disclosure-ia` | Ringkasan compliance strip, sidebar/mobile nav + Lainnya sheet, palette, docs links |
| `docs/sak-ep-documentation` | README, DESIGN/COMPLIANCE cross-links, frontend README, screenshots notes (no screenshots requested; code-only checks) |
| `release/v0.2.0` | Merge develop → main via release branch, tag `v0.2.0-sak-ep` |

Each feature branch merges into `develop` with `--no-ff`; no direct commits to `main`/`develop`. Verification per
branch: `npx tsc --noEmit`, `npm run lint`, `npm run build` where UI changed. Final repo-wide check: `make check`.
UI is verified from code (types, build, DOM-free inspections/HTTP through the app only if needed); no screenshots.

## 6. Deliberate scope limits

- Mock-only compliance endpoints; Go API parity and real PDF/XLSX export, e-signatures, multi-user roles, bank
  feeds, audit-grade evidence vault, and an LLM provider are out of scope for this UI pass.
- Numbers are illustrative for the demo dataset; no assurance, no official SAK EP text excerpts beyond references
  and no tax advice. SAK EP chapters are referenced by statement/disclosure name, not paragraph text.
- Line drilldowns link to existing journal drawer; they do not render source documents inline.
