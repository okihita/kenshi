import type { Account } from "../api";

/** Chart of accounts — mirrors backend/internal/ledger (incl. PPN accounts). */
export const ACCOUNTS: Account[] = [
  { code: "1-1000", name: "Kas", type: "asset" },
  { code: "1-1100", name: "Bank BCA", type: "asset" },
  { code: "1-1200", name: "Piutang Usaha", type: "asset" },
  { code: "1-1300", name: "Persediaan", type: "asset" },
  { code: "1-1400", name: "PPN Masukan", type: "asset" },
  { code: "2-1000", name: "Utang Usaha", type: "liability" },
  { code: "2-2000", name: "PPN Keluaran", type: "liability" },
  { code: "3-1000", name: "Modal Pemilik", type: "equity" },
  { code: "4-1000", name: "Penjualan", type: "revenue" },
  { code: "4-9000", name: "Pendapatan Lain-lain", type: "revenue" },
  { code: "5-1000", name: "HPP Bahan Baku", type: "expense" },
  { code: "6-1000", name: "Sewa", type: "expense" },
  { code: "6-2000", name: "Gaji & Tunjangan", type: "expense" },
  { code: "6-3000", name: "Listrik & Internet", type: "expense" },
  { code: "6-4000", name: "Pemasaran", type: "expense" },
  { code: "6-5000", name: "Transportasi & Pengiriman", type: "expense" },
  { code: "6-6000", name: "Kemasan & Perlengkapan", type: "expense" },
  { code: "6-7000", name: "Perawatan & Peralatan", type: "expense" },
  { code: "6-8000", name: "Biaya Bank & Administrasi", type: "expense" },
  { code: "6-8100", name: "Pajak & Retribusi", type: "expense" },
  { code: "6-9000", name: "Biaya Lain-lain", type: "expense" },
];

export const ACCOUNT_BY_CODE: Record<string, Account> = Object.fromEntries(ACCOUNTS.map((a) => [a.code, a]));

export const APPROVAL_LIMIT = 1_000_000;
export const AUTO_POST_CONFIDENCE = 0.9;
export const UNDO_WINDOW_HOURS = 24;
export const COMPANY_NAME = "CV Kopi Lereng Merbabu";
export const SEED_VERSION = 4;
