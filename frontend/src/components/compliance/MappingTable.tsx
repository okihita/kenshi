"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Badge, Card, EmptyState, ErrorBox, Input, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { accountTypeLabel } from "@/lib/labels";
import type { MappingResponse } from "@/lib/api";

export default function MappingTable() {
  const api = useApi<MappingResponse>("/api/compliance/mapping");
  const [q, setQ] = useState("");

  if (api.error && !api.data) {
    return <ErrorBox message={api.error} onRetry={api.reload} />;
  }
  if (api.loading && !api.data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-14 rounded-lg" />
        <Skeleton className="h-[520px] rounded-2xl" />
      </div>
    );
  }
  if (!api.data) return null;

  const { rows, note, framework_label } = api.data;
  const query = q.trim().toLowerCase();
  const filtered = rows.filter((r) =>
    !query
      ? true
      : `${r.account_code} ${r.account_name} ${r.line} ${r.statement} ${r.note_ref} ${r.tax_tag ?? ""}`
          .toLowerCase()
          .includes(query),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-medium text-ink">Pemetaan akun ke baris laporan</p>
          <p className="mt-1 max-w-3xl text-[11.5px] leading-relaxed text-muted">
            {note} Kerangka aktif: <span className="font-medium text-ink-soft">{framework_label}</span>.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-[200px] flex-1 sm:flex-none">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari akun, baris, catatan…"
              aria-label="Cari pemetaan akun"
              className="h-9 pl-8 pr-9 text-[12px] sm:w-[240px]"
            />
            {q ? (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink"
              >
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <Badge tone="neutral">
            {filtered.length} dari {rows.length} akun
          </Badge>
        </div>
      </div>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon="search"
            title="Tidak ada akun yang cocok"
            description="Coba kata kunci lain seperti kode akun, nama akun, atau nama baris laporan."
            action={
              <button
                type="button"
                onClick={() => setQ("")}
                className="cursor-pointer rounded-lg border border-line bg-card px-3 py-1.5 text-[12px] font-medium text-ink transition-colors hover:bg-paper active:translate-y-px"
              >
                Reset pencarian
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[12px]">
              <thead>
                <tr className="border-b border-line bg-paper/60">
                  <th className="px-4 py-2.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                    Akun
                  </th>
                  <th className="px-4 py-2.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                    Tipe
                  </th>
                  <th className="px-4 py-2.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                    Laporan
                  </th>
                  <th className="px-4 py-2.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                    Baris penyajian
                  </th>
                  <th className="px-4 py-2.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                    Catatan
                  </th>
                  <th className="px-4 py-2.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                    Pajak
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {filtered.map((r) => (
                  <tr key={r.account_code} className="align-top transition-colors hover:bg-paper/50">
                    <td className="px-4 py-3">
                      <p className="font-mono text-[11.5px] font-semibold text-forest">{r.account_code}</p>
                      <p className="mt-0.5 text-[12px] font-medium leading-snug text-ink">{r.account_name}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[11.5px] text-ink-soft">
                      {accountTypeLabel(r.account_type)}
                    </td>
                    <td className="px-4 py-3 text-[11.5px] leading-snug text-ink-soft">{r.statement}</td>
                    <td className="px-4 py-3 text-[12px] leading-snug text-ink">{r.line}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-muted">
                      {r.note_ref === "—" ? "—" : r.note_ref}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[11.5px] text-ink-soft">
                      {r.tax_tag ?? <span className="text-muted/50">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
