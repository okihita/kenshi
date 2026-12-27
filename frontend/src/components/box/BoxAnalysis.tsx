"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import CountStat from "@/components/reactbits/CountStat";
import {
  Badge,
  Card,
  Kicker,
  SectionTitle,
  buttonStyles,
  cx,
} from "@/components/ui";
import { formatIDR } from "@/lib/format";
import type { Document, RunResult, SourceItem } from "@/lib/api";

export type AnalysisTab = "doc" | "result";

/** Right zone: clean journal-ready output (linked draft/posted journals and latest run outcome). */
export function BoxAnalysis({
  selectedDoc,
  docItems,
  runResult,
  onOpenAllRows,
  fillHeight = false,
}: {
  selectedDoc: Document | null;
  docItems: SourceItem[];
  itemsLoading: boolean;
  itemsError: string | null;
  onRetryItems: () => void;
  runResult: RunResult | null;
  activeTab: AnalysisTab;
  onTabChange: (tab: AnalysisTab) => void;
  onOpenDocRows: () => void;
  onOpenAllRows: () => void;
  fillHeight?: boolean;
}) {
  const linkedJournals = Array.from(
    new Map(
      docItems
        .filter((it) => Boolean(it.journal_id))
        .map((it) => [it.journal_id as string, it]),
    ).values(),
  );

  return (
    <aside data-slot="box-analysis" className={cx("min-w-0", fillHeight && "h-full")}>
      <Card className={cx("p-5", fillHeight && "flex h-full flex-col")}>
        <SectionTitle
          aside={
            <button
              type="button"
              onClick={onOpenAllRows}
              title="Lihat semua baris terbaca"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-[11.5px] font-medium text-muted transition-colors hover:bg-paper hover:text-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
            >
              <Icon name="file-text" className="h-3.5 w-3.5" />
              Semua baris
            </button>
          }
        >
          Usulan draf jurnal
        </SectionTitle>

        {runResult ? (
          <div
            data-slot="agent-result"
            className={cx("mt-4 space-y-3", fillHeight && "flex flex-1 flex-col")}
          >
            <div className="rounded-lg border border-mint-line bg-mint p-4">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-mint-ink">
                <Icon name="check-circle" className="h-4 w-4" />
                {runResult.drafts_created > 0
                  ? `${runResult.drafts_created} jurnal disusun dari ${runResult.processed_items} baris`
                  : "Tidak ada baris baru untuk diproses"}
              </div>
              <div className="tnum mt-3 grid grid-cols-3 gap-2 border-t border-mint-line pt-3">
                <div>
                  <p className="text-[22px] font-semibold leading-none text-mint-ink">
                    <CountStat
                      key={`auto-${runResult.auto_posted}-${runResult.processed_items}`}
                      value={runResult.auto_posted}
                    />
                  </p>
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">otomatis</p>
                </div>
                <div>
                  <p className="text-[22px] font-semibold leading-none text-mint-ink">
                    <CountStat
                      key={`pend-${runResult.pending_approval}-${runResult.processed_items}`}
                      value={runResult.pending_approval}
                    />
                  </p>
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">menunggu</p>
                </div>
                <div>
                  <p className="text-[22px] font-semibold leading-none text-mint-ink">
                    <CountStat
                      key={`match-${runResult.matched}-${runResult.processed_items}`}
                      value={runResult.matched}
                    />
                  </p>
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">cocok</p>
                </div>
              </div>
            </div>
            <div className={cx("space-y-3", fillHeight && "mt-auto")}>
              {runResult.pending_approval > 0 ? (
                <Link
                  href="/review"
                  className={buttonStyles("primary", "md", "w-full justify-center")}
                >
                  Tinjau {runResult.pending_approval} draf
                  <Icon name="arrow-right" className="h-4 w-4" />
                </Link>
              ) : (
                <p className="rounded-lg border border-line bg-paper/50 px-3 py-2.5 text-[11.5px] text-muted">
                  Tidak ada draf yang menunggu persetujuan.
                </p>
              )}
            </div>
          </div>
        ) : null}

        {selectedDoc && linkedJournals.length > 0 ? (
          <div className={cx("mt-4 space-y-2 border-t border-line pt-4", !runResult && "border-t-0 pt-0")}>
            <Kicker>Jurnal dari dokumen ini</Kicker>
            <ul className="space-y-1.5">
              {linkedJournals.map((it) => (
                <li key={it.journal_id}>
                  <Link
                    href="/review"
                    className="flex items-center justify-between gap-2 rounded-lg border border-line bg-paper/40 px-3 py-2.5 text-[12.5px] transition-colors hover:border-forest/40 hover:bg-card"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[11px] font-semibold text-forest">{it.journal_id}</span>
                      <p className="truncate text-[12px] text-ink-soft">{it.description}</p>
                    </div>
                    <span className="tnum shrink-0 font-semibold text-ink">{formatIDR(it.amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : !runResult ? (
          <div className={cx(fillHeight ? "flex flex-1 flex-col justify-center" : "contents")}>
            <div
              data-slot="analysis-empty"
              className="mt-4 flex flex-col items-center justify-center px-3 py-10 text-center"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-paper/80 text-muted/70">
                <Icon name="check-circle" className="h-4 w-4" />
              </span>
              <p className="mt-3 text-[13px] font-medium leading-tight text-ink-soft">
                Belum ada usulan draf
              </p>
              <p className="mt-1 max-w-[230px] text-[11.5px] leading-relaxed text-muted">
                {selectedDoc
                  ? "Klik Susun draf jurnal di tengah untuk membuat draf debit-kredit dari data terbaca."
                  : "Unggah dokumen lalu klik Susun draf jurnal. Hasil bersih siap tinjau muncul di sini."}
              </p>
              {selectedDoc && docItems.some((it) => !it.processed) ? (
                <Badge tone="amber" dot className="mt-3">
                  {docItems.filter((it) => !it.processed).length} baris menunggu diproses
                </Badge>
              ) : null}
            </div>
          </div>
        ) : null}
      </Card>
    </aside>
  );
}
