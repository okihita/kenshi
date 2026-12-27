"use client";

import { useMemo, useState } from "react";
import { AccountCombobox } from "@/components/AccountCombobox";
import { Icon } from "@/components/icons";
import { useToast } from "@/components/toast";
import {
  Badge,
  Button,
  Card,
  ErrorBox,
  Input,
  Kicker,
  SectionTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@/components/ui";
import { sendJSON } from "@/lib/api";
import type { Account, Counterparty } from "@/lib/api";
import { notifyDataChanged, useApi } from "@/lib/hooks";

export function CounterpartiesCard({ accounts }: { accounts: Account[] }) {
  const toast = useToast();
  const api = useApi<{ counterparties: Counterparty[]; count: number }>("/api/counterparties");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [newDir, setNewDir] = useState<"in" | "out">("out");
  const [newAccount, setNewAccount] = useState("5-1000");

  const list = useMemo(() => api.data?.counterparties ?? [], [api.data]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((c) =>
      `${c.name} ${c.aliases.join(" ")} ${c.default_account_code} ${c.default_account_name ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [list, query]);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setSavingId("new");
    try {
      await sendJSON<Counterparty>("/api/counterparties", "POST", {
        name: newName.trim(),
        aliases: newAliases
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        default_direction: newDir,
        default_account_code: newAccount,
      });
      setNewName("");
      setNewAliases("");
      setAdding(false);
      notifyDataChanged();
      toast.push({ tone: "success", title: "Vendor/pelanggan disimpan", description: newName.trim() });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal menambah",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      setSavingId(null);
    }
  };

  const handlePatch = async (id: string, patch: Record<string, unknown>, label: string) => {
    setSavingId(id);
    try {
      await sendJSON<Counterparty>(`/api/counterparties/${encodeURIComponent(id)}`, "PATCH", patch);
      notifyDataChanged();
      toast.push({ tone: "success", title: label });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal memperbarui",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (cp: Counterparty) => {
    setSavingId(cp.id);
    try {
      await sendJSON(`/api/counterparties/${encodeURIComponent(cp.id)}`, "DELETE");
      notifyDataChanged();
      toast.push({ tone: "success", title: "Memori dihapus", description: cp.name });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal menghapus",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <Card id="pemasok-pelanggan" className="scroll-mt-20 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Kicker>Memori klasifikasi</Kicker>
          <SectionTitle className="mt-1.5">Pemasok & pelanggan</SectionTitle>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">
            Otomatis belajar setiap kali draf disetujui di Persetujuan. Dokumen berikutnya dari vendor atau pelanggan yang sama langsung memakai akun default ini dengan keyakinan tinggi.
          </p>
        </div>
        <Button variant="secondary" size="sm" icon="plus" onClick={() => setAdding((v) => !v)}>
          {adding ? "Tutup" : "Tambah manual"}
        </Button>
      </div>

      {adding ? (
        <div className="mt-4 grid gap-3 rounded-xl border border-line bg-paper/40 p-4 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label className="mb-1 block text-[11px] font-medium text-muted">Nama vendor / pelanggan</label>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Contoh: UD Biji Kopi Gayo"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-muted">Alias (pisahkan koma)</label>
            <Input
              value={newAliases}
              onChange={(e) => setNewAliases(e.target.value)}
              placeholder="Gayo Roastery"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-muted">Arah</label>
            <Select value={newDir} onValueChange={(v) => setNewDir(v === "in" ? "in" : "out")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="out">Keluar (Vendor)</SelectItem>
                <SelectItem value="in">Masuk (Pelanggan)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-muted">Akun default</label>
            <AccountCombobox
              accounts={accounts}
              value={newAccount}
              onValueChange={setNewAccount}
            />
          </div>
          <div className="flex justify-end sm:col-span-12">
            <Button
              size="sm"
              variant="primary"
              loading={savingId === "new"}
              disabled={!newName.trim()}
              onClick={handleCreate}
            >
              Simpan
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-4 flex items-center gap-2">
        <div className="relative flex-1 sm:max-w-xs">
          <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari vendor, alias, atau akun..."
            className="pl-8"
          />
        </div>
        <Badge tone="neutral">{filtered.length} entri</Badge>
      </div>

      {api.error && !api.data ? (
        <div className="mt-4">
          <ErrorBox message={api.error} onRetry={api.reload} />
        </div>
      ) : api.loading && !api.data ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-12 rounded-lg" />
          <Skeleton className="h-12 rounded-lg" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-6 text-center text-[12.5px] text-muted">
          Belum ada memori vendor/pelanggan. Setujui draf di Persetujuan atau tambahkan manual di atas.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[680px] text-left text-[12.5px]">
            <thead className="border-b border-line bg-paper/50 font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Nama & alias</th>
                <th className="px-3 py-2.5 font-medium">Arah</th>
                <th className="px-3 py-2.5 font-medium">Akun default</th>
                <th className="px-3 py-2.5 text-center font-medium">Dipakai</th>
                <th className="px-3 py-2.5 text-center font-medium">PKP</th>
                <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((cp) => (
                <tr key={cp.id} className="hover:bg-paper/40">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-ink">{cp.name}</p>
                    {cp.aliases.length > 0 ? (
                      <p className="mt-0.5 text-[11px] text-muted">Alias: {cp.aliases.join(", ")}</p>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone={cp.default_direction === "in" ? "mint" : "neutral"}>
                      {cp.default_direction === "in" ? "Pelanggan" : "Vendor"}
                    </Badge>
                  </td>
                  <td className="min-w-[230px] px-3 py-2.5">
                    <AccountCombobox
                      accounts={accounts}
                      value={cp.default_account_code}
                      disabled={savingId === cp.id}
                      onValueChange={(nextCode) =>
                        handlePatch(cp.id, { default_account_code: nextCode }, "Akun default diperbarui")
                      }
                    />
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span className="tnum font-mono text-[12px] font-medium text-ink">{cp.hit_count}x</span>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={savingId === cp.id}
                      onClick={() =>
                        handlePatch(cp.id, { tax_pkp: !cp.tax_pkp }, "Status PKP diperbarui")
                      }
                    >
                      {cp.tax_pkp === true ? "Ya" : cp.tax_pkp === false ? "Tidak" : "-"}
                    </Button>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={savingId === cp.id}
                      aria-label={`Hapus ${cp.name}`}
                      onClick={() => handleDelete(cp)}
                      className="text-rust-ink hover:bg-rust-soft"
                    >
                      <Icon name="x" className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
