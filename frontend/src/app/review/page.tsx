"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { AccountCombobox } from "@/components/AccountCombobox";
import {
  Badge,
  Button,
  Card,
  ConfidenceRing,
  ConfidenceTag,
  EmptyState,
  ErrorBox,
  IconTile,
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
import { JournalDrawer, JournalLines, JournalSources } from "@/components/JournalDetail";
import { CashAmount } from "@/components/CashAmount";
import { notifyDataChanged, useApi, useClientNow } from "@/lib/hooks";
import { formatDate, formatDateTime, formatIDR, timeLeft } from "@/lib/format";
import { sendJSON, uploadJournalEvidence } from "@/lib/api";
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

/* ------------------------------------------------------------------ DraftCard */

function DraftCard({
  journal,
  company,
  accounts,
  accountsMap,
  approving,
  disabled,
  onApprove,
  onReject,
}: {
  journal: Journal;
  company: Company | null;
  accounts: Account[];
  accountsMap?: Record<string, string>;
  approving: boolean;
  disabled: boolean;
  onApprove: (viaKeyboard?: boolean) => void;
  onReject: () => void;
}) {
  const toast = useToast();
  const isManual = journal.entry_mode === "manual";
  const sources = journal.sources ?? [];
  const missingDocs = journal.missing_docs ?? [];
  const requiredDocs = journal.required_docs ?? [];
  const attachedTypes = new Set(journal.attached_doc_types ?? []);
  const [uploadDocType, setUploadDocType] = useState(missingDocs[0]?.key ?? requiredDocs[0]?.key ?? "general");
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDate, setEditDate] = useState(journal.date);
  const [editDesc, setEditDesc] = useState(journal.description);
  const [editLines, setEditLines] = useState(journal.lines);
  const [savingEdit, setSavingEdit] = useState(false);
  const evidenceLockRef = useRef(false);
  const evidenceInputRef = useRef<HTMLInputElement>(null);

  const openEdit = () => {
    setEditDate(journal.date);
    setEditDesc(journal.description);
    setEditLines(journal.lines.map((l) => ({ ...l })));
    setEditing(true);
  };

  const saveEdit = async () => {
    if (savingEdit) return;
    setSavingEdit(true);
    try {
      await sendJSON<Journal>(`/api/journals/${journal.id}`, "PATCH", {
        date: editDate,
        description: editDesc.trim(),
        lines: editLines,
      });
      setEditing(false);
      notifyDataChanged();
      toast.push({ tone: "success", title: "Draf diperbarui", description: `${journal.id} siap ditinjau ulang.` });
    } catch (e) {
      toast.push({ tone: "error", title: "Gagal menyimpan draf", description: e instanceof Error ? e.message : "Terjadi kesalahan." });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAttachEvidence = async (file: File | undefined) => {
    if (!file || evidenceLockRef.current || uploadingEvidence) return;
    evidenceLockRef.current = true;
    setUploadingEvidence(true);
    try {
      const targetKey = uploadDocType || missingDocs[0]?.key || "general";
      const updated = await uploadJournalEvidence(journal.id, file, targetKey);
      notifyDataChanged();
      toast.push({
        tone: "success",
        title: "Bukti pendukung dilampirkan",
        description:
          (updated.missing_docs?.length ?? 0) === 0
            ? `${journal.id} · semua bukti wajib lengkap.`
            : `${journal.id} · tersisa ${updated.missing_docs?.length} dokumen.`,
      });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal melampirkan bukti",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      evidenceLockRef.current = false;
      setUploadingEvidence(false);
    }
  };
  const amountOk = company ? journal.amount <= company.approval_limit : true;
  const confOk = company ? journal.confidence >= company.auto_post_confidence : true;
  const why =
    !amountOk && !confOk
      ? "Nominal di atas batas dan keyakinan di bawah ambang — perlu keputusan Anda."
      : !amountOk
        ? `Nominal di atas batas otomatis (${company ? formatIDR(company.approval_limit) : "—"}).`
        : !confOk
          ? "Keyakinan di bawah ambang otomatis — agen tidak mau menebak."
          : "Draf ini sengaja menunggu keputusan Anda.";

  const onCardKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || disabled || approving) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [role='combobox'], [data-slot='select-trigger'], [contenteditable='true'], a[href]")) return;
    const key = e.key.toLowerCase();
    if (key === "a") {
      e.preventDefault();
      onApprove(true);
    } else if (key === "r") {
      e.preventDefault();
      onReject();
    }
  };

  return (
    <article
      data-draft-id={journal.id}
      tabIndex={0}
      aria-keyshortcuts="A R"
      onKeyDown={onCardKeyDown}
      className="overflow-hidden rounded-2xl border border-line bg-card shadow-[0_1px_2px_rgba(13,33,55,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 focus-visible:ring-offset-2"
    >
      <div className="grid lg:grid-cols-[minmax(0,1fr)_268px]">
        {/* Main */}
        <div className="min-w-0 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-[5px] border border-forest/20 bg-lime-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-forest">
              {journal.id}
            </span>
            <Badge tone="neutral">{formatDate(journal.date)}</Badge>
            {isManual ? <Badge tone="sky">Manual</Badge> : null}
            {isManual && missingDocs.length > 0 ? (
              <Badge tone="amber" icon="alert">Kurang bukti: {missingDocs.length} dokumen</Badge>
            ) : isManual && requiredDocs.length > 0 ? (
              <Badge tone="mint" icon="check">Bukti lengkap</Badge>
            ) : null}
            <ConfidenceTag value={journal.confidence} className="lg:hidden" />
            <span className="ml-auto hidden font-mono text-[10.5px] text-muted sm:inline">
              Draf dibuat {formatDateTime(journal.created_at)}
            </span>
          </div>

          <h3 className="mt-3 text-[19px] font-semibold leading-snug tracking-[-0.01em] text-ink sm:text-[21px]">
            {journal.description}
          </h3>

          {journal.reasoning ? (
            <div className="mt-4 rounded-lg border border-line bg-paper/50 px-3.5 py-3">
              <p className="text-[11.5px] font-semibold text-ink">Dasar klasifikasi</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">{journal.reasoning}</p>
            </div>
          ) : null}

          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[11.5px] font-semibold text-ink">Usulan baris jurnal</p>
              <div className="flex items-center gap-2">
                <span className="text-[11.5px] text-muted">{journal.lines.length} baris</span>
                {!editing ? (
                  <button
                    type="button"
                    onClick={openEdit}
                    className="cursor-pointer rounded-md border border-line bg-card px-2 py-0.5 text-[11px] font-medium text-ink-soft transition-colors hover:border-line-strong hover:bg-paper hover:text-ink"
                  >
                    Ubah draf
                  </button>
                ) : null}
              </div>
            </div>
            {editing ? (
              <div className="space-y-3 rounded-lg border border-forest/30 bg-paper/50 p-3.5">
                <div className="grid gap-2.5 sm:grid-cols-[160px_minmax(0,1fr)]">
                  <div>
                    <label htmlFor={`edit-date-${journal.id}`} className="block text-[11px] font-medium text-muted">
                      Tanggal
                    </label>
                    <Input
                      id={`edit-date-${journal.id}`}
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="mt-1 h-8 bg-card text-[12px]"
                    />
                  </div>
                  <div>
                    <label htmlFor={`edit-desc-${journal.id}`} className="block text-[11px] font-medium text-muted">
                      Deskripsi
                    </label>
                    <Input
                      id={`edit-desc-${journal.id}`}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      maxLength={200}
                      className="mt-1 h-8 bg-card text-[12px]"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  {editLines.map((line, idx) => (
                    <div key={idx} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_120px_120px]">
                      <AccountCombobox
                        value={line.account_code}
                        onValueChange={(nextCode) =>
                          setEditLines((cur) => cur.map((l, i) => (i === idx ? { ...l, account_code: nextCode } : l)))
                        }
                        accounts={accounts}
                        ariaLabel={`Akun baris ${idx + 1}`}
                        className="h-8 bg-card text-[12px]"
                      />
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        aria-label={`Debit baris ${idx + 1}`}
                        value={line.debit === 0 ? "" : line.debit}
                        placeholder="Debit"
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          const v =
                            Number.isFinite(parsed) && parsed > 0
                              ? Math.min(Math.floor(parsed), Number.MAX_SAFE_INTEGER)
                              : 0;
                          setEditLines((cur) =>
                            cur.map((l, i) => (i === idx ? { ...l, debit: v, credit: v > 0 ? 0 : l.credit } : l)),
                          );
                        }}
                        className="tnum h-8 bg-card text-right font-mono text-[11.5px]"
                      />
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        aria-label={`Kredit baris ${idx + 1}`}
                        value={line.credit === 0 ? "" : line.credit}
                        placeholder="Kredit"
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          const v =
                            Number.isFinite(parsed) && parsed > 0
                              ? Math.min(Math.floor(parsed), Number.MAX_SAFE_INTEGER)
                              : 0;
                          setEditLines((cur) =>
                            cur.map((l, i) => (i === idx ? { ...l, credit: v, debit: v > 0 ? 0 : l.debit } : l)),
                          );
                        }}
                        className="tnum h-8 bg-card text-right font-mono text-[11.5px]"
                      />
                    </div>
                  ))}
                  {(() => {
                    const totD = editLines.reduce((s, l) => s + l.debit, 0);
                    const totC = editLines.reduce((s, l) => s + l.credit, 0);
                    const safe = Number.isSafeInteger(totD) && Number.isSafeInteger(totC);
                    const balanced = safe && totD > 0 && totD === totC;
                    return (
                      <div className="flex items-center justify-between pt-1 font-mono text-[11px]">
                        <span className={balanced ? "text-mint-ink" : "text-rust-ink"}>
                          {balanced ? "Seimbang" : `Selisih ${formatIDR(Math.abs(totD - totC))}`}
                        </span>
                        <span className="tnum text-muted">
                          Dr {formatIDR(totD)} {balanced ? "=" : "≠"} Cr {formatIDR(totC)}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-line pt-2.5">
                  <Button variant="secondary" size="sm" onClick={() => setEditing(false)} disabled={savingEdit}>
                    Batal
                  </Button>
                  {(() => {
                    const totD = editLines.reduce((s, l) => s + l.debit, 0);
                    const totC = editLines.reduce((s, l) => s + l.credit, 0);
                    const canSave = Number.isSafeInteger(totD) && Number.isSafeInteger(totC) && totD > 0 && totD === totC;
                    return (
                      <Button
                        variant="primary"
                        size="sm"
                        icon="check"
                        loading={savingEdit}
                        disabled={!canSave}
                        onClick={() => void saveEdit()}
                      >
                        Simpan perubahan
                      </Button>
                    );
                  })()}
                </div>
              </div>
            ) : (
              <JournalLines journal={journal} accountsMap={accountsMap} />
            )}
          </div>

          {isManual && requiredDocs.length > 0 ? (
            <div className="mt-4 rounded-lg border border-line bg-paper/45 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11.5px] font-semibold text-ink">Daftar dokumen pendukung</p>
                <span className="text-[11px] text-muted">
                  {requiredDocs.length - missingDocs.length}/{requiredDocs.length} terpenuhi
                </span>
              </div>
              <ul className="mt-2 space-y-1.5 text-[12px]">
                {requiredDocs.map((doc) => {
                  const done = attachedTypes.has(doc.key);
                  return (
                    <li key={doc.key} className="flex items-center gap-2">
                      <Icon
                        name={done ? "check-circle" : "clock"}
                        className={cx("h-3.5 w-3.5 shrink-0", done ? "text-mint-ink" : "text-amber-ink")}
                      />
                      <span className={done ? "text-mint-ink" : "text-ink-soft"}>{doc.label}</span>
                    </li>
                  );
                })}
              </ul>
              {journal.tax_memos && journal.tax_memos.length > 0 ? (
                <div className="mt-2.5 border-t border-line pt-2 text-[11px] text-amber-ink">
                  {journal.tax_memos.join(" · ")}
                </div>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <Select value={uploadDocType} onValueChange={setUploadDocType}>
                  <SelectTrigger aria-label="Pilih jenis bukti" className="h-8 w-[220px] text-[11.5px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {requiredDocs.map((d) => (
                      <SelectItem key={d.key} value={d.key}>
                        {d.label}
                      </SelectItem>
                    ))}
                    <SelectItem value="general">Bukti pendukung lain</SelectItem>
                  </SelectContent>
                </Select>
                <input
                  ref={evidenceInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx"
                  className="hidden"
                  onChange={(e) => {
                    void handleAttachEvidence(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="upload"
                  loading={uploadingEvidence}
                  onClick={() => evidenceInputRef.current?.click()}
                >
                  Lampirkan bukti
                </Button>
              </div>
            </div>
          ) : null}

          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11.5px] font-semibold text-ink">Sumber angka</p>
              <span className="text-[11.5px] text-muted">{sources.length} dokumen</span>
            </div>
            <JournalSources
              sources={sources}
              journal={journal}
              onApprove={() => onApprove()}
              onReject={() => onReject()}
            />
          </div>
        </div>

        {/* Decision rail */}
        <aside className="flex flex-col border-t border-line bg-paper/50 p-5 lg:border-l lg:border-t-0">
          <div className="flex items-center gap-3">
            <ConfidenceRing value={journal.confidence} size={58} />
            <div>
              <p className="text-[11.5px] font-medium text-muted">Keyakinan agen</p>
              <p className="mt-1 text-[12.5px] leading-tight text-ink-soft">
                {journal.confidence >= 0.9
                  ? "Tinggi — pola cocok kuat."
                  : journal.confidence >= 0.75
                    ? "Cukup — periksa sebentar."
                    : "Rendah — jangan asal setujui."}
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-line bg-card px-4 py-3.5">
            <p className="text-[11.5px] font-medium text-muted">Nilai draf</p>
            <div className="mt-1.5">
              <CashAmount
                journal={journal}
                align="left"
                className="text-[24px] font-semibold leading-none tracking-[-0.01em]"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-muted">Belum menyentuh buku besar.</p>
          </div>

          <ul className="mt-4 space-y-2.5 text-[12px]">
            <li className="flex items-start gap-2">
              <span
                className={cx(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center",
                  amountOk ? "text-mint-ink" : "text-amber-ink",
                )}
              >
                <Icon name={amountOk ? "check" : "alert"} className="h-3.5 w-3.5" strokeWidth={2.1} />
              </span>
              <span className="leading-snug text-ink-soft">
                Nominal {amountOk ? "≤" : "di atas"} batas{" "}
                <span className="tnum font-medium text-ink">{company ? formatIDR(company.approval_limit) : "—"}</span>
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span
                className={cx(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center",
                  confOk ? "text-mint-ink" : "text-amber-ink",
                )}
              >
                <Icon name={confOk ? "check" : "alert"} className="h-3.5 w-3.5" strokeWidth={2.1} />
              </span>
              <span className="leading-snug text-ink-soft">
                Keyakinan {confOk ? "≥" : "di bawah"} ambang{" "}
                <span className="font-medium text-ink">
                  {company ? `${Math.round(company.auto_post_confidence * 100)}%` : "—"}
                </span>
              </span>
            </li>
          </ul>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted">{why}</p>

          <div className="mt-auto space-y-2 pt-5">
            <Button
              onClick={() => onApprove(false)}
              loading={approving}
              disabled={disabled}
              icon="check"
              size="lg"
              className="w-full"
              aria-keyshortcuts="A"
            >
              Setujui &amp; posting
            </Button>
            <Button
              variant="secondary"
              onClick={onReject}
              disabled={disabled}
              icon="x"
              className="w-full"
              aria-keyshortcuts="R"
            >
              Tolak
            </Button>
            <p className="pt-1 text-center text-[10.5px] leading-relaxed text-muted">
              Setelah diposting, masih bisa dibatalkan lewat jurnal balik selama 24 jam.
              <span className="mt-0.5 hidden md:block">
                Pintasan: fokus kartu ·{" "}
                <kbd className="rounded border border-line bg-card px-1 py-px font-mono text-[9.5px] text-ink-soft">A</kbd>{" "}
                setujui ·{" "}
                <kbd className="rounded border border-line bg-card px-1 py-px font-mono text-[9.5px] text-ink-soft">R</kbd>{" "}
                tolak
              </span>
            </p>
          </div>
        </aside>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ HistoryRow */

function HistoryRow({
  journal,
  variant,
  duplicating,
  onOpen,
  onReverse,
  onDuplicate,
}: {
  journal: Journal;
  variant: "posted" | "reversed" | "rejected";
  duplicating?: boolean;
  onOpen: () => void;
  onReverse?: () => void;
  onDuplicate?: () => void;
}) {
  const icon = variant === "rejected" ? "x" : journal.reverse_of ? "rotate" : journal.auto_posted ? "zap" : "check-circle";
  const tone: "rust" | "clay" | "lime" | "mint" =
    variant === "rejected" ? "rust" : variant === "reversed" ? "clay" : journal.auto_posted ? "lime" : "mint";
  const origin =
    variant === "rejected"
      ? journal.rejected_at
        ? `Ditolak ${formatDateTime(journal.rejected_at)}`
        : "Ditolak"
      : journal.reverse_of
        ? `Jurnal balik untuk ${journal.reverse_of}`
        : journal.auto_posted
          ? "Diposting otomatis"
          : "Disetujui Anda";

  return (
    <li className="group flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-4 transition-colors hover:bg-paper/60 sm:px-5">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full min-w-0 cursor-pointer items-start gap-3 text-left sm:w-auto sm:flex-1"
      >
        <IconTile icon={icon} tone={tone} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium text-ink">{journal.description}</span>
          <span className="mt-0.5 block text-[11.5px] text-muted">
            <span className="font-mono">{journal.id}</span> · {formatDate(journal.date)}
          </span>
          <span className="mt-0.5 block text-[11.5px] text-muted">
            {origin}
            {variant === "reversed" && journal.reversed_by ? (
              <>
                {" "}
                → <span className="font-mono text-clay-ink">{journal.reversed_by}</span>
              </>
            ) : null}
          </span>
          {variant === "rejected" && journal.reject_reason ? (
            <span className="mt-1.5 block rounded-md border border-rust-line bg-rust-soft px-2.5 py-1.5 text-[11.5px] leading-snug text-rust-ink">
              {journal.reject_reason}
            </span>
          ) : null}
        </span>
      </button>

      <div className="flex w-full shrink-0 items-center gap-2.5 sm:w-auto">
        <span className="min-w-0 flex-1 text-left sm:min-w-[120px] sm:flex-none sm:text-right">
          <CashAmount journal={journal} className="text-[13.5px] font-semibold" />
        </span>
        <span className="flex shrink-0 items-center justify-end gap-1.5 sm:min-w-[132px]">
          {variant === "posted" ? (
            <>
              {onDuplicate ? (
                <Button size="sm" variant="secondary" loading={duplicating} onClick={onDuplicate}>
                  Catat ulang
                </Button>
              ) : null}
              {journal.can_reverse ? (
                <>
                  <Badge tone="amber" icon="clock" className="hidden xl:inline-flex">
                    {timeLeft(journal.reversible_until)}
                  </Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="rotate"
                    onClick={onReverse}
                    className="border-clay-line text-clay-ink hover:border-clay hover:bg-clay-soft"
                  >
                    Batalkan
                  </Button>
                </>
              ) : null}
            </>
          ) : variant === "reversed" ? (
            <Badge tone="clay" icon="rotate">
              Dibatalkan
            </Badge>
          ) : (
            <Badge tone="rust">Ditolak</Badge>
          )}
        </span>
        <button
          type="button"
          aria-label={`Lihat rincian ${journal.id}`}
          onClick={onOpen}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line bg-card text-muted transition-colors hover:bg-paper hover:text-forest active:translate-y-px"
        >
          <Icon name="chevron-right" className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}
