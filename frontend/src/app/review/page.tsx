"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { DraftCard } from "@/components/review/DraftCard";
import { HistoryRow } from "@/components/review/HistoryRow";
import {
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Input,
  Kicker,
  Modal,
  PageHeader,
  SectionTitle,
  Segmented,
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
import { useToast } from "@/components/toast";
import ApprovalRulesForm from "@/components/ApprovalRulesForm";
import HoldButton from "@/components/reactbits/HoldButton";
import { JournalDrawer } from "@/components/JournalDetail";
import { notifyDataChanged, useApi, useClientNow } from "@/lib/hooks";
import { formatDateTime, formatIDR, timeLeft } from "@/lib/format";
import { sendJSON } from "@/lib/api";
import { reviewTabFromParam, reviewTabHref, type ReviewTab } from "@/lib/review-view";
import type { Account, BatchApproveResult, Company, Journal } from "@/lib/api";

type Tab = ReviewTab;

function adjacentDraftCard(id: string): HTMLElement | null {
  const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-draft-id]"));
  const index = cards.findIndex((card) => card.dataset.draftId === id);
  if (index < 0) return null;
  return cards[index + 1] ?? cards[index - 1] ?? null;
}

const REJECT_CHIPS = [
  "Bukan transaksi bisnis",
  "Nominal atau tanggal salah",
  "Sudah tercatat sebagai transaksi lain",
  "Kategori akun tidak tepat",
];

export default function ReviewPage() {
  const toast = useToast();
  const journalsApi = useApi<{ journals: Journal[]; count: number }>("/api/journals");
  const companyApi = useApi<Company>("/api/company");
  const accountsApi = useApi<{ accounts: Account[] }>("/api/accounts");
  const accountsMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const a of accountsApi.data?.accounts ?? []) m[a.code] = a.name;
    return m;
  }, [accountsApi.data]);

  const [tab, setTab] = useState<Tab>("drafts");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Journal | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<Journal | null>(null);
  const [reversing, setReversing] = useState(false);
  const [postedLimit, setPostedLimit] = useState(8);
  const [searchQuery, setSearchQuery] = useState("");
  const [monthFilter, setMonthFilter] = useState("all");
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchApproving, setBatchApproving] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [triageFilter, setTriageFilter] = useState<"all" | "batch" | "missing_proof" | "aged">("all");
  const clientNow = useClientNow();

  // Deep links: /review?tab=drafts|posted|reversed|rejected keeps the queue tab
  // across refresh/back and makes shared links land on the right table.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const fromUrl = reviewTabFromParam(new URLSearchParams(window.location.search).get("tab"));
      if (fromUrl) setTab(fromUrl);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const changeTab = (next: Tab) => {
    setTab(next);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", reviewTabHref(next));
    }
  };

  const journals = useMemo(() => journalsApi.data?.journals ?? [], [journalsApi.data]);
  const allAccounts = useMemo(() => accountsApi.data?.accounts ?? [], [accountsApi.data]);
  const company = companyApi.data;

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const j of journals) {
      if (j.date && j.date.length >= 7) set.add(j.date.slice(0, 7));
    }
    return [...set].sort().reverse();
  }, [journals]);

  const matchesFilter = (j: Journal): boolean => {
    if (monthFilter !== "all" && j.date.slice(0, 7) !== monthFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      j.id.toLowerCase().includes(q) ||
      j.description.toLowerCase().includes(q) ||
      j.lines.some((l) => l.account_code.toLowerCase().includes(q) || (l.memo ?? "").toLowerCase().includes(q))
    );
  };

  const drafts = journals.filter((j) => j.status === "draft");
  const posted = journals.filter((j) => j.status === "posted");
  const reversed = journals.filter((j) => j.status === "reversed");
  const rejected = journals.filter((j) => j.status === "rejected");

  const filteredDrafts = drafts.filter((j) => {
    if (!matchesFilter(j)) return false;
    if (triageFilter === "all") return true;
    if (triageFilter === "batch") {
      return j.confidence >= 0.95 && !(j.entry_mode === "manual" && (j.missing_docs?.length ?? 0) > 0);
    }
    if (triageFilter === "missing_proof") {
      return j.entry_mode === "manual" && (j.missing_docs?.length ?? 0) > 0;
    }
    if (triageFilter === "aged") {
      if (!clientNow) return false;
      const ageMs = clientNow.getTime() - new Date(j.created_at).getTime();
      return !Number.isNaN(ageMs) && ageMs >= 3 * 86_400_000;
    }
    return true;
  });
  const filteredPosted = posted.filter(matchesFilter);
  const filteredReversed = reversed.filter(matchesFilter);
  const filteredRejected = rejected.filter(matchesFilter);

  const highConfEligible = drafts.filter(
    (j) => j.confidence >= 0.95 && !(j.entry_mode === "manual" && (j.missing_docs?.length ?? 0) > 0),
  );

  const draftTotal = drafts.reduce((sum, j) => sum + j.amount, 0);
  const reversibleCount = posted.filter((j) => j.can_reverse).length;

  const runBatchApprove = async () => {
    if (batchApproving) return;
    setBatchApproving(true);
    try {
      const res = await sendJSON<BatchApproveResult>("/api/journals/approve-batch", "POST", { min_confidence: 0.95 });
      setBatchModalOpen(false);
      notifyDataChanged();
      toast.push({
        tone: "success",
        title: `${res.approved_count} draf disetujui massal`,
        description: res.skipped_count > 0 ? `${res.skipped_count} draf dilewati (kurang bukti atau periode tertutup).` : "Semua draf memenuhi syarat telah diposting.",
      });
    } catch (e) {
      toast.push({ tone: "error", title: "Gagal persetujuan massal", description: e instanceof Error ? e.message : "Terjadi kesalahan." });
    } finally {
      setBatchApproving(false);
    }
  };

  const duplicateJournal = async (j: Journal) => {
    if (duplicatingId) return;
    setDuplicatingId(j.id);
    try {
      const created = await sendJSON<Journal>(`/api/journals/${j.id}/duplicate`, "POST");
      notifyDataChanged();
      toast.push({
        tone: "success",
        title: `Disalin sebagai draf ${created.id}`,
        description: "Tinjau tanggal dan nominal sebelum menyetujui.",
      });
      changeTab("drafts");
    } catch (e) {
      toast.push({ tone: "error", title: "Gagal menduplikasi jurnal", description: e instanceof Error ? e.message : "Terjadi kesalahan." });
    } finally {
      setDuplicatingId(null);
    }
  };

  const openReject = (j: Journal) => {
    setRejectTarget(j);
    setRejectReason("");
  };

  const approve = async (j: Journal, viaKeyboard = false) => {
    setBusyId(j.id);
    try {
      const res = await sendJSON<Journal>(`/api/journals/${j.id}/approve`, "POST");
      toast.push({
        tone: "success",
        title: "Jurnal diposting ke buku besar",
        description: `${res.id} · ${res.description} · ${formatIDR(res.amount)}`,
      });
      // Keyboard reviewers stay on the queue: after the card disappears, focus
      // moves to the next waiting draft (or the clean-queue action).
      const nextFocus = viaKeyboard ? adjacentDraftCard(j.id) : null;
      notifyDataChanged();
      if (viaKeyboard) {
        if (nextFocus) {
          nextFocus.focus();
        } else {
          window.setTimeout(() => {
            document.querySelector<HTMLElement>("[data-review-empty] a, [data-review-empty] button")?.focus();
          }, 350);
        }
      }
    } catch (e) {
      toast.push({ tone: "error", title: "Gagal menyetujui draf", description: e instanceof Error ? e.message : "Terjadi kesalahan." });
    } finally {
      setBusyId(null);
    }
  };

  const submitReject = async () => {
    if (!rejectTarget || rejecting) return;
    setRejecting(true);
    try {
      const reason = rejectReason.trim();
      await sendJSON<Journal>(`/api/journals/${rejectTarget.id}/reject`, "POST", reason ? { reason } : {});
      toast.push({
        tone: "info",
        title: "Draf ditolak",
        description: `${rejectTarget.id} tidak masuk buku besar.${reason ? ` Alasan: ${reason}` : ""}`,
      });
      setRejectTarget(null);
      notifyDataChanged();
    } catch (e) {
      toast.push({ tone: "error", title: "Gagal menolak draf", description: e instanceof Error ? e.message : "Terjadi kesalahan." });
    } finally {
      setRejecting(false);
    }
  };

  const submitReverse = async () => {
    if (!reverseTarget || reversing) return;
    setReversing(true);
    try {
      const res = await sendJSON<Journal>(`/api/journals/${reverseTarget.id}/reverse`, "POST");
      toast.push({
        tone: "success",
        title: "Jurnal dibatalkan lewat jurnal balik",
        description: `${res.id} → ${res.reversed_by}. Buku besar tetap menyimpan keduanya; saldo kembali seperti semula.`,
      });
      setReverseTarget(null);
      notifyDataChanged();
    } catch (e) {
      toast.push({ tone: "error", title: "Gagal membatalkan jurnal", description: e instanceof Error ? e.message : "Terjadi kesalahan." });
    } finally {
      setReversing(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Persetujuan"
        description="Setujui sebelum masuk buku besar. Bisa dibatalkan 24 jam lewat jurnal balik."
      />

      {/* Aturan + antrean ringkas */}
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-line bg-card px-3.5 py-2.5 text-[12px] shadow-[0_1px_2px_rgba(13,33,55,0.04)]">
        <span className="flex items-center gap-2 text-ink-soft">
          <span className="h-1.5 w-1.5 rounded-full bg-forest" />
          Otomatis jika nominal ≤{" "}
          <span className="tnum font-medium text-ink">{company ? formatIDR(company.approval_limit) : "…"}</span> dan
          keyakinan ≥{" "}
          <span className="tnum font-medium text-ink">
            {company ? Math.round(company.auto_post_confidence * 100) : "…"}%
          </span>
        </span>
        <button
          type="button"
          onClick={() => setRulesOpen(true)}
          className="cursor-pointer text-[12px] font-medium text-forest underline decoration-forest/35 underline-offset-2 transition-colors hover:decoration-forest"
        >
          Ubah aturan
        </button>
        <span className="ml-auto flex items-center gap-1.5 text-muted">
          <Icon name="clock" className="h-3.5 w-3.5" />
          <span className="tnum">
            Total draf {formatIDR(draftTotal)}
          </span>
        </span>
        <span className="hidden items-center gap-1.5 text-muted md:flex">
          <Icon name="rotate" className="h-3.5 w-3.5" />
          <span className="tnum">{reversibleCount}</span> bisa dibatalkan (&lt; 24 jam)
        </span>
      </div>

      {/* Tabs + Search / Month Filter */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented<Tab>
            value={tab}
            onChange={changeTab}
            options={[
              { value: "drafts", label: "Menunggu", count: drafts.length },
              { value: "posted", label: "Diposting", count: posted.length },
              { value: "reversed", label: "Dibatalkan", count: reversed.length },
              { value: "rejected", label: "Ditolak", count: rejected.length || undefined },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Cari jurnal"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari ID / deskripsi…"
              className="h-9 w-[200px] text-[12.5px]"
            />
            <Select value={monthFilter} onValueChange={setMonthFilter}>
              <SelectTrigger aria-label="Filter bulan" className="h-9 w-[140px] text-[12.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua bulan</SelectItem>
                {availableMonths.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {tab === "drafts" && highConfEligible.length >= 2 ? (
              <Button variant="secondary" size="sm" icon="check" onClick={() => setBatchModalOpen(true)}>
                Setujui {highConfEligible.length} (≥95%)
              </Button>
            ) : null}
          </div>
        </div>
        <p className="mt-2 hidden text-[12px] text-muted sm:block">
          {tab === "drafts"
            ? "Draf di sini belum memenuhi aturan otomatis — keputusannya ada di tombol di samping."
            : tab === "posted"
              ? "Klik baris untuk melihat rincian. Pembatalan hanya tersedia 24 jam setelah posting."
              : tab === "reversed"
                ? "Jurnal asal tetap ada; jurnal balik dicatat pada tanggal yang sama."
                : "Draf yang ditolak tidak pernah masuk buku besar."}
        </p>
      </div>

      {journalsApi.error && !journalsApi.data ? (
        <div className="mt-5">
          <ErrorBox message={journalsApi.error} onRetry={journalsApi.reload} />
        </div>
      ) : journalsApi.loading && !journalsApi.data ? (
        <div className="mt-5 space-y-4">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-[420px] rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {/* ---------------------------------------------------- Drafts */}
          {tab === "drafts" && drafts.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "all", label: "Semua" },
                { id: "batch", label: "Siap massal ≥95%" },
                { id: "missing_proof", label: "Manual tanpa bukti" },
                { id: "aged", label: ">3 hari" },
              ].map((chip) => {
                const active = triageFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setTriageFilter(chip.id as typeof triageFilter)}
                    className={cx(
                      "cursor-pointer rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                      active
                        ? "border-forest bg-forest text-white"
                        : "border-line bg-card text-ink-soft hover:border-forest/40 hover:text-ink",
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {tab === "drafts" ? (
            filteredDrafts.length === 0 ? (
              <div data-review-empty>
                <EmptyState
                  icon="check-circle"
                  title={drafts.length === 0 ? "Antrean bersih — tidak ada yang menunggu." : "Tidak ada draf cocok dengan filter."}
                  description={drafts.length === 0 ? "Semua draf sudah Anda putuskan. Masukkan dokumen baru ke AI Box untuk memulai putaran berikutnya, atau periksa hasilnya di buku besar." : "Ubah kata kunci pencarian atau pilih bulan lain."}
                  action={
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Link href="/box" className={buttonStyles("primary", "md")}>
                        <Icon name="plus" className="h-4 w-4" />
                        Masukkan dokumen
                      </Link>
                      <Link href="/ledger" className={buttonStyles("secondary", "md")}>
                        <Icon name="book" className="h-4 w-4" />
                        Buka Buku besar
                      </Link>
                    </div>
                  }
                />
              </div>
            ) : (
              <>
                <h2 className="sr-only">Draf menunggu persetujuan</h2>
                {filteredDrafts.map((j) => (
                  <DraftCard
                    key={j.id}
                    journal={j}
                    company={company}
                    accounts={allAccounts}
                    accountsMap={accountsMap}
                    approving={busyId === j.id}
                    disabled={busyId !== null}
                    onApprove={(viaKeyboard) => approve(j, viaKeyboard)}
                    onReject={() => openReject(j)}
                  />
                ))}
              </>
            )
          ) : null}

          {/* ---------------------------------------------------- Posted */}
          {tab === "posted" ? (
            filteredPosted.length === 0 ? (
              <EmptyState title="Belum ada jurnal diposting" description={posted.length === 0 ? "Jurnal yang disetujui atau diposting otomatis akan tampil di sini." : "Tidak ada jurnal cocok dengan filter."} />
            ) : (
              <Card className="overflow-hidden">
                <div className="flex flex-col items-start gap-1.5 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <SectionTitle>Jurnal diposting</SectionTitle>
                  <span className="text-[12px] text-muted">{filteredPosted.length} jurnal · {reversibleCount} masih bisa dibatalkan</span>
                </div>
                <ul className="divide-y divide-line/80">
                  {filteredPosted.slice(0, postedLimit).map((j) => (
                    <HistoryRow
                      key={j.id}
                      journal={j}
                      variant="posted"
                      duplicating={duplicatingId === j.id}
                      onOpen={() => setDetailId(j.id)}
                      onReverse={() => setReverseTarget(j)}
                      onDuplicate={() => void duplicateJournal(j)}
                    />
                  ))}
                </ul>
                {postedLimit < filteredPosted.length ? (
                  <div className="flex justify-center border-t border-line bg-paper/40 px-5 py-4">
                    <Button variant="ghost" size="sm" onClick={() => setPostedLimit((n) => n + 10)}>
                      Tampilkan {Math.min(10, filteredPosted.length - postedLimit)} lagi
                      <Icon name="chevron-down" className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : null}
              </Card>
            )
          ) : null}

          {/* -------------------------------------------------- Reversed */}
          {tab === "reversed" ? (
            filteredReversed.length === 0 ? (
              <EmptyState icon="rotate" title="Belum ada yang dibatalkan" description="Pembatalan dilakukan lewat jurnal balik — jejak aslinya tidak dihapus." />
            ) : (
              <Card className="overflow-hidden">
                <div className="flex flex-col items-start gap-1.5 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <SectionTitle>Dibatalkan lewat jurnal balik</SectionTitle>
                  <span className="text-[12px] text-muted">{filteredReversed.length} jurnal</span>
                </div>
                <ul className="divide-y divide-line/80">
                  {filteredReversed.map((j) => (
                    <HistoryRow key={j.id} journal={j} variant="reversed" onOpen={() => setDetailId(j.id)} />
                  ))}
                </ul>
              </Card>
            )
          ) : null}

          {/* --------------------------------------------------- Rejected */}
          {tab === "rejected" ? (
            filteredRejected.length === 0 ? (
              <EmptyState icon="x" title="Belum ada draf yang ditolak" description="Kalau ada yang keliru, tolak dengan alasan supaya agen tidak mengulanginya." />
            ) : (
              <Card className="overflow-hidden">
                <div className="flex flex-col items-start gap-1.5 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <SectionTitle>Ditolak</SectionTitle>
                  <span className="text-[12px] text-muted">{filteredRejected.length} draf</span>
                </div>
                <ul className="divide-y divide-line/80">
                  {filteredRejected.map((j) => (
                    <HistoryRow key={j.id} journal={j} variant="rejected" onOpen={() => setDetailId(j.id)} />
                  ))}
                </ul>
              </Card>
            )
          ) : null}
        </div>
      )}

      {/* ------------------------------------------------------- Modals */}
      <Modal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        title="Aturan persetujuan"
        subtitle="Kapan agen boleh memposting sendiri, dan kapan ia harus bertanya."
        width="max-w-xl"
      >
        {company ? (
          <ApprovalRulesForm company={company} onSaved={() => setRulesOpen(false)} />
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )}
      </Modal>

      {/* Reject modal */}
      <Modal
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        title="Tolak draf ini?"
        subtitle={
          rejectTarget
            ? `${rejectTarget.id} · ${rejectTarget.description} · ${formatIDR(rejectTarget.amount)}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)} disabled={rejecting}>
              Batal
            </Button>
            <Button variant="danger" icon="x" onClick={submitReject} loading={rejecting}>
              Tolak draf
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted">
          Draf tidak akan masuk ke buku besar. Alasan membantu agen belajar, dan tercatat di jejak audit.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {REJECT_CHIPS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setRejectReason(c)}
              className={cx(
                "cursor-pointer rounded-md border px-2.5 py-1.5 text-[12px] transition-colors active:translate-y-px",
                rejectReason === c
                  ? "border-rust/40 bg-rust-soft text-rust-ink"
                  : "border-line bg-paper text-ink-soft hover:border-ink/25 hover:bg-white",
              )}
            >
              {c}
            </button>
          ))}
        </div>
        <label htmlFor="reject-reason" className="mb-1.5 mt-4 block text-[11.5px] font-medium text-muted">
          Alasan (opsional)
        </label>
        <Textarea
          id="reject-reason"
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          rows={3}
          placeholder="Tulis alasan singkat…"
          className="resize-none text-[13px]"
        />
      </Modal>

      {/* Reverse modal */}
      <Modal
        open={reverseTarget !== null}
        onClose={() => setReverseTarget(null)}
        title="Batalkan jurnal ini?"
        subtitle={reverseTarget ? `${reverseTarget.id} · ${reverseTarget.description}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReverseTarget(null)} disabled={reversing}>
              Batal
            </Button>
            <HoldButton
              size="md"
              radius={8}
              holdTime={1100}
              releaseTime={260}
              pressScale={0.985}
              wave
              glow={false}
              backgroundColor="#fbe9e6"
              fillColor="#b02a1c"
              textColor="#7f1d13"
              fillTextColor="#ffffff"
              icon={<Icon name="rotate" className="h-4 w-4" />}
              hint="Tahan tombol sekitar satu detik untuk membuat jurnal balik."
              doneLabel="Jurnal balik dibuat"
              disabled={reversing}
              onHold={submitReverse}
              className="w-full sm:w-auto"
            >
              Tahan untuk batalkan
            </HoldButton>
          </>
        }
      >
        <div className="flex items-start gap-2.5 rounded-lg border border-clay-line bg-clay-soft px-4 py-3 text-[13px] leading-relaxed text-clay-ink">
          <Icon name="alert" className="mt-0.5 h-4 w-4" />
          <p>
            Jurnal <span className="font-mono font-semibold">{reverseTarget?.id}</span> tidak dihapus. Buku besar bersifat
            append-only: saldo dikembalikan lewat jurnal balik bertanggal sama, sehingga jejaknya tetap bisa ditelusuri.
          </p>
        </div>
        {reverseTarget ? (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-line bg-paper/60 px-4 py-3">
              <Kicker>Nilai</Kicker>
              <p className="tnum mt-1 text-[22px] font-semibold leading-none text-ink">{formatIDR(reverseTarget.amount)}</p>
            </div>
            <div className="rounded-lg border border-amber-line bg-amber-soft px-4 py-3">
              <Kicker className="text-amber-ink/80">Batas waktu</Kicker>
              <p className="mt-1.5 text-[13px] font-medium text-amber-ink">{timeLeft(reverseTarget.reversible_until)}</p>
              <p className="mt-0.5 text-[11px] text-amber-ink/75">dari {formatDateTime(reverseTarget.posted_at)}</p>
            </div>
          </div>
        ) : null}
        <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
          Tahan tombol selama ±1 detik. Tindakan ini menulis jurnal balik baru — tidak ada baris yang dihapus dari buku
          besar.
        </p>
      </Modal>

      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title="Setujui draf keyakinan tinggi?"
        subtitle={`${highConfEligible.length} draf dengan keyakinan ≥ 95% dan bukti lengkap`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setBatchModalOpen(false)} disabled={batchApproving}>
              Batal
            </Button>
            <Button variant="primary" icon="check" loading={batchApproving} onClick={() => void runBatchApprove()}>
              Setujui {highConfEligible.length} draf
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted">
          Semua draf manual yang masih kurang bukti pendukung dan draf di periode tertutup otomatis dilewati. Setiap posting tetap tercatat di jejak audit dan dapat dibatalkan dalam 24 jam.
        </p>
      </Modal>

      <JournalDrawer journalId={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}

