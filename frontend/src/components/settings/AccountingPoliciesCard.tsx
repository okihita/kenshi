"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Card, ErrorBox, Kicker, SectionTitle, Skeleton, buttonStyles } from "@/components/ui";
import { useApi } from "@/lib/hooks";
import type { AccountingPolicy } from "@/lib/api";

export function AccountingPoliciesCard() {
  const api = useApi<{ framework_label?: string; policies: AccountingPolicy[] }>("/api/compliance/policies");
  const policies = api.data?.policies ?? [];

  return (
    <Card id="kebijakan-akuntansi" className="scroll-mt-20 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Kicker>Kebijakan akuntansi</Kicker>
          <SectionTitle className="mt-1.5">Dasar pencatatan perusahaan</SectionTitle>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">
            Ringkasan kebijakan aktif yang dipakai untuk menyusun laporan keuangan dan pengungkapan. Perubahan dilakukan melalui modul Kepatuhan agar tetap selaras dengan standar.
          </p>
        </div>
        <Link href="/kepatuhan" className={buttonStyles("secondary", "sm")}>
          <Icon name="settings" className="h-3.5 w-3.5" />
          Ubah di Kepatuhan
        </Link>
      </div>

      {api.error && !api.data ? (
        <div className="mt-4">
          <ErrorBox message={api.error} onRetry={api.reload} />
        </div>
      ) : api.loading && !api.data ? (
        <div className="mt-4 space-y-2.5">
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-14 rounded-lg" />
        </div>
      ) : policies.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-6 text-center text-[12.5px] text-muted">
          Belum ada kebijakan akuntansi yang ditetapkan.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-paper/25">
          {policies.map((p) => {
            const active = p.options.find((o) => o.value === p.value);
            return (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-ink">{p.title}</span>
                    {api.data?.framework_label ? (
                      <Badge tone="neutral">{api.data.framework_label}</Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted">
                    {active?.summary ?? p.standard_ref}
                  </p>
                </div>
                <Badge tone="mint" className="shrink-0">
                  {active?.label ?? p.value}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
