"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorBox,
  Input,
  Kicker,
  PageHeader,
  SectionTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
  buttonStyles,
  cx,
} from "@/components/ui";
import CountStat from "@/components/reactbits/CountStat";
import RubberSegment from "@/components/reactbits/RubberSegment";
import StatusMark from "@/components/reactbits/StatusMark";
import { Pagination } from "@/components/Pagination";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { docKindTone, kindLabel } from "@/lib/labels";
import {
  DEFAULT_DOC_PAGE_SIZE,
  DOC_PAGE_SIZES,
  DOC_SORTS,
  DOC_SORT_LABELS,
  documentKinds,
  sliceDocuments,
  type DocPageSize,
  type DocSort,
} from "@/lib/documents";
import {
  DOCUMENT_ACCEPT,
  extractDocumentFile,
  isSupportedDocumentFilename,
} from "@/lib/document-intake";
import { summarizeUpload, type UploadSummary } from "@/lib/upload-summary";
import {
  DEFAULT_ROW_PAGE_SIZE,
  ROW_PAGE_SIZES,
  ROW_STATUS_FILTERS,
  ROW_STATUS_LABELS,
  sliceRows,
  type RowPageSize,
  type RowStatusFilter,
} from "@/lib/rows";
import { sendJSON } from "@/lib/api";
import type { Document, IngestResult, Overview, RunResult, SourceItem } from "@/lib/api";

const NO_DOCUMENTS: Document[] = [];
const NO_ITEMS: SourceItem[] = [];

const SAMPLES: Array<{ label: string; filename: string; hint: string; content: string }> = [
  {
    label: "Mutasi bank",
    filename: "mutasi-bca-des-2026.csv",
    hint: "4 baris bank",
    content: `tanggal;keterangan;mutasi
2026-12-02;SETTLEMENT GOFOOD 1201;4.500.000
2026-12-05;TRANSFER KE UD BIJI KOPI GAYO 1205;-9.900.000
2026-12-09;SEWA RUKO JL BRAGA DES;-7.500.000
2026-12-12;TRANSFER KE ANDI 0921;-250.000`,
  },
  {
    label: "Tagihan vendor",
    filename: "invoice-biji-kopi-1205.txt",
    hint: "dicocokkan ke bank",
    content: `vendor: UD Biji Kopi Gayo
invoice_no: INV-BBG-1205
date: 2026-12-05
total: Rp 9.900.000
description: Pembelian biji kopi Arabika Gayo 50 kg`,
  },
  {
    label: "Faktur + PPN",
    filename: "faktur-kantor-des.txt",
    hint: "PPN Keluaran",
    content: `customer: PT Kopi Kantor
invoice_no: INV-KK-1202
tanggal: 2026-12-02
total: Rp 27.500.000
ppn: Rp 3.025.000
deskripsi: Paket kopi kantor Desember`,
  },
];

const SAMPLE_FILES = [
  { label: "Invoice PDF", filename: "invoice-kusut.pdf", path: "/samples/invoice-kusut.pdf" },
  { label: "Mutasi PDF", filename: "mutasi-bank-tabel.pdf", path: "/samples/mutasi-bank-tabel.pdf" },
  { label: "Struk pindai (OCR)", filename: "struk-scan-keriput.pdf", path: "/samples/struk-scan-keriput.pdf" },
];

const AGENT_STEPS = [
  { label: "Membaca dokumen", detail: "Tanggal, nominal, arah transaksi" },
  { label: "Mengklasifikasi transaksi", detail: "Aturan kata kunci → akun" },
  { label: "Mencocokkan invoice ↔ bank", detail: "Nominal, arah, tanggal, referensi" },
  { label: "Menyusun draf jurnal", detail: "Baris debit-kredit, sumber, keyakinan" },
];

export default function BoxPage() {
  const toast = useToast();
  const docsApi = useApi<{ documents: Document[] }>("/api/documents");
  const itemsApi = useApi<{ items: SourceItem[] }>("/api/source-items?limit=200");
  const overviewApi = useApi<Overview>("/api/overview");

  const [mode, setMode] = useState<"file" | "text">("file");
  const [dragActive, setDragActive] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [ingestStage, setIngestStage] = useState("Membaca dokumen…");
  // Session-only receipt for the last successful file upload: replaces the
  // dropzone with a compact file card until another file/paste replaces it.
  const [lastUpload, setLastUpload] = useState<UploadSummary | null>(null);
  const [filename, setFilename] = useState("");
  const [content, setContent] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState(0);
  const [runResult, setRunResult] = useState<RunResult | null>(null);

  // Document library: search, kind filter, sort, pagination and open document
  // are reflected in the URL (?docQ=…&docKind=…&docSort=…&docPage=…&docPer=…&doc=DOC-…)
  // so a reload / shared link restores the exact view.
  const [docQuery, setDocQuery] = useState("");
  const [docKind, setDocKind] = useState("all");
  const [docSort, setDocSort] = useState<DocSort>("newest");
  const [docPage, setDocPage] = useState(1);
  const [docPer, setDocPer] = useState<DocPageSize>(DEFAULT_DOC_PAGE_SIZE);
  const [docDetailId, setDocDetailId] = useState<string | null>(null);
  const [docUrlRestored, setDocUrlRestored] = useState(false);
  const docSearchRef = useRef<HTMLInputElement>(null);

  // Parsed rows ("Baris terbaca") pagination + status filter, also URL-driven
  // (?rowStatus=…&rowPage=…&rowPer=…).
  const [rowStatus, setRowStatus] = useState<RowStatusFilter>("all");
  const [rowPage, setRowPage] = useState(1);
  const [rowPer, setRowPer] = useState<RowPageSize>(DEFAULT_ROW_PAGE_SIZE);

  const overview = overviewApi.data;
  const unprocessed = overview?.unprocessed_items ?? 0;
  const pending = overview?.pending_count ?? 0;
  const documents = useMemo(() => docsApi.data?.documents ?? NO_DOCUMENTS, [docsApi.data]);
  const items = useMemo(() => itemsApi.data?.items ?? NO_ITEMS, [itemsApi.data]);
  const docKinds = useMemo(() => documentKinds(documents), [documents]);
  // Keep a restored kind until the documents arrive, then fall back to "all"
  // if it no longer exists (e.g. stale shared link after a demo reset).
  const activeDocKind =
    docKind === "all" || docKinds.length === 0 || docKinds.some((k) => k.kind === docKind) ? docKind : "all";
  const docLibrary = useMemo(
    () =>
      sliceDocuments(documents, {
        query: docQuery,
        kind: activeDocKind,
        sort: docSort,
        page: docPage,
        pageSize: docPer,
      }),
    [documents, docQuery, activeDocKind, docSort, docPage, docPer],
  );
  const hasDocFilters = docQuery.trim() !== "" || activeDocKind !== "all";
  const rowLibrary = useMemo(
    () =>
      sliceRows(items, {
        status: rowStatus,
        page: rowPage,
        pageSize: rowPer,
      }),
    [items, rowStatus, rowPage, rowPer],
  );
  const hasRowFilter = rowStatus !== "all";
  const docDetail = docDetailId ? (documents.find((d) => d.id === docDetailId) ?? null) : null;
  const docItems = docDetail ? items.filter((it) => it.document_id === docDetail.id) : [];

  // Restore the library view from the URL after mount (localStorage-safe timer,
  // same pattern as other client-only restores; SSR keeps the defaults).
  useEffect(() => {
    const id = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const query = params.get("docQ");
      if (query) setDocQuery(query);
      const kind = params.get("docKind");
      if (kind) setDocKind(kind);
      const sort = params.get("docSort");
      if (sort && (DOC_SORTS as readonly string[]).includes(sort)) setDocSort(sort as DocSort);
      const per = Number(params.get("docPer"));
      if ((DOC_PAGE_SIZES as readonly number[]).includes(per)) setDocPer(per as DocPageSize);
      const page = Number(params.get("docPage"));
      if (Number.isFinite(page) && page >= 1) setDocPage(Math.trunc(page));
      const doc = params.get("doc");
      if (doc) setDocDetailId(doc);
      const rStatus = params.get("rowStatus");
      if (rStatus && (ROW_STATUS_FILTERS as readonly string[]).includes(rStatus)) {
        setRowStatus(rStatus as RowStatusFilter);
      }
      const rPer = Number(params.get("rowPer"));
      if ((ROW_PAGE_SIZES as readonly number[]).includes(rPer)) setRowPer(rPer as RowPageSize);
      const rPage = Number(params.get("rowPage"));
      if (Number.isFinite(rPage) && rPage >= 1) setRowPage(Math.trunc(rPage));
      setDocUrlRestored(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  // Keep the page state in range when filtering shrinks the result set or a
  // deep-linked page is past the last page.
  useEffect(() => {
    if (!docUrlRestored || !docsApi.data || docPage === docLibrary.page) return;
    const id = window.setTimeout(() => setDocPage(docLibrary.page), 0);
    return () => window.clearTimeout(id);
  }, [docUrlRestored, docsApi.data, docPage, docLibrary.page]);

  useEffect(() => {
    if (!docUrlRestored || !itemsApi.data || rowPage === rowLibrary.page) return;
    const id = window.setTimeout(() => setRowPage(rowLibrary.page), 0);
    return () => window.clearTimeout(id);
  }, [docUrlRestored, itemsApi.data, rowPage, rowLibrary.page]);

  // A stale ?doc= id (after a reset, say) shouldn't keep an empty drawer linked.
  useEffect(() => {
    if (!docUrlRestored || !docsApi.data || !docDetailId) return;
    if (documents.some((d) => d.id === docDetailId)) return;
    const id = window.setTimeout(() => setDocDetailId(null), 0);
    return () => window.clearTimeout(id);
  }, [docUrlRestored, docsApi.data, docDetailId, documents]);

  // Mirror the library state into the URL (replaceState keeps Next's router
  // state and avoids polluting history while typing / paging).
  useEffect(() => {
    if (!docUrlRestored || !docsApi.data) return;
    const params = new URLSearchParams(window.location.search);
    const query = docQuery.trim();
    if (query) params.set("docQ", query);
    else params.delete("docQ");
    if (activeDocKind !== "all") params.set("docKind", activeDocKind);
    else params.delete("docKind");
    if (docSort !== "newest") params.set("docSort", docSort);
    else params.delete("docSort");
    if (docPer !== DEFAULT_DOC_PAGE_SIZE) params.set("docPer", String(docPer));
    else params.delete("docPer");
    if (docLibrary.page > 1) params.set("docPage", String(docLibrary.page));
    else params.delete("docPage");
    if (docDetailId) params.set("doc", docDetailId);
    else params.delete("doc");
    const qs = params.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(window.history.state, "", next);
  }, [docUrlRestored, docsApi.data, docQuery, activeDocKind, docSort, docPer, docLibrary.page, docDetailId]);

  // Mirror parsed-row pagination into the URL too (separate effect so row
  // paging doesn't re-run the document library effect).
  useEffect(() => {
    if (!docUrlRestored || !itemsApi.data) return;
    const params = new URLSearchParams(window.location.search);
    if (rowStatus !== "all") params.set("rowStatus", rowStatus);
    else params.delete("rowStatus");
    if (rowPer !== DEFAULT_ROW_PAGE_SIZE) params.set("rowPer", String(rowPer));
    else params.delete("rowPer");
    if (rowLibrary.page > 1) params.set("rowPage", String(rowLibrary.page));
    else params.delete("rowPage");
    const qs = params.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(window.history.state, "", next);
  }, [docUrlRestored, itemsApi.data, rowStatus, rowPer, rowLibrary.page]);

  const changeRowStatus = (value: string) => {
    if ((ROW_STATUS_FILTERS as readonly string[]).includes(value)) setRowStatus(value as RowStatusFilter);
    setRowPage(1);
  };
  const changeRowPer = (value: string) => {
    const size = Number(value);
    if ((ROW_PAGE_SIZES as readonly number[]).includes(size)) setRowPer(size as RowPageSize);
    setRowPage(1);
  };

  const changeDocQuery = (value: string) => {
    setDocQuery(value);
    setDocPage(1);
  };
  const changeDocKind = (value: string) => {
    setDocKind(value);
    setDocPage(1);
  };
  const changeDocSort = (value: string) => {
    if ((DOC_SORTS as readonly string[]).includes(value)) setDocSort(value as DocSort);
    setDocPage(1);
  };
  const changeDocPer = (value: string) => {
    const size = Number(value);
    if ((DOC_PAGE_SIZES as readonly number[]).includes(size)) setDocPer(size as DocPageSize);
    setDocPage(1);
  };
  const resetDocFilters = () => {
    setDocQuery("");
    setDocKind("all");
    setDocPage(1);
  };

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
      setRunResult(null);
      // Make the newly ingested document visible immediately: newest first,
      // page 1, with any search/kind filter cleared.
      setDocQuery("");
      setDocKind("all");
      setDocSort("newest");
      setDocPage(1);
      setRowStatus("all");
      setRowPer(DEFAULT_ROW_PAGE_SIZE);
      setRowPage(1);
      notifyDataChanged();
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
      const file = new File([blob], sample.filename, { type: "application/pdf" });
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

  const ingestText = async () => {
    if (!filename.trim() || !content.trim()) return;
    setIngesting(true);
    try {
      const res = await sendJSON<IngestResult>("/api/documents", "POST", { filename: filename.trim(), content });
      toast.push({
        tone: "success",
        title: "Dokumen masuk ke AI Box",
        description: `${res.document.filename} · ${res.items.length} baris siap diproses.`,
      });
      setFilename("");
      setContent("");
      setLastUpload(null);
      setRunResult(null);
      setDocQuery("");
      setDocKind("all");
      setDocSort("newest");
      setDocPage(1);
      setRowStatus("all");
      setRowPer(DEFAULT_ROW_PAGE_SIZE);
      setRowPage(1);
      notifyDataChanged();
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal membaca dokumen",
        description: e instanceof Error ? e.message : "Terjadi kesalahan saat membaca dokumen.",
      });
    } finally {
      setIngesting(false);
    }
  };

  const onPickFile = (file: File | undefined | null) => {
    if (!file) return;
    if (!isSupportedDocumentFilename(file.name)) {
      toast.push({
        tone: "error",
        title: "Format belum didukung",
        description: "Gunakan PDF, DOC/DOCX, XLS/XLSX, gambar PNG/JPG/WebP, CSV, TXT, atau JSON.",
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
      setRunResult(res);
      toast.push({
        tone: "success",
        title: "Agen selesai menyusun jurnal",
        description: `${res.drafts_created} jurnal dibuat · ${res.auto_posted} otomatis · ${res.pending_approval} menunggu persetujuan · ${res.matched} cocok.`,
      });
      notifyDataChanged();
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

  return (
    <div>
      <PageHeader
        title="AI Box"
        description="Masukkan mutasi bank, tagihan vendor, atau faktur. Agen membaca, mencocokkan, lalu menyiapkan draf jurnal dengan sumber angka dan tingkat keyakinan."
        actions={
          <Link href="/review" className={buttonStyles("secondary", "md")}>
            <Icon name="check-circle" className="h-4 w-4" />
            {pending > 0 ? `Tinjau ${pending} draf` : "Lihat persetujuan"}
          </Link>
        }
      />

      <div className="grid grid-cols-12 gap-4">
        {/* -------------------------------------------------------- Intake */}
        <Card className="col-span-12 p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <SectionTitle>Masukkan dokumen</SectionTitle>
              <p className="mt-1 text-[12px] text-muted">
                Satu dokumen bisa berisi banyak baris. Baris dibaca sekali, lalu diproses agen.
              </p>
            </div>
            <RubberSegment
              items={[
                { value: "file", label: "Unggah file" },
                { value: "text", label: "Tempel teks" },
              ]}
              value={mode}
              onChange={(v) => setMode(v === "text" ? "text" : "file")}
              size="sm"
              trackColor="#e3e8e7"
              thumbColor="#ffffff"
              textColor="#56677a"
              activeTextColor="#0d2137"
              radius={8}
              className="shrink-0"
              aria-label="Mode masukan dokumen"
            />
          </div>

          {mode === "file" ? (
            <>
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
                    "group relative mt-5 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35",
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
                    PDF · Word DOC/DOCX · Excel XLS/XLSX · gambar PNG/JPG/WebP (OCR) · CSV, TXT, JSON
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
            </>
          ) : (
            <div className="mt-5 space-y-4">
              <div>
                <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                  <Icon name="file-text" className="h-3.5 w-3.5" />
                  Dokumen contoh
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {SAMPLES.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => {
                        setFilename(s.filename);
                        setContent(s.content);
                      }}
                      className="cursor-pointer rounded-lg border border-line bg-paper/50 px-3 py-2.5 text-left transition-colors hover:border-forest/35 hover:bg-card active:translate-y-px"
                      title={s.hint}
                    >
                      <span className="block text-[12px] font-medium text-ink">{s.label}</span>
                      <span className="mt-0.5 block font-mono text-[10.5px] text-muted">{s.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="doc-filename" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Nama file
                </label>
                <Input
                  id="doc-filename"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  placeholder="mis. mutasi-bca-des-2026.csv"
                  className="h-10 font-mono text-[12.5px] placeholder:font-sans"
                />
              </div>
              <div>
                <label htmlFor="doc-content" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Isi dokumen
                </label>
                <Textarea
                  id="doc-content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={7}
                  spellCheck={false}
                  placeholder={"tanggal;keterangan;mutasi\n2026-12-02;SETTLEMENT GOFOOD 1201;4.500.000\n...\n\natau:\nvendor: UD Biji Kopi Gayo\ntotal: Rp 9.900.000"}
                  className="resize-y font-mono text-[12px]"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11.5px] text-muted">
                  {content.trim() ? `${content.trim().split("\n").filter((l) => l.trim()).length} baris teks` : "Pilih contoh atau tempel isi dokumen."}
                </span>
                <Button
                  onClick={ingestText}
                  disabled={!filename.trim() || !content.trim()}
                  loading={ingesting}
                  icon="inbox"
                >
                  Masukkan ke AI Box
                </Button>
              </div>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-4 text-[11.5px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="shield" className="h-3.5 w-3.5 text-forest" />
              Mode demo: file dibaca di browser; halaman pindai/gambar dikirim ke /llm/ocr untuk OCR dan tidak disimpan.
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Icon name="clock" className="h-3.5 w-3.5" />
              Diproses sekali, idempoten per baris.
            </span>
          </div>
        </Card>

        {/* --------------------------------------------------------- Agent */}
        <Card className="col-span-12 p-5 sm:p-6 xl:col-span-5">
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

          <ul className="mt-4 divide-y divide-line/70 border-y border-line">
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

          {runResult ? (
            <div className="mt-4 rounded-lg border border-mint-line bg-mint p-4">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-mint-ink">
                <Icon name="check-circle" className="h-4 w-4" />
                {runResult.drafts_created > 0
                  ? `${runResult.drafts_created} jurnal disusun dari ${runResult.processed_items} baris`
                  : "Tidak ada baris baru untuk diproses"}
              </div>
              <div className="tnum mt-3 grid grid-cols-3 gap-2 border-t border-mint-line pt-3">
                <div>
                  <p className="text-[22px] font-semibold leading-none text-mint-ink">
                    <CountStat key={`auto-${runResult.auto_posted}-${runResult.processed_items}`} value={runResult.auto_posted} />
                  </p>
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">otomatis diposting</p>
                </div>
                <div>
                  <p className="text-[22px] font-semibold leading-none text-mint-ink">
                    <CountStat key={`pend-${runResult.pending_approval}-${runResult.processed_items}`} value={runResult.pending_approval} />
                  </p>
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">menunggu persetujuan</p>
                </div>
                <div>
                  <p className="text-[22px] font-semibold leading-none text-mint-ink">
                    <CountStat key={`match-${runResult.matched}-${runResult.processed_items}`} value={runResult.matched} />
                  </p>
                  <p className="mt-1 text-[10.5px] leading-tight text-mint-ink/75">cocok dengan dokumen</p>
                </div>
              </div>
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
            {runResult && runResult.pending_approval > 0 ? (
              <Link href="/review" className={buttonStyles("outline", "lg")}>
                Tinjau draf
                <Icon name="arrow-right" className="h-4 w-4" />
              </Link>
            ) : null}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            Aturan otomatis: nominal ≤{" "}
            {overview?.company ? formatIDR(overview.company.approval_limit) : "Rp1.000.000"} dan keyakinan ≥{" "}
            {overview?.company ? Math.round(overview.company.auto_post_confidence * 100) : 90}%. Selain itu, draf menunggu
            Anda di halaman Persetujuan.
          </p>
        </Card>

        {/* ----------------------------------------------------- Documents */}
        <Card className="col-span-12 p-5 sm:p-6 xl:col-span-5">
          <SectionTitle
            aside={
              <Badge tone="neutral">
                {hasDocFilters && documents.length > 0
                  ? `${docLibrary.total} dari ${documents.length} dokumen`
                  : `${documents.length} dokumen`}
              </Badge>
            }
          >
            Dokumen di AI Box
          </SectionTitle>
          {docsApi.error ? (
            <ErrorBox message={docsApi.error} onRetry={docsApi.reload} />
          ) : !docUrlRestored || (docsApi.loading && !docsApi.data) ? (
            <div className="mt-4 space-y-2.5">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-[54px] rounded-lg" />
              ))}
            </div>
          ) : documents.length === 0 ? (
            <EmptyState
              className="mt-4 border-0 bg-transparent py-8"
              title="Belum ada dokumen"
              description="Unggah file pertama Anda di sebelah kiri."
            />
          ) : (
            <>
              <div className="mt-3 space-y-2">
                <div className="relative">
                  <label htmlFor="doc-search" className="sr-only">
                    Cari dokumen
                  </label>
                  <Icon
                    name="search"
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  />
                  <Input
                    ref={docSearchRef}
                    id="doc-search"
                    type="search"
                    value={docQuery}
                    onChange={(e) => changeDocQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && docQuery) {
                        e.preventDefault();
                        changeDocQuery("");
                      }
                    }}
                    placeholder="Cari nama, ID, atau jenis…"
                    autoComplete="off"
                    spellCheck={false}
                    className="h-9 pl-8 pr-8 text-[12.5px] placeholder:text-[12px] [&::-webkit-search-cancel-button]:hidden"
                  />
                  {docQuery ? (
                    <button
                      type="button"
                      aria-label="Hapus pencarian dokumen"
                      title="Hapus pencarian"
                      onClick={() => {
                        changeDocQuery("");
                        docSearchRef.current?.focus();
                      }}
                      className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
                    >
                      <Icon name="x" className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Select value={activeDocKind} onValueChange={changeDocKind}>
                    <SelectTrigger
                      size="sm"
                      aria-label="Filter jenis dokumen"
                      className="h-9 min-w-0 px-2.5 text-[12px]"
                    >
                      <SelectValue placeholder="Semua jenis" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Semua jenis</SelectItem>
                      {docKinds.map((k) => (
                        <SelectItem key={k.kind} value={k.kind}>
                          {k.label} ({k.count})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={docSort} onValueChange={changeDocSort}>
                    <SelectTrigger size="sm" aria-label="Urutkan dokumen" className="h-9 min-w-0 px-2.5 text-[12px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DOC_SORTS.map((sort) => (
                        <SelectItem key={sort} value={sort}>
                          {DOC_SORT_LABELS[sort]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {docLibrary.total === 0 ? (
                <EmptyState
                  className="mt-3 border-0 bg-transparent py-8"
                  icon="search"
                  title="Tidak ada dokumen yang cocok"
                  description="Ubah kata kunci atau hapus filter untuk melihat semua dokumen di AI Box."
                  action={
                    <Button variant="secondary" size="sm" onClick={resetDocFilters}>
                      Hapus filter
                    </Button>
                  }
                />
              ) : (
                <>
                  <ul className="mt-2 divide-y divide-line" aria-label="Daftar dokumen di AI Box">
                    {docLibrary.items.map((d) => (
                      <li key={d.id}>
                        <button
                          type="button"
                          onClick={() => setDocDetailId(d.id)}
                          aria-label={`Buka dokumen ${d.filename}`}
                          className={cx(
                            "group flex w-full cursor-pointer items-center gap-3 rounded-md px-1 py-2.5 text-left transition-colors hover:bg-paper/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35",
                            docDetailId === d.id && "bg-paper",
                          )}
                        >
                          <span
                            className={cx(
                              "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border",
                              docKindTone(d.kind) === "sky"
                                ? "border-sky-line bg-sky-soft text-sky-ink"
                                : docKindTone(d.kind) === "violet"
                                  ? "border-violet-line bg-violet-soft text-violet-ink"
                                  : docKindTone(d.kind) === "amber"
                                    ? "border-amber-line bg-amber-soft text-amber-ink"
                                    : "border-line bg-paper text-ink-soft",
                            )}
                          >
                            <Icon
                              name={d.kind === "bank_statement" ? "bank" : d.kind === "sales_invoice" ? "receipt" : "file-text"}
                              className="h-4 w-4"
                            />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className="block truncate font-mono text-[12px] font-medium text-ink"
                              title={d.filename}
                            >
                              {d.filename}
                            </span>
                            <span
                              className="mt-0.5 block truncate text-[11.5px] text-muted"
                              title={`${kindLabel(d.kind)} · ${d.item_count} baris · ${formatDateTime(d.uploaded_at)}`}
                            >
                              {kindLabel(d.kind)} · {d.item_count} baris · {formatDate(d.uploaded_at)}
                            </span>
                          </span>
                          <span className="hidden font-mono text-[10.5px] text-muted 2xl:inline">{d.id}</span>
                          <Icon
                            name="chevron-right"
                            className="h-4 w-4 shrink-0 text-muted/40 transition group-hover:text-forest"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 border-t border-line pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                      <p
                        aria-live="polite"
                        data-slot="doc-range"
                        className="text-[11.5px] leading-relaxed text-muted"
                      >
                        Menampilkan {docLibrary.start}–{docLibrary.end} dari {docLibrary.total} dokumen
                      </p>
                      {documents.length > DOC_PAGE_SIZES[0] ? (
                        <Select value={String(docPer)} onValueChange={changeDocPer}>
                          <SelectTrigger
                            size="sm"
                            aria-label="Dokumen per halaman"
                            className="h-8 w-[124px] shrink-0 px-2 text-[11.5px]"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {DOC_PAGE_SIZES.map((size) => (
                              <SelectItem key={size} value={String(size)}>
                                {size} per halaman
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : null}
                    </div>
                    <Pagination
                      page={docLibrary.page}
                      pageCount={docLibrary.pageCount}
                      onPageChange={setDocPage}
                      label="Paginasi dokumen"
                      className="mt-2.5"
                    />
                  </div>
                </>
              )}
            </>
          )}
        </Card>

        {/* --------------------------------------------------- Parsed rows */}
        <Card className="col-span-12 p-5 sm:p-6 xl:col-span-7">
          <SectionTitle
            aside={
              <span className="flex items-center gap-2">
                <Badge tone="amber" dot>
                  {unprocessed} belum diproses
                </Badge>
                <Badge tone="neutral">
                  {hasRowFilter ? `${rowLibrary.total} dari ${items.length} baris` : `${items.length} baris terbaru`}
                </Badge>
              </span>
            }
          >
            Baris terbaca
          </SectionTitle>
          <p className="mt-1 text-[12px] text-muted">
            Yang dibaca agen dari dokumen Anda — persis seperti aslinya, sebelum dijadikan jurnal.
          </p>

          {itemsApi.error ? (
            <ErrorBox message={itemsApi.error} onRetry={itemsApi.reload} />
          ) : itemsApi.loading && !itemsApi.data ? (
            <div className="mt-4 space-y-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-10 rounded-lg" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState className="mt-4 border-0 bg-transparent py-8" title="Belum ada baris" description="Baris akan muncul setelah dokumen masuk ke AI Box." />
          ) : (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <Select value={rowStatus} onValueChange={changeRowStatus}>
                  <SelectTrigger
                    size="sm"
                    aria-label="Filter status baris"
                    className="h-9 w-full px-2.5 text-[12px] sm:w-[150px]"
                  >
                    <SelectValue placeholder="Semua status" />
                  </SelectTrigger>
                  <SelectContent>
                    {ROW_STATUS_FILTERS.map((status) => (
                      <SelectItem key={status} value={status}>
                        {ROW_STATUS_LABELS[status]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={String(rowPer)} onValueChange={changeRowPer}>
                  <SelectTrigger
                    size="sm"
                    aria-label="Baris per halaman"
                    className="h-9 w-full px-2.5 text-[12px] sm:w-[140px]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROW_PAGE_SIZES.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size} per halaman
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p data-slot="row-range" className="tnum col-span-2 text-[11.5px] text-muted sm:col-auto sm:ml-auto">
                  {rowLibrary.total === 0
                    ? "0 baris"
                    : `Menampilkan ${rowLibrary.start}–${rowLibrary.end} dari ${rowLibrary.total} baris`}
                </p>
              </div>
              {rowLibrary.rows.length === 0 ? (
                <EmptyState
                  className="mt-4 border-0 bg-transparent py-8"
                  title="Tidak ada baris untuk filter ini"
                  description="Pilih status lain untuk melihat baris yang sudah ada."
                />
              ) : (
                <div className="mt-3 overflow-x-auto rounded-lg border border-line">
                  <table className="w-full min-w-[640px] text-left text-[12.5px]">
                    <thead className="bg-paper">
                      <tr className="border-b border-line">
                        <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Tanggal</th>
                        <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Keterangan</th>
                        <th className="px-3.5 py-2.5 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Nominal</th>
                        <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/80">
                      {rowLibrary.rows.map((it) => (
                        <tr key={it.id} className="align-top transition-colors hover:bg-paper/60">
                          <td className="whitespace-nowrap px-3.5 py-3 text-[11.5px] text-muted">{formatDate(it.date)}</td>
                          <td className="max-w-[280px] px-3.5 py-3">
                            <p className="truncate font-medium text-ink" title={it.description}>
                              {it.description}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted">
                              {it.filename ?? "—"} {it.reference ? `· ${it.reference}` : ""}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 text-right">
                            <p className={cx("tnum font-medium", it.direction === "in" ? "text-forest" : "text-ink")}>
                              {it.direction === "in" ? "+" : "−"}
                              {formatIDR(it.amount)}
                            </p>
                            {it.tax_amount ? (
                              <p className="tnum mt-0.5 text-[10.5px] text-muted">PPN {formatIDR(it.tax_amount)}</p>
                            ) : null}
                          </td>
                          <td className="px-3.5 py-3">
                            {!it.processed ? (
                              <Badge tone="amber" dot>
                                Belum diproses
                              </Badge>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge tone={it.match_status === "matched" ? "mint" : it.match_status === "standalone" ? "sky" : "neutral"}>
                                  {it.match_status === "matched" ? "Cocok" : it.match_status === "standalone" ? "Dokumen" : "Bank"}
                                </Badge>
                                {it.journal_id ? (
                                  <Link href="/review" className="font-mono text-[11px] font-medium text-forest hover:underline">
                                    {it.journal_id}
                                  </Link>
                                ) : null}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                page={rowLibrary.page}
                pageCount={rowLibrary.pageCount}
                onPageChange={setRowPage}
                label="Paginasi baris terbaca"
                className="mt-2.5"
              />
            </>
          )}
        </Card>
      </div>

      <Drawer
        open={docDetail !== null}
        onClose={() => setDocDetailId(null)}
        subtitle={docDetail ? `${docDetail.id} · ${kindLabel(docDetail.kind)}` : undefined}
        title={docDetail?.filename ?? ""}
        footer={
          <Button variant="secondary" onClick={() => setDocDetailId(null)}>
            Tutup
          </Button>
        }
      >
        {docDetail ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={docKindTone(docDetail.kind)}>{kindLabel(docDetail.kind)}</Badge>
              <Badge tone="neutral">{docDetail.item_count} baris</Badge>
              <Badge tone="neutral" icon="clock">
                {formatDateTime(docDetail.uploaded_at)}
              </Badge>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <Kicker>Baris yang dibaca</Kicker>
                <span className="text-[11.5px] text-muted">{docItems.length} baris</span>
              </div>
              {docItems.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-4 text-[12.5px] text-muted">
                  Rincian baris tidak tersedia — tampilan ini hanya memuat 200 baris terbaru.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {docItems.map((it) => (
                    <li key={it.id} className="rounded-lg border border-line bg-paper/40 p-3.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <span className="text-[11.5px] text-muted">{formatDate(it.date)}</span>
                        <span className="text-[11.5px] text-muted/60">·</span>
                        {!it.processed ? (
                          <Badge tone="amber" dot>
                            Belum diproses
                          </Badge>
                        ) : it.journal_id ? (
                          <Link
                            href="/review"
                            onClick={() => setDocDetailId(null)}
                            className="font-mono text-[11px] font-semibold text-forest hover:underline"
                          >
                            {it.journal_id}
                          </Link>
                        ) : null}
                        <span
                          className={cx(
                            "tnum ml-auto text-[13px] font-semibold",
                            it.direction === "in" ? "text-forest" : "text-ink",
                          )}
                        >
                          {it.direction === "in" ? "+" : "−"}
                          {formatIDR(it.amount)}
                        </span>
                      </div>
                      <p className="mt-2 text-[13px] font-medium text-ink">{it.description}</p>
                      {it.tax_amount ? (
                        <p className="tnum mt-0.5 text-[11.5px] text-amber-ink">PPN tercantum {formatIDR(it.tax_amount)}</p>
                      ) : null}
                      <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-card px-3 py-2.5 font-mono text-[11px] leading-relaxed text-ink-soft">
                        {it.raw}
                      </pre>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {docItems.some((it) => !it.processed) ? (
              <p className="rounded-lg border border-amber-line bg-amber-soft px-4 py-3 text-[12.5px] leading-relaxed text-amber-ink">
                Masih ada baris yang belum diproses. Jalankan agen di halaman AI Box untuk menyusun draf jurnalnya.
              </p>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
