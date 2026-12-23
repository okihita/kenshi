"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorBox,
  Kicker,
  PageHeader,
  SectionTitle,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import CountStat from "@/components/reactbits/CountStat";
import RubberSegment from "@/components/reactbits/RubberSegment";
import StatusMark from "@/components/reactbits/StatusMark";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { docKindTone, kindLabel } from "@/lib/labels";
import { sendJSON, uploadFile } from "@/lib/api";
import type { Document, IngestResult, Overview, RunResult, SourceItem } from "@/lib/api";

const ACCEPT = ".csv,.txt,.json,text/csv,text/plain,application/json";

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
  const [filename, setFilename] = useState("");
  const [content, setContent] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState(0);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [docDetail, setDocDetail] = useState<Document | null>(null);

  const overview = overviewApi.data;
  const unprocessed = overview?.unprocessed_items ?? 0;
  const pending = overview?.pending_count ?? 0;
  const documents = docsApi.data?.documents ?? [];
  const items = itemsApi.data?.items ?? [];
  const docItems = docDetail ? items.filter((it) => it.document_id === docDetail.id) : [];

  const ingestFile = async (file: File) => {
    setIngesting(true);
    try {
      const res = await uploadFile<IngestResult>("/api/documents", file);
      toast.push({
        tone: "success",
        title: "Dokumen masuk ke AI Box",
        description: `${res.document.filename} · ${res.items.length} baris siap diproses.`,
      });
      setRunResult(null);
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
      setRunResult(null);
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
    if (!/\.(csv|txt|json)$/i.test(file.name)) {
      toast.push({
        tone: "error",
        title: "Format belum didukung",
        description: "Gunakan file .csv, .txt, atau .json.",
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
            <div
              role="button"
              tabIndex={0}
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
                CSV mutasi bank · tagihan vendor · faktur dengan PPN · JSON
              </p>
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => {
                  onPickFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {ingesting ? (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg bg-card/95 text-[13px] font-medium text-ink">
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-forest/25 border-t-forest" />
                  Membaca dokumen…
                </div>
              ) : null}
            </div>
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
                <input
                  id="doc-filename"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  placeholder="mis. mutasi-bca-des-2026.csv"
                  className="h-10 w-full rounded-lg border border-line-strong bg-card px-3 font-mono text-[12.5px] text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] placeholder:font-sans placeholder:text-muted/60 focus:border-forest/50 focus:outline-none focus:ring-2 focus:ring-forest/15"
                />
              </div>
              <div>
                <label htmlFor="doc-content" className="mb-1.5 block text-[11.5px] font-medium text-muted">
                  Isi dokumen
                </label>
                <textarea
                  id="doc-content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={7}
                  spellCheck={false}
                  placeholder={"tanggal;keterangan;mutasi\n2026-12-02;SETTLEMENT GOFOOD 1201;4.500.000\n...\n\natau:\nvendor: UD Biji Kopi Gayo\ntotal: Rp 9.900.000"}
                  className="w-full resize-y rounded-lg border border-line-strong bg-card px-3 py-2.5 font-mono text-[12px] leading-relaxed text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] placeholder:text-muted/55 focus:border-forest/50 focus:outline-none focus:ring-2 focus:ring-forest/15"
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
              Mode demo: file tidak pernah meninggalkan browser Anda.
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
              disabled={unprocessed === 0 || running}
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
            aside={<Badge tone="neutral">{documents.length} dokumen</Badge>}
          >
            Dokumen di AI Box
          </SectionTitle>
          {docsApi.error ? (
            <ErrorBox message={docsApi.error} onRetry={docsApi.reload} />
          ) : docsApi.loading && !docsApi.data ? (
            <div className="mt-4 space-y-2.5">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[54px] rounded-lg" />
              ))}
            </div>
          ) : documents.length === 0 ? (
            <EmptyState className="mt-4 border-0 bg-transparent py-8" title="Belum ada dokumen" description="Unggah file pertama Anda di sebelah kiri." />
          ) : (
            <ul className="mt-2 max-h-[420px] divide-y divide-line overflow-y-auto pr-1">
              {documents.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => setDocDetail(d)}
                    className="group flex w-full cursor-pointer items-center gap-3 rounded-md px-1 py-2.5 text-left transition-colors hover:bg-paper/70"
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
                      <Icon name={d.kind === "bank_statement" ? "bank" : d.kind === "sales_invoice" ? "receipt" : "file-text"} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[12px] font-medium text-ink">{d.filename}</span>
                      <span className="mt-0.5 block text-[11.5px] text-muted">
                        {kindLabel(d.kind)} · {d.item_count} baris · {formatDateTime(d.uploaded_at)}
                      </span>
                    </span>
                    <span className="hidden font-mono text-[10.5px] text-muted sm:inline">{d.id}</span>
                    <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-muted/40 transition group-hover:text-forest" />
                  </button>
                </li>
              ))}
            </ul>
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
                <Badge tone="neutral">{items.length} baris terbaru</Badge>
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
            <div className="mt-4 max-h-[460px] overflow-auto rounded-lg border border-line">
              <table className="w-full min-w-[640px] text-left text-[12.5px]">
                <thead className="sticky top-0 z-10 bg-paper">
                  <tr className="border-b border-line">
                    <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Tanggal</th>
                    <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Keterangan</th>
                    <th className="px-3.5 py-2.5 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Nominal</th>
                    <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80">
                  {items.slice(0, 80).map((it) => (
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
        </Card>
      </div>

      <Drawer
        open={docDetail !== null}
        onClose={() => setDocDetail(null)}
        subtitle={docDetail ? `${docDetail.id} · ${kindLabel(docDetail.kind)}` : undefined}
        title={docDetail?.filename ?? ""}
        footer={
          <Button variant="secondary" onClick={() => setDocDetail(null)}>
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
                            onClick={() => setDocDetail(null)}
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
