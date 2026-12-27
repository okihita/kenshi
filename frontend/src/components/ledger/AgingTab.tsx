"use client";

import Link from "next/link";
import {
  Badge,
  Card,
  ErrorBox,
  Kicker,
  SectionTitle,
  Skeleton,
} from "@/components/ui";
import { formatIDR } from "@/lib/format";
import type { AgingReport } from "@/lib/api";

export function AgingTab({
  agingApi,
  onOpenJournal,
}: {
  agingApi: { data: AgingReport | null; loading: boolean; error: string | null; reload: () => void };
  onOpenJournal: (id: string) => void;
}) {
  return (
          agingApi.error && !agingApi.data ? (
            <ErrorBox message={agingApi.error} onRetry={agingApi.reload} />
          ) : agingApi.loading && !agingApi.data ? (
            <div className="space-y-4">
              <Skeleton className="h-28 rounded-2xl" />
              <Skeleton className="h-[340px] rounded-2xl" />
            </div>
          ) : agingApi.data ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {agingApi.data.buckets.map((b) => (
                  <Card key={b.bucket} className="p-4">
                    <Kicker>{b.label}</Kicker>
                    <p className="tnum mt-2 text-[18px] font-semibold leading-none text-mint-ink">
                      AR {formatIDR(b.ar_total)}
                    </p>
                    <p className="tnum mt-1.5 text-[13px] font-medium text-clay-ink">
                      AP {formatIDR(b.ap_total)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {b.ar_count} piutang · {b.ap_count} utang
                    </p>
                  </Card>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="overflow-hidden">
                  <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                    <div>
                      <SectionTitle>Piutang usaha terbuka (1-1200)</SectionTitle>
                      <p className="mt-0.5 text-[11.5px] text-muted">Total {formatIDR(agingApi.data.ar_total)}</p>
                    </div>
                    <Badge tone="mint">{agingApi.data.ar_items.length}</Badge>
                  </div>
                  {agingApi.data.ar_items.length === 0 ? (
                    <p className="p-5 text-[12.5px] text-muted">Tidak ada piutang usaha terbuka.</p>
                  ) : (
                    <ul className="divide-y divide-line/70">
                      {agingApi.data.ar_items.map((it) => {
                        const settleQs = new URLSearchParams({
                          mode: "manual",
                          intent: "in",
                          amount: String(it.amount),
                          category: "1-1200",
                          desc: `Pelunasan ${it.journal_id} ${it.description}`.slice(0, 140),
                        });
                        return (
                          <li key={`${it.journal_id}-ar`} className="flex items-center justify-between gap-3 px-5 py-3 text-[12.5px]">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenJournal(it.journal_id)}
                                  className="cursor-pointer font-mono text-[11px] font-semibold text-forest hover:underline"
                                >
                                  {it.journal_id}
                                </button>
                                <Badge tone={it.days_old > 30 ? "amber" : "neutral"}>{it.days_old} hari</Badge>
                              </div>
                              <p className="mt-0.5 truncate text-ink-soft">{it.description}</p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="tnum font-semibold text-mint-ink">{formatIDR(it.amount)}</p>
                              <Link href={`/box?${settleQs.toString()}`} className="text-[11px] font-medium text-forest hover:underline">
                                Catat pelunasan
                              </Link>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>

                <Card className="overflow-hidden">
                  <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                    <div>
                      <SectionTitle>Utang usaha terbuka (2-1000)</SectionTitle>
                      <p className="mt-0.5 text-[11.5px] text-muted">Total {formatIDR(agingApi.data.ap_total)}</p>
                    </div>
                    <Badge tone="clay">{agingApi.data.ap_items.length}</Badge>
                  </div>
                  {agingApi.data.ap_items.length === 0 ? (
                    <p className="p-5 text-[12.5px] text-muted">Tidak ada utang usaha terbuka.</p>
                  ) : (
                    <ul className="divide-y divide-line/70">
                      {agingApi.data.ap_items.map((it) => {
                        const settleQs = new URLSearchParams({
                          mode: "manual",
                          intent: "out",
                          amount: String(it.amount),
                          category: "2-1000",
                          desc: `Pelunasan ${it.journal_id} ${it.description}`.slice(0, 140),
                        });
                        return (
                          <li key={`${it.journal_id}-ap`} className="flex items-center justify-between gap-3 px-5 py-3 text-[12.5px]">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenJournal(it.journal_id)}
                                  className="cursor-pointer font-mono text-[11px] font-semibold text-forest hover:underline"
                                >
                                  {it.journal_id}
                                </button>
                                <Badge tone={it.days_old > 30 ? "amber" : "neutral"}>{it.days_old} hari</Badge>
                              </div>
                              <p className="mt-0.5 truncate text-ink-soft">{it.description}</p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="tnum font-semibold text-clay-ink">{formatIDR(it.amount)}</p>
                              <Link href={`/box?${settleQs.toString()}`} className="text-[11px] font-medium text-forest hover:underline">
                                Catat pelunasan
                              </Link>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>
              </div>
            </div>
          ) : null
  );
}
