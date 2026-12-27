"use client";

import Link from "next/link";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBox,
  Kicker,
  SectionTitle,
  Segmented,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { formatDate, formatIDR } from "@/lib/format";
import type { ReconciliationView } from "@/lib/api";

export type ReconFilter = "all" | "unmatched" | "matched";

export function ReconciliationTab({
  reconApi,
  recon,
  reconItems,
  reconFilter,
  setReconFilter,
  onOpenJournal,
}: {
  reconApi: { data: ReconciliationView | null; loading: boolean; error: string | null; reload: () => void };
  recon: ReconciliationView | null;
  reconItems: ReconciliationView["items"];
  reconFilter: ReconFilter;
  setReconFilter: (v: ReconFilter) => void;
  onOpenJournal: (id: string | null) => void;
}) {
  return (
          reconApi.error && !reconApi.data ? (
            <ErrorBox message={reconApi.error} onRetry={reconApi.reload} />
          ) : reconApi.loading && !reconApi.data ? (
            <div className="space-y-4">
              <Skeleton className="h-28 rounded-2xl" />
              <Skeleton className="h-[360px] rounded-2xl" />
            </div>
          ) : recon ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Card className="p-5">
                  <Kicker>Tercatat</Kicker>
                  <p className="tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em] text-mint-ink">
                    {recon.matched_count}
                  </p>
                  <p className="mt-2 text-[11.5px] text-muted">Baris bank sudah tertaut ke jurnal</p>
                </Card>
                <Card className="p-5">
                  <Kicker>Belum tercatat</Kicker>
                  <p
                    className={cx(
                      "tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em]",
                      recon.unmatched_count > 0 ? "text-amber-ink" : "text-ink",
                    )}
                  >
                    {recon.unmatched_count}
                  </p>
                  <p className="mt-2 text-[11.5px] text-muted">Baris mutasi bank tanpa pasangan jurnal</p>
                </Card>
                <Card className="p-5">
                  <Kicker>Total belum tercatat</Kicker>
                  <p className="tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em] text-ink">
                    {formatIDR(recon.unmatched_total)}
                  </p>
                  <p className="mt-2 text-[11.5px] text-muted">Nilai absolut dari baris yang belum dipasangkan</p>
                </Card>
              </div>

              <Card className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                  <div>
                    <SectionTitle>Rekonsiliasi mutasi bank</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">
                      {recon.total_count} baris mutasi bank terbaca · cocokkan atau catat yang belum tertaut
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmented<ReconFilter>
                      value={reconFilter}
                      onChange={setReconFilter}
                      options={[
                        { value: "all", label: "Semua", count: recon.total_count },
                        { value: "unmatched", label: "Belum tercatat", count: recon.unmatched_count },
                        { value: "matched", label: "Tercatat", count: recon.matched_count },
                      ]}
                    />
                  </div>
                </div>

                {reconItems.length === 0 ? (
                  <div className="p-5 sm:p-6">
                    <EmptyState
                      icon="check-circle"
                      title={reconFilter === "unmatched" ? "Semua mutasi sudah tercatat" : "Belum ada mutasi bank"}
                      description={
                        reconFilter === "unmatched"
                          ? "Tidak ada baris mutasi bank yang belum memiliki pasangan jurnal."
                          : "Unggah mutasi bank di AI Box untuk mulai merekonsiliasi."
                      }
                      action={
                        reconFilter !== "unmatched" ? (
                          <Link href="/box" className={buttonStyles("primary", "sm")}>
                            Buka AI Box
                          </Link>
                        ) : undefined
                      }
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-[12.5px]">
                      <thead>
                        <tr className="border-b border-line bg-paper/60">
                          <th className="px-5 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Tanggal</th>
                          <th className="px-3 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Keterangan</th>
                          <th className="px-3 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Arah</th>
                          <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Nominal</th>
                          <th className="px-3 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Status</th>
                          <th className="px-5 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Tindakan</th>
                        </tr>
                      </thead>
                      <tbody className="tnum divide-y divide-line/70">
                        {reconItems.map((it) => {
                          const matched =
                            it.match_status !== "unmatched" &&
                            it.journal_status !== "rejected" &&
                            Boolean(it.journal_id);
                          return (
                            <tr key={it.source_item_id} className="transition-colors hover:bg-paper/60">
                              <td className="whitespace-nowrap px-5 py-3 text-[11.5px] text-muted sm:px-6">
                                {formatDate(it.date)}
                              </td>
                              <td className="max-w-[280px] truncate px-3 py-3 text-ink-soft" title={it.description}>
                                <span className="font-medium text-ink">{it.description}</span>
                                {it.reference ? (
                                  <span className="ml-1.5 font-mono text-[10.5px] text-muted">{it.reference}</span>
                                ) : null}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3">
                                <Badge tone={it.direction === "in" ? "mint" : "clay"}>
                                  {it.direction === "in" ? "Masuk" : "Keluar"}
                                </Badge>
                              </td>
                              <td
                                className={cx(
                                  "whitespace-nowrap px-3 py-3 text-right font-medium",
                                  it.direction === "in" ? "text-mint-ink" : "text-clay-ink",
                                )}
                              >
                                {formatIDR(it.amount)}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3">
                                {matched ? (
                                  <Badge tone="mint" dot>
                                    {it.journal_status === "draft" ? "Draf" : "Tercatat"}
                                  </Badge>
                                ) : (
                                  <Badge tone="amber" dot>
                                    Belum tercatat
                                  </Badge>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-5 py-3 text-right sm:px-6">
                                {matched && it.journal_id ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenJournal(it.journal_id ?? null)}
                                    className="cursor-pointer rounded-md border border-forest/15 bg-lime-soft px-2 py-0.5 font-mono text-[11px] font-medium text-forest transition-colors hover:border-forest/40"
                                  >
                                    {it.journal_id}
                                  </button>
                                ) : (
                                  <Link href="/box" className="text-[12px] font-medium text-forest hover:underline">
                                    Catat di AI Box
                                  </Link>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          ) : null
  );
}
