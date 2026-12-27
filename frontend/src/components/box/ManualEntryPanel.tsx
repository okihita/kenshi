"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { AccountCombobox } from "@/components/AccountCombobox";
import {
  Badge,
  Button,
  Card,
  Input,
  Kicker,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cx,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatIDR } from "@/lib/format";
import { getJSON, sendJSON, uploadJournalEvidence } from "@/lib/api";
import { inferArtifactMime } from "@/lib/artifact-store";
import type { Account, Company, Journal, ManualRequirementsResponse } from "@/lib/api";

type Intent = "out" | "in" | "transfer";

const INTENTS: Array<{
  id: Intent;
  label: string;
  desc: string;
  icon: "arrow-up" | "arrow-down" | "refresh";
  activeCard: string;
  activeIcon: string;
  idleIcon: string;
}> = [
  {
    id: "out",
    label: "Uang keluar",
    desc: "Bayar sewa, bahan, gaji, operasional, aset",
    icon: "arrow-up",
    activeCard: "border-clay bg-clay-soft",
    activeIcon: "bg-clay text-white",
    idleIcon: "bg-clay-soft text-clay-ink",
  },
  {
    id: "in",
    label: "Uang masuk",
    desc: "Penjualan, pencairan pinjaman, modal",
    icon: "arrow-down",
    activeCard: "border-mint-ink bg-mint",
    activeIcon: "bg-mint-ink text-white",
    idleIcon: "bg-mint text-mint-ink",
  },
  {
    id: "transfer",
    label: "Pindah saldo",
    desc: "Mutasi antar kas dan rekening bank",
    icon: "refresh",
    activeCard: "border-forest bg-sky-soft",
    activeIcon: "bg-forest text-white",
    idleIcon: "bg-sky-soft text-sky-ink",
  },
];

const ACCEPT_PROOF = ".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx";

function todayISO(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }
}

function isValidCalendarDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function parseRupiahStrict(raw: string): number | null {
  const trimmed = raw.trim().replace(/^rp\s*/i, "");
  if (!trimmed) return 0;
  if (trimmed.startsWith("-")) return null;
  if (!/^\d+$/.test(trimmed) && !/^\d{1,3}([.,]\d{3})+$/.test(trimmed)) return null;
  const cleaned = trimmed.replace(/[.,]/g, "");
  const num = Number(cleaned);
  return Number.isSafeInteger(num) && num >= 0 ? num : null;
}

export function ManualEntryPanel({ company }: { company?: Company }) {
  const router = useRouter();
  const toast = useToast();
  const accountsApi = useApi<{ accounts: Account[] }>("/api/accounts");
  const allAccounts = useMemo(() => accountsApi.data?.accounts ?? [], [accountsApi.data]);

  const liquidAccounts = useMemo(() => {
    const active = (company?.cash_accounts ?? []).filter((a) => a.active !== false);
    if (active.length > 0) {
      return active.map((a) => ({
        code: a.account_code,
        label: a.last4 ? `${a.name} (•••• ${a.last4})` : a.name,
      }));
    }
    const glLiquid = allAccounts.filter((a) => a.code.startsWith("1-10") || a.code.startsWith("1-11"));
    if (glLiquid.length > 0) {
      return glLiquid.map((a) => ({ code: a.code, label: a.name }));
    }
    return [
      { code: "1-1100", label: "Rekening Bank" },
      { code: "1-1000", label: "Kas" },
    ];
  }, [company?.cash_accounts, allAccounts]);

  const [intent, setIntent] = useState<Intent>("out");
  const [date, setDate] = useState("");
  const [fromCode, setFromCode] = useState("");
  const [toCode, setToCode] = useState("");
  const [categoryCode, setCategoryCode] = useState("6-1000");
  const [amountInput, setAmountInput] = useState("");
  const [interestInput, setInterestInput] = useState("");
  const [description, setDescription] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofDocType, setProofDocType] = useState("");
  const [reqs, setReqs] = useState<ManualRequirementsResponse | null>(null);
  const [reqsError, setReqsError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const lockRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDate((cur) => cur || todayISO());
      const sp = new URLSearchParams(window.location.search);
      const qIntent = sp.get("intent");
      if (qIntent === "in" || qIntent === "out" || qIntent === "transfer") {
        setIntent(qIntent);
      }
      const qAmount = sp.get("amount");
      if (qAmount && /^\d{1,15}$/.test(qAmount) && Number.isSafeInteger(Number(qAmount)) && Number(qAmount) > 0) {
        setAmountInput(qAmount);
      }
      const qCat = sp.get("category");
      if (qCat) {
        setCategoryCode(qCat);
      }
      const qDesc = sp.get("desc");
      if (qDesc) {
        setDescription(qDesc.slice(0, 200));
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const effectiveFrom = fromCode && liquidAccounts.some((a) => a.code === fromCode)
    ? fromCode
    : liquidAccounts[0]?.code ?? "1-1100";
  const effectiveTo = toCode && liquidAccounts.some((a) => a.code === toCode)
    ? toCode
    : (liquidAccounts.find((a) => a.code !== effectiveFrom)?.code ?? liquidAccounts[0]?.code ?? "1-1000");

  const categoryOptions = useMemo(() => {
    if (intent === "transfer") return [];
    const allowedTypes =
      intent === "out"
        ? new Set(["expense", "asset", "liability", "equity"])
        : new Set(["revenue", "liability", "equity", "asset"]);
    return allAccounts.filter(
      (a) =>
        allowedTypes.has(a.type) &&
        !a.code.startsWith("1-10") &&
        !a.code.startsWith("1-11") &&
        a.code !== "1-1400" &&
        a.code !== "2-2000",
    );
  }, [allAccounts, intent]);

  const effectiveCategory = useMemo(() => {
    if (intent === "transfer") return effectiveTo;
    if (categoryOptions.some((a) => a.code === categoryCode)) return categoryCode;
    return intent === "out"
      ? (categoryOptions.find((a) => a.code === "6-1000")?.code ?? categoryOptions[0]?.code ?? "6-9000")
      : (categoryOptions.find((a) => a.code === "4-1000")?.code ?? categoryOptions[0]?.code ?? "4-9000");
  }, [intent, categoryCode, categoryOptions, effectiveTo]);

  const isLoanRepayment = intent === "out" && effectiveCategory === "2-3000";
  const parsedAmount = parseRupiahStrict(amountInput);
  const parsedInterest = isLoanRepayment ? parseRupiahStrict(interestInput) : 0;
  const previewPrincipal = parsedAmount && parsedAmount > 0 ? parsedAmount : 0;
  const previewInterest = parsedInterest && parsedInterest > 0 ? parsedInterest : 0;
  const previewAmount = previewPrincipal + previewInterest;

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({
      intent,
      account_code: effectiveCategory,
      amount: String(previewAmount),
    });
    getJSON<ManualRequirementsResponse>(`/api/manual/requirements?${qs.toString()}`)
      .then((res) => {
        if (!active) return;
        setReqs(res);
        setReqsError(null);
        setProofDocType((cur) => {
          if (cur && res.required_docs.some((d) => d.key === cur)) return cur;
          return res.required_docs[0]?.key ?? "general";
        });
      })
      .catch(() => {
        if (active) {
          setReqs(null);
          setReqsError("Gagal memuat daftar dokumen pendukung.");
        }
      });
    return () => {
      active = false;
    };
  }, [intent, effectiveCategory, previewAmount]);

  const accountLabel = (code: string): string =>
    liquidAccounts.find((a) => a.code === code)?.label ??
    allAccounts.find((a) => a.code === code)?.name ??
    code;

  const debitCode = intent === "out" ? effectiveCategory : effectiveTo;
  const creditCode = intent === "in" ? effectiveCategory : effectiveFrom;

  const handleSubmit = async () => {
    if (lockRef.current || submitting) return;
    if (!isValidCalendarDate(date)) {
      setFormError("Tanggal tidak valid (gunakan format YYYY-MM-DD).");
      return;
    }
    if (parsedAmount === null || parsedAmount <= 0) {
      setFormError("Nominal harus angka bulat rupiah lebih dari Rp0.");
      return;
    }
    if (isLoanRepayment && parsedInterest === null) {
      setFormError("Nominal bunga harus angka bulat rupiah (0 atau lebih).");
      return;
    }
    if (!description.trim()) {
      setFormError("Deskripsi transaksi wajib diisi.");
      return;
    }
    if (intent === "transfer" && effectiveFrom === effectiveTo) {
      setFormError("Akun asal dan tujuan tidak boleh sama pada pindah saldo.");
      return;
    }
    lockRef.current = true;
    setSubmitting(true);
    setFormError(null);
    try {
      const created = await sendJSON<Journal>("/api/journals/manual", "POST", {
        intent,
        date,
        amount: parsedAmount,
        interest_amount: isLoanRepayment && previewInterest > 0 ? previewInterest : undefined,
        from_account_code: intent === "in" ? "" : effectiveFrom,
        to_account_code: intent === "out" ? "" : effectiveTo,
        category_account_code: intent === "transfer" ? "" : effectiveCategory,
        description: description.trim(),
        counterparty: counterparty.trim() || undefined,
      });

      let attachedOk = false;
      if (proofFile) {
        try {
          await uploadJournalEvidence(created.id, proofFile, proofDocType || reqs?.required_docs[0]?.key || "general");
          attachedOk = true;
        } catch (evErr) {
          toast.push({
            tone: "error",
            title: "Draf tersimpan, bukti gagal diunggah",
            description: evErr instanceof Error ? evErr.message : "Lampirkan ulang bukti di halaman Persetujuan.",
          });
        }
      }

      notifyDataChanged();
      toast.push({
        tone: "success",
        title: "Draf manual dikirim ke Persetujuan",
        description: attachedOk
          ? `${created.id} · bukti terlampir · menunggu tinjauan Anda.`
          : `${created.id} · ${formatIDR(parsedAmount)} · dapat dilengkapi bukti di Persetujuan.`,
      });
      router.push("/review");
    } catch (e) {
      lockRef.current = false;
      setFormError(e instanceof Error ? e.message : "Gagal menyimpan transaksi manual.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold text-ink">Catat transaksi manual</h2>
        <p className="mt-1 text-[12px] text-muted">
          Pilih maksud transaksi tanpa perlu memilih Debit/Kredit. Semua entri manual masuk sebagai draf ke Persetujuan.
        </p>

        {/* Intent selector */}
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {INTENTS.map((opt) => {
            const active = intent === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setIntent(opt.id);
                  setFormError(null);
                }}
                className={cx(
                  "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                  active ? opt.activeCard : "border-line bg-card hover:border-line-strong",
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cx(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-md",
                      active ? opt.activeIcon : opt.idleIcon,
                    )}
                  >
                    <Icon name={opt.icon} className="h-3 w-3" strokeWidth={2.2} />
                  </span>
                  <p className="text-[13px] font-semibold text-ink">{opt.label}</p>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-muted">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="man-date" className="block text-[12px] font-semibold text-ink">
                Tanggal
              </label>
              <Input
                id="man-date"
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setFormError(null);
                }}
                className="mt-1.5"
              />
            </div>
            <div>
              <label htmlFor="man-amount" className="block text-[12px] font-semibold text-ink">
                Nominal (Rp)
              </label>
              <Input
                id="man-amount"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setFormError(null);
                }}
                placeholder="Contoh: 7500000"
                inputMode="numeric"
                className="mt-1.5 tnum text-right font-mono"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {intent !== "in" ? (
              <div>
                <label htmlFor="man-from" className="block text-[12px] font-semibold text-ink">
                  Dari akun kas / bank
                </label>
                <Select value={effectiveFrom} onValueChange={setFromCode}>
                  <SelectTrigger id="man-from" className="mt-1.5 text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {liquidAccounts.map((a) => (
                      <SelectItem key={a.code} value={a.code}>
                        {a.code} — {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {intent !== "out" ? (
              <div>
                <label htmlFor="man-to" className="block text-[12px] font-semibold text-ink">
                  Ke akun kas / bank
                </label>
                <Select value={effectiveTo} onValueChange={setToCode}>
                  <SelectTrigger id="man-to" className="mt-1.5 text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {liquidAccounts.map((a) => (
                      <SelectItem key={a.code} value={a.code}>
                        {a.code} — {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {intent !== "transfer" ? (
              <div>
                <label htmlFor="man-category" className="block text-[12px] font-semibold text-ink">
                  Kategori
                </label>
                <AccountCombobox
                  id="man-category"
                  value={effectiveCategory}
                  onValueChange={setCategoryCode}
                  accounts={categoryOptions}
                  ariaLabel="Kategori akun"
                  className="mt-1.5 text-[13px]"
                />
              </div>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="man-desc" className="block text-[12px] font-semibold text-ink">
                Deskripsi
              </label>
              <Input
                id="man-desc"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setFormError(null);
                }}
                placeholder={intent === "transfer" ? "Isi ulang kas kecil" : intent === "in" ? "Penjualan proyek A" : "Sewa ruko bulan ini"}
                maxLength={200}
                className="mt-1.5"
              />
            </div>
            <div>
              <label htmlFor="man-cp" className="block text-[12px] font-semibold text-ink">
                Rekanan <span className="font-normal text-muted">(opsional)</span>
              </label>
              <Input
                id="man-cp"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
                placeholder="Nama vendor / pelanggan"
                maxLength={100}
                className="mt-1.5"
              />
            </div>
          </div>

          {isLoanRepayment ? (
            <div className="rounded-xl border border-sky-line bg-sky-soft/60 p-3.5">
              <label htmlFor="man-interest" className="block text-[12px] font-semibold text-sky-ink">
                Bunga pinjaman <span className="font-normal text-sky-ink/75">(opsional · dipisah ke 6-8000)</span>
              </label>
              <Input
                id="man-interest"
                value={interestInput}
                onChange={(e) => {
                  setInterestInput(e.target.value);
                  setFormError(null);
                }}
                placeholder="Contoh: 500000 (kosongkan bila hanya pokok)"
                inputMode="numeric"
                className="mt-1.5 bg-card"
              />
              <p className="mt-1.5 text-[11px] text-sky-ink/80">
                Isi nominal pokok di kolom Nominal (Rp) di atas; bunga dicatat otomatis sebagai beban terpisah.
              </p>
            </div>
          ) : null}

          {/* Optional binary evidence attachment */}
          <div className="rounded-xl border border-line bg-paper/45 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[12.5px] font-semibold text-ink">
                  Lampirkan bukti <span className="font-normal text-muted">(opsional — bisa menyusul)</span>
                </p>
                <p className="text-[11px] text-muted">PDF, gambar, Word, atau Excel (maks 5 MB). Tidak diproses OCR ulang.</p>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPT_PROOF}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  if (!f) {
                    setProofFile(null);
                    return;
                  }
                  if (!inferArtifactMime(f) || f.size === 0 || f.size > 5 * 1024 * 1024) {
                    setFormError("File bukti harus berupa PDF, gambar, Word, atau Excel (maks 5 MB).");
                    setProofFile(null);
                    return;
                  }
                  setFormError(null);
                  setProofFile(f);
                }}
              />
              <Button variant="secondary" size="sm" icon="upload" onClick={() => fileRef.current?.click()}>
                {proofFile ? "Ganti file" : "Pilih file"}
              </Button>
            </div>
            {proofFile ? (
              <div className="mt-3 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_220px]">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card px-3 py-2 text-[12px]">
                  <span className="truncate font-mono text-ink-soft">{proofFile.name}</span>
                  <button
                    type="button"
                    aria-label="Hapus lampiran"
                    onClick={() => setProofFile(null)}
                    className="cursor-pointer rounded p-0.5 text-muted hover:bg-rust-soft hover:text-rust-ink"
                  >
                    <Icon name="x" className="h-3.5 w-3.5" />
                  </button>
                </div>
                <Select value={proofDocType} onValueChange={setProofDocType}>
                  <SelectTrigger aria-label="Jenis dokumen bukti" className="h-9 text-[12px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(reqs?.required_docs ?? []).map((d) => (
                      <SelectItem key={d.key} value={d.key}>
                        {d.label}
                      </SelectItem>
                    ))}
                    <SelectItem value="general">Bukti pendukung lain</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          {formError ? (
            <p role="alert" className="rounded-lg border border-rust-line bg-rust-soft px-3.5 py-2.5 text-[12.5px] text-rust-ink">
              {formError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <span className="text-[11.5px] text-muted">
              {proofFile ? "Bukti ikut tersimpan dengan hash SHA-256." : "Boleh simpan dulu — akan ditandai Kurang bukti pendukung di Persetujuan."}
            </span>
            <Button onClick={() => void handleSubmit()} loading={submitting} size="lg" icon="check">
              Kirim ke Persetujuan
            </Button>
          </div>
        </div>
      </Card>

      {/* Right rail: live double-entry preview + deterministic supporting doc checklist */}
      <aside className="space-y-4">
        <Card className="bg-forest-deep p-5 text-paper">
          <Kicker className="text-lime">Pratinjau jurnal seimbang</Kicker>
          <p className="tnum mt-2 text-[24px] font-semibold leading-none">{formatIDR(previewAmount)}</p>
          <div className="mt-4 space-y-2 border-t border-white/15 pt-3 text-[11.5px]">
            {isLoanRepayment && previewInterest > 0 ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-white/80">Dr 2-3000 Pokok pinjaman</span>
                  <span className="tnum shrink-0 font-mono text-white">{formatIDR(previewPrincipal)}</span>
                </div>
                <div className="flex items-start justify-between gap-2 border-t border-white/10 pt-2">
                  <span className="text-white/80">Dr 6-8000 Bunga pinjaman</span>
                  <span className="tnum shrink-0 font-mono text-white">{formatIDR(previewInterest)}</span>
                </div>
              </>
            ) : (
              <div className="flex items-start justify-between gap-2">
                <span className="text-white/80">Dr {debitCode} {accountLabel(debitCode)}</span>
                <span className="tnum shrink-0 font-mono text-white">{formatIDR(previewAmount)}</span>
              </div>
            )}
            <div className="flex items-start justify-between gap-2 border-t border-white/10 pt-2">
              <span className="text-white/80">Cr {creditCode} {accountLabel(creditCode)}</span>
              <span className="tnum shrink-0 font-mono text-lime">{formatIDR(previewAmount)}</span>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-white/55">
            Masuk sebagai draf · tidak langsung diposting ke buku besar.
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <Kicker>Dokumen pendukung</Kicker>
            <Badge
              tone={
                reqs &&
                reqs.required_docs.length === 1 &&
                proofFile &&
                proofDocType === reqs.required_docs[0].key
                  ? "mint"
                  : "amber"
              }
            >
              {reqs?.required_docs.length ?? 0} disarankan
            </Badge>
          </div>
          {reqsError ? (
            <p className="mt-2 text-[11.5px] text-rust-ink" role="alert">{reqsError}</p>
          ) : null}
          <ul className="mt-3 space-y-2.5 text-[12px]">
            {(reqs?.required_docs ?? []).map((doc) => {
              const satisfied = Boolean(proofFile && proofDocType === doc.key);
              return (
                <li key={doc.key} className="flex items-start gap-2">
                  <Icon
                    name={satisfied ? "check-circle" : "file-text"}
                    className={cx("mt-0.5 h-3.5 w-3.5 shrink-0", satisfied ? "text-mint-ink" : "text-muted")}
                  />
                  <div className="min-w-0">
                    <p className={cx("font-medium", satisfied ? "text-mint-ink" : "text-ink")}>{doc.label}</p>
                    {doc.hint ? <p className="mt-0.5 text-[11px] leading-snug text-muted">{doc.hint}</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
          {reqs?.tax_memos && reqs.tax_memos.length > 0 ? (
            <div className="mt-4 rounded-lg border border-amber-line bg-amber-soft px-3 py-2.5 text-[11px] leading-snug text-amber-ink">
              <p className="font-semibold">Pengingat pajak (informatif)</p>
              <ul className="mt-1 space-y-1">
                {reqs.tax_memos.map((memo) => (
                  <li key={memo}>{memo}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      </aside>
    </div>
  );
}
