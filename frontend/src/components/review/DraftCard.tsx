"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Icon } from "@/components/icons";
import { AccountCombobox } from "@/components/AccountCombobox";
import {
  Badge,
  Button,
  ConfidenceRing,
  ConfidenceTag,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cx,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { JournalLines, JournalSources } from "@/components/JournalDetail";
import { CashAmount } from "@/components/CashAmount";
import { notifyDataChanged } from "@/lib/hooks";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { sendJSON, uploadJournalEvidence } from "@/lib/api";
import type { Account, Company, Journal } from "@/lib/api";

export function DraftCard({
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
