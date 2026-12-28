# Architecture & Mental Model

A 1-page map to navigate Kenshi in under 3 minutes.

## High-Level Dependency Flow

```mermaid
flowchart LR
  subgraph FE["frontend/src"]
    PAGES["app/<br/>route pages & /llm/*"]
    COMP["components/<br/>ui · box · ledger · review<br/>compliance · settings · system"]
    LIB["lib/<br/>api.ts · hooks · format"]
    MOCK["lib/mock/<br/>localStorage + IndexedDB"]
  end

  subgraph BE["backend/internal"]
    HTTP["httpapi/<br/>api · middleware · respond · handlers_*"]
    APP["app/<br/>App · journals · ingest · analytics<br/>counterparties · artifacts · compliance_*"]
    AGENT["agent/<br/>parse · classify · match · draft<br/>(pure, zero DB/HTTP)"]
    LEDGER["ledger/<br/>accounts · debit == credit<br/>(pure, zero DB/HTTP)"]
    PDF["reportpdf/<br/>Typst PDF export"]
    STORE["store/<br/>PostgreSQL + additive migrations"]
  end

  subgraph EXT["Runtime / External"]
    PG["Neon PostgreSQL 18"]
    OBJ["ArtifactStore<br/>GCS / local disk"]
    LLM["Optional LLM API<br/>(server-only)"]
  end

  PAGES --> COMP --> LIB
  PAGES --> LIB
  LIB -->|mock mode| MOCK
  LIB -->|HTTP /api/*| HTTP --> APP
  PAGES -.->|/llm/*| LLM
  APP --> AGENT
  APP --> LEDGER
  APP --> PDF
  APP --> STORE --> PG
  APP --> OBJ
```

**Core rule:** `agent/` and `ledger/` are pure Go packages with zero SQL, HTTP, or cloud SDK imports. Every write flows through explicit transactions in `app/`.

## Where Do I Change X?

| Feature / Area | Frontend | Backend | Key Test / Eval |
|---|---|---|---|
| **HTTP routing & middleware** | `frontend/src/lib/api.ts` | `backend/internal/httpapi/api.go`, `middleware.go`, `respond.go` | `frontend/test/code-map.test.mts` |
| **Document intake & OCR** | `frontend/src/app/box/page.tsx`, `components/box/` | `backend/internal/app/ingest.go`, `httpapi/handlers_documents.go` | `backend/cmd/eval` (25 golden cases) |
| **Binary artifact storage** | `frontend/src/components/ArtifactViewerModal.tsx` | `backend/internal/app/artifact_store.go`, `artifacts.go` | `TestLocalArtifactStoreRoundTrip` |
| **Agent parse/classify/draft** | — | `backend/internal/agent/{parse,classify,match,draft}.go` | `go test ./internal/agent/...` |
| **Vendor/customer memory** | `frontend/src/components/settings/CounterpartiesCard.tsx` | `backend/internal/app/counterparties.go`, `httpapi/handlers_counterparties.go` | `counterparties_test.go` |
| **Approval queue & reversals** | `frontend/src/app/review/page.tsx`, `components/review/` | `backend/internal/app/journals.go`, `httpapi/handlers_journals.go` | `go test ./internal/ledger/...` |
| **Ledger, P&L, Aging, Tax** | `frontend/src/app/ledger/page.tsx`, `components/ledger/` | `backend/internal/app/{reports,analytics}.go`, `httpapi/handlers_reports.go` | `TestFIFOApplySettlements`, `TestAgingBucketBoundaries` |
| **SAK EP compliance** | `frontend/src/app/{laporan,kepatuhan,transisi}/` | `backend/internal/app/compliance_*.go`, `httpapi/compliance.go` | `compliance_test.go` |
| **Accounting policies UI** | `frontend/src/components/settings/AccountingPoliciesCard.tsx` | `backend/internal/app/compliance_{queries,seed}.go` | `code-map.test.mts` |
| **Grounded Q&A (`/ask`)** | `frontend/src/components/AssistantPanel.tsx` | `backend/internal/app/{ask,ask_guard}.go` | `frontend/test/ask*.test.mts` |
| **Typst PDF export** | `frontend/src/app/laporan/page.tsx` | `backend/internal/reportpdf/` | `reportpdf_test.go` |
| **System Design & Code Map** | `frontend/src/app/system-design/page.tsx`, `lib/code-map.ts` | `backend/internal/httpapi/api.go` (route source of truth) | `frontend/test/code-map.test.mts` |

## Pragmatic Engineering Principles Applied
- **SOLID where it pays off:**
  - *SRP:* `httpapi/` split by domain (`company`, `documents`, `journals`, `counterparties`, `reports`, `compliance`, `analytics`); `ledger/` and `review/` UI split into focused components; `compliance_*` split into `core`, `statements`, `tax_mapping`, `queries`, `disclosures`, `mutate`.
  - *DIP:* `ArtifactStore` (`Put`/`Get`), `WithLLM`, `WithClock`, `WithUndoWindow` injected via functional options in `app/app.go`.
  - *ISP:* Small consumer-side interfaces only (`execer`, `ArtifactStore`) — zero bloated Java-style `Service` interfaces.
- **DRY / KISS / YAGNI:**
  - No premature package split for `compliance_*`: keeping it inside `package app` avoids circular imports and duplicated types while prefix naming keeps files scannable.
  - No textbook Clean Architecture boilerplate (`usecase`/`gateway`/`presenter` wrappers) around a single PostgreSQL database.
  - Deterministic rules first, LLM strictly at the edge (phrasing, OCR, low-confidence fallback).
- **Route & doc drift protection:** `frontend/test/code-map.test.mts` verifies that all `61` Go routes registered in `api.go` match `frontend/src/lib/code-map.ts` and that every mapped function exists in source.

## Core Invariants
1. **Balanced double-entry:** Every posted journal satisfies `sum(debit) == sum(credit)` in integer rupiah.
2. **Append-only posted ledger:** Posted rows are never deleted; undo uses balanced reversal entries within a 24-hour window.
3. **Human-in-the-loop learning:** `counterparties` memory updates only on human draft approval (`ApproveJournal`) and skips cash/bank/tax/AR/AP control lines.
4. **Atomic writes:** Multi-step ledger postings and audit trail entries share a single PostgreSQL transaction.
