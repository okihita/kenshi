"use client";

import { useState } from "react";
import { Badge, Button, Card, Input, SectionTitle, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged } from "@/lib/hooks";
import { formatIDR } from "@/lib/format";
import { sendJSON, type Account, type CashAccount } from "@/lib/api";

export function CashAccountsCard({
  accounts,
  disabled,
}: {
  accounts: CashAccount[];
  disabled?: boolean;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"bank" | "cash">("bank");
  const [last4, setLast4] = useState("");
  const [opening, setOpening] = useState("");
  const [saving, setSaving] = useState(false);

  const addAccount = async () => {
    if (saving || disabled || !name.trim()) return;
    const cleanedBal = opening.trim().replace(/^rp\s*/i, "").replace(/[\s.,]/g, "");
    const bal = cleanedBal ? Number(cleanedBal) : 0;
    if (!Number.isSafeInteger(bal) || bal < 0) {
      toast.push({ tone: "error", title: "Saldo awal tidak valid", description: "Masukkan angka bulat non-negatif." });
      return;
    }
    setSaving(true);
    try {
      const created = await sendJSON<CashAccount>("/api/cash-accounts", "POST", {
        name: name.trim(),
        kind,
        ...(kind === "bank" && last4.trim() ? { last4: last4.trim() } : {}),
        opening_balance: bal,
      });
      setName("");
      setLast4("");
      setOpening("");
      notifyDataChanged();
      toast.push({
        tone: "success",
        title: "Akun kas/bank ditambahkan",
        description: `${created.name} (${created.account_code}) tersimpan.`,
      });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal menambah akun",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (acc: CashAccount) => {
    if (disabled) return;
    try {
      const nextActive = acc.active === false;
      await sendJSON<CashAccount>(`/api/cash-accounts/${acc.id}`, "PATCH", { active: nextActive });
      notifyDataChanged();
      toast.push({
        tone: "info",
        title: nextActive ? "Akun diaktifkan kembali" : "Akun dinonaktifkan",
        description: `${acc.name} (${acc.account_code}).`,
      });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal mengubah status akun",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    }
  };

  return (
    <Card className="order-4 min-w-0 p-5 sm:p-6 @min-[860px]:order-5 @min-[860px]:col-span-2">
      <SectionTitle aside={<Badge tone="neutral">{accounts.length} akun terdaftar</Badge>}>
        Kas &amp; rekening bank
      </SectionTitle>
      <p className="mt-1 text-[12px] text-muted">
        Setiap akun memiliki sub-akun buku besar sendiri (1-10xx kas, 1-11xx bank) sehingga saldo dapat dilacak terpisah.
      </p>

      {accounts.length > 0 ? (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {accounts.map((acc) => (
            <li key={acc.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[12.5px]">
              <div className="min-w-0">
                <p className="font-medium text-ink">
                  {acc.name}{" "}
                  {acc.last4 ? <span className="font-mono text-[11px] text-muted">•••• {acc.last4}</span> : null}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-muted">
                  {acc.account_code} · Saldo awal {formatIDR(acc.opening_balance)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={acc.active === false ? "neutral" : "mint"}>
                  {acc.active === false ? "Nonaktif" : "Aktif"}
                </Badge>
                {!disabled ? (
                  <Button variant="secondary" size="sm" onClick={() => void toggleActive(acc)}>
                    {acc.active === false ? "Aktifkan" : "Nonaktifkan"}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-lg border border-line bg-paper/50 px-4 py-3 text-[12px] text-muted">
          Belum ada rekening terdaftar. Tambahkan kas atau bank di bawah ini.
        </p>
      )}

      {!disabled ? (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-[110px_minmax(0,1fr)_96px_150px_auto]">
          <Select
            value={kind}
            onValueChange={(v) => {
              const next = v as "bank" | "cash";
              setKind(next);
              if (next === "cash") setLast4("");
            }}
          >
            <SelectTrigger aria-label="Jenis akun" className="h-9 text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="bank">Bank</SelectItem>
              <SelectItem value="cash">Kas tunai</SelectItem>
            </SelectContent>
          </Select>
          <Input
            value={name}
            aria-label="Nama rekening atau kas baru"
            onChange={(e) => setName(e.target.value)}
            placeholder={kind === "bank" ? "Bank Mandiri" : "Kas Kecil"}
            className="h-9 text-[12.5px]"
          />
          <Input
            value={last4}
            aria-label="4 digit akhir rekening"
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
            disabled={kind === "cash"}
            placeholder="4 digit"
            className="h-9 font-mono text-[12px]"
          />
          <Input
            value={opening}
            aria-label="Saldo awal rupiah"
            onChange={(e) => setOpening(e.target.value)}
            placeholder="Saldo awal (Rp)"
            inputMode="numeric"
            className="h-9 tnum text-right font-mono text-[12px]"
          />
          <Button size="sm" icon="plus" loading={saving} disabled={!name.trim()} onClick={() => void addAccount()}>
            Tambah
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

export function AddAccountInline({ disabled }: { disabled?: boolean }) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState("expense");
  const [saving, setSaving] = useState(false);

  if (disabled) return null;

  const submit = async () => {
    if (saving || !code.trim() || !name.trim()) return;
    setSaving(true);
    try {
      const created = await sendJSON<Account>("/api/accounts", "POST", {
        code: code.trim(),
        name: name.trim(),
        type,
      });
      setCode("");
      setName("");
      notifyDataChanged();
      toast.push({
        tone: "success",
        title: "Akun baru ditambahkan",
        description: `${created.code} ${created.name}.`,
      });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal menambah akun",
        description: e instanceof Error ? e.message : "Format kode harus X-XXXX (contoh: 6-9400).",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-5 grid gap-2.5 border-t border-line pt-4 sm:grid-cols-[120px_minmax(0,1fr)_140px_auto]">
      <Input
        value={code}
        aria-label="Kode akun baru"
        onChange={(e) => setCode(e.target.value)}
        placeholder="Kode (6-9400)"
        className="h-9 font-mono text-[12px]"
      />
      <Input
        value={name}
        aria-label="Nama akun baru"
        onChange={(e) => setName(e.target.value)}
        placeholder="Nama akun baru"
        className="h-9 text-[12.5px]"
      />
      <Select value={type} onValueChange={setType}>
        <SelectTrigger aria-label="Tipe akun" className="h-9 text-[12px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="asset">Aset</SelectItem>
          <SelectItem value="liability">Liabilitas</SelectItem>
          <SelectItem value="equity">Ekuitas</SelectItem>
          <SelectItem value="revenue">Pendapatan</SelectItem>
          <SelectItem value="expense">Beban</SelectItem>
        </SelectContent>
      </Select>
      <Button size="sm" icon="plus" loading={saving} disabled={!code.trim() || !name.trim()} onClick={() => void submit()}>
        Tambah akun
      </Button>
    </div>
  );
}
