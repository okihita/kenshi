"use client";

import { useState } from "react";
import { Icon } from "./icons";
import {
  Badge,
  ConfidenceTag,
  Drawer,
  ErrorBox,
  Kicker,
  Skeleton,
  cx,
} from "./ui";
import { ArtifactViewerModal } from "./ArtifactViewerModal";
import { useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { statusMeta } from "@/lib/labels";
import { artifactFormatLabel, shortHash } from "@/lib/artifact-store";
import { ACCOUNTS } from "@/lib/mock/catalog";
import type { Journal, JournalSource } from "@/lib/api";

const accountName = (code: string): string => ACCOUNTS.find((a) => a.code === code)?.name ?? "Akun";

export function JournalLines({ journal }: { journal: Journal }) {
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
                  <span className="font-medium text-ink">{accountName(l.account_code)}</span>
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
  const format = artifactFormatLabel(source.artifact_mime, source.filename);
  const hasBinary = Boolean(source.artifact_url);
  return (
    <div className="rounded-lg border border-line bg-paper/40 px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-forest font-mono text-[10px] font-semibold text-white">
          {index + 1}
        </span>
        <span className="rounded border border-line-strong bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-forest">
          {format}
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
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-forest/25 bg-card px-2.5 text-[11.5px] font-semibold text-forest shadow-[0_1px_1px_rgba(13,33,55,0.04)] transition-colors hover:border-forest hover:bg-forest hover:text-white active:translate-y-px"
        >
          <Icon name="file-text" className="h-3 w-3" />
          {hasBinary ? "Lihat dokumen asli" : "Bandingkan"}
        </button>
      </div>
      <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-ink-soft">
        {source.quote}
      </pre>
    </div>
  );
}

export function JournalSources({
  sources,
  journal,
  onApprove,
  onReject,
}: {
  sources: JournalSource[];
  journal?: Journal;
  onApprove?: (j: Journal) => void;
  onReject?: (j: Journal) => void;
}) {
  const [activeSource, setActiveSource] = useState<JournalSource | null>(null);
  if (sources.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-4 text-[12.5px] text-muted">
        Tanpa sumber dokumen — jurnal pembuka atau jurnal balik.
      </div>
    );
  }
  return (
    <>
      <div className="space-y-2.5">
        {sources.map((s, i) => (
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
export function JournalDetail({ journal }: { journal: Journal }) {
  const meta = statusMeta(journal.status);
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
        <JournalLines journal={journal} />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <Kicker>Sumber angka</Kicker>
          <span className="text-[11.5px] text-muted">{journal.sources.length} dokumen</span>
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

  return (
    <Drawer
      open={journalId !== null}
      onClose={onClose}
      subtitle={`Jurnal ${journalId ?? ""}`}
      title={data?.description ?? (loading ? "Memuat jurnal…" : journalId)}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="h-9 cursor-pointer rounded-lg border border-line-strong bg-card px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(13,33,55,0.06)] transition-colors hover:bg-paper active:translate-y-px"
        >
          Tutup
        </button>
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
        <JournalDetail journal={data} />
      ) : (
        <div className={cx("text-sm text-muted")}>Pilih jurnal untuk melihat rinciannya.</div>
      )}
    </Drawer>
  );
}
