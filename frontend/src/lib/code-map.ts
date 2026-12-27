// Curated, code-backed map from HTTP handlers → service functions → domain →
// screens. The card on /system-design renders this data; test/code-map.test.mts
// verifies every file/symbol exists and every Go route is covered.

export type CodeMapLayer = "HTTP" | "APP" | "AGENT" | "STORE" | "ROUTE";
export type CodeMapMethod = "GET" | "POST" | "PATCH" | "DELETE";

export interface CodeMapFunction {
  layer: CodeMapLayer;
  file: string;
  symbol: string;
  does: string;
}

export interface CodeMapEndpoint {
  method: CodeMapMethod;
  path: string;
  runtime?: "go" | "next";
}

export interface CodeMapLink {
  href: string;
  label: string;
  detail: string;
}

export interface CodeMapEntry {
  id: string;
  group: string;
  title: string;
  summary: string;
  functions: CodeMapFunction[];
  endpoints: CodeMapEndpoint[];
  ui: CodeMapLink[];
}

export interface CodeMapGroup {
  id: string;
  label: string;
  description: string;
}

export const CODE_MAP_GROUPS: readonly CodeMapGroup[] = [
  {
    id: "box",
    label: "AI Box & agen",
    description: "Dokumen masuk, baris terbaca, dan agen yang menyusun draf jurnal.",
  },
  {
    id: "ledger",
    label: "Persetujuan & buku besar",
    description: "Gerbang manusia, buku besar append-only, laporan inti, dan audit.",
  },
  {
    id: "sakep",
    label: "SAK EP & pelaporan",
    description: "Laporan keuangan, catatan wajib, kebijakan, pemetaan, transisi, dan tutup periode.",
  },
  {
    id: "ask",
    label: "Tanya, opsional & platform",
    description: "Tanya buku, tanya laporan, jalur LLM/OCR opsional, dan infrastruktur Docker.",
  },
] as const;

export const CODE_MAP_ENTRIES: readonly CodeMapEntry[] = [
  // ------------------------------------------------------------------ box
  {
    id: "ingest-document",
    group: "box",
    title: "Dokumen masuk ke AI Box",
    summary: "Menerima teks hasil ekstraksi browser (PDF/JPG/Word/Excel/CSV) dan menyimpannya sebagai dokumen + baris mentah.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_documents.go",
        symbol: "ingest",
        does: "membaca JSON atau multipart ≤ 8 MB, menolak isi kosong",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ingest.go",
        symbol: "IngestDocument",
        does: "validasi nominal/arah, simpan dokumen + source_items + audit dalam satu transaksi",
      },
      {
        layer: "AGENT",
        file: "backend/internal/agent/parse.go",
        symbol: "ParseDocument",
        does: "mendeteksi mutasi CSV, JSON, atau teks key-value dan menormalkan tanggal/rupiah/PPN",
      },
    ],
    endpoints: [{ method: "POST", path: "/api/documents" }],
    ui: [
      { href: "/box", label: "AI Box", detail: "BoxWorkbench · unggah file atau pilih contoh PDF/JPG" },
      { href: "/box", label: "AI Box · analisis", detail: "BoxAnalysis · pratinjau baris hasil ekstraksi" },
    ],
  },
  {
    id: "document-reads",
    group: "box",
    title: "Dokumen & baris terbaca",
    summary: "Daftar dokumen terbaru dulu dan baris source_items terbaru untuk panel analisis.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_documents.go",
        symbol: "documents",
        does: "GET /api/documents → { documents }",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_documents.go",
        symbol: "sourceItems",
        does: "GET /api/source-items?limit=200 → { items }",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ingest.go",
        symbol: "ListDocuments",
        does: "query dokumen diurutkan uploaded_at/id menurun",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ingest.go",
        symbol: "ListSourceItems",
        does: "query baris turunan dokumen beserta status pencocokan",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/documents" },
      { method: "POST", path: "/api/documents/{id}/artifact" },
      { method: "GET", path: "/api/documents/{id}/artifact" },
      { method: "GET", path: "/api/source-items" },
    ],
    ui: [
      { href: "/box", label: "AI Box · Riwayat", detail: "BoxHistory · daftar dokumen + jumlah baris" },
      { href: "/box", label: "AI Box · Baris terbaca", detail: "BoxAnalysis · tabel baris & dokumen" },
    ],
  },
  {
    id: "agent-run",
    group: "box",
    title: "Agen: klasifikasi → cocokkan → draf",
    summary: "Memproses source_items yang belum diproses: klasifikasi akun, cocokkan mutasi ↔ invoice, lalu draf jurnal seimbang.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_documents.go",
        symbol: "runAgent",
        does: "POST /api/agent/run → ringkasan RunResult",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ingest.go",
        symbol: "RunAgent",
        does: "orkestrasi rencana jurnal; auto-post bila ≤ batas & ≥ ambang keyakinan",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ingest.go",
        symbol: "shouldAutoPost",
        does: "aturan gerbang: nominal ≤ approval_limit dan confidence ≥ threshold",
      },
      {
        layer: "AGENT",
        file: "backend/internal/agent/classify.go",
        symbol: "Classify",
        does: "memilih akun pendebetan/kredit berdasarkan arah dan kata kunci",
      },
      {
        layer: "AGENT",
        file: "backend/internal/agent/match.go",
        symbol: "MatchInvoices",
        does: "mencocokkan mutasi bank dengan invoice: arah, nominal, ≤ 7 hari, token",
      },
      {
        layer: "AGENT",
        file: "backend/internal/agent/draft.go",
        symbol: "BuildBankDraft",
        does: "menyusun jurnal seimbang dari baris bank + sitasi sumber",
      },
      {
        layer: "AGENT",
        file: "backend/internal/agent/draft.go",
        symbol: "BuildStandaloneDraft",
        does: "menyusun jurnal tagihan/faktur/struk, termasuk pemisahan PPN",
      },
    ],
    endpoints: [{ method: "POST", path: "/api/agent/run" }],
    ui: [
      { href: "/box", label: "AI Box · Jalankan agen", detail: "BoxWorkbench · tombol jalankan + hasil analisis" },
      { href: "/review", label: "Persetujuan", detail: "draf yang belum lolos gerbang otomatis" },
    ],
  },

  // ---------------------------------------------------------------- ledger
  {
    id: "journal-gate",
    group: "ledger",
    title: "Gerbang persetujuan & pembatalan 24 jam",
    summary: "Daftar/detail jurnal, setujui, tolak (dengan alasan), dan jurnal balik append-only dalam 24 jam.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "journals",
        does: "GET /api/journals?status=… → jurnal + count",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "journal",
        does: "GET /api/journals/{id} → detail jurnal + baris/sumber",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "approve",
        does: "POST /api/journals/{id}/approve",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "reject",
        does: "POST /api/journals/{id}/reject dengan {reason}",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "reverse",
        does: "POST /api/journals/{id}/reverse",
      },
      {
        layer: "APP",
        file: "backend/internal/app/journals.go",
        symbol: "ApproveJournal",
        does: "validasi ulang jurnal, posting ledger_lines, audit",
      },
      {
        layer: "APP",
        file: "backend/internal/app/journals.go",
        symbol: "RejectJournal",
        does: "tandai rejected + alasan, tanpa menyentuh buku besar",
      },
      {
        layer: "APP",
        file: "backend/internal/app/journals.go",
        symbol: "ReverseJournal",
        does: "buat jurnal balik bertanggal asli, tautkan reverse_of/reversed_by",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "createManualJournal",
        does: "POST /api/journals → buat jurnal manual / saldo awal seimbang",
      },
      {
        layer: "APP",
        file: "backend/internal/app/masterdata.go",
        symbol: "CreateManualJournal",
        does: "validasi periode terbuka + akun DB + double-entry",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "manualRequirements",
        does: "GET /api/manual/requirements → aturan bukti wajib & memo pajak",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "createManualIntentJournal",
        does: "POST /api/journals/manual → buat draf dari maksud transaksi",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_journals.go",
        symbol: "uploadJournalEvidence",
        does: "POST /api/journals/{id}/evidence → lampirkan bukti SHA-256 tanpa OCR ulang",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/power_features.go",
        symbol: "updateDraft",
        does: "PATCH /api/journals/{id} → edit tanggal, deskripsi, baris draf",
      },
      {
        layer: "APP",
        file: "backend/internal/app/power_features.go",
        symbol: "UpdateDraftJournal",
        does: "validasi periode terbuka + double-entry pada draf sebelum disetujui",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/power_features.go",
        symbol: "duplicateJournal",
        does: "POST /api/journals/{id}/duplicate → duplikat jurnal jadi draf hari ini",
      },
      {
        layer: "APP",
        file: "backend/internal/app/power_features.go",
        symbol: "DuplicateJournal",
        does: "salin baris jurnal menjadi draf baru bertanggal hari ini (WIB)",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/power_features.go",
        symbol: "approveBatch",
        does: "POST /api/journals/approve-batch → setujui massal draf keyakinan tinggi",
      },
      {
        layer: "APP",
        file: "backend/internal/app/power_features.go",
        symbol: "BatchApproveDrafts",
        does: "posting draf ≥ ambang, lewati draf manual tanpa bukti atau periode tertutup",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/journals" },
      { method: "POST", path: "/api/journals" },
      { method: "POST", path: "/api/journals/manual" },
      { method: "POST", path: "/api/journals/approve-batch" },
      { method: "GET", path: "/api/manual/requirements" },
      { method: "GET", path: "/api/journals/{id}" },
      { method: "PATCH", path: "/api/journals/{id}" },
      { method: "POST", path: "/api/journals/{id}/duplicate" },
      { method: "POST", path: "/api/journals/{id}/evidence" },
      { method: "POST", path: "/api/journals/{id}/approve" },
      { method: "POST", path: "/api/journals/{id}/reject" },
      { method: "POST", path: "/api/journals/{id}/reverse" },
    ],
    ui: [
      { href: "/review", label: "Persetujuan", detail: "kartu draf · pintasan A/R · tab posted/reversed/rejected" },
      { href: "/ledger?tab=ledger", label: "Buku besar", detail: "baris jurnal posted + drawer detail" },
    ],
  },
  {
    id: "core-reports",
    group: "ledger",
    title: "Buku besar, neraca saldo, laba rugi, PPN",
    summary: "Read model inti yang dihitung SQL dari ledger_lines; semua angka laporan berasal dari sini.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_reports.go",
        symbol: "ledger",
        does: "GET /api/ledger?limit=300 → baris ledger terbaru",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_reports.go",
        symbol: "trialBalance",
        does: "GET /api/reports/trial-balance → saldo per akun",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_reports.go",
        symbol: "incomeStatement",
        does: "GET /api/reports/income-statement → bulanan",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_reports.go",
        symbol: "taxReport",
        does: "GET /api/reports/tax → rekap PPN",
      },
      {
        layer: "APP",
        file: "backend/internal/app/reports.go",
        symbol: "Ledger",
        does: "query ledger_lines JOIN journals/accounts, terbaru dulu",
      },
      {
        layer: "APP",
        file: "backend/internal/app/reports.go",
        symbol: "TrialBalance",
        does: "agregasi debit/kredit semua akun + invariant seimbang",
      },
      {
        layer: "APP",
        file: "backend/internal/app/reports.go",
        symbol: "MonthlyPL",
        does: "pendapatan − HPP − opex per bulan, margin",
      },
      {
        layer: "APP",
        file: "backend/internal/app/reports.go",
        symbol: "TaxReport",
        does: "PPN Keluaran (2-2000) − PPN Masukan (1-1400)",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/power_features.go",
        symbol: "reconciliation",
        does: "GET /api/reconciliation → status pencocokan baris mutasi bank",
      },
      {
        layer: "APP",
        file: "backend/internal/app/power_features.go",
        symbol: "Reconciliation",
        does: "agregasi mutasi bank tercatat vs belum tercatat",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/power_features.go",
        symbol: "exportCSV",
        does: "GET /api/reports/export.csv → ekspor CSV aman dari formula injection",
      },
      {
        layer: "APP",
        file: "backend/internal/app/power_features.go",
        symbol: "ExportCSV",
        does: "bangun CSV ledger, trial-balance, atau income-statement dengan sanitasi sel",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/analytics.go",
        symbol: "agingReport",
        does: "GET /api/reports/aging → umur piutang & utang FIFO",
      },
      {
        layer: "APP",
        file: "backend/internal/app/analytics.go",
        symbol: "AgingReport",
        does: "agregasi saldo terbuka 1-1200 & 2-1000 per bucket hari",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/analytics.go",
        symbol: "expenseBreakdown",
        does: "GET /api/reports/expense-breakdown → perbandingan beban antar bulan",
      },
      {
        layer: "APP",
        file: "backend/internal/app/analytics.go",
        symbol: "ExpenseBreakdown",
        does: "hitung selisih & persentase tiap akun beban bulan terbaru vs sebelumnya",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/ledger" },
      { method: "GET", path: "/api/reconciliation" },
      { method: "GET", path: "/api/reports/trial-balance" },
      { method: "GET", path: "/api/reports/income-statement" },
      { method: "GET", path: "/api/reports/tax" },
      { method: "GET", path: "/api/reports/aging" },
      { method: "GET", path: "/api/reports/expense-breakdown" },
      { method: "GET", path: "/api/reports/export.csv" },
    ],
    ui: [
      { href: "/ledger?tab=ledger", label: "Buku besar", detail: "tab Buku besar · kolom sortable, tanggal & pencarian" },
      { href: "/ledger?tab=tb", label: "Neraca saldo", detail: "tab Neraca saldo" },
      { href: "/ledger?tab=pl", label: "Laba rugi", detail: "tab Laba rugi bulanan & rincian beban" },
      { href: "/ledger?tab=tax", label: "PPN", detail: "tab PPN + sumber jurnal" },
      { href: "/ledger?tab=aging", label: "Piutang / Utang", detail: "tab umur piutang & utang usaha" },
      { href: "/ledger?tab=recon", label: "Rekonsiliasi", detail: "tab Rekonsiliasi mutasi bank" },
    ],
  },
  {
    id: "settings-company",
    group: "ledger",
    title: "Identitas bisnis, batas persetujuan, bagan akun",
    summary: "Profil perusahaan, ambang auto-post, dan 21 akun chart of accounts yang dipakai agen.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_company.go",
        symbol: "company",
        does: "GET /api/company",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_company.go",
        symbol: "updateCompany",
        does: "PATCH /api/company → batas & keyakinan",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_company.go",
        symbol: "accounts",
        does: "GET /api/accounts → { accounts }",
      },
      {
        layer: "APP",
        file: "backend/internal/app/app.go",
        symbol: "UpdateSettings",
        does: "validasi 0 ≤ limit, 0 ≤ confidence ≤ 1, tulis audit",
      },
      {
        layer: "APP",
        file: "backend/internal/app/app.go",
        symbol: "Accounts",
        does: "query chart of accounts terurut kode",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_company.go",
        symbol: "cashAccounts",
        does: "GET /api/cash-accounts → daftar rekening kas/bank",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_company.go",
        symbol: "createCashAccount",
        does: "POST /api/cash-accounts → tambah sub-akun kas/bank",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_company.go",
        symbol: "updateCashAccount",
        does: "PATCH /api/cash-accounts/{id} → edit nama/status aktif",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_company.go",
        symbol: "createAccount",
        does: "POST /api/accounts → tambah akun kustom",
      },
    ],
    endpoints: [
      { method: "POST", path: "/api/onboarding/setup" },
      { method: "GET", path: "/api/company" },
      { method: "PATCH", path: "/api/company" },
      { method: "GET", path: "/api/cash-accounts" },
      { method: "POST", path: "/api/cash-accounts" },
      { method: "PATCH", path: "/api/cash-accounts/{id}" },
      { method: "GET", path: "/api/accounts" },
      { method: "POST", path: "/api/accounts" },
    ],
    ui: [
      { href: "/onboarding", label: "Onboarding", detail: "Wizard 2 langkah · identitas usaha & saldo awal kas/bank" },
      { href: "/settings", label: "Pengaturan", detail: "Aturan persetujuan · Bagan akun · Profil bisnis" },
      { href: "/review", label: "Persetujuan", detail: "gerbang memakai batas & ambang yang sama" },
    ],
  },
  {
    id: "audit-trail",
    group: "ledger",
    title: "Jejak audit append-only",
    summary: "Semua tindakan (dokumen, agen, persetujuan, pembatalan, pengaturan, kepatuhan, pertanyaan) tercatat berurutan.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_reports.go",
        symbol: "audit",
        does: "GET /api/audit?limit=100 → { events }",
      },
      {
        layer: "APP",
        file: "backend/internal/app/reports.go",
        symbol: "AuditEvents",
        does: "query audit_events terbaru dulu, decode detail JSON",
      },
    ],
    endpoints: [{ method: "GET", path: "/api/audit" }],
    ui: [
      { href: "/audit", label: "Jejak audit", detail: "filter aktor/aksi, detail event, peristiwa kepatuhan" },
    ],
  },
  {
    id: "dashboard-overview",
    group: "ledger",
    title: "Ringkasan dashboard",
    summary: "Satu payload untuk beranda: metrik bulan terbaru, deret bulanan, draf menunggu, dan audit terkini.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_company.go",
        symbol: "overview",
        does: "GET /api/overview",
      },
      {
        layer: "APP",
        file: "backend/internal/app/reports.go",
        symbol: "Overview",
        does: "gabung company, monthlyPL, pending, saldo kas/bank, hitungan",
      },
    ],
    endpoints: [{ method: "GET", path: "/api/overview" }],
    ui: [
      { href: "/", label: "Ringkasan", detail: "KPI, grafik bulanan, antrean draf, kartu kepatuhan" },
    ],
  },

  // ----------------------------------------------------------------- sakep
  {
    id: "compliance-overview",
    group: "sakep",
    title: "Ringkasan kepatuhan & pemeriksaan",
    summary: "Menghitung 9 pemeriksaan, hambatan, peringatan, dan daftar perhatian dari jurnal posted + keputusan tersimpan.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceOverview",
        does: "GET /api/compliance/overview",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_queries.go",
        symbol: "ComplianceOverview",
        does: "baca state + snapshot, kembalikan buildOverview",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_overview.go",
        symbol: "buildChecks",
        does: "9 pemeriksaan: neraca, posisi, ekuitas, kas, catatan, kebijakan, draf, pajak, transisi",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_overview.go",
        symbol: "buildOverview",
        does: "status summary + attention + judul catatan tertunda",
      },
    ],
    endpoints: [{ method: "GET", path: "/api/compliance/overview" }],
    ui: [
      { href: "/kepatuhan", label: "Kepatuhan", detail: "Ringkasan · status · perhatian · tab Catatan/Kebijakan/Pemetaan" },
      { href: "/kepatuhan/tutup", label: "Tutup periode", detail: "daftar hambatan & langkah penutupan" },
      { href: "/", label: "Ringkasan", detail: "kartu status SAK EP & tautan tinjau" },
    ],
  },
  {
    id: "compliance-profile",
    group: "sakep",
    title: "Profil kerangka & tujuan pelaporan",
    summary: "Menyimpan pilihan SAK EP/SAK EMKM, tujuan, tanggal transisi, penyusun, dan penanggung jawab.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceProfilePatch",
        does: "PATCH /api/compliance/profile (hanya saat periode terbuka)",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_mutate.go",
        symbol: "UpdateComplianceProfile",
        does: "validasi kerangka/tujuan/tanggal/nama; tidak menulis audit bila tidak berubah",
      },
    ],
    endpoints: [{ method: "PATCH", path: "/api/compliance/profile" }],
    ui: [
      { href: "/settings", label: "Pengaturan · Kerangka & pelaporan", detail: "ComplianceProfileForm · radio SAK EP/EMKM & simpan" },
    ],
  },
  {
    id: "compliance-statements",
    group: "sakep",
    title: "Laporan keuangan SAK EP / SAK EMKM",
    summary: "Empat laporan SAK EP atau dua laporan SAK EMKM dari jurnal posted, dengan validasi & tie-out.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceStatements",
        does: "GET /api/compliance/statements",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_queries.go",
        symbol: "ComplianceStatements",
        does: "baca state + snapshot; status draft/final mengikuti periode",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "exportReportPDF",
        does: "GET /api/reports/export.pdf (Typst PDF atau ?format=typ, rate-limited)",
      },
      {
        layer: "APP",
        file: "backend/internal/app/report_export.go",
        symbol: "ExportReportPayload",
        does: "agregasi laporan, pajak, dan CALK ke payload data.json",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_statements.go",
        symbol: "buildStatements",
        does: "laba rugi, posisi keuangan, perubahan ekuitas, arus kas, validasi & tie-out",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/compliance/statements" },
      { method: "GET", path: "/api/reports/export.pdf" },
    ],
    ui: [
      { href: "/laporan?tab=profit_loss", label: "Laporan · Laba rugi", detail: "laba rugi + penghasilan komprehensif lain" },
      { href: "/laporan?tab=financial_position", label: "Laporan · Posisi keuangan", detail: "aset = liabilitas + ekuitas" },
      { href: "/laporan?tab=equity", label: "Laporan · Perubahan ekuitas", detail: "khusus SAK EP" },
      { href: "/laporan?tab=cash_flow", label: "Laporan · Arus kas", detail: "metode langsung, khusus SAK EP" },
    ],
  },
  {
    id: "compliance-tax",
    group: "sakep",
    title: "Rekonsiliasi fiskal",
    summary: "PPh final PP 23/2018 atau PPh Badan Pasal 31E dari laba komersial / peredaran bruto.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceTax",
        does: "GET /api/compliance/tax",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_queries.go",
        symbol: "ComplianceTax",
        does: "pilih regime dari kebijakan tax_regime",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_tax_mapping.go",
        symbol: "buildTax",
        does: "hitung koreksi, PKP/peredaran bruto, tarif, PPh terutang, catatan disclaimer",
      },
    ],
    endpoints: [{ method: "GET", path: "/api/compliance/tax" }],
    ui: [
      { href: "/laporan?tab=tax", label: "Laporan · Rekonsiliasi fiskal", detail: "tarif, dasar, catatan, sumber jurnal" },
    ],
  },
  {
    id: "compliance-disclosures",
    group: "sakep",
    title: "Catatan wajib & draf AI",
    summary: "Fakta buku besar/template + keputusan manusia; AI hanya membuat draf yang harus dikonfirmasi.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceDisclosures",
        does: "GET /api/compliance/disclosures (catatan yang berlaku)",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceDisclosureDraft",
        does: "POST …/disclosures/{id}/draft (badan kosong diizinkan)",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceDisclosureConfirm",
        does: "POST …/confirm dengan {text}",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceDisclosureNotApplicable",
        does: "POST …/not-applicable dengan {reason}",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_overview.go",
        symbol: "buildDisclosuresView",
        does: "menempelkan fakta & teks dinamis (C-01/C-03/C-04/C-05)",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_disclosures.go",
        symbol: "DraftDisclosure",
        does: "buat draf deterministik + ai_meta, status ai_draft",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_disclosures.go",
        symbol: "ConfirmDisclosure",
        does: "validasi ≥ 20 karakter, catat origin ai/human/ledger",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_disclosures.go",
        symbol: "MarkDisclosureNotApplicable",
        does: "wajib alasan ≥ 5 karakter + audit",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/compliance/disclosures" },
      { method: "POST", path: "/api/compliance/disclosures/{id}/draft" },
      { method: "POST", path: "/api/compliance/disclosures/{id}/confirm" },
      { method: "POST", path: "/api/compliance/disclosures/{id}/not-applicable" },
    ],
    ui: [
      { href: "/kepatuhan?tab=catatan", label: "Kepatuhan · Catatan", detail: "DisclosureRegister · minta draf AI, konfirmasi, tandai tidak relevan" },
    ],
  },
  {
    id: "compliance-policies",
    group: "sakep",
    title: "Register kebijakan akuntansi",
    summary: "Lima kebijakan SAK EP; mengubah kebijakan yang memengaruhi catatan membuka kembali C-02.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "compliancePolicies",
        does: "GET /api/compliance/policies",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "compliancePolicyUpdate",
        does: "POST /api/compliance/policies/{id} dengan {value}",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_queries.go",
        symbol: "CompliancePolicies",
        does: "filter kebijakan yang berlaku untuk kerangka aktif",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_mutate.go",
        symbol: "UpdateAccountingPolicy",
        does: "validasi opsi, simpan, invalidasi C-02 bila affects_disclosure",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/compliance/policies" },
      { method: "POST", path: "/api/compliance/policies/{id}" },
    ],
    ui: [
      { href: "/kepatuhan?tab=kebijakan", label: "Kepatuhan · Kebijakan", detail: "PolicyRegister · pilih opsi & simpan" },
    ],
  },
  {
    id: "compliance-mapping",
    group: "sakep",
    title: "Pemetaan akun → baris laporan",
    summary: "21 akun dipetakan ke pos laporan/SAK EP, catatan, dan tag PPN.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceMapping",
        does: "GET /api/compliance/mapping",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_queries.go",
        symbol: "ComplianceMapping",
        does: "baca akun dari basis data",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_tax_mapping.go",
        symbol: "buildMapping",
        does: "memeta akun ke statement/line/note_ref/tax_tag",
      },
    ],
    endpoints: [{ method: "GET", path: "/api/compliance/mapping" }],
    ui: [
      { href: "/kepatuhan?tab=pemetaan", label: "Kepatuhan · Pemetaan", detail: "MappingTable · cari & filter akun" },
    ],
  },
  {
    id: "compliance-transition",
    group: "sakep",
    title: "Transisi SAK EP & rekonsiliasi ekuitas",
    summary: "Enam langkah berurutan dengan bukti, rekonsiliasi posisi pada tanggal transisi.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceTransition",
        does: "GET /api/compliance/transition",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceTransitionStep",
        does: "POST /api/compliance/transition/step dengan {id, done}",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_tax_mapping.go",
        symbol: "buildTransitionPlan",
        does: "mode first_time/upgrade, langkah, rekonsiliasi kas/modal",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_mutate.go",
        symbol: "SetTransitionStep",
        does: "menyelesaikan hanya langkah aktif atau membuka kembali; jaga urutan",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/compliance/transition" },
      { method: "POST", path: "/api/compliance/transition/step" },
    ],
    ui: [
      { href: "/transisi", label: "Transisi SAK EP", detail: "langkah berurutan, bukti, rekonsiliasi, tandai selesai/buka kembali" },
    ],
  },
  {
    id: "compliance-close",
    group: "sakep",
    title: "Tutup periode",
    summary: "Mengunci periode bila semua blocker selesai; laporan menjadi final dan keputusan dibekukan.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "compliancePeriodClose",
        does: "POST /api/compliance/period/close (409 bila blockers > 0)",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_mutate.go",
        symbol: "CloseCompliancePeriod",
        does: "hitung overview, kunci periode, tulis audit period.closed",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "compliancePeriodRollover",
        does: "POST /api/compliance/period/rollover → buka bulan berikutnya",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "compliancePeriodReopen",
        does: "POST /api/compliance/period/reopen → buka kembali dengan alasan audit",
      },
    ],
    endpoints: [
      { method: "POST", path: "/api/compliance/period/close" },
      { method: "POST", path: "/api/compliance/period/rollover" },
      { method: "POST", path: "/api/compliance/period/reopen" },
    ],
    ui: [
      { href: "/kepatuhan/tutup", label: "Tutup periode", detail: "checklist hambatan + tombol kunci periode" },
      { href: "/kepatuhan", label: "Kepatuhan", detail: "status terkunci & laporan final setelah ditutup" },
    ],
  },

  // ------------------------------------------------------------------- ask
  {
    id: "ask-books",
    group: "ask",
    title: "Tanya buku: jawaban deterministik + guard",
    summary: "Jawaban dari SQL buku besar dengan sitasi; guard menolak permintaan tulis/topik di luar cakupan, plus aksi tautan.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_reports.go",
        symbol: "ask",
        does: "POST /api/ask {question, context}",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ask.go",
        symbol: "AskWithContext",
        does: "intent routing (margin, kas, draf, pajak, …), sitasi, audit context",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ask_guard.go",
        symbol: "guardQuestion",
        does: "tolak permintaan tulis (guard_action) & topik di luar cakupan (guard_scope)",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ask_guard.go",
        symbol: "actionsForIntent",
        does: "deep link aksi per intent (mis. Buka laba rugi)",
      },
      {
        layer: "APP",
        file: "backend/internal/app/ask_guard.go",
        symbol: "formatScopeLabel",
        does: "label cakupan: jumlah jurnal posted + rentang bulan",
      },
    ],
    endpoints: [{ method: "POST", path: "/api/ask" }],
    ui: [
      { href: "/ask", label: "Tanya buku", detail: "halaman percakapan penuh" },
      { href: "/", label: "Panel Tanya", detail: "panel kanan yang dapat di-dock di semua halaman" },
    ],
  },
  {
    id: "ask-report",
    group: "ask",
    title: "Tanya laporan SAK EP",
    summary: "Pertanyaan tentang laba, kas, ekuitas, pajak, dan catatan langsung dari laporan periode aktif dengan sitasi halaman.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/compliance.go",
        symbol: "complianceAsk",
        does: "POST /api/compliance/ask {question}",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_mutate.go",
        symbol: "AskComplianceReport",
        does: "validasi pertanyaan, baca state + snapshot, audit report.question_asked",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_overview.go",
        symbol: "askComplianceReport",
        does: "intent margin/kas/catatan/pajak/ekuitas/posisi + sitasi + disclaimer",
      },
    ],
    endpoints: [{ method: "POST", path: "/api/compliance/ask" }],
    ui: [
      { href: "/laporan", label: "Laporan · Tanya laporan ini", detail: "ReportAssistantDrawer · jawaban + sitasi baris laporan" },
    ],
  },
  {
    id: "optional-llm",
    group: "ask",
    title: "Jalur opsional: frasa LLM & OCR",
    summary: "Route server Next.js memegang kunci penyedia AI; angka tetap deterministik, OCR hanya membaca gambar/halaman pindai.",
    functions: [
      {
        layer: "ROUTE",
        file: "frontend/src/app/llm/chat/route.ts",
        symbol: "POST",
        does: "merapikan bahasa jawaban resmi setelah deterministik selesai",
      },
      {
        layer: "ROUTE",
        file: "frontend/src/app/llm/ocr/route.ts",
        symbol: "POST",
        does: "OCR halaman pindai/gambar via model visi; gambar tidak disimpan",
      },
      {
        layer: "APP",
        file: "backend/internal/agent/llm.go",
        symbol: "Classify",
        does: "saran kategori opsional untuk baris yang aturan belum yakin (kunci di server)",
      },
    ],
    endpoints: [
      { method: "POST", path: "/llm/chat", runtime: "next" },
      { method: "POST", path: "/llm/ocr", runtime: "next" },
    ],
    ui: [
      { href: "/ask", label: "Tanya buku", detail: "badge penyedia muncul bila jalur LLM aktif" },
      { href: "/box", label: "AI Box", detail: "OCR untuk gambar/PDF pindai sebelum teks dikirim ke API" },
    ],
  },
  {
    id: "platform-docker",
    group: "ask",
    title: "Platform: server, PostgreSQL, audit transaksi, seed",
    summary: "Proses HTTP, skema PostgreSQL (pgx, migrasi idempoten), penyimpanan keputusan kepatuhan, dan seed demo untuk Docker.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/api.go",
        symbol: "health",
        does: "GET /api/health untuk healthcheck container & proxy",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/api.go",
        symbol: "seed",
        does: "POST /api/demo/seed (dipakai CLI/Docker -seed, bukan reset UI API)",
      },
      {
        layer: "APP",
        file: "backend/cmd/server/main.go",
        symbol: "main",
        does: "flag port/dsn/-seed, shutdown graceful, mulai HTTP server",
      },
      {
        layer: "STORE",
        file: "backend/internal/store/store.go",
        symbol: "Open",
        does: "koneksi pgx, migrasi skema idempoten (termasuk compliance_state)",
      },
      {
        layer: "APP",
        file: "backend/internal/app/compliance_store.go",
        symbol: "mutateCompliance",
        does: "satu transaksi: load → ubah → simpan state → audit",
      },
      {
        layer: "APP",
        file: "backend/internal/app/seed.go",
        symbol: "SeedDemo",
        does: "dataset CV Kopi Lereng Merbabu (9 dokumen/31 jurnal) + reset kepatuhan",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/health" },
      { method: "POST", path: "/api/demo/seed" },
    ],
    ui: [
      { href: "/system-design", label: "System Design", detail: "diagram arsitektur, peta kode, evaluasi, dan Docker" },
      { href: "/bantuan", label: "Bantuan", detail: "panduan pengguna, alur akuntansi, dan FAQ" },
      { href: "/settings", label: "Pengaturan · Data demo", detail: "indikator Mode API/Server & jumlah data tersimpan" },
    ],
  },
  {
    id: "counterparties-memory",
    group: "box",
    title: "Memori vendor & pelanggan (closed loop)",
    summary: "Menyimpan akun default dan alias vendor/pelanggan agar klasifikasi di AI Box makin akurat tiap kali draf disetujui.",
    functions: [
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_counterparties.go",
        symbol: "counterparties",
        does: "GET /api/counterparties → daftar memori vendor terurut frekuensi",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_counterparties.go",
        symbol: "createCounterparty",
        does: "POST /api/counterparties untuk menambah vendor/pelanggan manual",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_counterparties.go",
        symbol: "updateCounterparty",
        does: "PATCH /api/counterparties/{id} untuk mengubah akun default, alias, PKP",
      },
      {
        layer: "HTTP",
        file: "backend/internal/httpapi/handlers_counterparties.go",
        symbol: "deleteCounterparty",
        does: "DELETE /api/counterparties/{id} untuk menghapus memori vendor",
      },
      {
        layer: "APP",
        file: "backend/internal/app/counterparties.go",
        symbol: "ListCounterparties",
        does: "baca tabel counterparties beserta nama akun terkait",
      },
    ],
    endpoints: [
      { method: "GET", path: "/api/counterparties" },
      { method: "POST", path: "/api/counterparties" },
      { method: "PATCH", path: "/api/counterparties/{id}" },
      { method: "DELETE", path: "/api/counterparties/{id}" },
    ],
    ui: [
      { href: "/settings", label: "Pengaturan · Vendor & Kebijakan", detail: "daftar memori vendor & kebijakan akuntansi aktif" },
    ],
  },
] as const;

export function shortCodePath(file: string): string {
  return file.replace(/^(backend|frontend)\//, "");
}

export function codeMapMatches(entry: CodeMapEntry, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  const haystack = [
    entry.title,
    entry.summary,
    ...entry.functions.flatMap((fn) => [fn.layer, fn.file, fn.symbol, fn.does]),
    ...entry.endpoints.flatMap((ep) => [ep.method, ep.path]),
    ...entry.ui.flatMap((link) => [link.href, link.label, link.detail]),
  ]
    .join(" ")
    .toLowerCase();
  return query.split(/\s+/).every((word) => haystack.includes(word));
}

export function filterCodeMapEntries(
  entries: readonly CodeMapEntry[],
  group: string,
  rawQuery: string,
): CodeMapEntry[] {
  return entries.filter((entry) => {
    if (group !== "all" && entry.group !== group) return false;
    return codeMapMatches(entry, rawQuery);
  });
}

export function codeMapStats(entries: readonly CodeMapEntry[] = CODE_MAP_ENTRIES) {
  const endpoints = entries.flatMap((entry) => entry.endpoints);
  return {
    flows: entries.length,
    functions: entries.reduce((sum, e) => sum + e.functions.length, 0),
    endpoints: endpoints.length,
    goEndpoints: endpoints.filter((endpoint) => endpoint.runtime !== "next").length,
    nextEndpoints: endpoints.filter((endpoint) => endpoint.runtime === "next").length,
    links: new Set(entries.flatMap((e) => e.ui.map((l) => l.href))).size,
  };
}