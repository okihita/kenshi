"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import HoldButton from "@/components/reactbits/HoldButton";
import {
  Card,
  ErrorBox,
  PageHeader,
  SectionTitle,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { sendJSON, type ComplianceOverview } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

export default function TutupPeriodePage() {
  const router = useRouter();
  const toast = useToast();
  const api = useApi<ComplianceOverview>("/api/compliance/overview");
  const [closing, setClosing] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const data = api.data;

  if (api.error && !data) {
    return (
      <div>
        <BackLink />
        <ErrorBox message={api.error} onRetry={api.reload} />
      </div>
    );
  }
  if (!data) {
    return (
      <div>
        <BackLink />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="mt-2 h-4 w-[420px] max-w-full" />
        <div className="mt-6 grid gap-3 md:grid-cols-4">
          <Skeleton className="h-[132px] rounded-2xl" />
          <Skeleton className="h-[132px] rounded-2xl" />
          <Skeleton className="h-[132px] rounded-2xl" />
          <Skeleton className="h-[132px] rounded-2xl" />
        </div>
        <Skeleton className="mt-4 h-[220px] rounded-2xl" />
      </div>
    );
  }

  const closed = done || data.period.status === "closed";
  const blockers = data.status.blockers;
  const blockingAttention = data.attention.filter((a) => a.severity === "blocking");
  const blockingChecks = data.checks.filter((c) => c.blocking && c.status !== "pass" && c.id !== "disclosures");
  const pendingNotes = data.status.disclosures_pending;

  const closePeriod = async () => {
    if (closing || blockers > 0 || closed) return;
    setClosing(true);
    setError(null);
    try {
      await sendJSON<ComplianceOverview>("/api/compliance/period/close", "POST");
      notifyDataChanged();
      setDone(true);
      toast.push({
        tone: "success",
        title: "Periode ditutup",
        description: `${data.period.label} dikunci · laporan ${data.framework_label} berstatus final.`,
      });
      window.setTimeout(() => router.push("/kepatuhan"), 1200);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Gagal menutup periode.";
      setError(message);
      toast.push({ tone: "error", title: "Periode belum ditutup", description: message });
      setClosing(false);
    }
  };

  const steps: Array<{
    n: number;
    title: string;
    detail: string;
    tone: "done" | "warn" | "active";
    href?: string;
    cta?: string;
  }> = [
    {
      n: 1,
      title: "Periksa pembukuan",
      detail:
        blockingChecks.length > 0
          ? blockingAttention.length > 0
            ? `${data.status.checks_pass}/${data.status.checks_total} lulus · ${blockingChecks.length} pemeriksaan penghambat`
            : `${data.status.checks_pass}/${data.status.checks_total} lulus · ${data.status.checks_fail} gagal`
          : `${data.status.checks_pass}/${data.status.checks_total} lulus · ${data.status.checks_warn} peringatan`,
      tone: blockingChecks.length > 0 || data.status.checks_fail > 0 ? "warn" : "done",
      href: "/kepatuhan",
      cta: "Lihat pemeriksaan",
    },
    {
      n: 2,
      title: "Konfirmasi catatan",
      detail:
        pendingNotes > 0
          ? `${data.status.disclosures_confirmed}/${data.status.disclosures_total} terkonfirmasi · ${pendingNotes} perlu dikonfirmasi`
          : `${data.status.disclosures_confirmed}/${data.status.disclosures_total} catatan terkonfirmasi`,
      tone: pendingNotes > 0 ? "warn" : "done",
      href: "/kepatuhan?tab=catatan",
      cta: pendingNotes > 0 ? "Tinjau catatan" : "Lihat catatan",
    },
    {
      n: 3,
      title: "Tinjau laporan",
      detail: `Pastikan laporan ${data.framework_label} dan rekonsiliasi fiskal untuk ${data.period.label} sudah sesuai.`,
      tone: "done",
      href: "/laporan",
      cta: "Lihat laporan",
    },
    {
      n: 4,
      title: "Kunci periode",
      detail: closed
        ? "Periode sudah ditutup dan laporan berstatus final."
        : blockers > 0
          ? `Tersisa ${blockers} hambatan sebelum dapat dikunci.`
          : "Semua siap — kunci periode untuk menjadikan laporan final.",
      tone: closed ? "done" : blockers > 0 ? "warn" : "active",
    },
  ];

  return (
    <div>
      <BackLink />
      <PageHeader
        title="Tutup periode"
        description={`Kunci periode ${data.period.label} untuk ${data.framework_label}. Setelah dikunci, laporan berstatus final dan perubahan kebijakan atau catatan dinonaktifkan.`}
        actions={
          closed ? (
            <>
              <Link href="/laporan" className={buttonStyles("primary", "md")}>
                <Icon name="file-text" className="h-4 w-4" />
                Lihat laporan final
              </Link>
              <Link href="/kepatuhan" className={buttonStyles("secondary", "md")}>
                Kembali ke kepatuhan
              </Link>
            </>
          ) : (
            <Link href="/kepatuhan" className={buttonStyles("secondary", "md")}>
              Kembali ke kepatuhan
            </Link>
          )
        }
      />

      {closed ? (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-mint-line bg-mint px-5 py-5 text-mint-ink sm:flex-row sm:items-start sm:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-mint-line bg-card text-mint-ink">
              <Icon name="lock" className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-semibold leading-snug tracking-[-0.01em]">
                Periode {data.period.label} sudah ditutup
              </h2>
              <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-mint-ink/85">
                Laporan keuangan {data.framework_label} berstatus final
                {data.period.closed_at ? ` · dikunci ${formatDateTime(data.period.closed_at)}` : ""}
                {data.period.closed_by ? ` oleh ${data.period.closed_by}` : ""}. Kebijakan akuntansi, catatan wajib, dan
                kerangka pelaporan dikunci. Reset data demo di Pengaturan bila ingin mengulang alur.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 px-5 py-4 sm:px-6">
            <Link href="/laporan" className={buttonStyles("primary", "md")}>
              <Icon name="file-text" className="h-4 w-4" />
              Buka laporan final
            </Link>
            <Link href="/kepatuhan" className={buttonStyles("secondary", "md")}>
              Status kepatuhan
            </Link>
            {data.status.warnings > 0 ? (
              <span className="ml-auto text-[11.5px] text-muted">
                {data.status.warnings} peringatan informatif tetap tercatat
              </span>
            ) : null}
          </div>
        </Card>
      ) : (
        <>
          {blockers > 0 ? (
            <Card className="mb-4 border-amber-line bg-amber-soft p-4 sm:p-5">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-line bg-card/70 text-amber-ink">
                  <Icon name="alert" className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-amber-ink">
                    {blockers} hal perlu diselesaikan sebelum periode dapat ditutup
                  </p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-amber-ink/85">
                    Hambatan berasal dari catatan wajib yang belum dikonfirmasi atau pemeriksaan penghambat. Peringatan
                    lain tidak menghalangi penutupan.
                  </p>
                  {blockingAttention.length > 0 ? (
                    <ul className="mt-3 divide-y divide-amber-line/70 rounded-lg border border-amber-line bg-card/70">
                      {blockingAttention.map((item) => (
                        <li key={item.id} className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                          <div className="min-w-0">
                            <p className="text-[12px] font-medium text-ink">{item.label}</p>
                            <p className="mt-0.5 text-[11.5px] leading-snug text-amber-ink">{item.detail}</p>
                          </div>
                          <Link
                            href={item.href}
                            className="inline-flex shrink-0 items-center gap-1 self-start text-[11.5px] font-semibold text-amber-ink underline underline-offset-2 hover:text-ink sm:self-center"
                          >
                            {item.cta}
                            <Icon name="chevron-right" className="h-3 w-3" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </Card>
          ) : (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-mint-line bg-mint px-4 py-3 text-[12.5px] text-mint-ink">
              <Icon name="check-circle" className="h-4 w-4 shrink-0" />
              <span>
                <span className="font-semibold">Semua siap.</span> Tidak ada hambatan; {data.status.warnings} peringatan
                informatif tetap tercatat setelah penutupan.
              </span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {steps.map((step) => (
              <Card key={step.n} className="flex flex-col p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cx(
                      "tnum flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-[11.5px] font-semibold",
                      step.tone === "done"
                        ? "border-mint-line bg-mint text-mint-ink"
                        : step.tone === "warn"
                          ? "border-amber-line bg-amber-soft text-amber-ink"
                          : "border-forest bg-forest text-white",
                    )}
                  >
                    {step.tone === "done" ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.2} /> : step.n}
                  </span>
                  <span className="text-[10.5px] font-medium text-muted">Langkah {step.n} dari 4</span>
                </div>
                <p className="mt-3 text-[13.5px] font-semibold leading-snug text-ink">{step.title}</p>
                <p className="mt-1 flex-1 text-[11.5px] leading-relaxed text-muted">{step.detail}</p>
                {step.href ? (
                  <Link
                    href={step.href}
                    className="mt-3 inline-flex items-center gap-1 self-start text-[11.5px] font-medium text-forest underline underline-offset-2 hover:text-ink"
                  >
                    {step.cta}
                    <Icon name="chevron-right" className="h-3 w-3" />
                  </Link>
                ) : null}
              </Card>
            ))}
          </div>

          <Card className="mt-4 p-5 sm:p-6">
            <div className="grid grid-cols-12 gap-5 lg:items-center">
              <div className="col-span-12 lg:col-span-7">
                <SectionTitle>Kunci periode {data.period.label}</SectionTitle>
                <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">
                  {blockers > 0
                    ? "Selesaikan hambatan di daftar atas, lalu kembali ke halaman ini. Tombol akan aktif setelah semua hambatan selesai."
                    : "Tekan dan tahan tombol di samping selama sekitar satu detik. Periode akan dikunci dan laporan berstatus final."}
                </p>
                <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11.5px] text-muted">
                  <li className="flex items-center gap-1.5">
                    <Icon name="lock" className="h-3.5 w-3.5" />
                    Laporan menjadi final
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Icon name="shield" className="h-3.5 w-3.5" />
                    Kebijakan &amp; catatan terkunci
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Icon name="book" className="h-3.5 w-3.5" />
                    Jurnal tetap append-only; koreksi lewat jurnal balik
                  </li>
                </ul>
                {error ? (
                  <p className="mt-3 rounded-lg border border-rust-line bg-rust-soft px-3.5 py-2.5 text-[12px] text-rust-ink" role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
              <div className="col-span-12 lg:col-span-5">
                <div className="rounded-lg border border-line bg-paper/50 p-4">
                  {blockers > 0 ? (
                    <>
                      <HoldButton
                        size="md"
                        radius={8}
                        glow={false}
                        disabled
                        backgroundColor="#eef2f5"
                        fillColor="#0f2c46"
                        textColor="#6b7b8a"
                        fillTextColor="#ffffff"
                        icon={<Icon name="lock" className="h-4 w-4" />}
                        doneIcon={<Icon name="check" className="h-4 w-4" />}
                        doneLabel="Periode ditutup"
                        hint="Selesaikan semua hambatan sebelum menutup periode."
                      >
                        Tahan untuk tutup periode
                      </HoldButton>
                      <p className="mt-2 text-[11px] leading-relaxed text-muted">
                        Tersisa {blockers} hambatan — tombol aktif setelah semuanya selesai.
                      </p>
                    </>
                  ) : (
                    <>
                      <HoldButton
                        size="md"
                        radius={8}
                        holdTime={1100}
                        releaseTime={260}
                        pressScale={0.985}
                        wave
                        glow={false}
                        backgroundColor="#eef2f5"
                        fillColor="#0f2c46"
                        textColor="#0f2c46"
                        fillTextColor="#ffffff"
                        icon={<Icon name="lock" className="h-4 w-4" />}
                        doneIcon={<Icon name="check" className="h-4 w-4" />}
                        doneLabel="Periode ditutup"
                        hint="Tahan sekitar satu detik untuk mengunci periode dan menjadikan laporan final."
                        disabled={closing || closed}
                        onHold={() => void closePeriod()}
                        className="w-full sm:w-auto"
                      >
                        Tahan untuk tutup periode
                      </HoldButton>
                      <p className="mt-2 text-[11px] leading-relaxed text-muted">
                        Tahan ±1 detik. Lepas atau pindah jendela akan membatalkan.
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/kepatuhan"
      className="mb-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-muted transition-colors hover:text-forest"
    >
      <Icon name="arrow-right" className="h-3.5 w-3.5 rotate-180" />
      Kepatuhan
    </Link>
  );
}
