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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatIDR } from "@/lib/format";
import { sendJSON } from "@/lib/api";
import type { OnboardingSetupResult, Overview, ReportingPurpose } from "@/lib/api";

type Step = 1 | 2;
type Framework = "SAK_EMKM" | "SAK_EP";
type TaxRegime = "pp23_final" | "badan_31e";

const YEAR_ENDS: Array<{ value: string; label: string }> = [
  { value: "12-31", label: "31 Desember (standar kalender)" },
  { value: "03-31", label: "31 Maret" },
  { value: "06-30", label: "30 Juni" },
  { value: "09-30", label: "30 September" },
];

const PURPOSES: Array<{ value: ReportingPurpose; label: string }> = [
  { value: "internal", label: "Internal / manajemen" },
  { value: "bank", label: "Pembiayaan bank" },
  { value: "investor", label: "Investor / mitra" },
  { value: "tax", label: "Pelaporan pajak" },
];

interface AccountDraft {
  id: string;
  name: string;
  kind: "cash" | "bank";
  last4: string;
  balanceInput: string;
}

const SKIP_KEY = "kenshi.onboarding.skipped";

function nextUniqueAccountName(base: string, existing: AccountDraft[]): string {
  const used = new Set(existing.map((a) => a.name.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  let n = 2;
  while (used.has(`${base} #${n}`.toLowerCase())) n++;
  return `${base} #${n}`;
}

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
  const [yearEnd, setYearEnd] = useState("12-31");
  const [purpose, setPurpose] = useState<ReportingPurpose>("internal");
  const [preparer, setPreparer] = useState("Pemilik");
  const [approver, setApprover] = useState("Pemilik");
  const [taxRegime, setTaxRegime] = useState<TaxRegime>("pp23_final");
  const [pkp, setPkp] = useState(false);
  const [reviewAllDrafts, setReviewAllDrafts] = useState(true);
  const [startDate, setStartDate] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setStartDate((cur) => cur || defaultToday()), 0);
    return () => window.clearTimeout(id);
  }, []);
  const [accounts, setAccounts] = useState<AccountDraft[]>([
    { id: "acc-bank-1", name: "Rekening Bank Utama", kind: "bank", last4: "", balanceInput: "" },
    { id: "acc-cash-1", name: "Kas Tunai", kind: "cash", last4: "", balanceInput: "" },
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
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
  const duplicateNames = (() => {
    const counts = new Map<string, number>();
    for (const a of accounts) {
      const k = a.name.trim().toLowerCase();
      if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  })();
  const hasDuplicateName = duplicateNames.size > 0;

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
        name: nextUniqueAccountName(kind === "cash" ? "Kas Kecil" : "Rekening Bank", prev),
        kind,
        last4: "",
        balanceInput: "",
      },
    ]);
    setFormError(null);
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
    const seenNames = new Set<string>();
    for (let i = 0; i < accounts.length; i++) {
      const a = accounts[i];
      const trimmedName = a.name.trim();
      if (!trimmedName) {
        setFormError(`Nama akun ke-${i + 1} wajib diisi.`);
        return;
      }
      const norm = trimmedName.toLowerCase();
      if (seenNames.has(norm)) {
        setFormError(`Nama akun "${trimmedName}" sudah digunakan. Gunakan nama yang berbeda.`);
        return;
      }
      seenNames.add(norm);
      const last4 = a.last4.trim();
      if (a.kind === "bank" && last4 && !/^\d{4}$/.test(last4)) {
        setFormError(`4 digit rekening pada "${trimmedName}" harus tepat 4 angka.`);
        return;
      }
      const bal = parseRupiahInput(a.balanceInput);
      if (bal === null) {
        setFormError(`Saldo awal "${trimmedName}" harus angka bulat non-negatif (contoh: 25000000).`);
        return;
      }
      payloadAccounts.push({
        name: trimmedName,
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
        year_end: yearEnd,
        purpose,
        preparer: preparer.trim() || "Pemilik",
        approver: approver.trim() || preparer.trim() || "Pemilik",
        tax_regime: taxRegime,
        pkp,
        approval_limit: reviewAllDrafts ? 0 : 1_000_000,
        auto_post_confidence: 0.9,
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

            {/* Postponable settings collapsed behind sensible defaults */}
            <div className="rounded-xl border border-line bg-paper/45">
              <button
                type="button"
                aria-expanded={advancedOpen}
                aria-controls="onb-advanced-fields"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-paper"
              >
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-ink">
                    Opsi lanjutan{" "}
                    <span className="font-normal text-muted">(opsional · bisa diubah nanti di Pengaturan)</span>
                  </p>
                  {!advancedOpen ? (
                    <p className="mt-0.5 truncate text-[11.5px] text-muted">
                      Mulai {startDate || "hari ini"} · Tahun buku{" "}
                      {YEAR_ENDS.find((y) => y.value === yearEnd)?.label
                        .replace(" (standar kalender)", "")
                        .replace("Desember", "Des")
                        .replace("September", "Sep")
                        .replace("Maret", "Mar")
                        .replace("Juni", "Jun") ?? yearEnd}{" "}
                      · {pkp ? "PKP" : "Non-PKP"}
                    </p>
                  ) : null}
                </div>
                <Icon
                  name="chevron-down"
                  className={cx("h-4 w-4 shrink-0 text-muted transition-transform", advancedOpen && "rotate-180")}
                />
              </button>

              {advancedOpen ? (
                <div id="onb-advanced-fields" className="space-y-4 border-t border-line px-4 py-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="onb-start-date" className="block text-[12px] font-semibold text-ink">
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
                        className="mt-1.5"
                      />
                    </div>
                    <div>
                      <label htmlFor="onb-year-end" className="block text-[12px] font-semibold text-ink">
                        Akhir tahun buku
                      </label>
                      <Select value={yearEnd} onValueChange={setYearEnd}>
                        <SelectTrigger id="onb-year-end" className="mt-1.5 text-[13px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {YEAR_ENDS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="onb-purpose" className="block text-[12px] font-semibold text-ink">
                        Tujuan pelaporan
                      </label>
                      <Select value={purpose} onValueChange={(v) => setPurpose(v as ReportingPurpose)}>
                        <SelectTrigger id="onb-purpose" className="mt-1.5 text-[13px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PURPOSES.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label htmlFor="onb-preparer" className="block text-[12px] font-semibold text-ink">
                        Penyusun laporan
                      </label>
                      <Input
                        id="onb-preparer"
                        value={preparer}
                        onChange={(e) => setPreparer(e.target.value)}
                        placeholder="Pemilik"
                        className="mt-1.5"
                      />
                    </div>
                    <div>
                      <label htmlFor="onb-approver" className="block text-[12px] font-semibold text-ink">
                        Penanggung jawab
                      </label>
                      <Input
                        id="onb-approver"
                        value={approver}
                        onChange={(e) => setApprover(e.target.value)}
                        placeholder="Pemilik"
                        className="mt-1.5"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="onb-tax-regime" className="block text-[12px] font-semibold text-ink">
                        Regime pajak penghasilan
                      </label>
                      <Select value={taxRegime} onValueChange={(v) => setTaxRegime(v as TaxRegime)}>
                        <SelectTrigger id="onb-tax-regime" className="mt-1.5 text-[13px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pp23_final">PPh final UMKM 0,5% (PP 23/2018)</SelectItem>
                          <SelectItem value="badan_31e">PPh Badan tarif umum + Pasal 31E</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-end pb-0.5">
                      <label htmlFor="onb-pkp" className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-card px-3.5 py-2 text-[12px] text-ink">
                        <input
                          id="onb-pkp"
                          type="checkbox"
                          checked={pkp}
                          onChange={(e) => setPkp(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-forest"
                        />
                        <span>
                          <span className="block font-semibold">Pengusaha Kena Pajak (PKP)</span>
                          <span className="text-[11px] text-muted">Centang jika usaha memungut PPN.</span>
                        </span>
                      </label>
                    </div>
                  </div>
                  <div className="rounded-lg border border-line bg-card px-3.5 py-2.5 text-[11.5px] leading-snug text-muted">
                    <p className="font-semibold text-ink">Belum yakin? Pakai default.</p>
                    <ul className="mt-1 space-y-0.5">
                      <li><span className="font-medium text-ink-soft">Non-PKP:</span> omzet ≤ Rp4,8 M/th atau belum punya SK PKP.</li>
                      <li><span className="font-medium text-ink-soft">PPh Final 0,5%:</span> omzet ≤ Rp4,8 M/th (OP 7 th · CV 4 th · PT 3 th).</li>
                      <li><span className="font-medium text-ink-soft">Pasal 31E:</span> omzet &gt; Rp4,8 M, fasilitas habis, atau sedang rugi.</li>
                    </ul>
                    <p className="mt-1 text-[10.5px]">Aman diubah nanti di Pengaturan; tidak memposting pajak otomatis.</p>
                  </div>
                </div>
              ) : null}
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
              {accounts.map((acc, idx) => {
                const priorSame = accounts.slice(0, idx).filter((x) => x.kind === acc.kind).length;
                const previewCode =
                  acc.kind === "cash"
                    ? `1-10${String(priorSame).padStart(2, "0")}`
                    : `1-11${String(priorSame).padStart(2, "0")}`;
                return (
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
                        {previewCode}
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
                        aria-invalid={duplicateNames.has(acc.name.trim().toLowerCase())}
                        onChange={(e) => updateAccount(acc.id, { name: e.target.value })}
                        placeholder={acc.kind === "bank" ? "Bank Mandiri" : "Kas Tunai"}
                        className="mt-1"
                      />
                      {duplicateNames.has(acc.name.trim().toLowerCase()) ? (
                        <p className="mt-1 text-[10.5px] text-rust-ink" role="alert">
                          Nama akun sudah digunakan.
                        </p>
                      ) : null}
                    </div>
                    <div>
                      <label htmlFor={`${acc.id}-last4`} className="block text-[10.5px] font-medium text-muted">4 digit akhir</label>
                      <Input
                        id={`${acc.id}-last4`}
                        value={acc.last4}
                        onChange={(e) => updateAccount(acc.id, { last4: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                        disabled={acc.kind === "cash"}
                        placeholder={acc.kind === "bank" ? "1234" : "—"}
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
                );
              })}
            </div>

            <div className="mt-4 rounded-xl border border-line bg-paper/60 p-3.5">
              <label htmlFor="onb-review-all" className="flex cursor-pointer items-start gap-2.5 text-[12px] text-ink">
                <input
                  id="onb-review-all"
                  type="checkbox"
                  checked={reviewAllDrafts}
                  onChange={(e) => setReviewAllDrafts(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-forest"
                />
                <span>
                  <span className="block font-semibold">Tinjau semua draf agen sebelum posting (disarankan)</span>
                  <span className="text-[11px] text-muted">
                    Mengatur batas auto-post ke Rp0 agar tidak ada transaksi pertama yang langsung masuk buku besar tanpa persetujuan Anda. Jika dimatikan: otomatis posting untuk nominal ≤ Rp1.000.000 dan keyakinan ≥ 90%.
                  </span>
                </span>
              </label>
              <p className="mt-2.5 border-t border-line pt-2 text-[11px] text-muted">
                Memiliki saldo awal piutang, persediaan, utang usaha, pinjaman, atau aset tetap? Catat lewat tombol{" "}
                <span className="font-medium text-ink">Jurnal manual</span> di halaman Buku besar setelah setup selesai.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <Button variant="secondary" onClick={() => setStep(1)} disabled={submitting}>
                <Icon name="chevron-left" className="h-4 w-4" />
                Kembali
              </Button>
              <Button onClick={handleSubmit} loading={submitting} disabled={hasDuplicateName} size="lg">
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
                {parsedAccounts.map((acc, idx) => {
                  if (!acc.parsedBalance || acc.parsedBalance <= 0) return null;
                  const priorSame = parsedAccounts.slice(0, idx).filter((x) => x.kind === acc.kind).length;
                  const code =
                    acc.kind === "cash"
                      ? `1-10${String(priorSame).padStart(2, "0")}`
                      : `1-11${String(priorSame).padStart(2, "0")}`;
                  return (
                    <div key={acc.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-white/80">Dr {code} {acc.name || (acc.kind === "cash" ? "Kas" : "Bank")}</span>
                      <span className="tnum shrink-0 font-mono text-white">{formatIDR(acc.parsedBalance)}</span>
                    </div>
                  );
                })}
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
