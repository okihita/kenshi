"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  ErrorBox,
  Input,
  Kicker,
  Modal,
  PageHeader,
  SectionTitle,
  Skeleton,
} from "@/components/ui";
import ApprovalRulesForm from "@/components/ApprovalRulesForm";
import ComplianceProfileForm from "@/components/ComplianceProfileForm";
import { AddAccountInline, CashAccountsCard } from "@/components/SettingsMasterData";
import { AccountingPoliciesCard } from "@/components/settings/AccountingPoliciesCard";
import { CounterpartiesCard } from "@/components/settings/CounterpartiesCard";
import SlideCommit from "@/components/reactbits/SlideCommit";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatDateTime } from "@/lib/format";
import { accountTypeLabel } from "@/lib/labels";
import { isMockData, resetDemoData, sendJSON } from "@/lib/api";
import type { Account, Company, ComplianceOverview, Overview } from "@/lib/api";

const ACCOUNT_TYPES = ["asset", "liability", "equity", "revenue", "expense"];

export default function SettingsPage() {
  const toast = useToast();
  const companyApi = useApi<Company>("/api/company");
  const accountsApi = useApi<{ accounts: Account[] }>("/api/accounts");
  const overviewApi = useApi<Overview>("/api/overview");
  const complianceApi = useApi<ComplianceOverview>("/api/compliance/overview");

  const [resetOpen, setResetOpen] = useState(false);
  const [companyNameDraft, setCompanyNameDraft] = useState<string | null>(null);
  const [pkpDraft, setPkpDraft] = useState<boolean | null>(null);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const mock = isMockData();

  const company = companyApi.data;
  const accounts = accountsApi.data?.accounts ?? [];
  const overview = overviewApi.data;
  const pendingCount = overview?.pending_count ?? 0;
  const activeName = companyNameDraft ?? company?.name ?? "";
  const activePKP = pkpDraft ?? Boolean(company?.pkp);
  const identityDirty =
    company !== null &&
    company !== undefined &&
    (activeName.trim() !== company.name || activePKP !== Boolean(company.pkp));

  const saveIdentity = async () => {
    if (!company || !identityDirty || savingIdentity || !activeName.trim()) return;
    setSavingIdentity(true);
    try {
      await sendJSON<Company>("/api/company", "PATCH", {
        name: activeName.trim(),
        pkp: activePKP,
      });
      setCompanyNameDraft(null);
      setPkpDraft(null);
      notifyDataChanged();
      toast.push({ tone: "success", title: "Profil usaha diperbarui", description: activeName.trim() });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal menyimpan profil usaha",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      setSavingIdentity(false);
    }
  };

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
    <div className="@container">
      <PageHeader
        title="Pengaturan"
        description="Semua yang mengatur cara agen bekerja: kerangka pelaporan, identitas bisnis, batas persetujuan, bagan akun, dan data demo."
      />

      {companyApi.error && !company ? (
        <ErrorBox message={companyApi.error} onRetry={companyApi.reload} />
      ) : (
        <div className="grid grid-cols-1 gap-4 @min-[860px]:grid-cols-[minmax(0,1fr)_340px]">
          {/* Accounting framework & reporting profile — main column */}
          {complianceApi.error && !complianceApi.data ? (
            <Card className="order-2 min-w-0 p-5 sm:p-6 @min-[860px]:order-1">
              <SectionTitle>Kerangka &amp; pelaporan</SectionTitle>
              <div className="mt-3">
                <ErrorBox message={complianceApi.error} onRetry={complianceApi.reload} />
              </div>
            </Card>
          ) : complianceApi.data ? (
            <ComplianceProfileForm
              key={`${complianceApi.data.profile.framework}-${complianceApi.data.profile.updated_at ?? "seed"}-${complianceApi.data.period.status}`}
              overview={complianceApi.data}
              className="order-2 min-w-0 @min-[860px]:order-1"
            />
          ) : (
            <Card className="order-2 min-w-0 p-5 sm:p-6 @min-[860px]:order-1">
              <SectionTitle>Kerangka &amp; pelaporan</SectionTitle>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-28 rounded-lg" />
                <Skeleton className="h-28 rounded-lg" />
              </div>
            </Card>
          )}

          {/* Business profile — right rail top */}
          <Card className="order-1 flex min-w-0 flex-col p-5 sm:p-6 @min-[860px]:order-2">
            <SectionTitle
              aside={
                <Badge tone={mock ? "lime" : "mint"} dot>
                  {mock ? "Mode demo" : "Mode API"}
                </Badge>
              }
            >
              Profil bisnis
            </SectionTitle>
            <p className="mt-1 text-[12px] text-muted">Identitas yang dipakai di seluruh laporan dan kuitansi.</p>

            <div className="mt-4 space-y-2.5">
              <div>
                <label htmlFor="settings-company-name" className="block text-[11px] font-medium text-muted">
                  Nama usaha
                </label>
                <Input
                  id="settings-company-name"
                  value={activeName}
                  disabled={mock}
                  onChange={(e) => setCompanyNameDraft(e.target.value)}
                  className="mt-1 h-9 text-[12.5px]"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-soft">
                <input
                  type="checkbox"
                  checked={activePKP}
                  disabled={mock}
                  onChange={(e) => setPkpDraft(e.target.checked)}
                  className="h-4 w-4 accent-forest"
                />
                Pengusaha Kena Pajak (PKP / memungut PPN)
              </label>
              {!mock && identityDirty ? (
                <Button size="sm" icon="check" loading={savingIdentity} disabled={!activeName.trim()} onClick={() => void saveIdentity()}>
                  Simpan profil
                </Button>
              ) : null}
            </div>

            <dl className="mt-4 flex flex-1 flex-col divide-y divide-line text-[12.5px]">
              <div className="flex flex-1 items-center justify-between gap-3 py-3">
                <dt className="text-muted">Mata uang</dt>
                <dd className="text-right font-medium text-ink">Rupiah (IDR) · tanpa desimal</dd>
              </div>
              <div className="flex flex-1 items-center justify-between gap-3 py-3">
                <dt className="text-muted">Periode pembukuan</dt>
                <dd className="text-right font-medium text-ink">
                  Bulanan · {complianceApi.data?.period.label ?? (mock ? "Juni–November 2026" : "—")}
                </dd>
              </div>
              <div className="flex flex-1 items-center justify-between gap-3 py-3">
                <dt className="text-muted">Dibuat</dt>
                <dd className="text-right font-medium text-ink">{company?.created_at ? formatDateTime(company.created_at) : "—"}</dd>
              </div>
              <div className="flex flex-1 items-center justify-between gap-3 py-3">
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

            <div className="mt-4 border-t border-line pt-4">
              <Kicker className="text-[10.5px] uppercase tracking-[0.08em]">Ringkasan ruang kerja</Kicker>
              <dl className="mt-3 grid grid-cols-3 gap-3">
                <div>
                  <dt className="text-[10.5px] font-medium text-muted">Dokumen</dt>
                  <dd className="tnum mt-1.5 text-[20px] font-semibold leading-none text-ink">
                    {overview?.documents ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-medium text-muted">Jurnal</dt>
                  <dd className="tnum mt-1.5 text-[20px] font-semibold leading-none text-ink">
                    {overview?.journals ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-medium text-muted">Draf menunggu</dt>
                  <dd
                    className={
                      pendingCount > 0
                        ? "tnum mt-1.5 text-[20px] font-semibold leading-none text-amber-ink"
                        : "tnum mt-1.5 text-[20px] font-semibold leading-none text-ink-soft"
                    }
                  >
                    {overview?.pending_count ?? "—"}
                  </dd>
                </div>
              </dl>
            </div>
          </Card>

          {/* Approval rules — main column */}
          <Card className="order-3 flex min-w-0 flex-col p-5 sm:p-6">
            <SectionTitle aside={<Badge tone="neutral" icon="shield">Otomatis dengan batas</Badge>}>
              Aturan persetujuan
            </SectionTitle>
            <p className="mt-1 text-[12px] text-muted">
              Agen hanya boleh memposting sendiri jika memenuhi dua syarat sekaligus. Sisanya menunggu keputusan Anda.
            </p>
            <div className="mt-4 flex flex-1 flex-col">
              {company ? (
                <ApprovalRulesForm company={company} fillHeight />
              ) : (
                <div className="space-y-3">
                  <Skeleton className="h-11 rounded-lg" />
                  <Skeleton className="h-32 rounded-lg" />
                </div>
              )}
            </div>
          </Card>

          <CashAccountsCard accounts={company?.cash_accounts ?? []} disabled={mock} />
          <AccountingPoliciesCard />
          <CounterpartiesCard accounts={accountsApi.data?.accounts ?? []} />

          {/* Chart of accounts — full width bottom (mobile order 4) */}
          <Card className="order-5 min-w-0 p-5 sm:p-6 @min-[860px]:order-6 @min-[860px]:col-span-2">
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
              <div className="mt-4 grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 @min-[860px]:grid-cols-5">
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
                          <li key={a.code} className="flex items-baseline gap-1.5 text-[12px]">
                            <span className="w-10 shrink-0 font-mono text-[10px] text-muted">{a.code}</span>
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
            <AddAccountInline disabled={mock} />
          </Card>

          {/* Demo data — right rail bottom (mobile last) */}
          <Card className="order-6 flex min-w-0 flex-1 flex-col p-5 sm:p-6 @min-[860px]:order-4">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-paper text-forest">
                <Icon name="layers" className="h-4 w-4" />
              </span>
              <SectionTitle>Data demo</SectionTitle>
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
              {mock ? (
                <>
                  Prototipe ini berjalan di browser Anda:{" "}
                  <span className="tnum font-medium text-ink-soft">{overview?.documents ?? 0}</span> dokumen,{" "}
                  <span className="tnum font-medium text-ink-soft">{overview?.journals ?? 0}</span> jurnal,{" "}
                  <span className="tnum font-medium text-ink-soft">{overview?.pending_count ?? 0}</span> draf menunggu.
                  Semua perubahan tersimpan di{" "}
                  <span className="font-mono text-[11px] text-ink-soft">localStorage</span> perangkat ini saja.
                </>
              ) : (
                <>
                  Data berjalan di server Go + PostgreSQL:{" "}
                  <span className="tnum font-medium text-ink-soft">{overview?.documents ?? 0}</span> dokumen,{" "}
                  <span className="tnum font-medium text-ink-soft">{overview?.journals ?? 0}</span> jurnal,{" "}
                  <span className="tnum font-medium text-ink-soft">{overview?.pending_count ?? 0}</span> draf menunggu.
                  Semua perubahan tersimpan di{" "}
                  <span className="font-mono text-[11px] text-ink-soft">basis data server</span>.
                </>
              )}
            </p>
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-line bg-paper/40 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
              <Icon name="shield" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
              <p>
                Tanpa kunci LLM di server, tidak ada data yang dikirim keluar; jika{" "}
                <span className="font-mono text-[10.5px] text-ink-soft">KENSHI_LLM_API_KEY</span> dikonfigurasi,
                pertanyaan chat dan ringkasan buku besar dikirim ke penyedia AI eksternal untuk dirumuskan ulang,
                semua angka tetap dihitung deterministik oleh mesin.
              </p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge tone="neutral" icon="shield">
                {company?.name === "CV Kopi Lereng Merbabu" || mock
                  ? `${company?.name ?? "Demo"} · fiktif`
                  : company?.name ?? "Workspace"}
              </Badge>
              <Badge tone="neutral" icon="clock">
                {mock ? "6 bulan · Jun–Nov 2026" : `${complianceApi.data?.period.label ?? "Belum ada periode"} · PostgreSQL`}
              </Badge>
              <Badge tone="neutral" icon="lock">{mock ? "Data lokal" : "Data server"}</Badge>
            </div>
            <div className="mt-auto flex flex-wrap items-start gap-2 pt-5 @min-[860px]:flex-col @min-[860px]:items-stretch">
              <Button
                variant="secondary"
                icon="refresh"
                onClick={() => setResetOpen(true)}
                disabled={!mock}
                className="w-full border-rust-line text-rust-ink hover:border-rust hover:bg-rust-soft sm:w-auto @min-[860px]:w-full"
              >
                Reset data demo
              </Button>
              {!mock ? (
                <p className="max-w-[240px] text-[11px] leading-relaxed text-muted">
                  Reset hanya tersedia di mode browser (mock). Pada mode API, muat ulang server dengan basis data baru.
                </p>
              ) : (
                <p className="text-[11px] leading-relaxed text-muted">
                  Reset mengganti seluruh data demo di browser ini; halaman dimuat ulang setelah dikonfirmasi.
                </p>
              )}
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
            demo awal (dokumen, jurnal, dan draf bawaan mode browser).
          </p>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          Geser tuas sampai ujung. Tindakan ini tidak bisa dibatalkan setelah dijalankan.
        </p>
      </Modal>
    </div>
  );
}
