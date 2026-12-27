"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "./icons";
import { PdfThumbnail } from "./PdfThumbnail";
import {
  Badge,
  Button,
  ConfidenceTag,
  Drawer,
  ErrorBox,
  Kicker,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  cx,
} from "./ui";
import { useToast } from "./toast";
import { ArtifactViewerModal } from "./ArtifactViewerModal";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { statusMeta } from "@/lib/labels";
import { artifactFormatLabel, shortHash } from "@/lib/artifact-store";
import { uploadJournalEvidence } from "@/lib/api";
import { ACCOUNTS } from "@/lib/mock/catalog";
import type { Account, Journal, JournalSource } from "@/lib/api";

const resolveAccountName = (code: string, map?: Record<string, string>): string =>
  map?.[code] ?? ACCOUNTS.find((a) => a.code === code)?.name ?? "Akun";

export function JournalLines({
  journal,
  accountsMap,
}: {
  journal: Journal;
  accountsMap?: Record<string, string>;
}) {
  const totalDebit = journal.lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = journal.lines.reduce((s, l) => s + l.credit, 0);
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="border-b border-line bg-paper/70">
            <th className="px-3.5 py-2 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Akun</th>
            <th className="px-3.5 py-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Debit</th>
            <th className="px-3.5 py-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Kredit</th>
          </tr>
        </thead>
        <tbody className="tnum divide-y divide-line/70">
          {journal.lines.map((l, i) => (
            <tr key={`${l.account_code}-${i}`} className="align-top">
              <td className="px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md border border-line bg-paper px-1.5 py-0.5 font-mono text-[10.5px] text-ink-soft">
                    {l.account_code}
                  </span>
                  <span className="font-medium text-ink">{resolveAccountName(l.account_code, accountsMap)}</span>
                </div>
                {l.memo ? <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-muted">{l.memo}</p> : null}
              </td>
              <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-medium text-ink">
                {l.debit ? formatIDR(l.debit) : <span className="text-muted/40">—</span>}
              </td>
              <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-medium text-ink">
                {l.credit ? formatIDR(l.credit) : <span className="text-muted/40">—</span>}
              </td>
            </tr>
          ))}
          <tr className="bg-paper/70 font-semibold text-ink">
            <td className="px-3.5 py-2.5 text-[11.5px] uppercase tracking-wide text-ink-soft">Total</td>
            <td className="whitespace-nowrap px-3.5 py-2.5 text-right">{formatIDR(totalDebit)}</td>
            <td className="whitespace-nowrap px-3.5 py-2.5 text-right">{formatIDR(totalCredit)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function SourceCard({
  source,
  index,
  onInspect,
}: {
  source: JournalSource;
  index: number;
  onInspect: (s: JournalSource) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const format = artifactFormatLabel(source.artifact_mime, source.filename);
  const hasBinary = Boolean(source.artifact_url);
  const isImage = Boolean(hasBinary && source.artifact_mime?.startsWith("image/") && !imgFailed);
  const isPdf = Boolean(hasBinary && !isImage && (source.artifact_mime === "application/pdf" || format === "PDF"));

  const fallbackBadge = (
    <span className="flex flex-col items-center justify-center gap-0.5 text-forest">
      <Icon name="file-text" className="h-4 w-4 text-muted transition-colors group-hover:text-forest" />
      <span className="font-mono text-[9.5px] font-semibold leading-none">{format}</span>
    </span>
  );

  return (
    <div className="flex gap-3 rounded-lg border border-line bg-paper/40 p-3">
      <button
        type="button"
        onClick={() => onInspect(source)}
        title={`Lihat bukti ${source.filename ?? source.document_id}`}
        aria-label={`Lihat bukti ${source.filename ?? source.document_id}`}
        className="group relative flex h-16 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-line bg-card transition-colors hover:border-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
      >
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={source.artifact_url}
            alt={source.filename ?? source.document_id}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-top"
          />
        ) : isPdf && source.artifact_url ? (
          <PdfThumbnail
            url={source.artifact_url}
            cacheKey={source.artifact_sha256 || source.artifact_url}
            alt={source.filename ?? source.document_id}
            className="h-full w-full object-cover object-top"
            fallback={fallbackBadge}
          />
        ) : (
          fallbackBadge
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-forest font-mono text-[10px] font-semibold text-white">
            {index + 1}
          </span>
          <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] font-medium text-ink-soft">
            {source.filename ?? source.document_id}
          </span>
          {source.artifact_sha256 ? (
            <span className="hidden font-mono text-[10px] text-muted sm:inline">
              #{shortHash(source.artifact_sha256)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => onInspect(source)}
            className="inline-flex h-6 shrink-0 cursor-pointer items-center rounded-md border border-line bg-card px-2 text-[11px] font-medium text-ink-soft transition-colors hover:border-forest/40 hover:text-forest active:translate-y-px"
          >
            Buka
          </button>
        </div>
        <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-ink-soft">
          {source.quote}
        </pre>
      </div>
    </div>
  );
}

export function JournalSources({
  sources,
  journal,
  onApprove,
  onReject,
}: {
  sources: JournalSource[] | null | undefined;
  journal?: Journal;
  onApprove?: (j: Journal) => void;
  onReject?: (j: Journal) => void;
}) {
  const [activeSource, setActiveSource] = useState<JournalSource | null>(null);
  const list = sources ?? [];
  if (list.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-4 text-[12.5px] text-muted">
        {journal?.entry_mode === "manual"
          ? "Tanpa dokumen bukti — lampirkan bukti pendukung di atas."
          : "Tanpa sumber dokumen — jurnal pembuka atau jurnal balik."}
      </div>
    );
  }
  return (
    <>
      <div className="space-y-2.5">
        {list.map((s, i) => (
          <SourceCard key={`${s.document_id}-${i}`} source={s} index={i} onInspect={setActiveSource} />
        ))}
      </div>
      <ArtifactViewerModal
        open={activeSource !== null}
        source={activeSource}
        journal={journal}
        onClose={() => setActiveSource(null)}
        onApprove={onApprove}
        onReject={onReject}
      />
    </>
  );
}

/** Full detail blocks used inside the drawer (Review, Ledger, Tanya). */
export function JournalDetail({
  journal,
  accountsMap,
  onReload,
}: {
  journal: Journal;
  accountsMap?: Record<string, string>;
  onReload?: () => void;
}) {
  const toast = useToast();
  const meta = statusMeta(journal.status);
  const isManual = journal.entry_mode === "manual";
  const requiredDocs = journal.required_docs ?? [];
  const missingDocs = journal.missing_docs ?? [];
  const attachedTypes = new Set(journal.attached_doc_types ?? []);
  const canAttach = (journal.status === "draft" || journal.status === "posted") && isManual && requiredDocs.length > 0;
  const [docType, setDocType] = useState(missingDocs[0]?.key ?? requiredDocs[0]?.key ?? "general");
  const [uploading, setUploading] = useState(false);
  const lockRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const attach = async (file: File | undefined) => {
    if (!file || lockRef.current || uploading) return;
    lockRef.current = true;
    setUploading(true);
    try {
      await uploadJournalEvidence(journal.id, file, docType || "general");
      notifyDataChanged();
      onReload?.();
      toast.push({ tone: "success", title: "Bukti pendukung dilampirkan", description: `${journal.id} diperbarui.` });
    } catch (e) {
      toast.push({ tone: "error", title: "Gagal melampirkan bukti", description: e instanceof Error ? e.message : "Terjadi kesalahan." });
    } finally {
      lockRef.current = false;
      setUploading(false);
    }
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={meta.tone} dot>
          {meta.label}
        </Badge>
        <Badge tone="neutral">{formatDate(journal.date)}</Badge>
        <ConfidenceTag value={journal.confidence} />
        {journal.auto_posted ? <Badge tone="lime" icon="zap">Otomatis</Badge> : null}
        {journal.reverse_of ? <Badge tone="clay" icon="rotate">Jurnal balik</Badge> : null}
        <span className="ml-auto font-mono text-[12px] text-muted">{journal.id}</span>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg bg-forest-deep px-4 py-4 text-paper">
        <div className="min-w-0">
          <Kicker className="text-lime">Nilai jurnal</Kicker>
          <p className="tnum mt-1.5 text-[28px] font-semibold leading-none tracking-[-0.01em]">{formatIDR(journal.amount)}</p>
        </div>
        <div className="text-right text-[11.5px] leading-relaxed text-paper/65">
          <p>Dibuat {formatDateTime(journal.created_at)}</p>
          {journal.posted_at ? <p>Diposting {formatDateTime(journal.posted_at)}</p> : null}
        </div>
      </div>

      {journal.reasoning ? (
        <div className="rounded-lg border border-line bg-paper/50 px-4 py-3.5">
          <p className="text-[11.5px] font-semibold text-ink">Alasan agen</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{journal.reasoning}</p>
        </div>
      ) : null}

      {journal.status === "rejected" && journal.reject_reason ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-rust-line bg-rust-soft px-4 py-3 text-[13px] text-rust-ink">
          <Icon name="x" className="mt-0.5 h-4 w-4" />
          <div>
            <Kicker className="text-rust-ink/80">Alasan ditolak</Kicker>
            <p className="mt-1 leading-relaxed">{journal.reject_reason}</p>
          </div>
        </div>
      ) : null}

      {journal.status === "reversed" && journal.reversed_by ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-clay-line bg-clay-soft px-4 py-3 text-[13px] text-clay-ink">
          <Icon name="rotate" className="mt-0.5 h-4 w-4" />
          <div>
            <p className="leading-relaxed">
              Jurnal ini dibatalkan lewat jurnal balik{" "}
              <span className="font-mono font-semibold">{journal.reversed_by}</span>. Buku besar tetap menyimpan keduanya —
              tidak ada baris yang dihapus.
            </p>
          </div>
        </div>
      ) : null}

      {journal.reverse_of ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-clay-line bg-clay-soft px-4 py-3 text-[13px] text-clay-ink">
          <Icon name="rotate" className="mt-0.5 h-4 w-4" />
          <p className="leading-relaxed">
            Jurnal balik untuk <span className="font-mono font-semibold">{journal.reverse_of}</span>. Tanggalnya sama dengan
            jurnal asal agar periode tidak bergeser.
          </p>
        </div>
      ) : null}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <Kicker>Baris jurnal</Kicker>
          <span className="text-[11.5px] text-muted">{journal.lines.length} baris</span>
        </div>
        <JournalLines journal={journal} accountsMap={accountsMap} />
      </div>

      {canAttach ? (
        <div className="rounded-lg border border-line bg-paper/45 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <Kicker>Bukti pendukung manual</Kicker>
            <Badge tone={missingDocs.length === 0 ? "mint" : "amber"}>
              {missingDocs.length === 0 ? "Lengkap" : `Kurang ${missingDocs.length}`}
            </Badge>
          </div>
          <ul className="mt-2 space-y-1 text-[12px]">
            {requiredDocs.map((d) => {
              const done = attachedTypes.has(d.key);
              return (
                <li key={d.key} className="flex items-center gap-2">
                  <Icon
                    name={done ? "check-circle" : "clock"}
                    className={cx("h-3.5 w-3.5 shrink-0", done ? "text-mint-ink" : "text-amber-ink")}
                  />
                  <span className={done ? "text-mint-ink" : "text-ink-soft"}>{d.label}</span>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <Select value={docType} onValueChange={setDocType}>
              <SelectTrigger aria-label="Pilih jenis bukti" className="h-8 w-[200px] text-[11.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {requiredDocs.map((d) => (
                  <SelectItem key={d.key} value={d.key}>{d.label}</SelectItem>
                ))}
                <SelectItem value="general">Bukti pendukung lain</SelectItem>
              </SelectContent>
            </Select>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx"
              className="hidden"
              onChange={(e) => {
                void attach(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button variant="secondary" size="sm" icon="upload" loading={uploading} onClick={() => fileRef.current?.click()}>
              Lampirkan bukti
            </Button>
          </div>
        </div>
      ) : null}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <Kicker>Sumber angka</Kicker>
          <span className="text-[11.5px] text-muted">{(journal.sources ?? []).length} dokumen</span>
        </div>
        <JournalSources sources={journal.sources} journal={journal} />
      </div>
    </div>
  );
}

/** Slide-over that loads a journal by id and renders its full detail. */
export function JournalDrawer({
  journalId,
  onClose,
}: {
  journalId: string | null;
  onClose: () => void;
}) {
  const { data, error, loading, reload } = useApi<Journal>(journalId ? `/api/journals/${encodeURIComponent(journalId)}` : null);
  const accountsApi = useApi<{ accounts: Account[] }>(journalId ? "/api/accounts" : null);
  const toast = useToast();
  const accountsMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const a of accountsApi.data?.accounts ?? []) m[a.code] = a.name;
    return m;
  }, [accountsApi.data]);

  const settlementHref = useMemo(() => {
    if (!data || data.status !== "posted") return null;
    const arLine = data.lines.find((l) => l.account_code === "1-1200" && l.debit > l.credit);
    if (arLine) {
      const qs = new URLSearchParams({
        mode: "manual",
        intent: "in",
        amount: String(arLine.debit - arLine.credit),
        category: "1-1200",
        desc: `Pelunasan ${data.id} ${data.description}`.slice(0, 140),
      });
      return `/box?${qs.toString()}`;
    }
    const apLine = data.lines.find((l) => l.account_code === "2-1000" && l.credit > l.debit);
    if (apLine) {
      const qs = new URLSearchParams({
        mode: "manual",
        intent: "out",
        amount: String(apLine.credit - apLine.debit),
        category: "2-1000",
        desc: `Pelunasan ${data.id} ${data.description}`.slice(0, 140),
      });
      return `/box?${qs.toString()}`;
    }
    return null;
  }, [data]);

  const copySummary = async () => {
    if (!data) return;
    const lines = data.lines.map((l) => {
      const name = accountsMap[l.account_code] ?? "";
      const side = l.debit > 0 ? `Dr ${formatIDR(l.debit)}` : `Cr ${formatIDR(l.credit)}`;
      return `- ${l.account_code} ${name}: ${side}`;
    });
    const text = [
      `${data.id} (${data.date}) - ${data.description}`,
      ...lines,
      `Total: ${formatIDR(data.amount)}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.push({ tone: "success", title: "Ringkasan jurnal disalin" });
    } catch {
      toast.push({ tone: "error", title: "Gagal menyalin ringkasan" });
    }
  };

  return (
    <Drawer
      open={journalId !== null}
      onClose={onClose}
      subtitle={`Jurnal ${journalId ?? ""}`}
      title={data?.description ?? (loading ? "Memuat jurnal…" : journalId)}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {data ? (
              <Button type="button" variant="secondary" size="sm" onClick={() => void copySummary()}>
                Salin ringkasan
              </Button>
            ) : null}
            {settlementHref ? (
              <Link
                href={settlementHref}
                onClick={onClose}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-forest/25 bg-lime-soft px-3 text-[12px] font-medium text-forest transition-colors hover:bg-lime"
              >
                Catat pelunasan
                <Icon name="arrow-right" className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 cursor-pointer rounded-lg border border-line-strong bg-card px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(13,33,55,0.06)] transition-colors hover:bg-paper active:translate-y-px"
          >
            Tutup
          </button>
        </div>
      }
    >
      {error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="space-y-3">
          <Skeleton className="h-16 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-24 rounded-lg" />
        </div>
      ) : data ? (
        <JournalDetail journal={data} accountsMap={accountsMap} onReload={reload} />
      ) : (
        <div className={cx("text-sm text-muted")}>Pilih jurnal untuk melihat rinciannya.</div>
      )}
    </Drawer>
  );
}
