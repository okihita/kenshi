"use client";

import { Icon } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBox,
  SectionTitle,
  Skeleton,
  cx,
} from "@/components/ui";
import { formatIDR } from "@/lib/format";
import { accountTypeLabel } from "@/lib/labels";
import type { TrialBalance } from "@/lib/api";

const TYPE_ORDER = ["asset", "liability", "equity", "revenue", "expense"];

export function TrialBalanceTab({
  tbApi,
  tb,
  onExportCsv,
}: {
  tbApi: { data: TrialBalance | null; loading: boolean; error: string | null; reload: () => void };
  tb: TrialBalance | null;
  onExportCsv: () => void;
}) {
  return (
          tbApi.error && !tbApi.data ? (
            <ErrorBox message={tbApi.error} onRetry={tbApi.reload} />
          ) : tbApi.loading && !tbApi.data ? (
            <Skeleton className="h-[520px] rounded-2xl" />
          ) : !tb ? (
            <EmptyState title="Belum ada neraca saldo" description="Neraca saldo akan muncul setelah ada jurnal yang diposting." />
          ) : (
            <Card className="overflow-hidden">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <SectionTitle>Neraca saldo</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">Seluruh akun dengan pergerakan · dari jurnal yang sudah diposting</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={tb.balanced ? "mint" : "rust"} icon={tb.balanced ? "shield" : "alert"}>
                      {tb.balanced ? "Seimbang" : "Tidak seimbang"}
                    </Badge>
                    <Badge tone="neutral">{tb.rows.filter((r) => r.debit || r.credit).length} akun</Badge>
                    <Button variant="secondary" size="sm" icon="download" onClick={() => void onExportCsv()}>
                      Ekspor CSV
                    </Button>
                  </div>
                </div>
                <div
                  className={cx(
                    "mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border px-4 py-3 text-[12.5px]",
                    tb.balanced ? "border-mint-line bg-mint text-mint-ink" : "border-rust-line bg-rust-soft text-rust-ink",
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Icon name={tb.balanced ? "check-circle" : "alert"} className="h-4 w-4" />
                    {tb.balanced
                      ? "Total debit sama dengan total kredit — setiap jurnal punya pasangan yang seimbang."
                      : "Ada selisih antara total debit dan kredit."}
                  </span>
                  <span className="tnum ml-auto">
                    Debit <span className="font-semibold">{formatIDR(tb.total_debit)}</span> = Kredit{" "}
                    <span className="font-semibold">{formatIDR(tb.total_credit)}</span>
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-[12.5px]">
                  <thead>
                    <tr className="border-b border-line bg-paper/60">
                      <th className="px-5 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Kode</th>
                      <th className="px-3 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Nama akun</th>
                      <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Total debit</th>
                      <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Total kredit</th>
                      <th className="px-5 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Saldo (D − K)</th>
                    </tr>
                  </thead>
                  <tbody className="tnum">
                    {TYPE_ORDER.map((type) => {
                      const group = tb.rows.filter((r) => r.type === type && (r.debit !== 0 || r.credit !== 0));
                      if (group.length === 0) return null;
                      return (
                        <FragmentRows key={type} type={type} group={group} />
                      );
                    })}
                    <tr className="border-t-2 border-line-strong bg-paper/70 font-semibold text-ink">
                      <td colSpan={2} className="px-5 py-3.5 sm:px-6">Total</td>
                      <td className="px-3 py-3.5 text-right">{formatIDR(tb.total_debit)}</td>
                      <td className="px-3 py-3.5 text-right">{formatIDR(tb.total_credit)}</td>
                      <td className="px-5 py-3.5 text-right text-forest">{formatIDR(tb.total_debit - tb.total_credit)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="border-t border-line bg-paper/40 px-5 py-3 text-[11.5px] text-muted sm:px-6">
                Saldo normal akun aset &amp; beban di sisi debit; liabilitas, ekuitas &amp; pendapatan di sisi kredit. Akun
                tanpa pergerakan disembunyikan.
              </p>
            </Card>
          )
  );
}

function FragmentRows({
  type,
  group,
}: {
  type: string;
  group: TrialBalance["rows"];
}) {
  return (
    <>
      <tr className="bg-paper/50">
        <td colSpan={5} className="px-5 pb-1.5 pt-3.5 text-[11px] font-semibold text-ink-soft sm:px-6">
          {accountTypeLabel(type)}
        </td>
      </tr>
      {group.map((r) => (
        <tr key={r.code} className="transition-colors hover:bg-paper/60">
          <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11.5px] text-muted sm:px-6">{r.code}</td>
          <td className="px-3 py-2.5 font-medium text-ink">{r.name}</td>
          <td className="whitespace-nowrap px-3 py-2.5 text-right text-ink-soft">{r.debit ? formatIDR(r.debit) : "—"}</td>
          <td className="whitespace-nowrap px-3 py-2.5 text-right text-ink-soft">{r.credit ? formatIDR(r.credit) : "—"}</td>
          <td className={cx("whitespace-nowrap px-5 py-2.5 text-right font-medium sm:px-6", r.balance > 0 ? "text-ink" : r.balance < 0 ? "text-clay-ink" : "text-muted/50")}>
            {r.balance !== 0 ? formatIDR(r.balance) : "—"}
          </td>
        </tr>
      ))}
    </>
  );
}
