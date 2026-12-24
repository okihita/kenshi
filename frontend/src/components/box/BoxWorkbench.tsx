"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, Card, SectionTitle, cx } from "@/components/ui";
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
import { sendJSON } from "@/lib/api";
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
      const summary = summarizeUpload({
        filename: res.document.filename,
        format: extraction.format,
        rowCount: res.items.length,
        warnings: extraction.warnings,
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
                  "group relative mt-5 flex min-h-[201px] w-full cursor-pointer flex-col items-center justify-center rounded-lg border px-6 py-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 disabled:cursor-wait",
                  dragActive
                    ? "border-forest bg-lime-soft"
                    : "border-line bg-card hover:border-forest/40 hover:bg-paper/40",
                )}
              >
                <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-line bg-paper/60 text-forest">
                  <Icon name="file-text" className="h-5 w-5" />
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
                <span data-slot="upload-file-meta" className="mt-1 block text-[12px] text-muted">
                  <span className="font-medium text-forest">{lastUpload.formatLabel}</span> · {lastUpload.rowCount} baris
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
                  className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-card px-3 text-[12px] font-medium text-ink transition-colors group-hover:border-forest/35 group-hover:bg-paper/60"
                >
                  <Icon name="upload" className="h-3.5 w-3.5 text-forest" />
                  Unggah file lain
                </span>
                {ingesting ? (
                  <span className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg bg-card/95 text-[13px] font-medium text-ink">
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
                  "group relative mt-5 flex min-h-[201px] cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35",
                  dragActive
                    ? "border-forest bg-lime-soft"
                    : "border-line-strong bg-paper/50 hover:border-forest/40 hover:bg-paper",
                )}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-card text-forest">
                  <Icon name="upload" className="h-5 w-5" />
                </span>
                <p className="mt-3.5 text-[15px] font-semibold leading-tight text-ink">
                  Seret file ke sini, atau{" "}
                  <span className="font-semibold text-forest underline decoration-forest/40 decoration-2 underline-offset-4">
                    pilih file
                  </span>
                </p>
                <p className="mt-1.5 text-[12px] text-muted">
                  PDF · foto/scan JPG/PNG/WebP (OCR) · Word DOC/DOCX · Excel XLS/XLSX
                </p>
                {ingesting ? (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg bg-card/95 text-[13px] font-medium text-ink">
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-forest/25 border-t-forest" />
                    {ingestStage}
                  </div>
                ) : null}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11.5px] text-muted">{lastUpload ? "Coba contoh lain:" : "Coba contoh:"}</span>
              {SAMPLE_FILES.map((sample) => (
                <button
                  key={sample.filename}
                  type="button"
                  disabled={ingesting}
                  title={`Unggah contoh ${sample.filename}`}
                  onClick={() => void ingestSampleFile(sample)}
                  className="cursor-pointer rounded-md border border-line bg-paper/50 px-2.5 py-1 text-[11.5px] font-medium text-ink transition-colors hover:border-forest/35 hover:bg-card active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sample.label}
                </button>
              ))}
            </div>

        <div className={cx("mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-4 text-[11.5px] text-muted", fillHeight && "mb-5")}>
          <span className="inline-flex items-center gap-1.5">
            <Icon name="shield" className="h-3.5 w-3.5 text-forest" />
            Mode demo: file dibaca di browser; halaman pindai/gambar dikirim ke /llm/ocr untuk OCR dan tidak disimpan.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Icon name="clock" className="h-3.5 w-3.5" />
            Diproses sekali, idempoten per baris.
          </span>
        </div>

        <div className={cx("border-t border-line pt-5", fillHeight ? "mt-auto" : "mt-5")}>
          <SectionTitle>Agen</SectionTitle>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
            Empat langkah tetap. Tidak ada angka tanpa sumber; kalau ragu, keyakinan turun dan draf menunggu Anda.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
            <div className="bg-paper/50 px-3.5 py-3">
              <p className="text-[11px] font-medium text-muted">Siap diproses</p>
              <p className="tnum mt-1.5 text-[24px] font-semibold leading-none text-ink">
                <CountStat key={`ready-${unprocessed}`} value={unprocessed} />
              </p>
              <p className="mt-1 text-[11px] text-muted">baris belum masuk jurnal</p>
            </div>
            <div className="bg-paper/50 px-3.5 py-3">
              <p className="text-[11px] font-medium text-muted">Menunggu Anda</p>
              <p className="tnum mt-1.5 text-[24px] font-semibold leading-none text-amber-ink">
                <CountStat key={`pending-${pending}`} value={pending} />
              </p>
              <p className="mt-1 text-[11px] text-muted">draf perlu persetujuan</p>
            </div>
          </div>

          {running ? (
            <div className="mt-4">{stepsList}</div>
          ) : (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setDetailsOpen((v) => !v)}
                aria-expanded={detailsOpen}
                aria-controls="agent-step-details"
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-line bg-paper/35 px-3 py-2.5 text-left text-[12px] font-medium text-ink transition-colors hover:border-forest/30 hover:bg-paper/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
              >
                <span>{runResult ? "4 langkah selesai · detail & aturan otomatis" : "4 langkah agen & aturan otomatis"}</span>
                <Icon
                  name="chevron-right"
                  className={cx("h-3.5 w-3.5 shrink-0 text-muted transition-transform", detailsOpen && "rotate-90")}
                />
              </button>
              {detailsOpen ? (
                <div id="agent-step-details" className="mt-3">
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
              icon="zap"
              variant={unprocessed === 0 ? "secondary" : "primary"}
              className="flex-1"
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
