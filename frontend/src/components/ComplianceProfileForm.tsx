"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Icon } from "./icons";
import { Badge, Button, SectionTitle, cx } from "./ui";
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

const fieldClass =
  "h-10 w-full rounded-lg border border-line-strong bg-card px-3 text-[12.5px] text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] placeholder:text-muted/60 focus:border-forest/50 focus:outline-none focus:ring-2 focus:ring-forest/15 disabled:cursor-not-allowed disabled:bg-paper/60 disabled:text-muted";

export default function ComplianceProfileForm({
  overview,
  onSaved,
}: {
  overview: ComplianceOverview;
  onSaved?: () => void;
}) {
  const toast = useToast();
  const radioGroupId = useId();
  const profile = overview.profile;
  const closed = overview.period.status === "closed";

  const [framework, setFramework] = useState<AccountingFramework>(profile.framework);
  const [purpose, setPurpose] = useState<ReportingPurpose>(profile.purpose);
  const [transitionDate, setTransitionDate] = useState(profile.transition_date);
  const [preparer, setPreparer] = useState(profile.preparer);
  const [approver, setApprover] = useState(profile.approver);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    framework !== profile.framework ||
    purpose !== profile.purpose ||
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
    <section className="col-span-12 rounded-[var(--radius-2xl)] border border-line bg-card p-5 shadow-[0_1px_2px_rgba(13,33,55,0.04)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <SectionTitle
            aside={
              <Badge tone={closed ? "neutral" : "mint"} dot>
                {profile.framework_label} · {closed ? "terkunci" : "aktif"}
              </Badge>
            }
          >
            Kerangka &amp; pelaporan
          </SectionTitle>
          <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-muted">
            Standar yang dipakai untuk laporan keuangan dan catatan wajib. Mengubah kerangka mengubah laporan yang
            ditampilkan; setiap perubahan tercatat di jejak audit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/laporan"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-[12px] font-medium text-ink transition-colors hover:bg-paper active:translate-y-px"
          >
            <Icon name="file-text" className="h-3.5 w-3.5" />
            Laporan
          </Link>
          <Link
            href="/kepatuhan"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-[12px] font-medium text-ink transition-colors hover:bg-paper active:translate-y-px"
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
            Periode {overview.period.label} sudah ditutup. Kerangka pelaporan dan kebijakan dikunci. Reset data demo di
            kartu Data demo untuk membuka kembali.
          </p>
        </div>
      ) : null}

      <fieldset disabled={closed || saving} className="mt-5 min-w-0">
        <div className="grid grid-cols-12 gap-5">
          <div className="col-span-12 lg:col-span-6">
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

          <div className="col-span-12 lg:col-span-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="compliance-purpose" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Tujuan pelaporan
                </label>
                <select
                  id="compliance-purpose"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value as ReportingPurpose)}
                  className={fieldClass}
                >
                  {PURPOSES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="compliance-transition" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Tanggal transisi
                </label>
                <input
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
                <input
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
                <input
                  id="compliance-approver"
                  type="text"
                  value={approver}
                  onChange={(e) => setApprover(e.target.value)}
                  placeholder="Nama penanggung jawab"
                  className={fieldClass}
                />
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[11.5px] text-muted">
              <div>
                <dt className="inline">Akhir tahun buku: </dt>
                <dd className="inline font-medium text-ink">{profile.year_end_label}</dd>
              </div>
              <div>
                <dt className="inline">Periode: </dt>
                <dd className="inline font-medium text-ink">{overview.period.label}</dd>
              </div>
            </dl>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Dasar penyusunan, laporan yang diwajibkan, dan catatan mengikuti kerangka yang dipilih. Rencana transisi
              dan pemetaan akun ada di halaman{" "}
              <Link href="/transisi" className="font-medium text-forest underline">
                Transisi SAK EP
              </Link>
              .
            </p>
          </div>
        </div>

        {error ? (
          <p className="mt-3 rounded-lg border border-rust-line bg-rust-soft px-3.5 py-2.5 text-[12px] text-rust-ink" role="alert">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-[11.5px] text-muted">
            {dirty
              ? "Ada perubahan belum disimpan. Perubahan dihitung ulang di seluruh laporan dan catatan."
              : profile.updated_at
                ? `Terakhir diperbarui ${formatDateTime(profile.updated_at)}${profile.updated_by ? ` oleh ${profile.updated_by}` : ""}.`
                : "Menggunakan nilai awal dari data demo."}
          </p>
          <Button onClick={() => void save()} loading={saving} disabled={!dirty || !valid || closed} icon="check" size="md">
            Simpan kerangka pelaporan
          </Button>
        </div>
      </fieldset>
    </section>
  );
}
