"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, Input, Modal, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatIDR } from "@/lib/format";
import { sendJSON, type Account, type Journal } from "@/lib/api";

interface LineDraft {
  id: string;
  account_code: string;
  debit: string;
  credit: string;
  memo: string;
}

function parseIntIDR(raw: string): number | null {
  const trimmed = raw.trim().replace(/^rp\s*/i, "");
  if (trimmed === "") return 0;
  if (trimmed.startsWith("-")) return null;
  if (/^\d+[.,]\d{1,2}$/.test(trimmed)) return null;
  const cleaned = trimmed.replace(/[\s.,]/g, "");
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function ManualJournalModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const accountsApi = useApi<{ accounts: Account[] }>("/api/accounts");
  const accounts = accountsApi.data?.accounts ?? [];

  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [postNow, setPostNow] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<LineDraft[]>([
    { id: "l1", account_code: "1-1200", debit: "", credit: "", memo: "" },
    { id: "l2", account_code: "3-1000", debit: "", credit: "", memo: "" },
  ]);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      setDate((cur) => cur || todayISO());
      setError(null);
    }, 0);
    return () => window.clearTimeout(id);
  }, [open]);

  const hasInvalidAmount = lines.some(
    (l) => parseIntIDR(l.debit) === null || parseIntIDR(l.credit) === null,
  );
  const totalDebit = lines.reduce((sum, l) => sum + (parseIntIDR(l.debit) ?? 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (parseIntIDR(l.credit) ?? 0), 0);
  const balanced = !hasInvalidAmount && totalDebit > 0 && totalDebit === totalCredit;

  const updateLine = (id: string, patch: Partial<LineDraft>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    setError(null);
  };

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      { id: `l-${Date.now()}-${prev.length}`, account_code: accounts[0]?.code ?? "6-9000", debit: "", credit: "", memo: "" },
    ]);
  };

  const removeLine = (id: string) => {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const submit = async () => {
    if (saving) return;
    if (!description.trim()) {
      setError("Deskripsi jurnal wajib diisi.");
      return;
    }
    if (hasInvalidAmount) {
      setError("Nominal debit/kredit harus angka bulat rupiah non-negatif (tanpa desimal atau huruf).");
      return;
    }
    if (!balanced) {
      setError("Total debit harus sama dengan total kredit dan lebih dari Rp0.");
      return;
    }
    const payloadLines = lines.map((l) => ({
      account_code: l.account_code,
      debit: parseIntIDR(l.debit) ?? 0,
      credit: parseIntIDR(l.credit) ?? 0,
      memo: l.memo.trim(),
    }));
    setSaving(true);
    setError(null);
    try {
      const created = await sendJSON<Journal>("/api/journals", "POST", {
        date,
        description: description.trim(),
        lines: payloadLines,
        post: postNow,
      });
      notifyDataChanged();
      toast.push({
        tone: "success",
        title: postNow ? "Jurnal manual diposting" : "Draf jurnal manual tersimpan",
        description: `${created.id} · ${formatIDR(totalDebit)}.`,
      });
      setDescription("");
      setLines([
        { id: "l1", account_code: "1-1200", debit: "", credit: "", memo: "" },
        { id: "l2", account_code: "3-1000", debit: "", credit: "", memo: "" },
      ]);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan jurnal manual.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Jurnal manual / saldo awal"
      subtitle="Catat saldo awal piutang, persediaan, utang usaha, pinjaman, aset tetap, atau penyesuaian."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={() => void submit()} loading={saving} disabled={!balanced} icon="check">
            {postNow ? "Posting jurnal" : "Simpan draf"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
          <div>
            <label htmlFor="mj-date" className="block text-[11.5px] font-medium text-muted">
              Tanggal
            </label>
            <Input
              id="mj-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <label htmlFor="mj-desc" className="block text-[11.5px] font-medium text-muted">
              Deskripsi
            </label>
            <Input
              id="mj-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mis. Saldo awal piutang & aset tetap"
              className="mt-1"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          {lines.map((line) => (
            <div key={line.id} className="grid gap-2 rounded-lg border border-line bg-paper/50 p-2.5 sm:grid-cols-[minmax(0,1.4fr)_110px_110px_28px]">
              <Select
                value={line.account_code}
                onValueChange={(v) => updateLine(line.id, { account_code: v })}
              >
                <SelectTrigger aria-label="Akun" className="h-9 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.code} value={a.code}>
                      {a.code} — {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={line.debit}
                aria-label="Nominal debit (Rupiah)"
                onChange={(e) => updateLine(line.id, { debit: e.target.value, credit: e.target.value ? "" : line.credit })}
                placeholder="Debit"
                inputMode="numeric"
                className="h-9 tnum text-right font-mono text-[12px]"
              />
              <Input
                value={line.credit}
                aria-label="Nominal kredit (Rupiah)"
                onChange={(e) => updateLine(line.id, { credit: e.target.value, debit: e.target.value ? "" : line.debit })}
                placeholder="Kredit"
                inputMode="numeric"
                className="h-9 tnum text-right font-mono text-[12px]"
              />
              <button
                type="button"
                disabled={lines.length <= 2}
                onClick={() => removeLine(line.id)}
                aria-label="Hapus baris"
                className="flex h-9 w-7 cursor-pointer items-center justify-center rounded text-muted hover:bg-rust-soft hover:text-rust-ink disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <Button variant="secondary" size="sm" icon="plus" onClick={addLine}>
            Tambah baris
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper/60 px-3.5 py-2.5 text-[12px]">
          <span>
            Debit: <span className="tnum font-mono font-semibold text-ink">{formatIDR(totalDebit)}</span>
          </span>
          <span>
            Kredit: <span className="tnum font-mono font-semibold text-ink">{formatIDR(totalCredit)}</span>
          </span>
          <span className={balanced ? "font-semibold text-mint-ink" : "font-semibold text-amber-ink"}>
            {balanced ? "Seimbang" : `Selisih ${formatIDR(Math.abs(totalDebit - totalCredit))}`}
          </span>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-soft">
          <input
            type="checkbox"
            checked={postNow}
            onChange={(e) => setPostNow(e.target.checked)}
            className="h-4 w-4 accent-forest"
          />
          Posting langsung ke buku besar (jika tidak dicentang, masuk sebagai draf di Persetujuan)
        </label>

        {error ? (
          <p className="rounded-lg border border-rust-line bg-rust-soft px-3 py-2 text-[12px] text-rust-ink" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
