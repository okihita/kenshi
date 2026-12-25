"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, Card, Kicker, SectionTitle, cx } from "@/components/ui";
import CountStat from "@/components/reactbits/CountStat";
import StatusMark from "@/components/reactbits/StatusMark";
import { useToast } from "@/components/toast";
import { notifyDataChanged } from "@/lib/hooks";
import { formatIDR } from "@/lib/format";
import {
  DOCUMENT_ACCEPT,
  extractDocumentFile,
  isSupportedDocumentFilename,
} from "@/lib/document-intake";
import { summarizeUpload, type UploadSummary } from "@/lib/upload-summary";
import { consumePendingDroppedFile } from "@/lib/pending-drop";
import { sendJSON, uploadDocumentArtifact } from "@/lib/api";
import type { IngestResult, RunResult } from "@/lib/api";

const SAMPLE_FILES: Array<{ label: string; filename: string; path: string; type: string }> = [
  { label: "Invoice PDF", filename: "invoice-kusut.pdf", path: "/samples/invoice-kusut.pdf", type: "application/pdf" },
  {
    label: "Mutasi PDF",
    filename: "mutasi-bank-tabel.pdf",
    path: "/samples/mutasi-bank-tabel.pdf",
    type: "application/pdf",
  },
  {
    label: "Faktur PPN (OCR)",
    filename: "faktur-ppn-miring.pdf",
    path: "/samples/faktur-ppn-miring.pdf",
    type: "application/pdf",
  },
  {
    label: "Struk foto (OCR)",
    filename: "struk-scan-keriput.jpg",
    path: "/samples/struk-scan-keriput.jpg",
    type: "image/jpeg",
  },
];

const AGENT_STEPS = [
  { label: "Membaca dokumen", detail: "Tanggal, nominal, arah transaksi" },
  { label: "Mengklasifikasi transaksi", detail: "Aturan kata kunci → akun" },
  { label: "Mencocokkan invoice ↔ bank", detail: "Nominal, arah, tanggal, referensi" },
  { label: "Menyusun draf jurnal", detail: "Baris debit-kredit, sumber, keyakinan" },
];

/** Center zone: upload/success card and the deterministic agent, one primary CTA per state. */
export function BoxWorkbench({
  unprocessed,
  pending,
  approvalLimit,
  autoPostConfidence,
  isDemoWorkspace = false,
  runResult,
  onIngested,
  onRunComplete,
  onShowResult,
  fillHeight = false,
}: {
  unprocessed: number;
  pending: number;
  approvalLimit?: number;
  autoPostConfidence?: number;
  isDemoWorkspace?: boolean;
  runResult: RunResult | null;
  onIngested: (documentId: string) => void;
  onRunComplete: (result: RunResult) => void;
  onShowResult: () => void;
  fillHeight?: boolean;
}) {
  const toast = useToast();
  const [dragActive, setDragActive] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [ingestStage, setIngestStage] = useState("Membaca dokumen…");
  // Session-only receipt for the last successful upload: replaces the
  // dropzone with a compact file card until another file replaces it.
  const [lastUpload, setLastUpload] = useState<UploadSummary | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [samplesOpen, setSamplesOpen] = useState(isDemoWorkspace);

  const ingestFile = async (file: File) => {
    setIngesting(true);
    setIngestStage("Membaca dokumen…");
    try {
      let extraction = await extractDocumentFile(file, { onStage: setIngestStage });
      setIngestStage("Menyusun baris jurnal…");
      let res: IngestResult;
      try {
        res = await sendJSON<IngestResult>("/api/documents", "POST", {
          filename: file.name,
          content: extraction.text,
        });
      } catch (parseError) {
        // A PDF whose text layer is rotated/scrambled can fail deterministic
        // parsing even though it has selectable text — retry via page OCR.
        if (extraction.format !== "pdf" || extraction.ocr) throw parseError;
        setIngestStage("Teks PDF sulit dibaca — mencoba OCR…");
        extraction = await extractDocumentFile(file, { forceOcr: true, onStage: setIngestStage });
        setIngestStage("Menyusun baris jurnal…");
        res = await sendJSON<IngestResult>("/api/documents", "POST", {
          filename: file.name,
          content: extraction.text,
        });
      }
      let artifactWarning = "";
      try {
        await uploadDocumentArtifact(res.document.id, file);
      } catch (artErr) {
        artifactWarning =
          artErr instanceof Error && artErr.message
            ? `Pratinjau file asli gagal disimpan: ${artErr.message}`
            : "Pratinjau file asli belum tersimpan.";
      }
      const summary = summarizeUpload({
        filename: res.document.filename,
        format: extraction.format,
        rowCount: res.items.length,
        warnings: artifactWarning ? [...extraction.warnings, artifactWarning] : extraction.warnings,
      });
      setLastUpload(summary);
      toast.push({
        tone: "success",
        title: "Dokumen masuk ke AI Box",
        description: `${summary.filename} · ${summary.formatLabel} · ${summary.rowCount} baris siap diproses.${summary.note ? ` ${summary.note}` : ""}`,
      });
      notifyDataChanged();
      onIngested(res.document.id);
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal membaca dokumen",
        description: e instanceof Error ? e.message : "Terjadi kesalahan saat membaca file.",
      });
    } finally {
      setIngesting(false);
    }
  };

  const ingestSampleFile = async (sample: (typeof SAMPLE_FILES)[number]) => {
    if (ingesting) return;
    setIngesting(true);
    setIngestStage(`Mengambil contoh ${sample.label}…`);
    try {
      const response = await fetch(sample.path);
      if (!response.ok) throw new Error("Contoh dokumen tidak dapat diambil.");
      const blob = await response.blob();
      const file = new File([blob], sample.filename, { type: sample.type });
      await ingestFile(file);
    } catch (e) {
      setIngesting(false);
      toast.push({
        tone: "error",
        title: "Gagal membuka contoh dokumen",
        description: e instanceof Error ? e.message : "Terjadi kesalahan saat mengambil contoh.",
      });
    }
  };

  const onPickFile = (file: File | undefined | null) => {
    if (!file) return;
    if (!isSupportedDocumentFilename(file.name)) {
      toast.push({
        tone: "error",
        title: "Format belum didukung",
        description: "Gunakan PDF, gambar JPG/PNG/WebP, Word DOC/DOCX, atau Excel XLS/XLSX.",
      });
      return;
    }
    void ingestFile(file);
  };

  // Pick up a file dragged directly onto the homepage and ingest it immediately.
  const onPickFileRef = useRef(onPickFile);
  useEffect(() => {
    onPickFileRef.current = onPickFile;
  });
  useEffect(() => {
    const staged = consumePendingDroppedFile();
    if (staged) onPickFileRef.current(staged);
  }, []);

  const handleRun = async () => {
    if (running || unprocessed === 0) return;
    setRunning(true);
    setStage(0);
    const timer = window.setInterval(() => {
      setStage((s) => (s < AGENT_STEPS.length - 1 ? s + 1 : s));
    }, 240);
    try {
      const res = await sendJSON<RunResult>("/api/agent/run", "POST");
      toast.push({
        tone: "success",
        title: "Agen selesai menyusun jurnal",
        description: `${res.drafts_created} jurnal dibuat · ${res.auto_posted} otomatis · ${res.pending_approval} menunggu persetujuan · ${res.matched} cocok.`,
      });
      notifyDataChanged();
      onRunComplete(res);
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Agen gagal berjalan",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      window.clearInterval(timer);
      setRunning(false);
    }
  };

  const stepState = (index: number): "idle" | "active" | "done" => {
    if (running) {
      if (index < stage) return "done";
      if (index === stage) return "active";
      return "idle";
    }
    if (runResult) return "done";
    return "idle";
  };

  const stepsList = (
    <ul className="divide-y divide-line/70 border-y border-line">
      {AGENT_STEPS.map((s, i) => {
        const st = stepState(i);
        return (
          <li key={s.label} className="flex items-center gap-2.5 py-2.5">
            <StatusMark
              status={st === "done" ? "done" : st === "active" ? "running" : "pending"}
              size={18}
              strokeWidth={1.8}
              color="#56677a"
              doneColor="#157a5e"
              errorColor="#b02a1c"
              texts={{ pending: "Menunggu", running: "Berjalan", done: "Selesai", failed: "Gagal", cancelled: "Dibatalkan" }}
            />
            <div className="min-w-0 flex-1">
              <p className={cx("text-[13px] font-medium leading-tight", st === "idle" ? "text-muted" : "text-ink")}>
                {s.label}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-tight text-muted">{s.detail}</p>
            </div>
            <span className="font-mono text-[10px] text-muted/70">0{i + 1}</span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <section data-slot="box-workbench" className={cx("min-w-0", fillHeight && "h-full")}>
      <Card className={cx("p-5 sm:p-6", fillHeight && "flex h-full flex-col")}>
        <div>
          <SectionTitle>Masukkan dokumen</SectionTitle>
          <p className="mt-1 text-[12px] text-muted">
            Unggah PDF, foto dokumen, atau file kantor. Satu dokumen bisa berisi banyak baris; baris dibaca
            sekali, lalu diproses agen.
          </p>
        </div>

        <input
              ref={inputRef}
              type="file"
              accept={DOCUMENT_ACCEPT}
              className="hidden"
              onChange={(e) => {
                onPickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {lastUpload ? (
              <button
                type="button"
                data-slot="upload-file-card"
                disabled={ingesting}
                aria-label={`File terakhir diunggah: ${lastUpload.filename}, ${lastUpload.formatLabel}, ${lastUpload.rowCount} baris. Unggah file lain atau seret file ke sini untuk mengganti.`}
                onClick={() => {
                  if (!ingesting) inputRef.current?.click();
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (!ingesting) onPickFile(e.dataTransfer.files?.[0]);
                }}
                className={cx(
                  "group relative mt-5 flex min-h-[201px] w-full cursor-pointer flex-col items-center justify-center rounded-xl border px-6 py-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-wait",
                  dragActive
                    ? "border-forest bg-lime-soft/60"
                    : "border-line bg-paper/30 hover:border-forest/25 hover:bg-paper/50",
                )}
              >
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-card text-forest ring-1 ring-line">
                  <Icon name="file-text" className="h-4 w-4" />
                  <span
                    data-slot="upload-file-ext"
                    className="absolute -bottom-1.5 -right-1.5 rounded border border-line bg-card px-1 py-px font-mono text-[8.5px] font-semibold leading-tight tracking-wide text-muted"
                  >
                    {lastUpload.extension}
                  </span>
                </span>
                <span
                  data-slot="upload-file-name"
                  className="mt-2.5 block w-full truncate text-[15px] font-semibold leading-tight text-ink"
                  title={lastUpload.filename}
                >
                  {lastUpload.filename}
                </span>
                <span data-slot="upload-file-meta" className="mt-1 block text-[11.5px] text-muted">
                  <span className="font-medium text-ink-soft">{lastUpload.formatLabel}</span> · {lastUpload.rowCount} baris
                  siap diproses
                </span>
                {lastUpload.note ? (
                  <span
                    data-slot="upload-file-note"
                    className="mt-1 block w-full truncate text-[11px] text-muted"
                    title={lastUpload.note}
                  >
                    {lastUpload.note}
                  </span>
                ) : null}
                <span
                  data-slot="upload-file-action"
                  className="mt-2.5 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-muted transition-colors group-hover:text-forest"
                >
                  <Icon name="upload" className="h-3.5 w-3.5" />
                  Unggah file lain
                </span>
                {ingesting ? (
                  <span className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-xl bg-card/95 text-[13px] font-medium text-ink">
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-forest/25 border-t-forest" />
                    {ingestStage}
                  </span>
                ) : null}
              </button>
            ) : (
              <div
                role="button"
                tabIndex={0}
                data-slot="upload-dropzone"
                aria-label="Pilih file untuk diunggah"
                onClick={() => {
                  if (!ingesting) inputRef.current?.click();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (!ingesting) inputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (!ingesting) onPickFile(e.dataTransfer.files?.[0]);
                }}
                className={cx(
                  "group relative mt-5 flex min-h-[201px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                  dragActive
                    ? "border-forest bg-lime-soft/70"
                    : "border-forest/30 bg-lime-soft/45 hover:border-forest/50 hover:bg-lime-soft/65",
                )}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-card text-forest shadow-[0_1px_2px_rgba(13,33,55,0.06)] ring-1 ring-forest/10">
                  <Icon name="upload" className="h-5 w-5" />
                </span>
                <p className="mt-3.5 text-[15.5px] font-semibold leading-tight text-ink">
                  Seret file ke sini, atau{" "}
                  <span className="font-semibold text-forest underline decoration-forest/35 decoration-1 underline-offset-4">
                    pilih file
                  </span>
                </p>
                <p className="mt-1.5 text-[11.5px] text-muted">
                  PDF · foto/scan JPG/PNG/WebP (OCR) · Word DOC/DOCX · Excel XLS/XLSX
                </p>
                {ingesting ? (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-xl bg-card/95 text-[13px] font-medium text-ink">
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-forest/25 border-t-forest" />
                    {ingestStage}
                  </div>
                ) : null}
              </div>
            )}
            {isDemoWorkspace || samplesOpen ? (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-[11.5px] text-muted">
                  {isDemoWorkspace
                    ? lastUpload ? "Coba contoh lain:" : "Coba contoh:"
                    : "Contoh uji (akan masuk ke buku besar aktif):"}
                </span>
                {SAMPLE_FILES.map((sample) => (
                  <button
                    key={sample.filename}
                    type="button"
                    disabled={ingesting}
                    title={`Unggah contoh ${sample.filename}`}
                    onClick={() => void ingestSampleFile(sample)}
                    className="inline-flex min-h-9 cursor-pointer items-center rounded-sm px-0.5 text-[11.5px] font-normal text-muted underline decoration-line-strong/70 underline-offset-[3px] transition-colors hover:text-forest hover:decoration-forest/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-7"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setSamplesOpen(true)}
                  className="cursor-pointer text-[11.5px] text-muted underline decoration-line-strong/70 underline-offset-[3px] hover:text-ink"
                >
                  Tampilkan contoh uji (akan menulis ke buku besar ini)
                </button>
              </div>
            )}

            <div
              className={cx(
                "mt-3 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] leading-relaxed text-muted/85",
                fillHeight && "mb-5",
              )}
            >
              <span>
                File dibaca di browser; halaman pindai/gambar dikirim ke /llm/ocr untuk OCR dan tidak disimpan. Hasil
                ekstraksi dikirim ke API Go untuk diproses.
              </span>
              <span>Diproses sekali, idempoten per baris.</span>
            </div>

        <div className={cx("border-t border-line pt-5", fillHeight ? "mt-auto" : "mt-5")}>
          <Kicker className="text-[10.5px] uppercase tracking-[0.08em]">Agen</Kicker>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
            Empat langkah tetap. Tidak ada angka tanpa sumber; kalau ragu, keyakinan turun dan draf menunggu Anda.
          </p>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <span className="inline-flex items-baseline gap-1.5">
              <span className="tnum text-[20px] font-semibold leading-none text-ink">
                <CountStat key={`ready-${unprocessed}`} value={unprocessed} />
              </span>
              <span className="text-[11.5px] text-muted">siap diproses</span>
            </span>
            <span className="inline-flex items-baseline gap-1.5">
              <span
                className={cx(
                  "tnum text-[20px] font-semibold leading-none",
                  pending > 0 ? "text-amber-ink" : "text-ink-soft",
                )}
              >
                <CountStat key={`pending-${pending}`} value={pending} />
              </span>
              <span className="text-[11.5px] text-muted">menunggu Anda</span>
            </span>
          </div>

          {running ? (
            <div className="mt-4">{stepsList}</div>
          ) : (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setDetailsOpen((v) => !v)}
                aria-expanded={detailsOpen}
                aria-controls="agent-step-details"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md py-1.5 text-left text-[11.5px] font-medium text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
              >
                <span>{runResult ? "4 langkah selesai · detail & aturan otomatis" : "4 langkah agen & aturan otomatis"}</span>
                <Icon
                  name="chevron-right"
                  className={cx("h-3 w-3 shrink-0 transition-transform", detailsOpen && "rotate-90")}
                />
              </button>
              {detailsOpen ? (
                <div id="agent-step-details" className="mt-2">
                  {stepsList}
                  <p className="mt-3 text-[11px] leading-relaxed text-muted">
                    Aturan otomatis: nominal ≤ {approvalLimit !== undefined ? formatIDR(approvalLimit) : "Rp1.000.000"} dan
                    keyakinan ≥ {autoPostConfidence !== undefined ? Math.round(autoPostConfidence * 100) : 90}%. Selain
                    itu, draf menunggu Anda di halaman Persetujuan.
                  </p>
                </div>
              ) : null}
            </div>
          )}

          {runResult ? (
            <div
              data-slot="agent-summary"
              className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-mint-line bg-mint px-3.5 py-3 text-[12.5px] text-mint-ink"
            >
              <span className="flex items-center gap-2 font-semibold">
                <Icon name="check-circle" className="h-4 w-4 shrink-0" />
                {runResult.drafts_created > 0
                  ? `${runResult.drafts_created} jurnal disusun · ${runResult.auto_posted} otomatis · ${runResult.pending_approval} menunggu`
                  : "Tidak ada baris baru untuk diproses"}
              </span>
              <button
                type="button"
                onClick={onShowResult}
                className="inline-flex cursor-pointer items-center gap-0.5 text-[11.5px] font-semibold text-mint-ink underline decoration-mint-ink/35 underline-offset-2 hover:decoration-mint-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
              >
                Lihat hasil
                <Icon name="chevron-right" className="h-3 w-3" />
              </button>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              onClick={handleRun}
              disabled={ingesting || unprocessed === 0 || running}
              loading={running}
              icon={unprocessed === 0 ? undefined : "zap"}
              variant={unprocessed === 0 ? "ghost" : "primary"}
              className={cx("flex-1", unprocessed === 0 && "text-muted")}
              size="lg"
            >
              {running
                ? "Agen sedang bekerja…"
                : unprocessed === 0
                  ? "Semua baris sudah diproses"
                  : `Jalankan agen · ${unprocessed} baris`}
            </Button>
          </div>
        </div>
      </Card>
    </section>
  );
}
