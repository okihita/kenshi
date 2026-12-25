"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { Badge, ConfidenceRing, Modal, cx } from "./ui";
import { formatDate, formatIDR } from "@/lib/format";
import { ACCOUNTS } from "@/lib/mock/catalog";
import {
  artifactFormatLabel,
  artifactKind,
  getLocalArtifact,
  shortHash,
} from "@/lib/artifact-store";
import type { Journal, JournalSource } from "@/lib/api";

type ViewMode = "doc" | "parsed";

interface ResolvedArtifact {
  url: string | null;
  isBlobUrl: boolean;
  docxHtml: string | null;
  xlsxRows: string[][] | null;
  loading: boolean;
  error: string | null;
}

function formatNumberToken(n?: number): string {
  if (!n || !Number.isFinite(n)) return "";
  return Math.abs(Math.round(n)).toLocaleString("id-ID");
}

function matchesAmountCell(cell: string, amount?: number): boolean {
  if (!amount) return false;
  const digits = cell.replace(/\D/g, "");
  return digits.length >= 4 && digits === String(Math.abs(Math.round(amount)));
}

/** Side-by-side comparator: original uploaded/seeded artifact vs parsed fields & journal draft. */
export function ArtifactViewerModal({
  open,
  source,
  journal,
  onClose,
  onApprove,
  onReject,
}: {
  open: boolean;
  source: JournalSource | null;
  journal?: Journal;
  onClose: () => void;
  onApprove?: (j: Journal) => void;
  onReject?: (j: Journal) => void;
}) {
  const [mobileTab, setMobileTab] = useState<ViewMode>("doc");
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [state, setState] = useState<ResolvedArtifact>({
    url: null,
    isBlobUrl: false,
    docxHtml: null,
    xlsxRows: null,
    loading: false,
    error: null,
  });

  const kind = source ? artifactKind(source.artifact_mime, source.filename) : "other";
  const format = source ? artifactFormatLabel(source.artifact_mime, source.filename) : "FILE";

  useEffect(() => {
    if (!open || !source) return;
    let cancelled = false;
    let createdBlobUrl: string | null = null;
    const reset = () => {
      setMobileTab("doc");
      setZoom(1);
      setRotation(0);
    };
    reset();

    const load = async () => {
      setState({ url: null, isBlobUrl: false, docxHtml: null, xlsxRows: null, loading: true, error: null });
      try {
        let targetUrl = source.artifact_url || "";
        let blob: Blob | null = null;

        if (!targetUrl || targetUrl.startsWith("indexeddb://")) {
          blob = await getLocalArtifact(source.document_id);
          if (blob) {
            createdBlobUrl = URL.createObjectURL(blob);
            targetUrl = createdBlobUrl;
          }
        }

        if (!targetUrl) {
          if (!cancelled) {
            setState({ url: null, isBlobUrl: false, docxHtml: null, xlsxRows: null, loading: false, error: null });
          }
          return;
        }

        let docxHtml: string | null = null;
        let xlsxRows: string[][] | null = null;

        if (kind === "docx" || kind === "xlsx") {
          const buf = blob ? await blob.arrayBuffer() : await fetch(targetUrl).then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.arrayBuffer();
          });
          if (kind === "docx") {
            const [{ convertToHtml }, dompurifyMod] = await Promise.all([
              import("mammoth"),
              import("dompurify"),
            ]);
            const DOMPurify = dompurifyMod.default ?? dompurifyMod;
            const raw = await convertToHtml({ arrayBuffer: buf });
            docxHtml = DOMPurify.sanitize(raw.value, { USE_PROFILES: { html: true } });
          } else {
            const XLSX = await import("xlsx");
            const wb = XLSX.read(buf, { type: "array" });
            const firstSheet = wb.SheetNames[0];
            if (firstSheet) {
              const sheet = wb.Sheets[firstSheet];
              const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false });
              xlsxRows = rows.slice(0, 80).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? "")) : []));
            }
          }
        }

        if (!cancelled) {
          setState({
            url: targetUrl,
            isBlobUrl: Boolean(createdBlobUrl),
            docxHtml,
            xlsxRows,
            loading: false,
            error: null,
          });
        }
      } catch (e) {
        if (!cancelled) {
          setState({
            url: source.artifact_url && !source.artifact_url.startsWith("indexeddb://") ? source.artifact_url : null,
            isBlobUrl: false,
            docxHtml: null,
            xlsxRows: null,
            loading: false,
            error: e instanceof Error ? e.message : "Gagal memuat dokumen asli.",
          });
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [open, source, kind]);

  if (!source) return null;

  const canDecide = Boolean(journal && journal.status === "draft" && (onApprove || onReject));
  const downloadHref = state.url ?? undefined;

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="max-w-[1180px]"
      title={source.filename ?? source.document_id}
      subtitle={`Verifikasi dokumen asli · ${source.document_id}${source.artifact_sha256 ? ` · SHA-256 ${shortHash(source.artifact_sha256)}` : ""}`}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11.5px] text-muted">
            <Badge tone="neutral">{format}</Badge>
            {source.artifact_sha256 ? (
              <span className="hidden font-mono sm:inline">sha256:{shortHash(source.artifact_sha256)}…</span>
            ) : null}
            {downloadHref ? (
              <a
                href={downloadHref}
                download={source.filename ?? source.document_id}
                target={state.isBlobUrl ? undefined : "_blank"}
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-card px-2.5 text-[12px] font-medium text-ink transition-colors hover:bg-paper"
              >
                <Icon name="download" className="h-3.5 w-3.5" />
                Unduh asli
              </a>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {canDecide && onReject && journal ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReject(journal);
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong bg-card px-3.5 text-[12.5px] font-medium text-ink transition-colors hover:border-rust-line hover:bg-rust-soft hover:text-rust-ink"
              >
                <Icon name="x" className="h-3.5 w-3.5" />
                Tolak
              </button>
            ) : null}
            {canDecide && onApprove && journal ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onApprove(journal);
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-forest px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-forest-deep"
              >
                <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.2} />
                Setujui & posting
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="h-9 cursor-pointer rounded-lg border border-line-strong bg-card px-3.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-paper"
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      }
    >
      {/* Mobile mode toggle */}
      <div className="mb-3 flex rounded-lg border border-line bg-paper p-0.5 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("doc")}
          className={cx(
            "flex-1 cursor-pointer rounded-md py-1.5 text-[12px] font-semibold transition-colors",
            mobileTab === "doc" ? "bg-card text-ink shadow-sm" : "text-muted",
          )}
        >
          Dokumen asli ({format})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("parsed")}
          className={cx(
            "flex-1 cursor-pointer rounded-md py-1.5 text-[12px] font-semibold transition-colors",
            mobileTab === "parsed" ? "bg-card text-ink shadow-sm" : "text-muted",
          )}
        >
          Hasil parsing & opini
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)]">
        {/* Left pane: real artifact */}
        <section className={cx("flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-paper/70", mobileTab !== "doc" && "hidden lg:flex")}>
          <div className="flex items-center justify-between gap-2 border-b border-line bg-card px-3 py-2">
            <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
              <Icon name="file-text" className="h-3.5 w-3.5 text-forest" />
              Dokumen asli ({format})
            </span>
            {kind === "image" && state.url ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)))}
                  className="h-6 w-6 cursor-pointer rounded border border-line bg-paper text-[12px] font-semibold text-ink hover:bg-card"
                  aria-label="Perkecil gambar"
                >
                  -
                </button>
                <span className="w-10 text-center font-mono text-[10.5px] text-muted">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                  className="h-6 w-6 cursor-pointer rounded border border-line bg-paper text-[12px] font-semibold text-ink hover:bg-card"
                  aria-label="Perbesar gambar"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="ml-1 inline-flex h-6 cursor-pointer items-center gap-1 rounded border border-line bg-paper px-1.5 text-[10.5px] font-medium text-ink hover:bg-card"
                  aria-label="Putar 90 derajat"
                >
                  <Icon name="rotate" className="h-3 w-3" />
                  90°
                </button>
              </div>
            ) : state.url && kind === "pdf" ? (
              <a
                href={state.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-medium text-forest hover:underline"
              >
                Buka tab baru
              </a>
            ) : null}
          </div>

          <div className="relative h-[58vh] min-h-[380px] overflow-auto">
            {state.loading ? (
              <div className="flex h-full items-center justify-center text-[12.5px] text-muted">
                Memuat dokumen asli…
              </div>
            ) : state.error ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                <p className="text-[13px] font-semibold text-rust-ink">Pratinjau gagal dimuat</p>
                <p className="text-[12px] text-muted">{state.error}</p>
              </div>
            ) : !state.url ? (
              <div className="flex h-full flex-col justify-center gap-2 p-6">
                <Badge tone="neutral">Hanya teks ekstraksi</Badge>
                <p className="text-[12.5px] text-ink-soft">
                  File biner asli tidak tersedia untuk dokumen ini. Berikut potongan teks yang disimpan parser:
                </p>
                <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-line bg-card p-3 font-mono text-[11.5px] text-ink-soft">
                  {source.quote}
                </pre>
              </div>
            ) : kind === "pdf" ? (
              <iframe
                src={`${state.url}#toolbar=0&view=FitH`}
                title={source.filename ?? source.document_id}
                className="h-full w-full border-0 bg-white"
              />
            ) : kind === "image" ? (
              <div className="flex min-h-full items-center justify-center p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={state.url}
                  alt={source.filename ?? source.document_id}
                  style={{ transform: `scale(${zoom}) rotate(${rotation}deg)`, transformOrigin: "center" }}
                  className="max-h-[54vh] max-w-full rounded border border-line bg-white shadow-sm transition-transform"
                />
              </div>
            ) : kind === "docx" && state.docxHtml ? (
              <div
                className="prose prose-sm max-w-none bg-white p-6 text-[13px] leading-relaxed text-ink [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-line [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-line [&_th]:bg-paper [&_th]:px-2.5 [&_th]:py-1.5"
                dangerouslySetInnerHTML={{ __html: state.docxHtml }}
              />
            ) : kind === "xlsx" && state.xlsxRows ? (
              <table className="w-full border-collapse bg-white text-[11.5px]">
                <tbody>
                  {state.xlsxRows.map((row, ri) => {
                    const hit = row.some((c) => matchesAmountCell(c, journal?.amount));
                    return (
                      <tr key={ri} className={cx("border-b border-line", ri === 0 && "bg-paper font-semibold", hit && "bg-lime-soft")}>
                        {row.map((cell, ci) => (
                          <td key={ci} className="whitespace-nowrap border-r border-line/60 px-2.5 py-1.5 text-ink-soft">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="p-6 text-[12.5px] text-muted">
                Pratinjau langsung tidak tersedia untuk format {format}. Gunakan tombol Unduh asli.
              </div>
            )}
          </div>
        </section>

        {/* Right pane: parsed extraction + AI opinion */}
        <section className={cx("flex min-w-0 flex-col gap-3.5 overflow-y-auto lg:max-h-[64vh]", mobileTab !== "parsed" && "hidden lg:flex")}>
          {journal ? (
            <>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-paper/50 p-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-[5px] border border-forest/20 bg-lime-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-forest">
                      {journal.id}
                    </span>
                    <Badge tone="neutral">{formatDate(journal.date)}</Badge>
                  </div>
                  <p className="mt-1.5 truncate text-[14px] font-semibold text-ink">{journal.description}</p>
                  <p className="tnum mt-0.5 text-[18px] font-semibold text-ink">{formatIDR(journal.amount)}</p>
                </div>
                <ConfidenceRing value={journal.confidence} size={52} />
              </div>

              {journal.reasoning ? (
                <div className="rounded-xl border border-line bg-card p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Opini & alasan agen</p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">{journal.reasoning}</p>
                </div>
              ) : null}

              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                  Usulan baris jurnal ({formatNumberToken(journal.amount)} IDR)
                </p>
                <div className="overflow-hidden rounded-lg border border-line">
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr className="border-b border-line bg-paper/70">
                        <th className="px-3 py-2 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Akun</th>
                        <th className="px-3 py-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Debit</th>
                        <th className="px-3 py-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Kredit</th>
                      </tr>
                    </thead>
                    <tbody className="tnum divide-y divide-line/70">
                      {journal.lines.map((l, i) => (
                        <tr key={`${l.account_code}-${i}`} className="align-top">
                          <td className="px-3 py-2">
                            <span className="rounded border border-line bg-paper px-1.5 py-0.5 font-mono text-[10px] text-ink-soft">
                              {l.account_code}
                            </span>{" "}
                            <span className="font-medium text-ink">
                              {ACCOUNTS.find((a) => a.code === l.account_code)?.name ?? "Akun"}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-medium text-ink">
                            {l.debit ? formatIDR(l.debit) : <span className="text-muted/40">—</span>}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-medium text-ink">
                            {l.credit ? formatIDR(l.credit) : <span className="text-muted/40">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

          <div className="rounded-xl border border-line bg-card p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">Teks hasil parsing parser</p>
            <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-ink-soft">
              {source.quote}
            </pre>
          </div>
        </section>
      </div>
    </Modal>
  );
}
