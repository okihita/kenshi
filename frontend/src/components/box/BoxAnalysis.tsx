"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import CountStat from "@/components/reactbits/CountStat";
import { ArtifactViewerModal } from "@/components/ArtifactViewerModal";
import { artifactFormatLabel } from "@/lib/artifact-store";
import {
  Badge,
  Button,
  Card,
  ErrorBox,
  Kicker,
  SectionTitle,
  Segmented,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { previewRows } from "@/lib/box-view";
import { formatDate, formatIDR } from "@/lib/format";
import { docKindTone, kindLabel } from "@/lib/labels";
import type { Document, RunResult, SourceItem } from "@/lib/api";

export type AnalysisTab = "doc" | "result";

/** Right zone: contextual document preview and the latest agent outcome. */
export function BoxAnalysis({
  selectedDoc,
  docItems,
  itemsLoading,
  itemsError,
  onRetryItems,
  runResult,
  activeTab,
  onTabChange,
  onOpenDocRows,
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
  const [viewerOpen, setViewerOpen] = useState(false);
  const tab: AnalysisTab = runResult && activeTab === "result" ? "result" : "doc";
  const preview = previewRows(docItems);
  const previewSource = selectedDoc
    ? {
        document_id: selectedDoc.id,
        filename: selectedDoc.filename,
        quote: docItems.map((i) => i.raw).join("\n\n").slice(0, 1200) || "(belum ada teks ekstraksi)",
        artifact_url: selectedDoc.artifact_url,
        artifact_mime: selectedDoc.artifact_mime,
        artifact_sha256: selectedDoc.artifact_sha256,
      }
    : null;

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
          Analisis &amp; hasil
        </SectionTitle>

        {runResult ? (
          <Segmented<AnalysisTab>
            value={tab}
            onChange={onTabChange}
            className="mt-3"
            options={[
              { value: "doc", label: "Dokumen" },
              { value: "result", label: "Hasil agen" },
            ]}
          />
        ) : null}

        {tab === "result" && runResult ? (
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
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">otomatis diposting</p>
                </div>
                <div>
                  <p className="text-[22px] font-semibold leading-none text-mint-ink">
                    <CountStat
                      key={`pend-${runResult.pending_approval}-${runResult.processed_items}`}
                      value={runResult.pending_approval}
                    />
                  </p>
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">menunggu persetujuan</p>
                </div>
                <div>
                  <p className="text-[22px] font-semibold leading-none text-mint-ink">
                    <CountStat
                      key={`match-${runResult.matched}-${runResult.processed_items}`}
                      value={runResult.matched}
                    />
                  </p>
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">cocok dengan dokumen</p>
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
              <p className="text-[11px] leading-relaxed text-muted">
                Sumber angka, keyakinan, dan alasan klasifikasi tersimpan di setiap draf pada halaman Persetujuan.
              </p>
            </div>
          </div>
        ) : !selectedDoc ? (
          <div className={cx(fillHeight ? "flex flex-1 flex-col justify-center" : "contents")}>
            <div
              data-slot="analysis-empty"
              className="mt-4 flex flex-col items-center justify-center px-3 py-10 text-center"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-paper/80 text-muted/70">
                <Icon name="file-text" className="h-4 w-4" />
              </span>
              <p className="mt-3 text-[13px] font-medium leading-tight text-ink-soft">
                {runResult ? "Pilih dokumen" : "Belum ada analisis"}
              </p>
              <p className="mt-1 max-w-[230px] text-[11.5px] leading-relaxed text-muted">
                {runResult
                  ? "Pilih dokumen di riwayat untuk melihat baris yang dibaca, atau buka tab Hasil agen."
                  : "Pilih dokumen di riwayat atau unggah dokumen baru. Hasil analisis dan ringkasan agen muncul di sini."}
              </p>
            </div>
          </div>
        ) : (
          <div
            data-slot="document-analysis"
            className={cx("mt-4", fillHeight && "flex flex-1 flex-col")}
          >
            <p className="truncate text-[14px] font-semibold leading-snug text-ink" title={selectedDoc.filename}>
              {selectedDoc.filename}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge tone={docKindTone(selectedDoc.kind)}>{kindLabel(selectedDoc.kind)}</Badge>
              <Badge tone="neutral">{selectedDoc.item_count} baris</Badge>
              <Badge tone="neutral" icon="clock">
                {formatDate(selectedDoc.uploaded_at)}
              </Badge>
            </div>
            <p className="mt-1.5 font-mono text-[10.5px] text-muted">{selectedDoc.id}</p>

            <div className={cx("mt-4 border-t border-line pt-4", fillHeight && "flex flex-1 flex-col")}>
              <div className="mb-2 flex items-center justify-between">
                <Kicker>Baris yang dibaca</Kicker>
                <span className="text-[11.5px] text-muted">{selectedDoc.item_count} baris</span>
              </div>
              {itemsError ? (
                <ErrorBox message={itemsError} onRetry={onRetryItems} />
              ) : itemsLoading && !docItems.length ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-16 rounded-lg" />
                  ))}
                </div>
              ) : docItems.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-4 text-[12.5px] text-muted">
                  Rincian baris tidak tersedia — tampilan ini memuat 200 baris terbaru.
                </p>
              ) : (
                <>
                  <ul aria-label="Pratinjau baris dokumen" className="space-y-2">
                    {preview.rows.map((it) => (
                      <li key={it.id} className="rounded-lg bg-paper/40 p-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-muted">{formatDate(it.date)}</span>
                          {!it.processed ? (
                            <Badge tone="amber" dot>
                              Belum diproses
                            </Badge>
                          ) : it.journal_id ? (
                            <Link
                              href="/review"
                              className="font-mono text-[10.5px] font-semibold text-forest hover:underline"
                            >
                              {it.journal_id}
                            </Link>
                          ) : null}
                          <span
                            className={cx(
                              "tnum ml-auto whitespace-nowrap text-[12.5px] font-semibold",
                              it.direction === "in" ? "text-forest" : "text-ink",
                            )}
                          >
                            {it.direction === "in" ? "+" : "−"}
                            {formatIDR(it.amount)}
                          </span>
                        </div>
                        <p className="mt-1.5 truncate text-[12.5px] font-medium text-ink" title={it.description}>
                          {it.description}
                        </p>
                        {it.reference ? (
                          <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted">{it.reference}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {preview.hidden > 0 ? (
                    <p className="mt-2 text-[11px] text-muted">+ {preview.hidden} baris lainnya</p>
                  ) : null}
                  <div className={cx("flex flex-col gap-1.5", fillHeight ? "mt-auto" : "mt-3")}>
                    {selectedDoc.artifact_url ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setViewerOpen(true)}
                        className="w-full justify-center text-[11.5px]"
                      >
                        <Icon name="file-text" className="h-3.5 w-3.5" />
                        Lihat dokumen asli ({artifactFormatLabel(selectedDoc.artifact_mime, selectedDoc.filename)})
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={onOpenDocRows}
                      className="w-full text-[11.5px] text-muted hover:bg-paper hover:text-forest"
                    >
                      Lihat semua baris
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </Card>
      <ArtifactViewerModal
        open={viewerOpen && previewSource !== null}
        source={previewSource}
        onClose={() => setViewerOpen(false)}
      />
    </aside>
  );
}
