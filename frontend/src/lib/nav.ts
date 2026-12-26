import type { IconName } from "@/components/icons";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  keywords?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Ringkasan", icon: "home", keywords: "dashboard beranda overview" },
  { href: "/box", label: "AI Box", icon: "inbox", keywords: "unggah upload dokumen agen inbox" },
  { href: "/review", label: "Persetujuan", icon: "check-circle", keywords: "approval review draf posting" },
  { href: "/ledger", label: "Buku besar", icon: "book", keywords: "ledger laporan laba rugi neraca ppn" },
  { href: "/ask", label: "Tanya", icon: "chat", keywords: "tanya jawab ask ai" },
  { href: "/audit", label: "Jejak audit", icon: "history", keywords: "audit log riwayat" },
];

export const REPORTING_ITEMS: NavItem[] = [
  {
    href: "/laporan",
    label: "Laporan keuangan",
    icon: "file-text",
    keywords: "laporan statements posisi keuangan laba rugi arus kas ekuitas pajak",
  },
  {
    href: "/kepatuhan",
    label: "Kepatuhan",
    icon: "shield",
    keywords: "kepatuhan compliance sak ep catatan kebijakan tutup periode",
  },
  {
    href: "/transisi",
    label: "Transisi SAK EP",
    icon: "layers",
    keywords: "transisi first time adoption penerapan pertama",
  },
];

export const HELP_ITEM: NavItem = {
  href: "/bantuan",
  label: "Bantuan",
  icon: "book",
  keywords: "bantuan help panduan faq pkp jurnal bukti cara pakai",
};

export const SYSTEM_ITEM: NavItem = {
  href: "/system-design",
  label: "System Design",
  icon: "layers",
  keywords: "system design cara kerja arsitektur mermaid peta kode docker interview",
};

export const SETTINGS_ITEM: NavItem = {
  href: "/settings",
  label: "Pengaturan",
  icon: "settings",
  keywords: "setelan aturan batas ambang reset",
};

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
