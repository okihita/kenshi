"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  ErrorBox,
  Kicker,
  Modal,
  PageHeader,
  SectionTitle,
  Skeleton,
} from "@/components/ui";
import ApprovalRulesForm from "@/components/ApprovalRulesForm";
import ComplianceProfileForm from "@/components/ComplianceProfileForm";
import SlideCommit from "@/components/reactbits/SlideCommit";
import { useToast } from "@/components/toast";
import { useApi } from "@/lib/hooks";
import { formatDateTime } from "@/lib/format";
import { accountTypeLabel } from "@/lib/labels";
import { isMockData, resetDemoData } from "@/lib/api";
import type { Account, Company, ComplianceOverview, Overview } from "@/lib/api";

const ACCOUNT_TYPES = ["asset", "liability", "equity", "revenue", "expense"];

export default function SettingsPage() {
  const toast = useToast();
  const companyApi = useApi<Company>("/api/company");
  const accountsApi = useApi<{ accounts: Account[] }>("/api/accounts");
  const overviewApi = useApi<Overview>("/api/overview");
  const complianceApi = useApi<ComplianceOverview>("/api/compliance/overview");

  const [resetOpen, setResetOpen] = useState(false);
  const mock = isMockData();

  const company = companyApi.data;
  const accounts = accountsApi.data?.accounts ?? [];
  const overview = overviewApi.data;

  const resetDemo = () => {
    resetDemoData();
    toast.push({
      tone: "info",
      title: "Data demo dikembalikan ke kondisi awal",
      description: "6 bulan pembukuan, 25 dokumen, dan pengaturan awal dimuat ulang.",
    });
    window.setTimeout(() => window.location.reload(), 900);
  };

  return (
    <div>
      <PageHeader
        title="Pengaturan"
        description="Semua yang mengatur cara agen bekerja: kerangka pelaporan, identitas bisnis, batas persetujuan, bagan akun, dan data demo."
      />

      {companyApi.error && !company ? (
        <ErrorBox message={companyApi.error} onRetry={companyApi.reload} />
      ) : (
        <div className="grid grid-cols-12 gap-4">
          {/* Profile */}
          <Card className="col-span-12 p-5 sm:p-6 lg:col-span-5">
            <SectionTitle aside={<Badge tone="lime" dot>Mode demo</Badge>}>Profil bisnis</SectionTitle>
            <p className="mt-1 text-[12px] text-muted">Identitas yang dipakai di seluruh laporan dan kuitansi.</p>

            <div className="mt-4 flex items-center gap-3.5 rounded-lg border border-line bg-paper/50 px-4 py-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-forest text-[19px] font-semibold text-lime">
                K
              </span>
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-ink">{company?.name ?? "CV Kopi Lereng Merbabu"}</p>
                <p className="mt-0.5 text-[12px] text-muted">Kedai kopi · Braga, Bandung</p>
              </div>
            </div>

            <dl className="mt-4 divide-y divide-line text-[12.5px]">
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-muted">Mata uang</dt>
                <dd className="font-medium text-ink">Rupiah (IDR) · tanpa desimal</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-muted">Periode pembukuan</dt>
                <dd className="font-medium text-ink">Bulanan · Juni–November 2026</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-muted">Dibuat</dt>
                <dd className="font-medium text-ink">{company?.created_at ? formatDateTime(company.created_at) : "—"}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-muted">Sumber data</dt>
                <dd>
                  {mock ? (
                    <Badge tone="sky" icon="shield">Browser · localStorage</Badge>
                  ) : (
                    <Badge tone="mint" icon="shield">API Go</Badge>
                  )}
                </dd>
              </div>
            </dl>
          </Card>

          {/* Accounting framework & reporting profile */}
          {complianceApi.error && !complianceApi.data ? (
            <Card className="col-span-12 p-5 sm:p-6">
              <SectionTitle>Kerangka &amp; pelaporan</SectionTitle>
              <div className="mt-3">
                <ErrorBox message={complianceApi.error} onRetry={complianceApi.reload} />
              </div>
            </Card>
          ) : complianceApi.data ? (
            <ComplianceProfileForm
              key={`${complianceApi.data.profile.framework}-${complianceApi.data.profile.updated_at ?? "seed"}-${complianceApi.data.period.status}`}
              overview={complianceApi.data}
            />
          ) : (
            <Card className="col-span-12 p-5 sm:p-6">
              <SectionTitle>Kerangka &amp; pelaporan</SectionTitle>
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                <Skeleton className="h-36 rounded-lg" />
                <Skeleton className="h-36 rounded-lg" />
              </div>
            </Card>
          )}

          {/* Approval rules */}
          <Card className="col-span-12 p-5 sm:p-6 lg:col-span-7">
            <SectionTitle aside={<Badge tone="neutral" icon="shield">Otomatis dengan batas</Badge>}>Aturan persetujuan</SectionTitle>
            <p className="mt-1 text-[12px] text-muted">
              Agen hanya boleh memposting sendiri jika memenuhi dua syarat sekaligus. Sisanya menunggu keputusan Anda.
            </p>
            <div className="mt-4">
              {company ? (
                <ApprovalRulesForm company={company} />
              ) : (
                <div className="space-y-3">
                  <Skeleton className="h-11 rounded-lg" />
                  <Skeleton className="h-32 rounded-lg" />
                </div>
              )}
            </div>
          </Card>

          {/* Chart of accounts */}
          <Card className="col-span-12 p-5 sm:p-6">
            <SectionTitle
              aside={
                <span className="flex items-center gap-2">
                  <Badge tone="neutral">{accounts.length} akun</Badge>
                </span>
              }
            >
              Bagan akun
            </SectionTitle>
            <p className="mt-1 text-[12px] text-muted">
              Dua akun PPN sudah disiapkan: PPN Masukan (1-1400) untuk pembelian dan PPN Keluaran (2-2000) untuk penjualan.
            </p>
            {accountsApi.loading && !accountsApi.data ? (
              <Skeleton className="mt-4 h-60 rounded-lg" />
            ) : (
              <div className="mt-4 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {ACCOUNT_TYPES.map((type) => {
                  const items = accounts.filter((a) => a.type === type);
                  if (items.length === 0) return null;
                  return (
                    <div key={type}>
                      <div className="flex items-center gap-2">
                        <Kicker>{accountTypeLabel(type)}</Kicker>
                        <span className="h-px flex-1 bg-line" />
                        <span className="font-mono text-[10px] text-muted">{items.length}</span>
                      </div>
                      <ul className="mt-2.5 space-y-1.5">
                        {items.map((a) => (
                          <li key={a.code} className="flex items-baseline gap-2 text-[12.5px]">
                            <span className="w-11 shrink-0 font-mono text-[10.5px] text-muted">{a.code}</span>
                            <span className="min-w-0 flex-1 text-ink-soft">{a.name}</span>
                            {a.code === "1-1400" || a.code === "2-2000" ? (
                              <Badge tone="amber" className="!px-1.5 !text-[10px]">PPN</Badge>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Demo data */}
          <Card className="col-span-12 p-5 sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-paper text-forest">
                    <Icon name="layers" className="h-4 w-4" />
                  </span>
                  <SectionTitle>Data demo</SectionTitle>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                  Prototipe ini berjalan di browser Anda: {overview?.documents ?? 0} dokumen,{" "}
                  {overview?.journals ?? 0} jurnal, {overview?.pending_count ?? 0} draf menunggu. Semua perubahan tersimpan
                  di <span className="font-mono text-[11.5px] text-ink-soft">localStorage</span> perangkat ini saja.
                  Tanpa kunci LLM di server, tidak ada data yang dikirim keluar; jika <span className="font-mono text-[11.5px] text-ink-soft">KENSHI_LLM_API_KEY</span>{" "}
                  dikonfigurasi, pertanyaan chat dan ringkasan buku besar dikirim ke penyedia AI (Command Code) untuk
                  dirumuskan ulang — semua angka tetap dihitung lokal.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge tone="neutral" icon="shield">CV Kopi Lereng Merbabu · fiktif</Badge>
                  <Badge tone="neutral" icon="clock">6 bulan · Jun–Nov 2026</Badge>
                  <Badge tone="neutral" icon="lock">Data lokal</Badge>
                </div>
              </div>
              <div className="shrink-0">
                <Button
                  variant="secondary"
                  icon="refresh"
                  onClick={() => setResetOpen(true)}
                  disabled={!mock}
                  className="border-rust-line text-rust-ink hover:border-rust hover:bg-rust-soft"
                >
                  Reset data demo
                </Button>
                {!mock ? (
                  <p className="mt-2 max-w-[220px] text-[11px] leading-relaxed text-muted">
                    Reset hanya tersedia saat memakai data demo (browser), bukan API.
                  </p>
                ) : null}
              </div>
            </div>
          </Card>
        </div>
      )}

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset data demo?"
        subtitle="Kembalikan semuanya ke kondisi awal — dokumen, jurnal, dan aturan persetujuan."
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetOpen(false)}>
              Batal
            </Button>
            <SlideCommit
              label="Geser untuk reset"
              doneLabel="Data demo direset"
              errorLabel="Gagal reset"
              width={300}
              height={46}
              radius={10}
              trackColor="#fbe9e6"
              handleColor="#b02a1c"
              successColor="#157a5e"
              dangerColor="#b02a1c"
              onConfirm={resetDemo}
              icon={<Icon name="refresh" className="h-4 w-4" />}
              className="mx-auto sm:mx-0"
            />
          </>
        }
      >
        <div className="flex items-start gap-2.5 rounded-lg border border-rust-line bg-rust-soft px-4 py-3 text-[13px] leading-relaxed text-rust-ink">
          <Icon name="alert" className="mt-0.5 h-4 w-4" />
          <p>
            Semua perubahan lokal — dokumen yang Anda unggah, jurnal yang disetujui, pengaturan batas — akan diganti data
            demo awal: 6 bulan pembukuan CV Kopi Lereng Merbabu (25 dokumen, 83 jurnal, 3 draf menunggu).
          </p>
        </div>
        <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
          Geser tuas sampai ujung. Tindakan ini tidak bisa dibatalkan setelah dijalankan.
        </p>
      </Modal>
    </div>
  );
}
