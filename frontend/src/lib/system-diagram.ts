import type { IconName } from "@/components/icons";

/**
 * Source of truth for the "Cara kerja" system-design page. Both diagrams are
 * Mermaid flowcharts rendered left to right (LR) by `MermaidDiagram`; the copy
 * and limits stay in plain data so the page stays easy to keep honest.
 */

export const ACCOUNTING_WORKFLOW_MERMAID = `flowchart LR
  A["AI Box<br/>dokumen masuk<br/>mutasi · tagihan · faktur"]:::input
  B["Agen<br/>parse · klasifikasi<br/>cocokkan · draf jurnal"]:::agent
  C{"Gerbang<br/>≤ batas &<br/>≥ ambang?"}:::gate
  D["Posting<br/>otomatis"]:::ledger
  E["Menunggu<br/>Persetujuan"]:::gate
  F["Ditolak<br/>tercatat di audit"]:::stop
  G["Buku besar<br/>append-only"]:::ledger
  H["Keluaran<br/>laba rugi · PPN · SAK EP<br/>Tanya buku · audit"]:::output
  R["Pembatalan ≤ 24 jam<br/>jurnal balik"]:::stop

  A --> B --> C
  C -- "ya" --> D
  C -- "tidak" --> E
  D --> G
  E -- "setujui" --> G
  E -- "tolak" --> F
  G --> H
  G -. "batalkan" .-> R

  classDef input fill:#f1f3f2,stroke:#bcc8d2,color:#0d2137,stroke-width:1px;
  classDef agent fill:#ffffff,stroke:#0f2c46,color:#0d2137,stroke-width:1.2px;
  classDef gate fill:#fbf4df,stroke:#c9a44c,color:#4a3a16,stroke-width:1.2px;
  classDef ledger fill:#0f2c46,stroke:#0f2c46,color:#ffffff,stroke-width:1px;
  classDef output fill:#e9f4ef,stroke:#157a5e,color:#0e3b2e,stroke-width:1px;
  classDef stop fill:#fbeceb,stroke:#b02a1c,color:#6b1a12,stroke-width:1px;
`;

export const SYSTEM_ARCHITECTURE_MERMAID = `flowchart LR
  UI["UI Browser<br/>Next 16 · React 19 · shadcn"]:::client
  AD["Adaptor API<br/>lib/api.ts + hooks"]:::neutral
  MOCK["Mock browser<br/>localStorage · IndexedDB"]:::mock
  GO["Go API + PostgreSQL<br/>57 rute · Cloud Run"]:::go
  GCS["Artifact Store<br/>GCS / local disk"]:::external
  LLM["Route /llm/chat · /llm/ocr<br/>server-only · frasa & OCR"]:::llm
  CC["Penyedia LLM<br/>server-side API"]:::external

  UI --> AD
  AD -- "default · mock" --> MOCK
  AD -- "NEXT_PUBLIC_USE_API=1" --> GO
  GO --> GCS
  UI -. "frasa opsional" .-> LLM
  LLM -. "chat/completions<br/>kunci server-side" .-> CC

  classDef client fill:#f1f3f2,stroke:#bcc8d2,color:#0d2137,stroke-width:1px;
  classDef neutral fill:#ffffff,stroke:#0f2c46,color:#0d2137,stroke-width:1.2px;
  classDef mock fill:#e9f4ef,stroke:#157a5e,color:#0e3b2e,stroke-width:1px;
  classDef go fill:#e7eef5,stroke:#2a4d6b,color:#1c3347,stroke-width:1px;
  classDef llm fill:#ebedf4,stroke:#3e4a6b,color:#2b3350,stroke-width:1px;
  classDef external fill:#fbf4df,stroke:#c9a44c,color:#4a3a16,stroke-width:1px;
`;

export const FOLDER_RELATIONS_MERMAID = `flowchart LR
  subgraph FE["frontend/src"]
    APP_FE["app/<br/>pages & /llm/* routes"]:::client
    CMP["components/<br/>ui · box · review · compliance · system"]:::neutral
    LIB["lib/<br/>api.ts · hooks · format · system-diagram"]:::neutral
    MOCK_FE["lib/mock/<br/>engine · compliance · pipeline · seed"]:::mock
  end

  subgraph BE["backend/internal"]
    HTTP["httpapi/<br/>api · middleware · respond · handlers_*"]:::go
    SVC["app/<br/>app · journals · ingest · analytics<br/>compliance_{core,statements,tax_mapping}"]:::go
    AG["agent/<br/>parse · classify · match · draft"]:::agent
    LDG["ledger/<br/>accounts · balance invariants"]:::ledger
    PDF["reportpdf/<br/>Typst financial export"]:::neutral
    STR["store/<br/>PostgreSQL · migrations"]:::external
  end

  subgraph INFRA["External / Runtime"]
    PG["Neon PostgreSQL 18"]:::external
    GCS2["GCS Bucket / Local Disk"]:::external
    SIDE["LLM Provider API"]:::llm
  end

  APP_FE --> CMP
  APP_FE --> LIB
  CMP --> LIB
  LIB -- "mock mode" --> MOCK_FE
  LIB -- "HTTP /api/*" --> HTTP
  APP_FE -. "/llm/*" .-> SIDE
  HTTP --> SVC
  SVC --> AG
  SVC --> LDG
  SVC --> PDF
  SVC --> STR
  SVC --> GCS2
  STR --> PG

  classDef client fill:#f1f3f2,stroke:#bcc8d2,color:#0d2137,stroke-width:1px;
  classDef neutral fill:#ffffff,stroke:#0f2c46,color:#0d2137,stroke-width:1.2px;
  classDef mock fill:#e9f4ef,stroke:#157a5e,color:#0e3b2e,stroke-width:1px;
  classDef go fill:#e7eef5,stroke:#2a4d6b,color:#1c3347,stroke-width:1px;
  classDef agent fill:#ffffff,stroke:#0f2c46,color:#0d2137,stroke-width:1.2px;
  classDef ledger fill:#0f2c46,stroke:#0f2c46,color:#ffffff,stroke-width:1px;
  classDef llm fill:#ebedf4,stroke:#3e4a6b,color:#2b3350,stroke-width:1px;
  classDef external fill:#fbf4df,stroke:#c9a44c,color:#4a3a16,stroke-width:1px;
`;

export const FOLDER_RELATIONS_DESCRIPTION =
  "Relasi antar folder dan modul utama: frontend/src/app menyusun halaman dan route /llm/*, memakai komponen di components/ dan adaptor bertipe di lib/. Di mode mock, lib/api.ts mengarah ke lib/mock/. Di mode API, request masuk ke backend/internal/httpapi (dipisah per domain: company, documents, journals, reports, compliance, analytics, power_features), lalu diteruskan ke layanan domain backend/internal/app yang mengorkestrasi agent (pipeline parse-klasifikasi-cocokkan-draf), ledger (invarian debit=kredit), reportpdf (ekspor Typst), dan store (PostgreSQL + migrasi aditif). File biner disimpan ke GCS atau disk lokal.";

export const ACCOUNTING_WORKFLOW_DESCRIPTION =
  "Alur akuntansi dari kiri ke kanan: dokumen masuk ke AI Box, agen mem-parse, mengklasifikasi, mencocokkan, dan menyusun draf jurnal seimbang. Gerbang memposting otomatis bila nominal di bawah batas dan keyakinan di atas ambang; selain itu menunggu Persetujuan. Jurnal posted masuk buku besar append-only, lalu menjadi laporan, PPN, SAK EP, Tanya buku, dan Jejak audit. Pembatalan dalam 24 jam memakai jurnal balik di tanggal asli.";

export const SYSTEM_ARCHITECTURE_DESCRIPTION =
  "Arsitektur dari kiri ke kanan: UI browser berbicara lewat adaptor API bertipe ke backend mock di browser (default) atau Go API dengan PostgreSQL (NEXT_PUBLIC_USE_API=1, termasuk seluruh endpoint /api/compliance/*). Docker Compose menjalankan web Next.js mode API + api Go + container PostgreSQL. UI juga dapat memanggil route server /llm/chat dan /llm/ocr untuk merapikan jawaban resmi dan membaca gambar/PDF pindai; route itu memegang kunci penyedia AI di server dan tidak pernah mengirim kunci ke browser.";

/** Visible page copy for the limits section. */
export const SYSTEM_LIMITS: Array<{ icon: IconName; title: string; body: string }> = [
  {
    icon: "shield",
    title: "Angka tidak lahir dari model",
    body:
      "Mesin deterministik menghitung saldo, margin, pajak, dan sitasi jurnal lebih dulu. Model hanya merapikan bahasa jawaban resmi; sumber, aksi, cakupan, dan penolakan tetap milik kode.",
  },
  {
    icon: "sparkles",
    title: "Bukan LangGraph, tool calling, atau RAG",
    body:
      "Tidak ada graph orkestrasi, tools, embedding, atau vector store. “Agen” adalah pipeline parse → klasifikasi → cocokkan → draf; LLM dipanggil satu kali (frasa) atau untuk saran kategori saat aturan ragu.",
  },
  {
    icon: "layers",
    title: "Mock dulu, Go lengkap",
    body:
      "Mode default berjalan di browser dengan localStorage. API Go + PostgreSQL kini mencakup seluruh kontrak — termasuk /api/compliance/* — dan berjalan di Docker Compose (compose.yaml) bersama web Next.js mode API + container Postgres bervolume kenshi-pg. Data demo fiktif untuk satu perusahaan; belum ada login atau multi-tenant.",
  },
  {
    icon: "lock",
    title: "Kunci tetap di server",
    body:
      "KENSHI_LLM_API_KEY hanya dibaca route server /llm/chat dan /llm/ocr, tidak pernah memakai prefiks NEXT_PUBLIC_. Permintaan tulis atau di luar cakupan ditolak deterministik tanpa pernah mencapai LLM; gambar OCR tidak disimpan.",
  },
];
