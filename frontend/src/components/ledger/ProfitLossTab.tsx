"use client";

import { CHART_COLORS, MonthlyBarsChart } from "@/components/charts";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Kicker,
  SectionTitle,
  Skeleton,
  cx,
} from "@/components/ui";
import { formatIDR, formatPct } from "@/lib/format";
import type { ExpenseBreakdownReport, LedgerRow, MonthPL } from "@/lib/api";

export function ProfitLossTab({
  plApi,
  expenseApi,
  months,
  lines,
  latestMonth,
  latestShort,
  currentMonth,
  onExportCsv,
}: {
  plApi: { data: { months: MonthPL[] } | null; loading: boolean; error: string | null; reload: () => void };
  expenseApi: { data: ExpenseBreakdownReport | null; loading: boolean; error: string | null; reload: () => void };
  months: MonthPL[];
  lines: LedgerRow[];
  latestMonth: string;
  latestShort: string;
  currentMonth: string;
  onExportCsv: () => void;
}) {
  const composition = expenseComposition(lines, latestMonth);
  const compositionTotal = composition.reduce((s, e) => s + e.amount, 0);

  return (
          plApi.error && !plApi.data ? (
            <ErrorBox message={plApi.error} onRetry={plApi.reload} />
          ) : plApi.loading && !plApi.data ? (
            <div className="grid grid-cols-12 gap-4">
              <Skeleton className="col-span-12 h-[380px] rounded-2xl xl:col-span-8" />
              <Skeleton className="col-span-12 h-[380px] rounded-2xl xl:col-span-4" />
              <Skeleton className="col-span-12 h-[280px] rounded-2xl" />
            </div>
          ) : months.length === 0 ? (
            <EmptyState title="Belum ada laporan" description="Laba rugi muncul setelah ada jurnal yang diposting ke buku besar." />
          ) : (
            <div className="grid grid-cols-12 gap-4">
              {/* Chart */}
              <Card className="col-span-12 p-5 sm:p-6 xl:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <SectionTitle>Pendapatan vs total beban</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">
                      {months.length} bulan diposting · {months[0]?.label} – {months[months.length - 1]?.label} · arahkan kursor untuk angka persisnya
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="mint">Laba bersih {formatIDR(months.reduce((s, m) => s + m.net_profit, 0))}</Badge>
                  </div>
                </div>
                <div className="mt-4">
                  <MonthlyBarsChart data={months} height={288} />
                </div>
                <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
                  <div>
                    <Kicker>Total pendapatan</Kicker>
                    <p className="tnum mt-1 text-[15px] font-semibold text-ink">{formatIDR(months.reduce((s, m) => s + m.revenue, 0))}</p>
                  </div>
                  <div>
                    <Kicker>Total laba bersih</Kicker>
                    <p className="tnum mt-1 text-[15px] font-semibold text-forest">{formatIDR(months.reduce((s, m) => s + m.net_profit, 0))}</p>
                  </div>
                  <div>
                    <Kicker>Margin kotor tertinggi</Kicker>
                    <p className="mt-1 text-[15px] font-semibold text-ink">
                      {formatPct(months.reduce((a, b) => (b.gross_margin > a.gross_margin ? b : a)).gross_margin)}
                      <span className="ml-1.5 text-[12px] font-normal text-muted">
                        ({months.reduce((a, b) => (b.gross_margin > a.gross_margin ? b : a)).label})
                      </span>
                    </p>
                  </div>
                </div>
              </Card>

              {/* Composition */}
              <Card className="col-span-12 p-5 sm:p-6 xl:col-span-4">
                <SectionTitle>Komposisi beban {latestShort}</SectionTitle>
                <p className="mt-1 text-[12px] text-muted">Rincian beban · jurnal diposting</p>

                <div className="mt-5 flex h-3 w-full overflow-hidden rounded-[3px] bg-paper-deep" aria-hidden="true">
                  {composition.map((e, i) => (
                    <span
                      key={e.code}
                      className="h-full"
                      style={{
                        width: `${compositionTotal ? (e.amount / compositionTotal) * 100 : 0}%`,
                        background: CHART_COLORS[i % CHART_COLORS.length],
                      }}
                    />
                  ))}
                </div>
                <p className="tnum mt-2.5 text-[12px] text-muted">
                  Total beban <span className="text-[13px] font-semibold text-ink">{formatIDR(compositionTotal)}</span>
                </p>

                <ul className="mt-3 divide-y divide-line/70 border-t border-line">
                  {composition.length === 0 ? (
                    <li className="py-4 text-[12.5px] text-muted">Belum ada beban diposting bulan ini.</li>
                  ) : (
                    composition.map((e, i) => (
                      <li key={e.code} className="flex items-center gap-2.5 py-2.5 text-[12px]">
                        <span
                          className="h-2 w-2 shrink-0 rounded-[2px]"
                          style={{ background: CHART_COLORS[i % CHART_COLORS.length] }}
                        />
                        <span className="min-w-0 flex-1 truncate text-ink-soft">{e.name}</span>
                        <span className="tnum shrink-0 font-medium text-ink">{formatIDR(e.amount)}</span>
                        <span className="tnum w-10 shrink-0 text-right text-[11px] text-muted">
                          {formatPct(compositionTotal ? e.amount / compositionTotal : 0, 1)}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              </Card>

              {/* Monthly table */}
              <Card className="col-span-12 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                  <div>
                    <SectionTitle>Laba rugi bulanan</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">Disusun dari jurnal posted · dalam Rupiah</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="neutral">{months.length} bulan</Badge>
                    <Button variant="secondary" size="sm" icon="download" onClick={() => void onExportCsv()}>
                      Ekspor CSV
                    </Button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-[12.5px]">
                    <thead>
                      <tr className="border-b border-line bg-paper/60">
                        <th className="px-5 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Bulan</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Pendapatan</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">HPP</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Laba kotor</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Beban operasional</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Laba bersih</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Margin kotor</th>
                        <th className="px-5 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Margin bersih</th>
                      </tr>
                    </thead>
                    <tbody className="tnum divide-y divide-line/70">
                      {months.map((m) => {
                        const isLatest = m.month === latestMonth;
                        const isRunning = m.month >= currentMonth;
                        return (
                          <tr key={m.month} className={cx("transition-colors hover:bg-paper/60", isLatest && "bg-lime-soft/40 hover:bg-lime-soft/55")}>
                            <td className="whitespace-nowrap px-5 py-3 font-medium text-ink sm:px-6">
                              {m.label}
                              {isRunning ? (
                                <span className="ml-2 rounded-[4px] bg-amber-soft px-1.5 py-px font-mono text-[9px] uppercase tracking-wide text-amber-ink">berjalan</span>
                              ) : isLatest ? (
                                <span className="ml-2 rounded-[4px] bg-forest px-1.5 py-px font-mono text-[9px] uppercase tracking-wide text-white">terbaru</span>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-ink">{formatIDR(m.revenue)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-muted">{formatIDR(m.cogs)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-ink">{formatIDR(m.gross_profit)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-muted">{formatIDR(m.opex)}</td>
                            <td className={cx("whitespace-nowrap px-3 py-3 text-right font-semibold", isLatest ? "text-forest" : "text-ink")}>{formatIDR(m.net_profit)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-ink-soft">{formatPct(m.gross_margin)}</td>
                            <td className="whitespace-nowrap px-5 py-3 text-right text-ink-soft sm:px-6">{formatPct(m.net_margin)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="tnum border-t-2 border-line-strong bg-paper/70 text-[12.5px] font-semibold text-ink">
                      <tr>
                        <td className="px-5 py-3 sm:px-6">Total</td>
                        <td className="px-3 py-3 text-right">{formatIDR(months.reduce((s, m) => s + m.revenue, 0))}</td>
                        <td className="px-3 py-3 text-right text-muted">{formatIDR(months.reduce((s, m) => s + m.cogs, 0))}</td>
                        <td className="px-3 py-3 text-right">{formatIDR(months.reduce((s, m) => s + m.gross_profit, 0))}</td>
                        <td className="px-3 py-3 text-right text-muted">{formatIDR(months.reduce((s, m) => s + m.opex, 0))}</td>
                        <td className="px-3 py-3 text-right text-forest">{formatIDR(months.reduce((s, m) => s + m.net_profit, 0))}</td>
                        <td className="px-3 py-3" />
                        <td className="px-5 py-3 sm:px-6" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>

              {expenseApi.data && expenseApi.data.rows.length > 0 ? (
                <Card className="col-span-12 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                    <div>
                      <SectionTitle>Perbandingan beban antar bulan</SectionTitle>
                      <p className="mt-1 text-[12px] text-muted">
                        {expenseApi.data.latest_label}
                        {expenseApi.data.previous_label ? ` dibanding ${expenseApi.data.previous_label}` : ""}
                      </p>
                    </div>
                    <Badge tone="neutral">
                      Total {formatIDR(expenseApi.data.total_latest)}
                    </Badge>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-[12.5px]">
                      <thead>
                        <tr className="border-b border-line bg-paper/60">
                          <th className="px-5 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Akun</th>
                          <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">{expenseApi.data.previous_label || "Sebelumnya"}</th>
                          <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">{expenseApi.data.latest_label}</th>
                          <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Selisih</th>
                          <th className="px-5 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Porsi</th>
                        </tr>
                      </thead>
                      <tbody className="tnum divide-y divide-line/70">
                        {expenseApi.data.rows.map((r) => (
                          <tr key={r.account_code} className="transition-colors hover:bg-paper/60">
                            <td className="px-5 py-2.5 sm:px-6">
                              <span className="font-mono text-[11px] text-muted">{r.account_code}</span>{" "}
                              <span className="font-medium text-ink">{r.account_name}</span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right text-muted">
                              {r.previous ? formatIDR(r.previous) : "—"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium text-ink">
                              {formatIDR(r.latest)}
                            </td>
                            <td
                              className={cx(
                                "whitespace-nowrap px-3 py-2.5 text-right font-medium",
                                r.delta > 0 ? "text-clay-ink" : r.delta < 0 ? "text-mint-ink" : "text-muted",
                              )}
                            >
                              {r.delta > 0 ? "+" : ""}
                              {formatIDR(r.delta)}
                              {r.previous > 0 ? ` (${r.delta > 0 ? "+" : ""}${formatPct(r.change_pct, 0)})` : ""}
                            </td>
                            <td className="whitespace-nowrap px-5 py-2.5 text-right text-muted sm:px-6">
                              {formatPct(r.share_pct, 1)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              ) : null}
            </div>
          )
  );
}

function expenseComposition(lines: LedgerRow[], month: string): Array<{ code: string; name: string; amount: number }> {
  const sums = new Map<string, { name: string; amount: number }>();
  for (const l of lines) {
    if (!month || l.date.slice(0, 7) !== month) continue;
    if (!(l.account_code.startsWith("5-") || l.account_code.startsWith("6-"))) continue;
    const prev = sums.get(l.account_code) ?? { name: l.account_name, amount: 0 };
    prev.amount += l.debit - l.credit;
    sums.set(l.account_code, prev);
  }
  const list = [...sums.entries()]
    .filter(([, v]) => v.amount > 0)
    .map(([code, v]) => ({ code, name: v.name, amount: v.amount }))
    .sort((a, b) => b.amount - a.amount);
  if (list.length <= 5) return list;
  const top = list.slice(0, 5);
  const rest = list.slice(5).reduce((s, x) => s + x.amount, 0);
  return [...top, { code: "lain", name: "Akun lainnya", amount: rest }];
}
