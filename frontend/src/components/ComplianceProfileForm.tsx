"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Icon } from "./icons";
import { Badge, Button, Input, SectionTitle, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cx } from "./ui";
import { useToast } from "./toast";
import { notifyDataChanged } from "@/lib/hooks";
import { formatDateTime } from "@/lib/format";
import { sendJSON, type AccountingFramework, type ComplianceOverview, type ComplianceProfile, type ReportingPurpose } from "@/lib/api";

const PURPOSES: Array<{ value: ReportingPurpose; label: string }> = [
  { value: "bank", label: "Pembiayaan bank" },
  { value: "investor", label: "Investor / mitra" },
  { value: "internal", label: "Internal / manajemen" },
  { value: "tax", label: "Pelaporan pajak" },
];

const YEAR_ENDS: Array<{ value: string; label: string }> = [
  { value: "12-31", label: "31 Desember" },
  { value: "03-31", label: "31 Maret" },
  { value: "06-30", label: "30 Juni" },
  { value: "09-30", label: "30 September" },
];

const FRAMEWORKS: Array<{
  value: AccountingFramework;
  label: string;
  tagline: string;
  summary: string;
}> = [
  {
    value: "SAK_EP",
    label: "SAK EP",
    tagline: "Entitas privat · adopsi IFRS for SMEs",
    summary: "Laporan posisi keuangan, laba rugi & penghasilan komprehensif lain, perubahan ekuitas, arus kas, dan catatan.",
  },
  {
    value: "SAK_EMKM",
    label: "SAK EMKM",
    tagline: "Entitas mikro, kecil & menengah",
    summary: "Laporan posisi keuangan, laba rugi, dan catatan. Laporan perubahan ekuitas dan arus kas tidak diwajibkan.",
  },
];

const fieldClass = "h-10 text-[12.5px]";

export default function ComplianceProfileForm({
  overview,
  onSaved,
  className,
}: {
  overview: ComplianceOverview;
  onSaved?: () => void;
  className?: string;
}) {
  const toast = useToast();
  const radioGroupId = useId();
  const profile = overview.profile;
  const closed = overview.period.status === "closed";

  const [framework, setFramework] = useState<AccountingFramework>(profile.framework);
  const [purpose, setPurpose] = useState<ReportingPurpose>(profile.purpose);
  const [yearEnd, setYearEnd] = useState(profile.year_end || "12-31");
  const [transitionDate, setTransitionDate] = useState(profile.transition_date);
  const [preparer, setPreparer] = useState(profile.preparer);
  const [approver, setApprover] = useState(profile.approver);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    framework !== profile.framework ||
    purpose !== profile.purpose ||
    yearEnd !== profile.year_end ||
    transitionDate !== profile.transition_date ||
    preparer.trim() !== profile.preparer ||
    approver.trim() !== profile.approver;
  const valid = Boolean(preparer.trim() && approver.trim() && /^\d{4}-\d{2}-\d{2}$/.test(transitionDate));

  const save = async () => {
    if (!dirty || !valid || saving || closed) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await sendJSON<ComplianceProfile>("/api/compliance/profile", "PATCH", {
        framework,
        purpose,
        year_end: yearEnd,
        transition_date: transitionDate,
        preparer: preparer.trim(),
        approver: approver.trim(),
      });
      toast.push({
        tone: "success",
        title: "Kerangka pelaporan diperbarui",
        description: `${updated.framework_label} · ${updated.purpose_label} · penyusun ${updated.preparer}. Laporan dan catatan dihitung ulang.`,
      });
      notifyDataChanged();
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan kerangka pelaporan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className={cx(
        "flex min-w-0 flex-col rounded-[var(--radius-2xl)] border border-line bg-card p-5 shadow-[0_1px_2px_rgba(13,33,55,0.04)] sm:p-6",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[260px] flex-1">
          <SectionTitle
            aside={
              <Badge tone={closed ? "neutral" : "mint"} dot>
                {profile.framework_label} · {closed ? "terkunci" : "aktif"}
              </Badge>
            }
          >
            Kerangka &amp; pelaporan
          </SectionTitle>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Standar yang dipakai untuk laporan keuangan dan catatan wajib. Mengubah kerangka mengubah laporan yang
            ditampilkan; setiap perubahan tercatat di jejak audit.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          <Link
            href="/laporan"
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[11.5px] font-medium text-muted transition-colors hover:text-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
          >
            <Icon name="file-text" className="h-3.5 w-3.5" />
            Laporan
          </Link>
          <Link
            href="/kepatuhan"
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[11.5px] font-medium text-muted transition-colors hover:text-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
          >
            <Icon name="shield" className="h-3.5 w-3.5" />
            Kepatuhan
          </Link>
        </div>
      </div>

      {closed ? (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-mint-line bg-mint px-3.5 py-3 text-[12.5px] text-mint-ink">
          <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Periode {overview.period.label} sudah ditutup. Kerangka pelaporan dan kebijakan dikunci. Buka halaman{" "}
            <Link href="/kepatuhan/tutup" className="font-semibold underline">
              Tutup periode
            </Link>{" "}
            untuk lanjut ke periode berikutnya atau membuka kembali dengan alasan audit.
          </p>
        </div>
      ) : null}

      <fieldset disabled={closed || saving} className="mt-5 flex min-w-0 flex-1 flex-col">
        <div>
          <p id={`${radioGroupId}-label`} className="text-[11.5px] font-medium text-muted">
            Kerangka akuntansi
          </p>
          <div
            role="radiogroup"
            aria-labelledby={`${radioGroupId}-label`}
            className="mt-2 grid gap-3 sm:grid-cols-2"
              onKeyDown={(e) => {
                if (closed || saving) return;
                if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) return;
                e.preventDefault();
                const idx = FRAMEWORKS.findIndex((f) => f.value === framework);
                const nextIdx =
                  e.key === "ArrowRight" || e.key === "ArrowDown"
                    ? (idx + 1) % FRAMEWORKS.length
                    : (idx - 1 + FRAMEWORKS.length) % FRAMEWORKS.length;
                setFramework(FRAMEWORKS[nextIdx].value);
              }}
            >
              {FRAMEWORKS.map((f) => {
                const active = framework === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={closed || saving}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setFramework(f.value)}
                    className={cx(
                      "flex cursor-pointer flex-col items-start rounded-lg border p-3.5 text-left transition-colors active:translate-y-px disabled:cursor-not-allowed disabled:opacity-70",
                      active
                        ? "border-forest bg-lime-soft shadow-[inset_0_0_0_1px_rgba(15,44,70,0.25)]"
                        : "border-line bg-paper/40 hover:border-forest/30 hover:bg-paper",
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold text-ink">{f.label}</span>
                      <span
                        className={cx(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                          active ? "border-forest bg-forest text-white" : "border-line-strong bg-card",
                        )}
                        aria-hidden="true"
                      >
                        {active ? <Icon name="check" className="h-2.5 w-2.5" strokeWidth={2.6} /> : null}
                      </span>
                    </span>
                    <span className="mt-1 text-[11px] font-medium text-muted">{f.tagline}</span>
                    <span className="mt-1.5 text-[11.5px] leading-relaxed text-ink-soft">{f.summary}</span>
                  </button>
                );
              })}
            </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 @min-[1000px]:grid-cols-4">
              <div>
                <label htmlFor="compliance-purpose" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Tujuan pelaporan
                </label>
                <Select value={purpose} onValueChange={(v) => setPurpose(v as ReportingPurpose)}>
                  <SelectTrigger id="compliance-purpose" className={fieldClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PURPOSES.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label htmlFor="compliance-transition" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Tanggal transisi
                </label>
                <Input
                  id="compliance-transition"
                  type="date"
                  value={transitionDate}
                  onChange={(e) => setTransitionDate(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="compliance-preparer" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Penyusun laporan
                </label>
                <Input
                  id="compliance-preparer"
                  type="text"
                  value={preparer}
                  onChange={(e) => setPreparer(e.target.value)}
                  placeholder="Nama penyusun"
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="compliance-approver" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Penanggung jawab
                </label>
                <Input
                  id="compliance-approver"
                  type="text"
                  value={approver}
                  onChange={(e) => setApprover(e.target.value)}
                  placeholder="Nama penanggung jawab"
                  className={fieldClass}
                />
              </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-muted">
          <div className="flex items-center gap-2">
            <label htmlFor="compliance-year-end">Akhir tahun buku:</label>
            <select
              id="compliance-year-end"
              value={yearEnd}
              disabled={closed}
              onChange={(e) => setYearEnd(e.target.value)}
              className="h-8 rounded-md border border-line-strong bg-card px-2 text-[11.5px] font-medium text-ink focus-visible:border-forest/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/20"
            >
              {YEAR_ENDS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div>
            <span>Periode aktif: </span>
            <span className="font-medium text-ink">{overview.period.label}</span>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Dasar penyusunan, laporan yang diwajibkan, dan catatan mengikuti kerangka yang dipilih. Rencana transisi
          dan pemetaan akun ada di halaman{" "}
          <Link href="/transisi" className="font-medium text-forest underline">
            Transisi SAK EP
          </Link>
          .
        </p>

        {error ? (
          <p className="mt-3 rounded-lg border border-rust-line bg-rust-soft px-3.5 py-2.5 text-[12px] text-rust-ink" role="alert">
            {error}
          </p>
        ) : null}

        <div className="h-5" aria-hidden="true" />
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-[11.5px] text-muted">
            {dirty
              ? "Ada perubahan belum disimpan. Perubahan dihitung ulang di seluruh laporan dan catatan."
              : profile.updated_at
                ? `Terakhir diperbarui ${formatDateTime(profile.updated_at)}${profile.updated_by ? ` oleh ${profile.updated_by}` : ""}.`
                : "Menggunakan nilai awal konfigurasi."}
          </p>
          <Button onClick={() => void save()} loading={saving} disabled={!dirty || !valid || closed} icon="check" size="md">
            Simpan kerangka pelaporan
          </Button>
        </div>
      </fieldset>
    </section>
  );
}
