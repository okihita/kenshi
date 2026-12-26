import type { JournalStatus } from "./api";
import type { IconName } from "@/components/icons";

export type Tone = "mint" | "amber" | "rust" | "clay" | "sky" | "violet" | "neutral" | "lime";

export const toneBadge: Record<Tone, string> = {
  mint: "bg-mint text-mint-ink border-mint-line",
  amber: "bg-amber-soft text-amber-ink border-amber-line",
  rust: "bg-rust-soft text-rust-ink border-rust-line",
  clay: "bg-clay-soft text-clay-ink border-clay-line",
  sky: "bg-sky-soft text-sky-ink border-sky-line",
  violet: "bg-violet-soft text-violet-ink border-violet-line",
  neutral: "bg-[#f0ecdf] text-ink-soft border-line-strong",
  lime: "bg-lime text-forest-deep border-[#c1df51]",
};

export const toneDot: Record<Tone, string> = {
  mint: "bg-forest-soft",
  amber: "bg-amber",
  rust: "bg-rust",
  clay: "bg-clay",
  sky: "bg-sky-ink",
  violet: "bg-violet-ink",
  neutral: "bg-muted",
  lime: "bg-lime",
};

export const toneSoftBg: Record<Tone, string> = {
  mint: "bg-mint",
  amber: "bg-amber-soft",
  rust: "bg-rust-soft",
  clay: "bg-clay-soft",
  sky: "bg-sky-soft",
  violet: "bg-violet-soft",
  neutral: "bg-[#f0ecdf]",
  lime: "bg-lime",
};

export interface ActionMeta {
  label: string;
  tone: Tone;
  icon: IconName;
}

export function actionMeta(action: string): ActionMeta {
  switch (action) {
    case "document.ingested":
      return { label: "Dokumen masuk", tone: "sky", icon: "inbox" };
    case "agent.run":
      return { label: "Agen berjalan", tone: "violet", icon: "sparkles" };
    case "journal.drafted":
      return { label: "Draf dibuat", tone: "amber", icon: "file-text" };
    case "journal.manual_created":
      return { label: "Jurnal manual dibuat", tone: "sky", icon: "plus" };
    case "journal.draft_updated":
      return { label: "Draf diperbarui", tone: "amber", icon: "file-text" };
    case "journal.duplicated":
      return { label: "Jurnal diduplikasi", tone: "neutral", icon: "layers" };
    case "journal.evidence_attached":
      return { label: "Bukti dilampirkan", tone: "sky", icon: "upload" };
    case "journal.auto_posted":
      return { label: "Diposting otomatis", tone: "lime", icon: "zap" };
    case "journal.approved":
      return { label: "Disetujui", tone: "mint", icon: "check-circle" };
    case "journal.batch_approved":
      return { label: "Disetujui massal", tone: "mint", icon: "check-circle" };
    case "journal.rejected":
      return { label: "Ditolak", tone: "rust", icon: "x" };
    case "journal.reversed":
      return { label: "Dibatalkan", tone: "clay", icon: "rotate" };
    case "journal.posted":
      return { label: "Jurnal diposting", tone: "mint", icon: "book" };
    case "journal.opening":
      return { label: "Jurnal pembuka", tone: "neutral", icon: "book" };
    case "account.created":
      return { label: "Akun dibuat", tone: "neutral", icon: "plus" };
    case "cash_account.created":
      return { label: "Rekening dibuat", tone: "sky", icon: "bank" };
    case "cash_account.updated":
      return { label: "Rekening diubah", tone: "neutral", icon: "bank" };
    case "onboarding.completed":
      return { label: "Setup selesai", tone: "mint", icon: "check-circle" };
    case "compliance.profile_updated":
      return { label: "Profil kepatuhan diubah", tone: "neutral", icon: "shield" };
    case "policy.updated":
      return { label: "Kebijakan diubah", tone: "neutral", icon: "shield" };
    case "disclosure.ai_drafted":
      return { label: "Draf catatan AI", tone: "violet", icon: "sparkles" };
    case "disclosure.confirmed":
      return { label: "Catatan dikonfirmasi", tone: "mint", icon: "check-circle" };
    case "disclosure.not_applicable":
      return { label: "Catatan tidak berlaku", tone: "neutral", icon: "info" };
    case "period.closed":
      return { label: "Periode ditutup", tone: "mint", icon: "lock" };
    case "period.reopened":
      return { label: "Periode dibuka kembali", tone: "amber", icon: "rotate" };
    case "period.rolled_over":
      return { label: "Periode baru dibuka", tone: "sky", icon: "arrow-right" };
    case "transition.step_completed":
      return { label: "Langkah transisi selesai", tone: "mint", icon: "check-circle" };
    case "transition.step_reopened":
      return { label: "Langkah transisi dibuka", tone: "amber", icon: "rotate" };
    case "settings.updated":
      return { label: "Pengaturan diubah", tone: "neutral", icon: "settings" };
    case "question.asked":
      return { label: "Pertanyaan dijawab", tone: "violet", icon: "chat" };
    case "report.question_asked":
      return { label: "Tanya laporan dijawab", tone: "violet", icon: "chat" };
    default:
      return { label: action, tone: "neutral", icon: "info" };
  }
}

export function actorLabel(actor: string): string {
  switch (actor) {
    case "user":
      return "Anda";
    case "agent":
      return "Agen";
    case "system":
      return "Sistem";
    default:
      return actor;
  }
}

export function statusMeta(status: JournalStatus): { label: string; tone: Tone } {
  switch (status) {
    case "draft":
      return { label: "Menunggu", tone: "amber" };
    case "posted":
      return { label: "Diposting", tone: "mint" };
    case "rejected":
      return { label: "Ditolak", tone: "rust" };
    case "reversed":
      return { label: "Dibatalkan", tone: "clay" };
    default:
      return { label: status, tone: "neutral" };
  }
}

export function kindLabel(kind: string): string {
  switch (kind) {
    case "bank_statement":
    case "bank":
      return "Mutasi bank";
    case "invoice":
    case "doc":
      return "Tagihan vendor";
    case "sales_invoice":
      return "Faktur penjualan";
    case "receipt":
      return "Struk";
    case "evidence":
      return "Bukti lampiran";
    default:
      return "Dokumen";
  }
}

export function docKindTone(kind: string): Tone {
  switch (kind) {
    case "bank_statement":
      return "sky";
    case "sales_invoice":
      return "violet";
    case "receipt":
      return "amber";
    default:
      return "neutral";
  }
}

export function intentLabel(intent: string): string {
  switch (intent) {
    case "margin":
      return "Analisis margin";
    case "expenses":
      return "Pengeluaran";
    case "revenue":
      return "Penjualan";
    case "profit":
      return "Laba bersih";
    case "cash":
      return "Kas & bank";
    case "receivables_payables":
      return "Utang & piutang";
    case "tax":
      return "Pajak";
    case "summary":
      return "Ringkasan";
    case "pending":
      return "Antrean persetujuan";
    case "guard_action":
      return "Hanya baca";
    case "guard_scope":
      return "Di luar buku besar";
    default:
      return intent;
  }
}

export function accountTypeLabel(type: string): string {
  switch (type) {
    case "asset":
      return "Aset";
    case "liability":
      return "Liabilitas";
    case "equity":
      return "Ekuitas";
    case "revenue":
      return "Pendapatan";
    case "expense":
      return "Beban";
    default:
      return type;
  }
}
