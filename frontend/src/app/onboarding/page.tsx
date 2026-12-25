"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  ErrorBox,
  Input,
  Kicker,
  PageHeader,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatIDR } from "@/lib/format";
import { sendJSON } from "@/lib/api";
import type { OnboardingSetupResult, Overview } from "@/lib/api";

type Step = 1 | 2;
type Framework = "SAK_EMKM" | "SAK_EP";

interface AccountDraft {
  id: string;
  name: string;
  kind: "cash" | "bank";
  last4: string;
  balanceInput: string;
}

const SKIP_KEY = "kenshi.onboarding.skipped";

function parseRupiahInput(raw: string): number | null {
  const withoutPrefix = raw.trim().replace(/^rp\s*/i, "");
  const cleaned = withoutPrefix.replace(/[\s.,]/g, "");
  if (cleaned === "") return 0;
  if (!/^\d+$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isSafeInteger(num) || num < 0) return null;
  return num;
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function defaultToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function OnboardingPage() {
  const router = useRouter();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Overview>("/api/overview");

  const [step, setStep] = useState<Step>(1);
  const [companyName, setCompanyName] = useState("");
  const [framework, setFramework] = useState<Framework>("SAK_EMKM");
  const [startDate, setStartDate] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setStartDate((cur) => cur || defaultToday()), 0);
    return () => window.clearTimeout(id);
  }, []);
  const [accounts, setAccounts] = useState<AccountDraft[]>([
    { id: "acc-bank-1", name: "Bank BCA", kind: "bank", last4: "", balanceInput: "" },
    { id: "acc-cash-1", name: "Kas Tunai", kind: "cash", last4: "", balanceInput: "" },
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const submitLockRef = useRef(false);

  const parsedAccounts = accounts.map((acc) => ({
    ...acc,
    parsedBalance: parseRupiahInput(acc.balanceInput),
  }));
  const cashTotal = parsedAccounts
    .filter((a) => a.kind === "cash" && a.parsedBalance !== null)
    .reduce((sum, a) => sum + (a.parsedBalance ?? 0), 0);
  const bankTotal = parsedAccounts
    .filter((a) => a.kind === "bank" && a.parsedBalance !== null)
    .reduce((sum, a) => sum + (a.parsedBalance ?? 0), 0);
  const grandTotal = cashTotal + bankTotal;

  const updateAccount = (id: string, patch: Partial<AccountDraft>) => {
    setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setFormError(null);
  };

  const addAccount = (kind: "cash" | "bank") => {
    if (accounts.length >= 20) return;
    setAccounts((prev) => [
      ...prev,
      {
        id: `acc-${Date.now()}-${prev.length}`,
        name: kind === "cash" ? "Kas Kecil" : "Bank Mandiri",
        kind,
        last4: "",
        balanceInput: "",
      },
    ]);
  };

  const removeAccount = (id: string) => {
    if (accounts.length <= 1) return;
    setAccounts((prev) => prev.filter((a) => a.id !== id));
    setFormError(null);
  };

  const goStep2 = () => {
    if (!companyName.trim()) {
      setFormError("Nama usaha wajib diisi sebelum melanjutkan.");
      return;
    }
    const effectiveDate = startDate || defaultToday();
    if (!startDate) setStartDate(effectiveDate);
    if (!isValidCalendarDate(effectiveDate)) {
      setFormError("Tanggal mulai bukan tanggal kalender yang valid (format YYYY-MM-DD).");
      return;
    }
    setFormError(null);
    setStep(2);
  };

  const skipOnboarding = () => {
    try {
      window.sessionStorage.setItem(SKIP_KEY, "1");
    } catch {
      // ignore storage errors
    }
    router.push("/");
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || submitting) return;
    if (!companyName.trim()) {
      setStep(1);
      setFormError("Nama usaha wajib diisi.");
      return;
    }
    if (!isValidCalendarDate(startDate)) {
      setStep(1);
      setFormError("Tanggal mulai bukan tanggal kalender yang valid (format YYYY-MM-DD).");
      return;
    }
    if (!Number.isSafeInteger(grandTotal)) {
      setFormError("Total saldo awal melebihi batas nominal yang didukung.");
      return;
    }
    if (accounts.length === 0) {
      setFormError("Minimal satu akun kas atau bank wajib didaftarkan.");
      return;
    }
    const payloadAccounts: Array<{
      name: string;
      kind: "cash" | "bank";
      last4?: string;
      opening_balance: number;
    }> = [];
    for (let i = 0; i < accounts.length; i++) {
      const a = accounts[i];
      if (!a.name.trim()) {
        setFormError(`Nama akun ke-${i + 1} wajib diisi.`);
        return;
      }
      const last4 = a.last4.trim();
      if (a.kind === "bank" && last4 && !/^\d{1,4}$/.test(last4)) {
        setFormError(`4 digit rekening pada "${a.name}" hanya boleh angka (maks. 4 digit).`);
        return;
      }
      const bal = parseRupiahInput(a.balanceInput);
      if (bal === null) {
        setFormError(`Saldo awal "${a.name}" harus angka bulat non-negatif (contoh: 25000000).`);
        return;
      }
      payloadAccounts.push({
        name: a.name.trim(),
        kind: a.kind,
        ...(a.kind === "bank" && last4 ? { last4 } : {}),
        opening_balance: bal,
      });
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await sendJSON<OnboardingSetupResult>("/api/onboarding/setup", "POST", {
        company_name: companyName.trim(),
        framework,
        start_date: startDate,
        accounts: payloadAccounts,
      });
      setSubmitted(true);
      try {
        window.sessionStorage.removeItem(SKIP_KEY);
      } catch {
        // ignore storage errors
      }
      notifyDataChanged();
      toast.push({
        tone: "success",
        title: "Setup awal selesai",
        description: res.opening_journal_id
          ? `Jurnal pembuka ${res.opening_journal_id} diposting (${formatIDR(res.opening_total)}).`
          : `${res.accounts.length} akun kas/bank tersimpan. Siap menerima dokumen pertama.`,
      });
      router.replace("/");
    } catch (e) {
      submitLockRef.current = false;
      setFormError(e instanceof Error ? e.message : "Gagal menyimpan setup awal.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted || (loading && !data)) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    );
  }
  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;

  if (data && !data.needs_onboarding) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <Card className="p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-mint text-mint-ink">
            <Icon name="check-circle" className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-[18px] font-semibold text-ink">Perusahaan sudah diinisialisasi</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            <span className="font-medium text-ink-soft">{data.company.name}</span> sudah memiliki pembukuan aktif ({data.documents} dokumen, {data.journals} jurnal). Setup awal hanya berjalan pada basis data kosong.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/" className={buttonStyles("primary", "md")}>
              Buka Ringkasan
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
            <Link href="/settings" className={buttonStyles("secondary", "md")}>
              Pengaturan
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl pb-10">
      <PageHeader
        title="Siapkan buku besar Anda"
        description="Dua langkah singkat sebelum mengunggah dokumen pertama: identitas usaha, lalu akun kas & rekening bank dengan saldo awal."
        actions={
          <button
            type="button"
            onClick={skipOnboarding}
            className="cursor-pointer text-[12px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
          >
            Lewati untuk sekarang
          </button>
        }
      />

      {/* Step indicator */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          aria-current={step === 1 ? "step" : undefined}
          onClick={() => setStep(1)}
          className={cx(
            "flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
            step === 1
              ? "border-forest bg-card shadow-[0_1px_2px_rgba(13,33,55,0.06)]"
              : "border-line bg-paper/60 hover:bg-card",
          )}
        >
          <span
            className={cx(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-semibold",
              step === 1 ? "bg-forest text-white" : "bg-mint text-mint-ink",
            )}
          >
            {step === 1 ? "1" : <Icon name="check" className="h-3.5 w-3.5" />}
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-ink">Identitas usaha</p>
            <p className="truncate text-[11px] text-muted">Nama, tanggal mulai, standar laporan</p>
          </div>
        </button>

        <button
          type="button"
          aria-current={step === 2 ? "step" : undefined}
          onClick={goStep2}
          className={cx(
            "flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
            step === 2
              ? "border-forest bg-card shadow-[0_1px_2px_rgba(13,33,55,0.06)]"
              : "border-line bg-paper/60 hover:bg-card",
          )}
        >
          <span
            className={cx(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-semibold",
              step === 2 ? "bg-forest text-white" : "bg-line text-muted",
            )}
          >
            2
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-ink">Kas, bank &amp; saldo awal</p>
            <p className="truncate text-[11px] text-muted">Otomatis membentuk jurnal pembuka</p>
          </div>
        </button>
      </div>

      {formError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-rust-line bg-rust-soft px-4 py-3 text-[12.5px] text-rust-ink"
        >
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      ) : null}

      {step === 1 ? (
        <Card className="p-5 sm:p-7">
          <div className="space-y-5">
            <div>
              <label htmlFor="onb-company-name" className="block text-[12.5px] font-semibold text-ink">
                Nama usaha
              </label>
              <Input
                id="onb-company-name"
                value={companyName}
                onChange={(e) => {
                  setCompanyName(e.target.value);
                  setFormError(null);
                }}
                placeholder="Mis. CV Kopi Nusantara"
                maxLength={120}
                className="mt-1.5"
              />
            </div>

            <div>
              <label htmlFor="onb-start-date" className="block text-[12.5px] font-semibold text-ink">
                Tanggal mulai pembukuan
              </label>
              <Input
                id="onb-start-date"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setFormError(null);
                }}
                className="mt-1.5 sm:max-w-[240px]"
              />
              <p className="mt-1 text-[11.5px] text-muted">
                Jurnal pembuka saldo awal akan dicatat pada tanggal ini.
              </p>
            </div>

            <div>
              <p className="text-[12.5px] font-semibold text-ink">Standar pelaporan keuangan</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      id: "SAK_EMKM" as Framework,
                      title: "SAK EMKM",
                      badge: "Paling umum",
                      desc: "Cocok untuk UMKM: laporan ringkas (Laba Rugi, Posisi Keuangan, Catatan).",
                    },
                    {
                      id: "SAK_EP" as Framework,
                      title: "SAK EP",
                      badge: "Lengkap",
                      desc: "Untuk usaha berkembang: mencakup Perubahan Ekuitas, Arus Kas, dan rekonsiliasi fiskal.",
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={framework === opt.id}
                    onClick={() => setFramework(opt.id)}
                    className={cx(
                      "cursor-pointer rounded-xl border p-4 text-left transition-colors",
                      framework === opt.id
                        ? "border-forest bg-lime-soft/50"
                        : "border-line bg-card hover:border-line-strong",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-ink">{opt.title}</span>
                      <Badge tone={framework === opt.id ? "lime" : "neutral"}>{opt.badge}</Badge>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-line pt-5">
              <Button onClick={goStep2} size="lg">
                Lanjut ke kas &amp; bank
                <Icon name="arrow-right" className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_310px]">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Akun kas &amp; rekening bank</h2>
                <p className="mt-0.5 text-[12px] text-muted">
                  Masukkan saldo per {startDate}. Boleh Rp0 jika baru memulai dari nol.
                </p>
              </div>
              <div className="flex gap-1.5">
                <Button variant="secondary" size="sm" disabled={accounts.length >= 20} onClick={() => addAccount("bank")}>
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Bank
                </Button>
                <Button variant="secondary" size="sm" disabled={accounts.length >= 20} onClick={() => addAccount("cash")}>
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Kas
                </Button>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-xl border border-line bg-paper/45 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-pressed={acc.kind === "bank"}
                        onClick={() => updateAccount(acc.id, { kind: "bank" })}
                        className={cx(
                          "cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors",
                          acc.kind === "bank"
                            ? "border-forest bg-forest text-white"
                            : "border-line bg-card text-muted hover:text-ink",
                        )}
                      >
                        Bank
                      </button>
                      <button
                        type="button"
                        aria-pressed={acc.kind === "cash"}
                        onClick={() => updateAccount(acc.id, { kind: "cash", last4: "" })}
                        className={cx(
                          "cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors",
                          acc.kind === "cash"
                            ? "border-forest bg-forest text-white"
                            : "border-line bg-card text-muted hover:text-ink",
                        )}
                      >
                        Kas tunai
                      </button>
                      <span className="font-mono text-[10px] text-muted">
                        {acc.kind === "cash" ? "1-1000" : "1-1100"}
                      </span>
                    </div>
                    {accounts.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeAccount(acc.id)}
                        aria-label={`Hapus akun ${acc.name}`}
                        className="cursor-pointer rounded p-1 text-muted hover:bg-rust-soft hover:text-rust-ink"
                      >
                        <Icon name="x" className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  <div className="mt-3 grid gap-2.5 sm:grid-cols-[1fr_104px_170px]">
                    <div>
                      <label htmlFor={`${acc.id}-name`} className="block text-[10.5px] font-medium text-muted">Nama akun</label>
                      <Input
                        id={`${acc.id}-name`}
                        value={acc.name}
                        onChange={(e) => updateAccount(acc.id, { name: e.target.value })}
                        placeholder={acc.kind === "bank" ? "Bank BCA" : "Kas Tunai"}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <label htmlFor={`${acc.id}-last4`} className="block text-[10.5px] font-medium text-muted">4 digit akhir</label>
                      <Input
                        id={`${acc.id}-last4`}
                        value={acc.last4}
                        onChange={(e) => updateAccount(acc.id, { last4: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                        disabled={acc.kind === "cash"}
                        placeholder={acc.kind === "bank" ? "4821" : "—"}
                        inputMode="numeric"
                        maxLength={4}
                        className="mt-1 font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor={`${acc.id}-balance`} className="block text-[10.5px] font-medium text-muted">Saldo awal (Rp)</label>
                      <Input
                        id={`${acc.id}-balance`}
                        value={acc.balanceInput}
                        onChange={(e) => updateAccount(acc.id, { balanceInput: e.target.value })}
                        placeholder="0"
                        inputMode="numeric"
                        className="mt-1 tnum text-right font-mono"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <Button variant="secondary" onClick={() => setStep(1)} disabled={submitting}>
                <Icon name="chevron-left" className="h-4 w-4" />
                Kembali
              </Button>
              <Button onClick={handleSubmit} loading={submitting} size="lg">
                Simpan &amp; mulai pembukuan
                <Icon name="check" className="h-4 w-4" />
              </Button>
            </div>
          </Card>

          {/* Live balanced opening-journal preview */}
          <aside>
            <Card className="bg-forest-deep p-5 text-paper">
              <Kicker className="text-lime">Pratinjau jurnal pembuka</Kicker>
              <p className="tnum mt-2 text-[26px] font-semibold leading-none">{formatIDR(grandTotal)}</p>
              <p className="mt-1 text-[11.5px] text-white/60">
                {grandTotal > 0
                  ? `Otomatis diposting pada ${startDate}.`
                  : "Saldo Rp0 — tidak membuat jurnal kosong."}
              </p>

              <div className="mt-4 space-y-2 border-t border-white/15 pt-3 text-[11.5px]">
                {cashTotal > 0 ? (
                  <div className="flex items-center justify-between">
                    <span className="text-white/80">Dr 1-1000 Kas</span>
                    <span className="tnum font-mono text-white">{formatIDR(cashTotal)}</span>
                  </div>
                ) : null}
                {bankTotal > 0 ? (
                  <div className="flex items-center justify-between">
                    <span className="text-white/80">Dr 1-1100 Bank</span>
                    <span className="tnum font-mono text-white">{formatIDR(bankTotal)}</span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between border-t border-white/10 pt-2">
                  <span className="text-white/80">Cr 3-1000 Modal Pemilik</span>
                  <span className="tnum font-mono text-lime">{formatIDR(grandTotal)}</span>
                </div>
              </div>

              <p className="mt-4 text-[11px] leading-relaxed text-white/55">
                Debit dan Kredit selalu seimbang ({formatIDR(grandTotal)} = {formatIDR(grandTotal)}). Usaha: <span className="text-white/90">{companyName || "—"}</span> · {framework === "SAK_EP" ? "SAK EP" : "SAK EMKM"}.
              </p>
            </Card>
          </aside>
        </div>
      )}
    </div>
  );
}
