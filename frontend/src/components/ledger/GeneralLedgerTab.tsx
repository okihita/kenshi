"use client";

import { Icon } from "@/components/icons";
import {
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Input,
  SectionTitle,
  Skeleton,
  cx,
} from "@/components/ui";
import { formatDate, formatIDR } from "@/lib/format";
import type { LedgerSort, LedgerSortKey } from "@/lib/ledger-view";
import type { LedgerRow } from "@/lib/api";

function SortHeader({
  label,
  column,
  align = "left",
  sort,
  onSort,
  className,
}: {
  label: string;
  column: LedgerSortKey;
  align?: "left" | "right";
  sort: LedgerSort;
  onSort: (key: LedgerSortKey) => void;
  className?: string;
}) {
  const active = sort.key === column;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={className}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        title={`Urutkan berdasarkan ${label.toLowerCase()}`}
        className={cx(
          "inline-flex w-full cursor-pointer items-center gap-1 rounded-sm font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35",
          align === "right" ? "justify-end" : "text-left",
        )}
      >
        {label}
        <Icon
          name="chevron-down"
          className={cx(
            "h-3 w-3 shrink-0 transition-transform",
            active ? "text-forest" : "text-muted/40",
            active && sort.dir === "asc" && "rotate-180",
          )}
        />
      </button>
    </th>
  );
}


export function GeneralLedgerTab({
  ledgerApi,
  lines,
  filteredLines,
  sortedLines,
  q,
  setQ,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  sort,
  toggleSort,
  visible,
  setVisible,
  onOpenJournal,
  onExportCsv,
}: {
  ledgerApi: { data: { lines: LedgerRow[] } | null; loading: boolean; error: string | null; reload: () => void };
  lines: LedgerRow[];
  filteredLines: LedgerRow[];
  sortedLines: LedgerRow[];
  q: string;
  setQ: (v: string) => void;
  dateFrom: string;
  setDateFrom: (v: string) => void;
  dateTo: string;
  setDateTo: (v: string) => void;
  sort: LedgerSort;
  toggleSort: (key: LedgerSortKey) => void;
  visible: number;
  setVisible: (fn: number | ((v: number) => number)) => void;
  onOpenJournal: (id: string) => void;
  onExportCsv: () => void;
}) {
  return (
          ledgerApi.error && !ledgerApi.data ? (
            <ErrorBox message={ledgerApi.error} onRetry={ledgerApi.reload} />
          ) : ledgerApi.loading && !ledgerApi.data ? (
            <Skeleton className="h-[520px] rounded-2xl" />
          ) : (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <SectionTitle>Buku besar</SectionTitle>
                  <p className="mt-1 text-[12px] text-muted">
                    {lines.length} baris terbaru · klik baris untuk membuka jurnal &amp; sumbernya
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <Input
                      value={q}
                      onChange={(e) => {
                        setQ(e.target.value);
                        setVisible(60);
                      }}
                      placeholder="Cari keterangan, akun, jurnal…"
                      aria-label="Cari baris buku besar"
                      className="h-9 w-[220px] pl-9 pr-9 text-[12.5px] sm:w-[260px]"
                    />
                    {q ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQ("");
                          setVisible(60);
                        }}
                        aria-label="Hapus pencarian"
                        className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink"
                      >
                        <Icon name="x" className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <Input
                    type="date"
                    aria-label="Filter tanggal dari"
                    value={dateFrom}
                    onChange={(e) => {
                      setDateFrom(e.target.value);
                      setVisible(60);
                    }}
                    className="h-9 w-[142px] text-[12px]"
                  />
                  <Input
                    type="date"
                    aria-label="Filter tanggal sampai"
                    value={dateTo}
                    onChange={(e) => {
                      setDateTo(e.target.value);
                      setVisible(60);
                    }}
                    className="h-9 w-[142px] text-[12px]"
                  />
                  {dateFrom || dateTo ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setDateFrom("");
                        setDateTo("");
                        setVisible(60);
                      }}
                    >
                      Reset tanggal
                    </Button>
                  ) : null}
                  <Button variant="secondary" size="md" icon="download" onClick={() => void onExportCsv()} disabled={filteredLines.length === 0}>
                    Ekspor CSV
                  </Button>
                </div>
              </div>

              {filteredLines.length === 0 ? (
                <div className="p-5 sm:p-6">
                  <EmptyState icon="search" title="Tidak ada baris yang cocok" description="Coba kata kunci lain, atau hapus pencarian." />
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[860px] text-[12.5px]">
                      <thead>
                        <tr className="border-b border-line bg-paper/60">
                          <SortHeader label="Tanggal" column="date" sort={sort} onSort={toggleSort} className="px-5 py-3 sm:px-6" />
                          <SortHeader label="Jurnal" column="journal" sort={sort} onSort={toggleSort} className="px-3 py-3" />
                          <SortHeader label="Keterangan" column="description" sort={sort} onSort={toggleSort} className="px-3 py-3" />
                          <SortHeader label="Akun" column="account" sort={sort} onSort={toggleSort} className="px-3 py-3" />
                          <SortHeader label="Debit" column="debit" align="right" sort={sort} onSort={toggleSort} className="px-3 py-3" />
                          <SortHeader label="Kredit" column="credit" align="right" sort={sort} onSort={toggleSort} className="px-5 py-3 sm:px-6" />
                        </tr>
                      </thead>
                      <tbody className="tnum divide-y divide-line/70">
                        {sortedLines.slice(0, visible).map((l) => (
                          <tr
                            key={l.id}
                            tabIndex={0}
                            onClick={() => onOpenJournal(l.journal_id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onOpenJournal(l.journal_id);
                              }
                            }}
                            className="cursor-pointer transition-colors hover:bg-paper/70 focus-visible:bg-paper/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forest/35"
                            title={`Buka ${l.journal_id}`}
                          >
                            <td className="whitespace-nowrap px-5 py-3 text-[11.5px] text-muted sm:px-6">{formatDate(l.date)}</td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span className="rounded-md border border-forest/15 bg-lime-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-forest">
                                {l.journal_id}
                              </span>
                            </td>
                            <td className="max-w-[280px] truncate px-3 py-3 text-ink-soft" title={l.description}>{l.description}</td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span className="font-mono text-[10.5px] text-muted">{l.account_code}</span>{" "}
                              <span className="text-ink">{l.account_name}</span>
                            </td>
                            <td className={cx("whitespace-nowrap px-3 py-3 text-right", l.debit ? "font-medium text-ink" : "text-muted/40")}>
                              {l.debit ? formatIDR(l.debit) : "—"}
                            </td>
                            <td className={cx("whitespace-nowrap px-5 py-3 text-right sm:px-6", l.credit ? "font-medium text-ink" : "text-muted/40")}>
                              {l.credit ? formatIDR(l.credit) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/40 px-5 py-3.5 text-[12px] text-muted sm:px-6">
                    <span>
                      Menampilkan {Math.min(visible, filteredLines.length)} dari {filteredLines.length} baris
                      {q.trim() ? ` · filter “${q.trim()}”` : ""}
                    </span>
                    {visible < filteredLines.length ? (
                      <Button variant="secondary" size="sm" onClick={() => setVisible((v) => v + 60)}>
                        Tampilkan 60 lagi
                      </Button>
                    ) : null}
                  </div>
                </>
              )}
            </Card>
          )
  );
}
