"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import {
  Card,
  ErrorBox,
  Kicker,
  SectionTitle,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { formatIDR } from "@/lib/format";
import type { TaxReport } from "@/lib/api";

export function TaxTab({
  taxApi,
  tax,
  onOpenJournal,
}: {
  taxApi: { data: TaxReport | null; loading: boolean; error: string | null; reload: () => void };
  tax: TaxReport | null;
  onOpenJournal: (id: string) => void;
}) {
  return (
          taxApi.error && !taxApi.data ? (
            <ErrorBox message={taxApi.error} onRetry={taxApi.reload} />
          ) : taxApi.loading && !taxApi.data ? (
            <div className="space-y-4">
              <Skeleton className="h-28 rounded-2xl" />
              <Skeleton className="h-56 rounded-2xl" />
            </div>
          ) : tax ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Card className="p-5">
                  <Kicker>PPN Keluaran</Kicker>
                  <p className="tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em] text-ink">{formatIDR(tax.output_vat)}</p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-muted">Pajak yang dipungut dari penjualan · akun 2-2000</p>
                </Card>
                <Card className="p-5">
                  <Kicker>PPN Masukan</Kicker>
                  <p className="tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em] text-ink">{formatIDR(tax.input_vat)}</p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-muted">Pajak yang dibayar ke vendor · akun 1-1400</p>
                </Card>
                <section
                  className={cx(
                    "rounded-2xl border p-5",
                    tax.payable > 0 ? "border-amber-line bg-amber-soft" : tax.payable < 0 ? "border-mint-line bg-mint" : "border-line bg-card",
                  )}
                >
                  <Kicker className={tax.payable > 0 ? "text-amber-ink/80" : tax.payable < 0 ? "text-mint-ink/80" : ""}>Posisi PPN</Kicker>
                  <p className="tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em] text-ink">{formatIDR(Math.abs(tax.payable))}</p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
                    {tax.payable > 0 ? "Kurang bayar — Keluaran lebih besar dari Masukan." : tax.payable < 0 ? "Lebih bayar — Masukan lebih besar dari Keluaran." : "Impas — Keluaran sama dengan Masukan."}
                  </p>
                </section>
              </div>

              {tax.output_vat === 0 && tax.input_vat === 0 ? (
                <Card className="p-5 sm:p-6">
                  <div className="flex flex-col items-start gap-5 md:flex-row md:items-center">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-forest">
                      <Icon name="receipt" className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">Belum ada PPN yang tercatat di buku besar</h2>
                      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
                        Buku besar ini hanya memisahkan PPN yang tertulis di dokumen — bukan menghitung tarif sendiri. Coba
                        unggah faktur dengan baris <code className="rounded-md border border-line bg-paper px-1.5 py-0.5 font-mono text-[11.5px] text-ink-soft">ppn:</code>{" "}
                        di AI Box, setujui drafnya, dan rekap ini akan terisi otomatis.
                      </p>
                    </div>
                    <Link href="/box" className={buttonStyles("primary", "md")}>
                      <Icon name="plus" className="h-4 w-4" />
                      Coba faktur + PPN
                    </Link>
                  </div>
                  <div className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-3">
                    <div className="rounded-lg border border-line bg-paper/50 px-4 py-3">
                      <Kicker className="text-ink-soft">Penjualan ber-PPN</Kicker>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">PPN Keluaran masuk akun <span className="font-mono text-[11px]">2-2000</span>, dasar pengenaan ke akun pendapatan.</p>
                    </div>
                    <div className="rounded-lg border border-line bg-paper/50 px-4 py-3">
                      <Kicker className="text-ink-soft">Pembelian ber-PPN</Kicker>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">PPN Masukan masuk akun <span className="font-mono text-[11px]">1-1400</span>, dasar pengenaan ke akun beban.</p>
                    </div>
                    <div className="rounded-lg border border-line bg-paper/50 px-4 py-3">
                      <Kicker className="text-ink-soft">Yang belum ada</Kicker>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">Perhitungan tarif otomatis, PPh 21/23, dan pembuatan e-Faktur belum termasuk prototipe ini.</p>
                    </div>
                  </div>
                </Card>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card className="p-5 sm:p-6">
                    <SectionTitle>Sumber PPN Keluaran</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">Jurnal yang memuat akun 2-2000</p>
                    <SourceLinkList sources={tax.output_sources} onOpen={(id) => onOpenJournal(id)} />
                  </Card>
                  <Card className="p-5 sm:p-6">
                    <SectionTitle>Sumber PPN Masukan</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">Jurnal yang memuat akun 1-1400</p>
                    <SourceLinkList sources={tax.input_sources} onOpen={(id) => onOpenJournal(id)} />
                  </Card>
                  <p className="lg:col-span-2 text-[12px] leading-relaxed text-muted">
                    Rekap ini hanya memisahkan PPN yang tercantum di dokumen. Perhitungan tarif PPN/PPh, PPh 21/23, dan
                    e-Faktur belum termasuk prototipe.
                  </p>
                </div>
              )}
            </div>
          ) : null
  );
}

function SourceLinkList({
  sources,
  onOpen,
}: {
  sources: TaxReport["output_sources"];
  onOpen: (journalId: string) => void;
}) {
  if (sources.length === 0) {
    return (
      <div className="mt-4 rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-6 text-center text-[12.5px] text-muted">
        Belum ada jurnal dengan akun ini.
      </div>
    );
  }
  return (
    <ul className="mt-3 divide-y divide-line/80">
      {sources.map((s) => (
        <li key={s.journal_id}>
          <button
            type="button"
            onClick={() => onOpen(s.journal_id)}
            className="flex w-full cursor-pointer items-center gap-3 rounded-md px-1 py-2.5 text-left transition-colors hover:bg-paper/70 active:translate-y-px"
          >
            <span className="rounded-md border border-forest/15 bg-lime-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-forest">{s.journal_id}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] text-ink-soft">{s.label}</span>
            <span className="tnum text-[13px] font-semibold text-ink">{formatIDR(s.amount)}</span>
            <Icon name="chevron-right" className="h-4 w-4 text-muted/50" />
          </button>
        </li>
      ))}
    </ul>
  );
}
