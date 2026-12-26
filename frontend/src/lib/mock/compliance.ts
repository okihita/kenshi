// Deterministic SAK EP compliance core for the in-browser mock backend.
//
// Everything numeric here is derived from posted journals on every read.
// Stored state is limited to decisions: framework profile, accounting policies,
// disclosure texts/statuses, period lock, and transition steps. AI drafts are
// deterministic, labelled, and never confirmed automatically.

import type {
  Account,
  AccountingFramework,
  AccountingPolicy,
  AttentionItem,
  AuditEvent,
  ComplianceCheck,
  ComplianceOverview,
  CompliancePeriod,
  ComplianceProfile,
  ComplianceProfilePatch,
  ComplianceStatusSummary,
  Disclosure,
  FinancialStatements,
  Journal,
  MappingResponse,
  MappingRow,
  PolicyOption,
  ReportQuestionResult,
  ReportingPurpose,
  Statement,
  StatementBlock,
  StatementLine,
  StatementValidation,
  TaxReconciliation,
  TransitionPlan,
  TransitionStep,
} from "../api";
import { formatDate, formatIDR, formatPct } from "../format";

export interface ComplianceProfileState {
  framework: AccountingFramework;
  purpose: ReportingPurpose;
  year_end: string;
  first_time_adoption: boolean;
  transition_date: string;
  preparer: string;
  approver: string;
  updated_at?: string;
  updated_by?: string;
}

export interface ComplianceState {
  profile: ComplianceProfileState;
  period: CompliancePeriod;
  policies: AccountingPolicy[];
  disclosures: Disclosure[];
  transition_steps: TransitionStep[];
}

export interface ComplianceSnapshot {
  journals: Journal[];
  accounts: Account[];
  company_name: string;
}

export interface ComplianceAudit {
  actor: AuditEvent["actor"];
  action: string;
  entity: string;
  entity_id: string;
  summary: string;
  detail?: unknown;
}

const FRAMEWORK_LABEL: Record<AccountingFramework, string> = {
  SAK_EP: "SAK EP",
  SAK_EMKM: "SAK EMKM",
};

const PURPOSE_LABEL: Record<ReportingPurpose, string> = {
  bank: "Pembiayaan bank",
  investor: "Investor / mitra",
  internal: "Internal / manajemen",
  tax: "Pelaporan pajak",
};

const FRAMEWORKS: AccountingFramework[] = ["SAK_EP", "SAK_EMKM"];
const PERIOD_KEY = "2026-11";
const PERIOD_LABEL = "Jun–Nov 2026";
const PERIOD_START = "2026-06-01";
const PERIOD_END = "2026-11-30";
const TRANSITION_DATE = "2026-06-01";

function nowDefault(nowIso?: string): string {
  return nowIso ?? new Date().toISOString();
}

function postedOnly(journals: Journal[]): Journal[] {
  return journals.filter((j) => j.status === "posted" || j.status === "reversed");
}

function round(n: number, digits = 0): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function uniqIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

interface CoreFigures {
  postedCount: number;
  totalDebit: number;
  totalCredit: number;
  balanced: boolean;
  bank: number;
  cash: number;
  cashTotal: number;
  receivable: number;
  inventory: number;
  inputVat: number;
  totalCurrentAssets: number;
  totalAssets: number;
  totalLiabilities: number;
  modal: number;
  retained: number;
  totalEquity: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  opex: number;
  profitBeforeTax: number;
  netProfit: number;
  oci: number;
  totalComprehensive: number;
  idsByAccount: Map<string, string[]>;
  balances: Map<string, number>;
  accountsByCode: Map<string, Account>;
}

function computeCore(snap: ComplianceSnapshot): CoreFigures {
  const accountsByCode = new Map(snap.accounts.map((a) => [a.code, a]));
  const balances = new Map<string, number>();
  const idsByAccount = new Map<string, string[]>();
  const posted = postedOnly(snap.journals);
  let totalDebit = 0;
  let totalCredit = 0;

  for (const j of posted) {
    for (const l of j.lines) {
      balances.set(l.account_code, (balances.get(l.account_code) ?? 0) + l.debit - l.credit);
      const arr = idsByAccount.get(l.account_code) ?? [];
      arr.push(j.id);
      idsByAccount.set(l.account_code, arr);
      totalDebit += l.debit;
      totalCredit += l.credit;
    }
  }
  for (const [code, arr] of idsByAccount) idsByAccount.set(code, uniqIds(arr));

  const raw = (code: string): number => balances.get(code) ?? 0;
  const creditBalance = (code: string): number => -raw(code);

  const bank = raw("1-1100");
  const cash = raw("1-1000");
  const cashTotal = bank + cash;
  const receivable = raw("1-1200");
  const inventory = raw("1-1300");
  const inputVat = raw("1-1400");
  const totalCurrentAssets = cashTotal + receivable + inventory + inputVat;
  const totalAssets = totalCurrentAssets;

  const totalLiabilities = creditBalance("2-1000") + creditBalance("2-2000");

  let revenue = 0;
  let cogs = 0;
  let opex = 0;
  for (const acc of snap.accounts) {
    if (acc.type === "revenue") revenue += creditBalance(acc.code);
    else if (acc.type === "expense") {
      const amt = raw(acc.code);
      if (acc.code.startsWith("5-")) cogs += amt;
      else opex += amt;
    }
  }
  const modal = creditBalance("3-1000");
  const grossProfit = revenue - cogs;
  const profitBeforeTax = grossProfit - opex;
  const netProfit = profitBeforeTax;
  const oci = 0;
  const totalComprehensive = netProfit + oci;
  const retained = netProfit;
  const totalEquity = modal + retained;

  return {
    postedCount: posted.length,
    totalDebit,
    totalCredit,
    balanced: totalDebit === totalCredit,
    bank,
    cash,
    cashTotal,
    receivable,
    inventory,
    inputVat,
    totalCurrentAssets,
    totalAssets,
    totalLiabilities,
    modal,
    retained,
    totalEquity,
    revenue,
    cogs,
    grossProfit,
    opex,
    profitBeforeTax,
    netProfit,
    oci,
    totalComprehensive,
    idsByAccount,
    balances,
    accountsByCode,
  };
}

function idsFor(core: CoreFigures, codes: string[]): string[] {
  const out: string[] = [];
  for (const code of codes) out.push(...(core.idsByAccount.get(code) ?? []));
  return uniqIds(out).sort();
}

function idsWhere(core: CoreFigures, predicate: (acc: Account) => boolean): string[] {
  const codes = [...core.accountsByCode.values()].filter(predicate).map((a) => a.code);
  return idsFor(core, codes);
}

function money(n: number): string {
  return formatIDR(n);
}

function line(
  key: string,
  label: string,
  amount: number,
  opts: Partial<Omit<StatementLine, "key" | "label" | "amount">> = {},
): StatementLine {
  return { key, label, amount, level: opts.level ?? 0, ...opts };
}

function scanCashFlows(snap: ComplianceSnapshot, core: CoreFigures) {
  type Bucket = { amount: number; ids: string[] };
  const buckets: Record<string, Bucket> = {};
  const add = (key: string, amount: number, id: string) => {
    const b = buckets[key] ?? { amount: 0, ids: [] };
    b.amount += amount;
    b.ids.push(id);
    buckets[key] = b;
  };
  for (const j of postedOnly(snap.journals)) {
    let net = 0;
    const touched = new Set<string>();
    for (const l of j.lines) {
      touched.add(l.account_code);
      if (l.account_code === "1-1000" || l.account_code === "1-1100") net += l.debit - l.credit;
    }
    if (net === 0) continue;
    const touchesEquity = [...touched].some((c) => c.startsWith("3-"));
    const touchesSupplier = [...touched].some((c) => c.startsWith("5-"));
    const touchesOpex = [...touched].some((c) => c.startsWith("6-"));
    const touchesRevenue = [...touched].some((c) => c.startsWith("4-"));
    if (net > 0) {
      if (touchesEquity) add("financing_in", net, j.id);
      else if (touchesSupplier) add("operating_suppliers", -net, j.id);
      else if (touchesOpex) add("operating_opex", -net, j.id);
      else add("operating_receipts", net, j.id);
    } else {
      const out = -net;
      if (touchesEquity) add("financing_out", out, j.id);
      else if (touchesSupplier) add("operating_suppliers", out, j.id);
      else if (touchesOpex) add("operating_opex", out, j.id);
      else if (touchesRevenue) add("operating_receipts", -out, j.id);
      else add("operating_other", out, j.id);
    }
  }
  const get = (key: string): Bucket => {
    const b = buckets[key];
    return b ? { amount: b.amount, ids: uniqIds(b.ids).sort() } : { amount: 0, ids: [] };
  };
  const receipts = get("operating_receipts");
  const suppliers = get("operating_suppliers");
  const opex = get("operating_opex");
  const other = get("operating_other");
  const financingIn = get("financing_in");
  const financingOut = get("financing_out");
  const investingIn = get("investing_in");
  const investingOut = get("investing_out");
  const operatingNet = receipts.amount - suppliers.amount - opex.amount + other.amount;
  const investingNet = investingIn.amount - investingOut.amount;
  const financingNet = financingIn.amount - financingOut.amount;
  const netChange = operatingNet + investingNet + financingNet;
  void core;
  return {
    receipts,
    suppliers,
    opex,
    other,
    investingIn,
    investingOut,
    financingIn,
    financingOut,
    operatingNet,
    investingNet,
    financingNet,
    netChange,
  };
}

function monthlyProfit(snap: ComplianceSnapshot) {
  const accountsByCode = new Map(snap.accounts.map((a) => [a.code, a]));
  const byMonth = new Map<string, { revenue: number; cogs: number; opex: number; net: number }>();
  for (const j of postedOnly(snap.journals)) {
    const month = j.date.slice(0, 7);
    const agg = byMonth.get(month) ?? { revenue: 0, cogs: 0, opex: 0, net: 0 };
    for (const l of j.lines) {
      const acc = accountsByCode.get(l.account_code);
      if (!acc) continue;
      if (acc.type === "revenue") agg.revenue += l.credit - l.debit;
      else if (acc.type === "expense") {
        const v = l.debit - l.credit;
        if (l.account_code.startsWith("5-")) agg.cogs += v;
        else agg.opex += v;
      }
    }
    agg.net = agg.revenue - agg.cogs - agg.opex;
    byMonth.set(month, agg);
  }
  return [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .filter(([, agg]) => agg.revenue !== 0 || agg.cogs !== 0 || agg.opex !== 0)
    .map(([month, agg]) => ({ month, ...agg }));
}

function monthLabel(month: string): string {
  const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const [y, m] = month.split("-").map(Number);
  return `${names[(m || 1) - 1]} ${y}`;
}

// ---------------------------------------------------------------- seed

export function buildComplianceSeed(): ComplianceState {
  const policies: AccountingPolicy[] = [
    {
      id: "inventory",
      area: "Persediaan",
      title: "Kebijakan persediaan",
      standard_ref: "SAK EP · Persediaan",
      options: [
        {
          value: "weighted_average",
          label: "Rata-rata tertimbang",
          summary: "Biaya persediaan dihitung dengan rata-rata tertimbang biaya perolehan; cocok untuk bahan baku dengan harga berubah (biji kopi, susu).",
        },
        {
          value: "fifo",
          label: "FIFO",
          summary: "Bahan yang paling awal dibeli dihabiskan lebih dulu; persediaan akhir dinilai dengan harga perolehan terbaru.",
        },
      ],
      value: "weighted_average",
      applies_to: FRAMEWORKS,
      affects_disclosure: true,
    },
    {
      id: "depreciation",
      area: "Aset tetap",
      title: "Kebijakan penyusutan",
      standard_ref: "SAK EP · Aset tetap",
      options: [
        {
          value: "straight_line",
          label: "Garis lurus",
          summary: "Beban penyusutan dibagi rata selama masa manfaat ekonomis aset.",
        },
        {
          value: "declining_balance",
          label: "Saldo menurun",
          summary: "Beban penyusutan lebih besar di awal masa manfaat; sesuai untuk peralatan yang cepat menurun nilai.",
        },
      ],
      value: "straight_line",
      applies_to: FRAMEWORKS,
      affects_disclosure: true,
    },
    {
      id: "revenue",
      area: "Pendapatan",
      title: "Pengakuan pendapatan",
      standard_ref: "SAK EP · Pendapatan",
      options: [
        {
          value: "delivery_point",
          label: "Saat penyerahan barang/jasa",
          summary: "Kontrol barang atau jasa berpindah ke pelanggan pada saat penyerahan; pendapatan diakui saat itu.",
        },
        {
          value: "over_time",
          label: "Selama jasa berjalan",
          summary: "Untuk jasa yang diberikan bertahap, pendapatan diakui secara proporsional selama periode pelaksanaan.",
        },
      ],
      value: "delivery_point",
      applies_to: FRAMEWORKS,
      affects_disclosure: true,
    },
    {
      id: "borrowing_costs",
      area: "Biaya pinjaman",
      title: "Perlakuan biaya pinjaman",
      standard_ref: "SAK EP · Biaya pinjaman",
      options: [
        {
          value: "expensed",
          label: "Dibebankan saat terjadi",
          summary: "Seluruh biaya pinjaman diakui sebagai beban pada periode terjadinya.",
        },
        {
          value: "capitalized",
          label: "Dikapitalisasi",
          summary: "Biaya pinjaman yang dapat diatribusikan ke aset memenuhi syarat ditambahkan ke biaya perolehan aset tersebut.",
        },
      ],
      value: "expensed",
      applies_to: FRAMEWORKS,
      affects_disclosure: true,
    },
    {
      id: "tax_regime",
      area: "Pajak penghasilan",
      title: "Regime PPh badan",
      standard_ref: "SAK EP · Pajak penghasilan",
      options: [
        {
          value: "pp23_final",
          label: "PPh final UMKM — PP 23/2018",
          summary: "PPh final 0,5% dari peredaran bruto untuk UMKM dengan omzet setahun tidak melebihi Rp4,8 miliar; laba tetap disajikan sebelum PPh final.",
        },
        {
          value: "badan_31e",
          label: "PPh Badan — tarif umum + Pasal 31E",
          summary: "Tarif umum 22% dengan pengurangan 50% atas bagian penghasilan kena pajak untuk peredaran bruto sampai Rp4,8 miliar.",
        },
      ],
      value: "pp23_final",
      applies_to: FRAMEWORKS,
      affects_disclosure: false,
    },
  ];

  const disclosures: Disclosure[] = [
    {
      id: "dasar-penyusunan",
      ref: "C-01",
      section: "Kebijakan & dasar penyajian",
      title: "Dasar penyusunan laporan keuangan",
      requirement: "Ungkapkan kerangka standar, dasar pengukuran, asumsi kelangsungan usaha, dan status audit.",
      applies_to: FRAMEWORKS,
      status: "confirmed",
      origin: "template",
      facts: [],
      text: "",
      confirmed_at: "2026-11-30T15:00:00.000Z",
      confirmed_by: "Pemilik",
    },
    {
      id: "kebijakan-akuntansi",
      ref: "C-02",
      section: "Kebijakan & dasar penyajian",
      title: "Kebijakan akuntansi signifikan",
      requirement: "Ungkapkan kebijakan akuntansi signifikan yang dipilih manajemen dan diterapkan secara konsisten.",
      applies_to: FRAMEWORKS,
      status: "needs_human",
      origin: "template",
      facts: [],
    },
    {
      id: "kas-setara-kas",
      ref: "C-03",
      section: "Catatan posisi keuangan",
      title: "Kas dan setara kas",
      requirement: "Ungkapkan komponen kas dan setara kas serta saldo yang dibatasi penggunaannya.",
      applies_to: FRAMEWORKS,
      status: "confirmed",
      origin: "ledger",
      facts: [],
      text: "",
      confirmed_at: "2026-11-30T15:05:00.000Z",
      confirmed_by: "Pemilik",
    },
    {
      id: "pendapatan",
      ref: "C-04",
      section: "Catatan laba rugi",
      title: "Pengakuan pendapatan",
      requirement: "Ungkapkan kebijakan pengakuan pendapatan dan jumlah pendapatan yang diakui selama periode.",
      applies_to: FRAMEWORKS,
      status: "confirmed",
      origin: "ledger",
      facts: [],
      text: "",
      confirmed_at: "2026-11-30T15:08:00.000Z",
      confirmed_by: "Pemilik",
    },
    {
      id: "pihak-berelasi",
      ref: "C-05",
      section: "Pengungkapan lain",
      title: "Pihak berelasi",
      requirement: "Ungkapkan hubungan, transaksi, dan saldo dengan pihak berelasi yang signifikan.",
      applies_to: FRAMEWORKS,
      status: "needs_human",
      origin: "template",
      facts: [],
    },
    {
      id: "peristiwa-setelah-periode",
      ref: "C-06",
      section: "Pengungkapan lain",
      title: "Peristiwa setelah periode pelaporan",
      requirement: "Ungkapkan peristiwa setelah tanggal pelaporan yang memerlukan penyesuaian atau pengungkapan.",
      applies_to: ["SAK_EP"],
      status: "confirmed",
      origin: "template",
      facts: ["Representasi manajemen tersedia", "Tidak ada litigasi atau komitmen baru yang dilaporkan"],
      text:
        "Tidak terdapat peristiwa setelah tanggal pelaporan yang memerlukan penyesuaian atau pengungkapan tambahan berdasarkan informasi yang tersedia hingga tanggal penyusunan laporan ini.",
      confirmed_at: "2026-11-30T15:10:00.000Z",
      confirmed_by: "Pemilik",
    },
  ];

  const transitionSteps: TransitionStep[] = [
    {
      id: "profil-standar",
      order: 1,
      title: "Profil & standar ditetapkan",
      body: "Pilih SAK EP, tujuan pelaporan (pembiayaan bank), dan penanggung jawab laporan.",
      status: "done",
      evidence: "SAK EP · Pembiayaan bank · penyusun & penanggung jawab: Pemilik",
      updated_at: "2026-06-01T09:00:00.000Z",
    },
    {
      id: "tanggal-transisi",
      order: 2,
      title: "Tanggal transisi ditetapkan",
      body: "Tetapkan tanggal awal periode komparatif pertama saat SAK EP mulai diterapkan (laporan posisi keuangan awal).",
      status: "done",
      evidence: `Tanggal transisi ${formatDate(TRANSITION_DATE)}`,
      updated_at: "2026-06-01T09:05:00.000Z",
    },
    {
      id: "posisi-keuangan-awal",
      order: 3,
      title: "Laporan posisi keuangan awal disusun",
      body: "Susun laporan posisi keuangan pada tanggal transisi dan pastikan aset sama dengan liabilitas ditambah ekuitas.",
      status: "done",
      evidence: `Aset ${formatIDR(45_000_000)} = Modal pemilik ${formatIDR(45_000_000)} · liabilitas ${formatIDR(0)}`,
      updated_at: "2026-06-01T11:30:00.000Z",
    },
    {
      id: "kebijakan-akuntansi",
      order: 4,
      title: "Kebijakan akuntansi diselaraskan",
      body: "Pilih kebijakan yang sesuai SAK EP, catat di register kebijakan, lalu konfirmasi catatan kebijakan akuntansi.",
      status: "active",
      evidence: "5 kebijakan dipilih · catatan C-02 perlu dikonfirmasi",
    },
    {
      id: "rekonsiliasi-ekuitas",
      order: 5,
      title: "Rekonsiliasi ekuitas disusun",
      body: "Rekonsiliasi ekuitas pada tanggal transisi dan penjelasan penyesuaian dari kerangka sebelumnya.",
      status: "todo",
    },
    {
      id: "persetujuan-penyusun",
      order: 6,
      title: "Persetujuan penyusun & penanggung jawab",
      body: "Minta persetujuan penyusun dan penanggung jawab sebelum laporan diterbitkan.",
      status: "todo",
    },
  ];

  return {
    profile: {
      framework: "SAK_EP",
      purpose: "bank",
      year_end: "12-31",
      first_time_adoption: true,
      transition_date: TRANSITION_DATE,
      preparer: "Pemilik",
      approver: "Pemilik",
    },
    period: {
      key: PERIOD_KEY,
      label: PERIOD_LABEL,
      start: PERIOD_START,
      end: PERIOD_END,
      status: "open",
    },
    policies,
    disclosures,
    transition_steps: transitionSteps,
  };
}

// ---------------------------------------------------------------- reads

const MONTH_NAMES_LONG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function formatYearEndID(mmdd: string): string {
  const m = /^(\d{2})-(\d{2})$/.exec(mmdd);
  if (!m) return mmdd;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return mmdd;
  return `${day} ${MONTH_NAMES_LONG[month - 1]}`;
}

export function profileView(cs: ComplianceState): ComplianceProfile {
  const p = cs.profile;
  return {
    framework: p.framework,
    framework_label: FRAMEWORK_LABEL[p.framework],
    purpose: p.purpose,
    purpose_label: PURPOSE_LABEL[p.purpose],
    year_end: p.year_end,
    year_end_label: formatYearEndID(p.year_end),
    first_time_adoption: p.first_time_adoption,
    transition_date: p.transition_date,
    transition_date_label: formatDate(p.transition_date),
    preparer: p.preparer,
    approver: p.approver,
    updated_at: p.updated_at,
    updated_by: p.updated_by,
  };
}

function policyApplicable(p: AccountingPolicy, framework: AccountingFramework): boolean {
  return p.applies_to.includes(framework);
}

function disclosureApplicable(d: Disclosure, framework: AccountingFramework): boolean {
  return d.applies_to.includes(framework);
}

function policyOption(p: AccountingPolicy, value: string): PolicyOption | undefined {
  return p.options.find((o) => o.value === value);
}

function policyLabel(p: AccountingPolicy): string {
  return policyOption(p, p.value)?.label ?? p.value;
}

function policySummary(p: AccountingPolicy): string {
  return policyOption(p, p.value)?.summary ?? "";
}

function buildDisclosureTexts(cs: ComplianceState, snap: ComplianceSnapshot): Disclosure[] {
  const core = computeCore(snap);
  const fw = cs.profile.framework;
  const profile = profileView(cs);
  const taxPolicy = cs.policies.find((p) => p.id === "tax_regime");
  const applicablePolicies = cs.policies.filter((p) => policyApplicable(p, fw));
  return cs.disclosures.map((d) => {
    const clone: Disclosure = { ...d, facts: [...d.facts] };
    if (d.id === "dasar-penyusunan" && d.origin === "template") {
      clone.facts = [
        `Kerangka: ${profile.framework_label}`,
        "Dasar pengukuran: biaya historis",
        `Tujuan: ${profile.purpose_label}`,
        "Status: belum diaudit",
      ];
      clone.text = `Laporan keuangan ${snap.company_name} untuk periode ${cs.period.label} disusun berdasarkan ${profile.framework_label} dengan dasar pengukuran biaya historis dan asumsi kelangsungan usaha. Laporan ini belum diaudit dan disiapkan untuk tujuan ${profile.purpose_label.toLowerCase()}. Penyusun: ${profile.preparer}; penanggung jawab: ${profile.approver}.`;
    }
    if (d.id === "kas-setara-kas" && d.origin === "ledger") {
      clone.facts = [
        `Kas dan setara kas: ${money(core.cashTotal)}`,
        `Kas: ${money(core.cash)} · Bank: ${money(core.bank)}`,
        "Tidak ada saldo yang dibatasi penggunaannya",
      ];
      clone.text = `Kas dan setara kas per 30 November 2026 sebesar ${money(core.cashTotal)} (Kas ${money(core.cash)}; Bank BCA ${money(core.bank)}). Seluruh saldo dapat digunakan untuk operasional usaha dan tidak terdapat saldo yang dibatasi penggunaannya.`;
    }
    if (d.id === "pendapatan" && d.origin === "ledger") {
      clone.facts = [
        `Penjualan periode: ${money(core.revenue)}`,
        `Sumber: ${core.postedCount} jurnal posted`,
        `Pengakuan: ${policyLabel(cs.policies.find((p) => p.id === "revenue") ?? cs.policies[0])}`,
      ];
      clone.text = `Pendapatan diakui pada saat barang atau jasa diserahkan kepada pelanggan. Penjualan periode ${cs.period.label} tercatat sebesar ${money(core.revenue)}, dihitung dari ${core.postedCount} jurnal yang telah diposting.`;
    }
    if (d.id === "kebijakan-akuntansi") {
      clone.facts = applicablePolicies.map((p) => `${p.area}: ${policyLabel(p)}`);
      if (!clone.draft && clone.status === "needs_human") {
        clone.draft = undefined;
      }
    }
    if (d.id === "pihak-berelasi" && d.facts.length === 0) {
      clone.facts = [
        "Transaksi bertanda pihak berelasi di buku besar: 0",
        `Penyusun: ${profile.preparer} · Penanggung jawab: ${profile.approver}`,
      ];
    }
    if (taxPolicy && clone.id === "pajak-penghasilan") {
      clone.facts = [`Regime: ${policyLabel(taxPolicy)}`];
    }
    return clone;
  });
}

export function buildDisclosuresView(cs: ComplianceState, snap: ComplianceSnapshot): Disclosure[] {
  return buildDisclosureTexts(cs, snap);
}

export function buildStatements(cs: ComplianceState, snap: ComplianceSnapshot): FinancialStatements {
  const core = computeCore(snap);
  const fw = cs.profile.framework;
  const fwLabel = FRAMEWORK_LABEL[fw];
  const accounts = snap.accounts;
  const currentMonth = monthlyProfit(snap);
  const latest = currentMonth[currentMonth.length - 1];

  // ---- Profit or loss (and OCI for SAK EP)
  const revenueAccounts = accounts
    .filter((a) => a.type === "revenue")
    .map((a) => ({ ...a, amount: -(core.balances.get(a.code) ?? 0) }))
    .filter((a) => a.amount !== 0);
  if (revenueAccounts.length === 0) revenueAccounts.push({ code: "4-1000", name: "Penjualan", type: "revenue", amount: 0 });

  const cogsAccounts = accounts
    .filter((a) => a.type === "expense" && a.code.startsWith("5-"))
    .map((a) => ({ ...a, amount: core.balances.get(a.code) ?? 0 }))
    .filter((a) => a.amount !== 0 || a.code === "5-1000");

  const opexAccounts = accounts
    .filter((a) => a.type === "expense" && a.code.startsWith("6-"))
    .map((a) => ({ ...a, amount: core.balances.get(a.code) ?? 0 }))
    .filter((a) => a.amount !== 0);

  const revenueIds = idsFor(core, revenueAccounts.map((a) => a.code));
  const cogsIds = idsFor(core, cogsAccounts.map((a) => a.code));
  const opexIds = idsFor(core, opexAccounts.map((a) => a.code));

  const profitLossBlocks: StatementBlock[] = [
    {
      key: "revenue",
      label: "Pendapatan",
      lines: revenueAccounts.map((a) =>
        line(`rev-${a.code}`, a.name, a.amount, {
          level: 0,
          source_journal_ids: idsFor(core, [a.code]),
          note_ref: "C-04",
        }),
      ),
    },
    {
      key: "cogs",
      label: "Beban pokok penjualan",
      lines: cogsAccounts.map((a) =>
        line(`cogs-${a.code}`, a.name, a.amount, {
          level: 0,
          source_journal_ids: idsFor(core, [a.code]),
          note_ref: "C-02",
        }),
      ),
    },
    {
      key: "gross",
      label: "Laba kotor",
      lines: [line("gross-profit", "Laba kotor", core.grossProfit, { level: 0, emphasis: "subtotal" })],
    },
    {
      key: "opex",
      label: "Beban operasional",
      lines: opexAccounts.map((a) =>
        line(`opex-${a.code}`, a.name, a.amount, {
          level: 0,
          source_journal_ids: idsFor(core, [a.code]),
          note_ref: "C-02",
        }),
      ),
    },
    {
      key: "profit",
      label: fw === "SAK_EP" ? "Laba sebelum pajak" : "Laba sebelum pajak",
      lines: [
        line("profit-before-tax", "Laba sebelum pajak", core.profitBeforeTax, {
          level: 0,
          emphasis: "subtotal",
          source_journal_ids: uniqIds([...revenueIds, ...cogsIds, ...opexIds]).sort(),
        }),
        line("tax-expense", "Beban pajak penghasilan", 0, {
          level: 0,
          memo: "PPh belum dibukukan — lihat Rekonsiliasi fiskal",
          source_journal_ids: [],
        }),
      ],
    },
  ];

  if (fw === "SAK_EP") {
    profitLossBlocks.push(
      {
        key: "oci",
        label: "Penghasilan komprehensif lain",
        lines: [line("oci", "Penghasilan komprehensif lain", 0, { level: 0 })],
      },
      {
        key: "comprehensive",
        label: "Total laba komprehensif",
        lines: [
          line("net-profit", "Laba periode berjalan", core.netProfit, { level: 0, emphasis: "subtotal" }),
          line("total-comprehensive", "Total laba komprehensif periode berjalan", core.totalComprehensive, {
            level: 0,
            emphasis: "total",
          }),
        ],
      },
    );
  } else {
    profitLossBlocks.push({
      key: "net",
      label: "Laba bersih",
      lines: [line("net-profit", "Laba bersih periode berjalan", core.netProfit, { level: 0, emphasis: "total" })],
    });
  }

  const plTie: Statement["tie_out"] = {
    status: "pass",
    label: "Laba menyambung ke ekuitas",
    detail: `${money(core.netProfit)} = saldo laba pada laporan posisi keuangan`,
  };

  const plStatement: Statement = {
    id: "profit_loss",
    title: fw === "SAK_EP" ? "Laba rugi dan penghasilan komprehensif lain" : "Laba rugi",
    standard_ref: fw === "SAK_EP" ? "SAK EP — Laba rugi & penghasilan komprehensif lain" : "SAK EMKM — Laba rugi",
    basis: `Sifat beban · seluruh jurnal posted sampai 30 Nov 2026${latest ? ` · laba November ${money(latest.net)}` : ""}`,
    blocks: profitLossBlocks,
    tie_out: plTie,
  };

  // ---- Financial position
  const cashIds = idsFor(core, ["1-1000", "1-1100"]);
  const arIds = idsFor(core, ["1-1200"]);
  const invIds = idsFor(core, ["1-1300"]);
  const vatInIds = idsFor(core, ["1-1400"]);
  const apIds = idsFor(core, ["2-1000"]);
  const vatOutIds = idsFor(core, ["2-2000"]);
  const modalIds = idsFor(core, ["3-1000"]);
  const retainedIds = uniqIds([...revenueIds, ...cogsIds, ...opexIds]).sort();

  const fpBlocks: StatementBlock[] = [
    {
      key: "current-assets",
      label: "Aset lancar",
      lines: [
        line("cash", "Kas dan setara kas", core.cashTotal, { level: 0, source_journal_ids: cashIds, note_ref: "C-03" }),
        line("receivable", "Piutang usaha", core.receivable, { level: 0, source_journal_ids: arIds }),
        line("inventory", "Persediaan", core.inventory, { level: 0, source_journal_ids: invIds, note_ref: "C-02" }),
        line("input-vat", "PPN Masukan", core.inputVat, { level: 0, source_journal_ids: vatInIds }),
        line("total-current-assets", "Total aset lancar", core.totalCurrentAssets, { level: 0, emphasis: "subtotal" }),
      ],
    },
    {
      key: "non-current-assets",
      label: "Aset tidak lancar",
      lines: [
        line("fixed-assets", "Aset tetap", 0, { level: 0, memo: "Tidak ada aset tetap di buku besar" }),
        line("total-non-current-assets", "Total aset tidak lancar", 0, { level: 0, emphasis: "subtotal" }),
      ],
    },
    {
      key: "total-assets",
      label: "Jumlah aset",
      lines: [line("total-assets", "Jumlah aset", core.totalAssets, { level: 0, emphasis: "total" })],
    },
    {
      key: "liabilities",
      label: "Liabilitas",
      lines: [
        line("accounts-payable", "Utang usaha", -(core.balances.get("2-1000") ?? 0), {
          level: 0,
          source_journal_ids: apIds,
        }),
        line("output-vat", "PPN Keluaran", -(core.balances.get("2-2000") ?? 0), {
          level: 0,
          source_journal_ids: vatOutIds,
          memo: "Utang PPN",
        }),
        line("total-liabilities", "Total liabilitas", core.totalLiabilities, { level: 0, emphasis: "subtotal" }),
      ],
    },
    {
      key: "equity",
      label: "Ekuitas",
      lines: [
        line("modal", "Modal pemilik", core.modal, {
          level: 0,
          source_journal_ids: modalIds,
          note_ref: "C-02",
        }),
        line("retained", "Saldo laba", core.retained, {
          level: 0,
          source_journal_ids: retainedIds,
          memo: "Laba periode berjalan yang belum ditutup ke modal",
        }),
        line("total-equity", "Total ekuitas", core.totalEquity, { level: 0, emphasis: "subtotal" }),
      ],
    },
    {
      key: "total-liabilities-equity",
      label: "Jumlah liabilitas dan ekuitas",
      lines: [
        line("total-liabilities-equity", "Jumlah liabilitas dan ekuitas", core.totalLiabilities + core.totalEquity, {
          level: 0,
          emphasis: "total",
        }),
      ],
    },
  ];

  const fpBalanced = core.totalAssets === core.totalLiabilities + core.totalEquity;
  const fpStatement: Statement = {
    id: "financial_position",
    title: "Laporan posisi keuangan",
    standard_ref: fw === "SAK_EP" ? "SAK EP — Laporan posisi keuangan" : "SAK EMKM — Laporan posisi keuangan",
    basis: "Per 30 November 2026 · belum diaudit",
    blocks: fpBlocks,
    tie_out: {
      status: fpBalanced ? "pass" : "fail",
      label: fpBalanced ? "Seimbang" : "Tidak seimbang",
      detail: `${money(core.totalAssets)} = ${money(core.totalLiabilities)} + ${money(core.totalEquity)}`,
    },
  };

  // ---- Changes in equity (SAK EP only)
  const eqBlocks: StatementBlock[] = [
    {
      key: "modal",
      label: "Modal pemilik",
      lines: [
        line("modal-opening", "Saldo awal", core.modal === 0 ? 0 : 0, { level: 0 }),
        line("modal-additions", "Tambahan modal / setoran", core.modal, {
          level: 0,
          source_journal_ids: modalIds,
          note_ref: "C-02",
        }),
        line("modal-closing", "Saldo akhir modal pemilik", core.modal, { level: 0, emphasis: "subtotal" }),
      ],
    },
    {
      key: "retained",
      label: "Saldo laba",
      lines: [
        line("retained-opening", "Saldo awal", 0, { level: 0 }),
        line("retained-profit", "Laba periode berjalan", core.netProfit, {
          level: 0,
          source_journal_ids: retainedIds,
          note_ref: "C-04",
        }),
        line("retained-oci", "Penghasilan komprehensif lain", core.oci, { level: 0 }),
        line("retained-dividends", "Dividen / prive", 0, { level: 0 }),
        line("retained-closing", "Saldo akhir saldo laba", core.retained, { level: 0, emphasis: "subtotal" }),
      ],
    },
    {
      key: "total-equity",
      label: "Total ekuitas",
      lines: [line("equity-closing", "Total ekuitas akhir periode", core.totalEquity, { level: 0, emphasis: "total" })],
    },
  ];

  const eqStatement: Statement = {
    id: "equity",
    title: "Laporan perubahan ekuitas",
    standard_ref: "SAK EP — Perubahan ekuitas",
    basis: "Untuk periode yang berakhir 30 November 2026",
    blocks: eqBlocks,
    tie_out: {
      status: core.totalEquity === core.modal + core.retained ? "pass" : "fail",
      label: "Menyambung",
      detail: `Total ekuitas ${money(core.totalEquity)} = total ekuitas di laporan posisi keuangan`,
    },
  };

  // ---- Cash flows (SAK EP only)
  const cash = scanCashFlows(snap, core);
  const cashEnd = core.cashTotal;
  const cashBegin = 0;
  const cashTieStatus = cash.netChange === cashEnd - cashBegin ? "pass" : "fail";
  const cfBlocks: StatementBlock[] = [
    {
      key: "operating",
      label: "Arus kas dari aktivitas operasi",
      lines: [
        line("cf-receipts", "Penerimaan dari pelanggan", cash.receipts.amount, {
          level: 0,
          source_journal_ids: cash.receipts.ids,
          note_ref: "C-04",
        }),
        line("cf-suppliers", "Pembayaran kepada pemasok", -cash.suppliers.amount, {
          level: 0,
          source_journal_ids: cash.suppliers.ids,
        }),
        line("cf-opex", "Pembayaran beban operasional", -cash.opex.amount, {
          level: 0,
          source_journal_ids: cash.opex.ids,
        }),
        ...(cash.other.amount !== 0
          ? [
              line("cf-other", "Arus kas operasi lain (neto)", cash.other.amount, {
                level: 0,
                source_journal_ids: cash.other.ids,
              }),
            ]
          : []),
        line("cf-operating-net", "Arus kas neto dari aktivitas operasi", cash.operatingNet, {
          level: 0,
          emphasis: "subtotal",
        }),
      ],
    },
    {
      key: "investing",
      label: "Arus kas dari aktivitas investasi",
      lines: [
        line("cf-investing-in", "Penerimaan dari pelepasan aset", cash.investingIn.amount, {
          level: 0,
          source_journal_ids: cash.investingIn.ids,
        }),
        line("cf-investing-out", "Perolehan aset tetap / investasi", -cash.investingOut.amount, {
          level: 0,
          source_journal_ids: cash.investingOut.ids,
        }),
        line("cf-investing-net", "Arus kas neto dari aktivitas investasi", cash.investingNet, {
          level: 0,
          emphasis: "subtotal",
        }),
      ],
    },
    {
      key: "financing",
      label: "Arus kas dari aktivitas pendanaan",
      lines: [
        line("cf-financing-in", "Setoran modal pemilik", cash.financingIn.amount, {
          level: 0,
          source_journal_ids: cash.financingIn.ids,
        }),
        line("cf-financing-out", "Prive / distribusi ke pemilik", -cash.financingOut.amount, {
          level: 0,
          source_journal_ids: cash.financingOut.ids,
        }),
        line("cf-financing-net", "Arus kas neto dari aktivitas pendanaan", cash.financingNet, {
          level: 0,
          emphasis: "subtotal",
        }),
      ],
    },
    {
      key: "change",
      label: "Perubahan kas",
      lines: [
        line("cf-net-change", "Kenaikan (penurunan) neto kas dan setara kas", cash.netChange, {
          level: 0,
          emphasis: "subtotal",
        }),
        line("cf-opening", "Kas dan setara kas pada awal periode", cashBegin, { level: 0 }),
        line("cf-closing", "Kas dan setara kas pada akhir periode", cashEnd, {
          level: 0,
          emphasis: "total",
          source_journal_ids: cashIds,
          note_ref: "C-03",
        }),
      ],
    },
  ];

  const cfStatement: Statement = {
    id: "cash_flow",
    title: "Laporan arus kas",
    standard_ref: "SAK EP — Laporan arus kas (metode langsung)",
    basis: "Untuk periode yang berakhir 30 November 2026",
    blocks: cfBlocks,
    tie_out: {
      status: cashTieStatus,
      label: cashTieStatus === "pass" ? "Menyambung ke kas" : "Tidak menyambung",
      detail: `Perubahan neto ${money(cash.netChange)} = saldo akhir ${money(cashEnd)} − saldo awal ${money(cashBegin)}`,
    },
  };

  const statements: Statement[] =
    fw === "SAK_EP" ? [plStatement, fpStatement, eqStatement, cfStatement] : [plStatement, fpStatement];

  const validations: StatementValidation[] = [
    {
      id: "trial",
      label: "Neraca saldo seimbang",
      status: core.balanced ? "pass" : "fail",
      detail: `${money(core.totalDebit)} = ${money(core.totalCredit)}`,
    },
    {
      id: "position",
      label: "Posisi keuangan seimbang",
      status: fpBalanced ? "pass" : "fail",
      detail: `${money(core.totalAssets)} = ${money(core.totalLiabilities)} + ${money(core.totalEquity)}`,
    },
    ...(fw === "SAK_EP"
      ? ([
          {
            id: "equity",
            label: "Perubahan ekuitas menyambung",
            status: eqStatement.tie_out.status === "pass" ? "pass" : "fail",
            detail: eqStatement.tie_out.detail,
          },
          {
            id: "cash",
            label: "Arus kas menyambung ke kas",
            status: cashTieStatus === "pass" ? "pass" : "fail",
            detail: cfStatement.tie_out.detail,
          },
        ] as StatementValidation[])
      : []),
  ];

  return {
    framework: fw,
    framework_label: fwLabel,
    period: cs.period,
    generated_at: nowDefault(),
    status: cs.period.status === "closed" ? "final" : "draft",
    statements,
    validations,
    omitted_note:
      fw === "SAK_EMKM"
        ? "SAK EMKM tidak mewajibkan laporan perubahan ekuitas dan laporan arus kas; keduanya tidak ditampilkan."
        : undefined,
  };
}

export function buildTax(cs: ComplianceState, snap: ComplianceSnapshot): TaxReconciliation {
  const core = computeCore(snap);
  const policy = cs.policies.find((p) => p.id === "tax_regime");
  const regime = (policy?.value ?? "pp23_final") as TaxReconciliation["regime"];
  const journalSources = uniqIds([
    ...idsWhere(core, (a) => a.type === "revenue"),
    ...idsWhere(core, (a) => a.type === "expense"),
  ]).sort();

  if (regime === "badan_31e") {
    const pkp = core.profitBeforeTax;
    const taxDue = Math.round(pkp * 0.11);
    return {
      regime,
      regime_label: "PPh Badan — tarif umum + Pasal 31E",
      policy_id: policy?.id ?? "tax_regime",
      policy_title: policy?.title ?? "Regime PPh badan",
      laba_komersial: core.profitBeforeTax,
      corrections: [],
      pkp,
      base: pkp,
      base_label: "Penghasilan kena pajak (draf)",
      rate: 0.11,
      rate_label: "22% × 50% (fasilitas Pasal 31E)",
      tax_due: taxDue,
      tax_label: "PPh Badan terutang (draf)",
      effective_rate: core.profitBeforeTax ? round(taxDue / core.profitBeforeTax, 4) : 0,
      notes: [
        "Tarif umum PPh Badan 22% dengan pengurangan 50% atas bagian penghasilan kena pajak sesuai Pasal 31E UU PPh untuk peredaran bruto sampai Rp4,8 miliar.",
        "Belum ada koreksi fiskal beda tetap/temporer yang ditandai pada data demo; lengkapi sebelum laporan final.",
        "PPh belum dibukukan sebagai beban pajak atau utang pajak di jurnal — perlu jurnal penyesuaian.",
        "Data demo, bukan nasihat pajak: kelayakan fasilitas dan perhitungan harus dikonfirmasi konsultan pajak.",
      ],
      journal_sources: journalSources,
    };
  }

  const base = core.revenue;
  const taxDue = Math.round(base * 0.005);
  return {
    regime: "pp23_final",
    regime_label: "PPh final UMKM — PP 23/2018",
    policy_id: policy?.id ?? "tax_regime",
    policy_title: policy?.title ?? "Regime PPh badan",
    laba_komersial: core.profitBeforeTax,
    corrections: [
      {
        label: "Penghasilan yang dikenai PPh final (PP 23/2018)",
        amount: -core.profitBeforeTax,
        kind: "negative",
        note: "Laba komersial berasal dari peredaran bruto usaha; untuk PPh final, penghasilan ini tidak dihitung ulang dalam PKP tarif umum.",
      },
    ],
    pkp: 0,
    base,
    base_label: "Peredaran bruto",
    rate: 0.005,
    rate_label: "0,5% × peredaran bruto",
    tax_due: taxDue,
    tax_label: "PPh final UMKM (PP 23/2018)",
    effective_rate: core.profitBeforeTax ? round(taxDue / core.profitBeforeTax, 4) : 0,
    notes: [
      "PPh final UMKM 0,5% dari peredaran bruto sesuai PP 23/2018; berlaku untuk wajib pajak dengan peredaran bruto setahun tidak melebihi Rp4,8 miliar dan memenuhi syarat lainnya.",
      "PPh final belum dibukukan sebagai beban pajak di jurnal — perlu jurnal penyesuaian atau konfirmasi konsultan sebelum laporan final.",
      "PPN dihitung terpisah dari PPh; lihat tab PPN di Buku besar.",
      "Data demo, bukan nasihat pajak: kelayakan PP 23/2018 wajib dikonfirmasi.",
    ],
    journal_sources: journalSources,
  };
}

export function buildChecks(cs: ComplianceState, snap: ComplianceSnapshot): ComplianceCheck[] {
  const core = computeCore(snap);
  const fw = cs.profile.framework;
  const disclosures = buildDisclosureTexts(cs, snap).filter((d) => disclosureApplicable(d, fw));
  const activeDisclosures = disclosures.filter((d) => d.status !== "not_applicable");
  const pending = activeDisclosures.filter((d) => d.status === "needs_human" || d.status === "ai_draft");
  const tax = buildTax(cs, snap);
  const policies = cs.policies.filter((p) => policyApplicable(p, fw));
  const drafts = snap.journals.filter((j) => j.status === "draft");
  const transitionDone = cs.transition_steps.filter((s) => s.status === "done").length;
  const transitionActive = cs.transition_steps.find((s) => s.status === "active");
  const fpBalanced = core.totalAssets === core.totalLiabilities + core.totalEquity;
  const cash = scanCashFlows(snap, core);
  const cashTies = cash.netChange === core.cashTotal;

  const checks: ComplianceCheck[] = [
    {
      id: "trial-balance",
      label: "Neraca saldo seimbang",
      detail: `Debit ${money(core.totalDebit)} = kredit ${money(core.totalCredit)}`,
      status: core.balanced ? "pass" : "fail",
      blocking: true,
      area: "jurnal",
      link: "/ledger?tab=tb",
    },
    {
      id: "balance-sheet",
      label: "Aset = liabilitas + ekuitas",
      detail: `${money(core.totalAssets)} = ${money(core.totalLiabilities)} + ${money(core.totalEquity)}`,
      status: fpBalanced ? "pass" : "fail",
      blocking: true,
      area: "laporan",
      link: "/laporan?tab=financial_position",
    },
    {
      id: "equity",
      label: "Perubahan ekuitas menyambung",
      detail: `Modal ${money(core.modal)} + saldo laba ${money(core.retained)} = ${money(core.totalEquity)}`,
      status: core.totalEquity === core.modal + core.retained ? "pass" : "fail",
      blocking: true,
      area: "laporan",
      link: "/laporan?tab=equity",
    },
    {
      id: "cash",
      label: "Arus kas menyambung ke saldo kas",
      detail: `Perubahan neto ${money(cash.netChange)} = saldo kas ${money(core.cashTotal)}`,
      status: cashTies ? "pass" : "fail",
      blocking: fw === "SAK_EP" && !cashTies,
      area: "laporan",
      link: "/laporan?tab=cash_flow",
    },
    {
      id: "disclosures",
      label: "Catatan wajib terkonfirmasi",
      detail:
        pending.length > 0
          ? `${pending.length} dari ${activeDisclosures.length} catatan perlu dikonfirmasi atau ditinjau`
          : `${activeDisclosures.length} catatan terkonfirmasi`,
      status: pending.length > 0 ? "warn" : "pass",
      blocking: pending.length > 0,
      area: "catatan",
      link: "/kepatuhan?tab=catatan",
    },
    {
      id: "policies",
      label: "Kebijakan akuntansi ditetapkan",
      detail: `${policies.length} kebijakan · ${
        policies.every((p) => policyOption(p, p.value)) ? "semua pilihan valid" : "ada pilihan tidak valid"
      }`,
      status: policies.every((p) => policyOption(p, p.value)) ? "pass" : "fail",
      blocking: !policies.every((p) => policyOption(p, p.value)),
      area: "kebijakan",
      link: "/kepatuhan?tab=kebijakan",
    },
    {
      id: "pending-journals",
      label: "Tidak ada draf jurnal terbuka",
      detail:
        drafts.length > 0
          ? `${drafts.length} draf menunggu persetujuan — belum termasuk laporan`
          : "Semua draf sudah diputuskan",
      status: drafts.length > 0 ? "warn" : "pass",
      blocking: false,
      area: "jurnal",
      link: "/review",
    },
    {
      id: "tax",
      label: "Rekonsiliasi fiskal tersedia",
      detail: `${tax.tax_label}: ${money(tax.tax_due)} — belum dibukukan`,
      status: "warn",
      blocking: false,
      area: "pajak",
      link: "/laporan?tab=tax",
    },
    {
      id: "transition",
      label: "Langkah transisi SAK EP",
      detail:
        transitionDone === cs.transition_steps.length
          ? `${transitionDone}/${cs.transition_steps.length} langkah selesai`
          : `${transitionDone}/${cs.transition_steps.length} langkah selesai · aktif: ${transitionActive?.title ?? "—"}`,
      status: transitionDone === cs.transition_steps.length ? "pass" : "warn",
      blocking: false,
      area: "transisi",
      link: "/transisi",
    },
  ];
  return checks;
}

function statusSummaryFrom(
  cs: ComplianceState,
  snap: ComplianceSnapshot,
  checks: ComplianceCheck[],
): ComplianceStatusSummary {
  const fw = cs.profile.framework;
  const disclosures = buildDisclosureTexts(cs, snap)
    .filter((d) => disclosureApplicable(d, fw))
    .filter((d) => d.status !== "not_applicable");
  const confirmed = disclosures.filter((d) => d.status === "confirmed").length;
  const pending = disclosures.filter((d) => d.status === "needs_human" || d.status === "ai_draft").length;
  const blockingChecks = checks.filter((c) => c.blocking && c.status !== "pass" && c.id !== "disclosures").length;
  const blockers = pending + blockingChecks;
  const warnings = checks.filter((c) => !c.blocking && c.status === "warn").length;
  const policies = cs.policies.filter((p) => policyApplicable(p, fw));
  return {
    checks_total: checks.length,
    checks_pass: checks.filter((c) => c.status === "pass").length,
    checks_warn: checks.filter((c) => c.status === "warn").length,
    checks_fail: checks.filter((c) => c.status === "fail").length,
    checks_todo: checks.filter((c) => c.status === "todo").length,
    blockers,
    warnings,
    disclosures_total: disclosures.length,
    disclosures_confirmed: confirmed,
    disclosures_pending: pending,
    policies_total: policies.length,
    policies_reviewed: policies.filter((p) => policyOption(p, p.value)).length,
    ready_to_close: blockers === 0 && cs.period.status === "open",
    closed: cs.period.status === "closed",
  };
}

export function buildOverview(cs: ComplianceState, snap: ComplianceSnapshot): ComplianceOverview {
  const fw = cs.profile.framework;
  const checks = buildChecks(cs, snap);
  const status = statusSummaryFrom(cs, snap, checks);
  const profile = profileView(cs);
  const disclosures = buildDisclosureTexts(cs, snap)
    .filter((d) => disclosureApplicable(d, fw))
    .filter((d) => d.status === "needs_human" || d.status === "ai_draft");
  const attention: AttentionItem[] = [];
  for (const d of disclosures) {
    attention.push({
      id: `disc-${d.id}`,
      label: d.title,
      detail:
        d.status === "ai_draft"
          ? `Draf AI untuk ${d.ref} menunggu konfirmasi Anda.`
          : `${d.ref} · ${d.requirement}`,
      severity: "blocking",
      href: `/kepatuhan?tab=catatan&item=${d.id}`,
      cta: "Tinjau catatan",
    });
  }
  for (const c of checks) {
    if (c.status === "pass" || c.id === "disclosures") continue;
    attention.push({
      id: `check-${c.id}`,
      label: c.label,
      detail: c.detail,
      severity: c.blocking ? "blocking" : "warning",
      href: c.link ?? "/kepatuhan",
      cta: c.blocking ? "Perbaiki" : "Lihat",
    });
  }
  return {
    profile,
    period: cs.period,
    framework: fw,
    framework_label: profile.framework_label,
    status,
    checks,
    attention,
    pending_disclosure_titles: disclosures.map((d) => d.title),
  };
}

export function buildMapping(framework: AccountingFramework, accounts: Account[]): MappingResponse {
  const metaFor = (a: Account): Pick<MappingRow, "statement" | "line" | "note_ref" | "tax_tag"> => {
    const base = { statement: "Laba rugi", line: a.name, note_ref: "—" as string };
    switch (a.code) {
      case "1-1000":
        return { statement: "Posisi keuangan", line: "Kas dan setara kas", note_ref: "C-03" };
      case "1-1100":
        return { statement: "Posisi keuangan", line: "Kas dan setara kas", note_ref: "C-03" };
      case "1-1200":
        return { statement: "Posisi keuangan", line: "Piutang usaha", note_ref: "—" };
      case "1-1300":
        return { statement: "Posisi keuangan", line: "Persediaan", note_ref: "C-02" };
      case "1-1400":
        return { statement: "Posisi keuangan", line: "PPN Masukan", note_ref: "—", tax_tag: "PPN Masukan" };
      case "2-1000":
        return { statement: "Posisi keuangan", line: "Utang usaha", note_ref: "—" };
      case "2-2000":
        return { statement: "Posisi keuangan", line: "Utang PPN Keluaran", note_ref: "—", tax_tag: "PPN Keluaran" };
      case "3-1000":
        return { statement: "Posisi keuangan · Perubahan ekuitas", line: "Modal pemilik", note_ref: "C-02" };
      case "4-1000":
      case "4-9000":
        return { statement: "Laba rugi", line: "Pendapatan", note_ref: "C-04" };
      case "5-1000":
        return { statement: "Laba rugi", line: "Beban pokok penjualan", note_ref: "C-02" };
      case "6-8000":
        return { statement: "Laba rugi", line: "Beban operasional — Biaya Bank & Administrasi", note_ref: "—" };
      default:
        return base;
    }
  };
  const rows: MappingRow[] = accounts
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((a) => {
      const meta = metaFor(a);
      return {
        account_code: a.code,
        account_name: a.name,
        account_type: a.type,
        ...meta,
        frameworks: FRAMEWORKS,
      };
    });
  return {
    framework,
    framework_label: FRAMEWORK_LABEL[framework],
    rows,
    note: "Setiap akun dipetakan ke baris penyajian laporan. Akun bersaldo nol tetap dipetakan agar laporan lengkap; perubahan pemetaan memerlukan peninjauan akuntan.",
  };
}

function openingFigures(cs: ComplianceState, snap: ComplianceSnapshot) {
  const accountsByCode = new Map(snap.accounts.map((a) => [a.code, a]));
  let cash = 0;
  let modal = 0;
  for (const j of postedOnly(snap.journals)) {
    if (j.date > cs.profile.transition_date) continue;
    for (const l of j.lines) {
      const acc = accountsByCode.get(l.account_code);
      if (!acc) continue;
      if (acc.code === "1-1000" || acc.code === "1-1100") cash += l.debit - l.credit;
      if (acc.type === "equity") modal += l.credit - l.debit;
    }
  }
  return { cash, modal, retained: 0 };
}

export function buildTransitionPlan(cs: ComplianceState, snap: ComplianceSnapshot): TransitionPlan {
  const fw = cs.profile.framework;
  const opening = openingFigures(cs, snap);
  const allDone = cs.transition_steps.every((s) => s.status === "done");
  return {
    framework: fw,
    framework_label: FRAMEWORK_LABEL[fw],
    mode: fw === "SAK_EMKM" ? "upgrade" : "first_time",
    mode_label:
      fw === "SAK_EMKM" ? "Peningkatan dari SAK EMKM ke SAK EP" : "Penerapan pertama kali SAK EP",
    status: allDone ? "completed" : "in_progress",
    transition_date: cs.profile.transition_date,
    transition_date_label: formatDate(cs.profile.transition_date),
    steps: cs.transition_steps.map((s) => ({ ...s })).sort((a, b) => a.order - b.order),
    reconciliation: [
      { label: "Kas dan setara kas pada tanggal transisi", amount: opening.cash },
      { label: "Total aset", amount: opening.cash, kind: "subtotal" },
      { label: "Liabilitas", amount: 0 },
      { label: "Modal pemilik", amount: opening.modal },
      { label: "Saldo laba", amount: opening.retained },
      { label: "Total liabilitas dan ekuitas", amount: opening.modal + opening.retained, kind: "total" },
    ],
    reconciliation_note: `Saldo dihitung dari jurnal posted sampai ${formatDate(cs.profile.transition_date)}. Data demo ilustratif.`,
    completion_note: "Transisi selesai — langkah terdokumentasi; laporan siap ditinjau penyusun dan penanggung jawab.",
  };
}

// ---------------------------------------------------------------- mutations

function ensureOpen(cs: ComplianceState): void {
  if (cs.period.status === "closed") {
    throw new Error("Periode sudah ditutup. Buka kembali periode tidak tersedia di demo — reset data demo bila perlu.");
  }
}

export function updateComplianceProfile(
  cs: ComplianceState,
  patch: ComplianceProfilePatch,
  at?: string,
  actor: AuditEvent["actor"] = "user",
): { state: ComplianceState; audit: ComplianceAudit | null } {
  ensureOpen(cs);
  const prev = cs.profile;
  if (patch.framework && !FRAMEWORKS.includes(patch.framework)) {
    throw new Error("Kerangka akuntansi tidak dikenal. Pilih SAK EP atau SAK EMKM.");
  }
  if (patch.purpose && !Object.keys(PURPOSE_LABEL).includes(patch.purpose)) {
    throw new Error("Tujuan pelaporan tidak dikenal.");
  }
  if (patch.transition_date && !/^\d{4}-\d{2}-\d{2}$/.test(patch.transition_date)) {
    throw new Error("Format tanggal transisi harus YYYY-MM-DD.");
  }
  if (patch.year_end && !/^\d{2}-\d{2}$/.test(patch.year_end)) {
    throw new Error("Format akhir tahun buku harus MM-DD.");
  }
  const preparer = patch.preparer !== undefined ? patch.preparer.trim() : prev.preparer;
  const approver = patch.approver !== undefined ? patch.approver.trim() : prev.approver;
  if (!preparer || !approver) throw new Error("Nama penyusun dan penanggung jawab wajib diisi.");
  const next: ComplianceProfileState = {
    ...prev,
    framework: patch.framework ?? prev.framework,
    purpose: patch.purpose ?? prev.purpose,
    year_end: patch.year_end ?? prev.year_end,
    transition_date: patch.transition_date ?? prev.transition_date,
    first_time_adoption: patch.first_time_adoption ?? prev.first_time_adoption,
    preparer,
    approver,
  };
  const changed =
    next.framework !== prev.framework ||
    next.purpose !== prev.purpose ||
    next.year_end !== prev.year_end ||
    next.transition_date !== prev.transition_date ||
    next.first_time_adoption !== prev.first_time_adoption ||
    next.preparer !== prev.preparer ||
    next.approver !== prev.approver;
  if (!changed) return { state: cs, audit: null };
  next.updated_at = nowDefault(at);
  next.updated_by = actor === "agent" ? "Agen" : "Pemilik";
  cs.profile = next;
  const fwChanged = next.framework !== prev.framework;
  const summary = fwChanged
    ? `Kerangka pelaporan menjadi ${FRAMEWORK_LABEL[next.framework]} (sebelumnya ${FRAMEWORK_LABEL[prev.framework]}); tujuan ${PURPOSE_LABEL[next.purpose]}`
    : `Kerangka pelaporan diperbarui: ${FRAMEWORK_LABEL[next.framework]} · ${PURPOSE_LABEL[next.purpose]} · penyusun ${next.preparer}`;
  return {
    state: cs,
    audit: {
      actor,
      action: "compliance.profile_updated",
      entity: "compliance_profile",
      entity_id: "profile",
      summary,
      detail: {
        framework: next.framework,
        prev_framework: prev.framework,
        purpose: next.purpose,
        transition_date: next.transition_date,
        first_time_adoption: next.first_time_adoption,
        preparer: next.preparer,
        approver: next.approver,
      },
    },
  };
}

export function updatePolicy(
  cs: ComplianceState,
  id: string,
  value: string,
  at?: string,
  actor: AuditEvent["actor"] = "user",
): ComplianceAudit {
  ensureOpen(cs);
  const policy = cs.policies.find((p) => p.id === id);
  if (!policy) throw new Error(`Kebijakan ${id} tidak ditemukan.`);
  if (!policy.applies_to.includes(cs.profile.framework)) {
    throw new Error("Kebijakan ini tidak berlaku untuk kerangka yang dipilih.");
  }
  const option = policy.options.find((o) => o.value === value);
  if (!option) throw new Error("Pilihan kebijakan tidak dikenal.");
  if (policy.value === value) throw new Error("Kebijakan sudah memakai pilihan tersebut.");
  const previousLabel = policyLabel(policy);
  policy.value = value;
  policy.updated_at = nowDefault(at);
  policy.updated_by = "Pemilik";
  let invalidated: string | null = null;
  if (policy.affects_disclosure !== false) {
    const note = cs.disclosures.find((d) => d.id === "kebijakan-akuntansi");
    if (note && (note.status === "confirmed" || note.status === "ai_draft")) {
      note.status = "needs_human";
      note.origin = "template";
      note.draft = undefined;
      note.text = undefined;
      note.ai_meta = undefined;
      note.confirmed_at = undefined;
      note.confirmed_by = undefined;
      note.reason = undefined;
      invalidated = note.id;
    }
  }
  return {
    actor,
    action: "policy.updated",
    entity: "accounting_policy",
    entity_id: id,
    summary: `${policy.title}: ${previousLabel} → ${option.label}${invalidated ? " · catatan C-02 perlu ditinjau ulang" : ""}`,
    detail: { policy_id: id, from: previousLabel, to: option.label, invalidated_disclosure: invalidated },
  };
}

function buildDraftText(cs: ComplianceState, snap: ComplianceSnapshot, d: Disclosure): string {
  const profile = profileView(cs);
  const core = computeCore(snap);
  const applicablePolicies = cs.policies.filter((p) => policyApplicable(p, cs.profile.framework));
  if (d.id === "kebijakan-akuntansi") {
    const lines = applicablePolicies.map((p) => `• ${p.area}: ${policyLabel(p)} — ${policySummary(p)}`);
    return `Kebijakan akuntansi signifikan yang diterapkan pada laporan periode ${cs.period.label}:\n${lines.join("\n")}\n\nKebijakan dipilih manajemen dan diterapkan secara konsisten selama periode penyajian.`;
  }
  if (d.id === "pihak-berelasi") {
    return `Berdasarkan penelusuran buku besar periode ${cs.period.label}, tidak terdapat transaksi atau saldo signifikan dengan pihak berelasi yang memerlukan pengungkapan selain hubungan kepemilikan dan kepengurusan. ${profile.preparer} berperan sebagai penyusun laporan dan ${profile.approver} sebagai penanggung jawab.`;
  }
  if (d.id === "peristiwa-setelah-periode") {
    return "Tidak terdapat peristiwa setelah tanggal pelaporan yang memerlukan penyesuaian atau pengungkapan tambahan berdasarkan informasi yang tersedia hingga tanggal penyusunan laporan ini.";
  }
  if (d.id === "kebijakan-akuntansi-fallback") return "";
  const facts = d.facts.length > 0 ? d.facts : [`Total aset ${money(core.totalAssets)}`, `Laba periode ${money(core.netProfit)}`];
  return `${d.title}: ${facts.join("; ")}.`;
}

export function draftDisclosure(
  cs: ComplianceState,
  snap: ComplianceSnapshot,
  id: string,
  at?: string,
): ComplianceAudit {
  ensureOpen(cs);
  const view = buildDisclosureTexts(cs, snap);
  const current = view.find((d) => d.id === id);
  if (!current) throw new Error(`Catatan ${id} tidak ditemukan.`);
  if (!disclosureApplicable(current, cs.profile.framework)) {
    throw new Error("Catatan ini tidak berlaku untuk kerangka yang dipilih.");
  }
  if (current.status === "confirmed" || current.status === "not_applicable") {
    throw new Error("Catatan ini sudah diputuskan; perubahan kebijakan akan membuka kembali catatan terkait. Catatan terkonfirmasi tidak dapat ditimpa draf AI.");
  }
  const stored = cs.disclosures.find((d) => d.id === id);
  if (!stored) throw new Error(`Catatan ${id} tidak ditemukan.`);
  const text = buildDraftText(cs, snap, { ...current, status: "needs_human" });
  const facts = current.facts;
  stored.status = "ai_draft";
  stored.origin = "ai";
  stored.draft = text;
  stored.text = undefined;
  stored.ai_meta = {
    model: "kenshi-compliance-drafter (mock)",
    prompt_version: "sakep-notes-v1",
    generated_at: nowDefault(at),
    fact_count: facts.length,
  };
  stored.confirmed_at = undefined;
  stored.confirmed_by = undefined;
  stored.reason = undefined;
  return {
    actor: "agent",
    action: "disclosure.ai_drafted",
    entity: "disclosure",
    entity_id: id,
    summary: `Draf AI untuk catatan ${stored.ref} ${stored.title} dibuat — perlu konfirmasi Anda`,
    detail: {
      disclosure_id: id,
      ref: stored.ref,
      model: stored.ai_meta.model,
      prompt_version: stored.ai_meta.prompt_version,
      fact_count: facts.length,
      facts,
    },
  };
}

export function confirmDisclosure(
  cs: ComplianceState,
  snap: ComplianceSnapshot,
  id: string,
  inputText?: string,
  at?: string,
): ComplianceAudit {
  ensureOpen(cs);
  const view = buildDisclosureTexts(cs, snap).find((d) => d.id === id);
  if (!view) throw new Error(`Catatan ${id} tidak ditemukan.`);
  if (!disclosureApplicable(view, cs.profile.framework)) {
    throw new Error("Catatan ini tidak berlaku untuk kerangka yang dipilih.");
  }
  if (view.status === "not_applicable") {
    throw new Error("Catatan ditandai tidak relevan; tandai ulang sebagai perlu konfirmasi melalui reset demo.");
  }
  const stored = cs.disclosures.find((d) => d.id === id);
  if (!stored) throw new Error(`Catatan ${id} tidak ditemukan.`);
  if (stored.status === "confirmed" && !inputText) {
    throw new Error("Catatan ini sudah terkonfirmasi.");
  }
  const source = inputText !== undefined ? inputText : stored.draft ?? stored.text ?? view.text ?? "";
  const text = source.trim();
  if (text.length < 20) throw new Error("Teks catatan terlalu pendek — minimal 20 karakter.");
  const usedAiDraft = Boolean(stored.draft) && text === (stored.draft ?? "").trim();
  stored.text = text;
  stored.status = "confirmed";
  stored.origin = usedAiDraft ? "ai" : stored.status === "confirmed" && stored.origin === "ledger" ? "ledger" : "human";
  stored.draft = undefined;
  stored.confirmed_at = nowDefault(at);
  stored.confirmed_by = "Pemilik";
  stored.reason = undefined;
  const summary = `Catatan ${stored.ref} ${stored.title} dikonfirmasi${usedAiDraft ? " dari draf AI" : ""}`;
  return {
    actor: "user",
    action: "disclosure.confirmed",
    entity: "disclosure",
    entity_id: id,
    summary,
    detail: {
      disclosure_id: id,
      ref: stored.ref,
      origin: stored.origin,
      from_ai: usedAiDraft,
      model: usedAiDraft ? stored.ai_meta?.model : undefined,
      confirmed_by: stored.confirmed_by,
    },
  };
}

export function notApplicableDisclosure(
  cs: ComplianceState,
  snap: ComplianceSnapshot,
  id: string,
  reason: string,
  at?: string,
): ComplianceAudit {
  ensureOpen(cs);
  const view = buildDisclosureTexts(cs, snap).find((d) => d.id === id);
  if (!view) throw new Error(`Catatan ${id} tidak ditemukan.`);
  if (!disclosureApplicable(view, cs.profile.framework)) {
    throw new Error("Catatan ini tidak berlaku untuk kerangka yang dipilih.");
  }
  const trimmed = reason.trim();
  if (trimmed.length < 5) throw new Error("Alasan tidak relevan wajib diisi (minimal 5 karakter).");
  const stored = cs.disclosures.find((d) => d.id === id);
  if (!stored) throw new Error(`Catatan ${id} tidak ditemukan.`);
  stored.status = "not_applicable";
  stored.origin = "human";
  stored.reason = trimmed;
  stored.text = undefined;
  stored.draft = undefined;
  stored.ai_meta = undefined;
  stored.confirmed_at = nowDefault(at);
  stored.confirmed_by = "Pemilik";
  return {
    actor: "user",
    action: "disclosure.not_applicable",
    entity: "disclosure",
    entity_id: id,
    summary: `Catatan ${stored.ref} ${stored.title} ditandai tidak relevan`,
    detail: { disclosure_id: id, ref: stored.ref, reason: trimmed },
  };
}

export function closePeriod(
  cs: ComplianceState,
  snap: ComplianceSnapshot,
  at?: string,
): ComplianceAudit {
  if (cs.period.status === "closed") throw new Error("Periode sudah ditutup.");
  const overview = buildOverview(cs, snap);
  if (overview.status.blockers > 0) {
    throw new Error(
      `Periode belum dapat ditutup: ${overview.status.blockers} hal perlu diselesaikan (catatan atau pemeriksaan penghambat).`,
    );
  }
  cs.period = {
    ...cs.period,
    status: "closed",
    closed_at: nowDefault(at),
    closed_by: "Pemilik",
  };
  return {
    actor: "user",
    action: "period.closed",
    entity: "compliance_period",
    entity_id: cs.period.key,
    summary: `Periode ${cs.period.label} ditutup · laporan berstatus final · ${overview.profile.framework_label}`,
    detail: {
      period: cs.period.key,
      framework: cs.profile.framework,
      disclosures_confirmed: overview.status.disclosures_confirmed,
      checks_pass: overview.status.checks_pass,
      warnings: overview.status.warnings,
    },
  };
}

export function rolloverPeriod(cs: ComplianceState): ComplianceAudit {
  if (cs.period.status !== "closed") {
    throw new Error(`Tutup periode ${cs.period.label} terlebih dahulu sebelum lanjut ke periode berikutnya.`);
  }
  const prev = { ...cs.period };
  const [y, m] = prev.end.split("-").map(Number);
  const nextStart = new Date(Date.UTC(y, m, 1));
  const nextEnd = new Date(Date.UTC(y, m + 1, 0));
  const key = `${nextStart.getUTCFullYear()}-${String(nextStart.getUTCMonth() + 1).padStart(2, "0")}`;
  const monthsShort = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  cs.period = {
    key,
    label: `${monthsShort[nextStart.getUTCMonth()]} ${nextStart.getUTCFullYear()}`,
    start: nextStart.toISOString().slice(0, 10),
    end: nextEnd.toISOString().slice(0, 10),
    status: "open",
  };
  for (const d of cs.disclosures) {
    d.status = "needs_human";
    if (d.id !== "kas-setara-kas" && d.id !== "pendapatan") d.origin = "template";
    delete d.text;
    delete d.draft;
    delete d.ai_meta;
    delete d.confirmed_at;
    delete d.confirmed_by;
    delete d.reason;
  }
  return {
    actor: "user",
    action: "period.rolled_over",
    entity: "compliance_period",
    entity_id: cs.period.key,
    summary: `Periode ${prev.label} diarsipkan; periode baru ${cs.period.label} dibuka`,
    detail: { closed_period: prev.key, new_period: cs.period.key },
  };
}

export function reopenPeriod(cs: ComplianceState, reason: string): ComplianceAudit {
  const trimmed = reason.trim();
  if (trimmed.length < 5) {
    throw new Error("Alasan membuka kembali periode wajib diisi (minimal 5 karakter).");
  }
  if (cs.period.status !== "closed") {
    throw new Error(`Periode ${cs.period.label} masih terbuka.`);
  }
  cs.period.status = "open";
  delete cs.period.closed_at;
  delete cs.period.closed_by;
  return {
    actor: "user",
    action: "period.reopened",
    entity: "compliance_period",
    entity_id: cs.period.key,
    summary: `Periode ${cs.period.label} dibuka kembali: ${trimmed}`,
    detail: { period: cs.period.key, reason: trimmed },
  };
}

export function setTransitionStep(
  cs: ComplianceState,
  stepId: string,
  done: boolean,
  at?: string,
): ComplianceAudit {
  ensureOpen(cs);
  const idx = cs.transition_steps.findIndex((s) => s.id === stepId);
  if (idx < 0) throw new Error(`Langkah transisi ${stepId} tidak ditemukan.`);
  const steps = cs.transition_steps
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((s) => ({ ...s }));
  const timestamps = nowDefault(at);
  if (done) {
    const firstNotDone = steps.findIndex((s) => s.status !== "done");
    if (firstNotDone < 0) throw new Error("Semua langkah transisi sudah selesai.");
    if (idx !== firstNotDone) {
      throw new Error(`Langkah harus diselesaikan berurutan. Langkah aktif: ${steps[firstNotDone].title}.`);
    }
    steps.forEach((s, i) => {
      if (i <= idx) {
        s.status = "done";
        s.updated_at = i === idx ? timestamps : s.updated_at;
      } else if (i === idx + 1) s.status = "active";
      else s.status = "todo";
    });
    steps[idx].evidence =
      stepId === "kebijakan-akuntansi"
        ? "5 kebijakan dicatat · catatan C-02 dikonfirmasi penyusun"
        : `Diselesaikan ${formatDate(timestamps.slice(0, 10))}`;
    cs.transition_steps = steps;
    return {
      actor: "user",
      action: "transition.step_completed",
      entity: "transition",
      entity_id: stepId,
      summary: `Langkah transisi selesai: ${steps[idx].title}${steps.every((s) => s.status === "done") ? " — transisi lengkap" : ""}`,
      detail: { step_id: stepId, order: steps[idx].order, completed: steps.filter((s) => s.status === "done").length },
    };
  }
  const step = steps[idx];
  if (step.status !== "done") throw new Error("Hanya langkah yang sudah selesai yang dapat dibuka kembali.");
  steps.forEach((s, i) => {
    if (i < idx) s.status = "done";
    else if (i === idx) s.status = "active";
    else s.status = "todo";
  });
  steps[idx].updated_at = timestamps;
  cs.transition_steps = steps;
  return {
    actor: "user",
    action: "transition.step_reopened",
    entity: "transition",
    entity_id: stepId,
    summary: `Langkah transisi dibuka kembali: ${step.title}`,
    detail: { step_id: stepId, order: step.order },
  };
}

export function askReport(
  cs: ComplianceState,
  snap: ComplianceSnapshot,
  questionInput: string,
): { result: ReportQuestionResult; audit: ComplianceAudit } {
  const question = questionInput.trim();
  if (!question) throw new Error("Pertanyaan wajib diisi.");
  const q = question.toLowerCase();
  const core = computeCore(snap);
  const fw = cs.profile.framework;
  const profile = profileView(cs);
  const months = monthlyProfit(snap);
  const latest = months[months.length - 1];
  const prev = months.length > 1 ? months[months.length - 2] : undefined;
  const summary = statusSummaryFrom(cs, snap, buildChecks(cs, snap));
  const tax = buildTax(cs, snap);
  const disclaimer = `Dihitung dari laporan ${profile.framework_label} periode ${cs.period.label} (jurnal posted). Bukan nasihat pajak, audit, atau hukum.`;
  const has = (...words: string[]) => words.some((w) => q.includes(w));
  let intent = "unknown";
  let answer = "";
  let citations: ReportQuestionResult["citations"] = [];

  if (has("margin", "laba turun", "laba november", "kenapa laba", "laba bersih", "profit")) {
    intent = "margin";
    if (latest) {
      const revDelta = prev ? latest.revenue - prev.revenue : 0;
      const cogsDelta = prev ? latest.cogs - prev.cogs : 0;
      const margin = latest.revenue ? latest.net / latest.revenue : 0;
      answer = `Laba bersih ${monthLabel(latest.month)} sebesar ${money(latest.net)} (margin ${formatPct(margin)}) ${
        prev ? `dibanding ${money(prev.net)} pada ${monthLabel(prev.month)}` : "pada periode ini"
      }. Penjualan ${money(latest.revenue)}${
        prev ? ` (${revDelta >= 0 ? "naik" : "turun"} ${money(Math.abs(revDelta))})` : ""
      }, HPP ${money(latest.cogs)}${
        prev ? ` (${cogsDelta >= 0 ? "naik" : "turun"} ${money(Math.abs(cogsDelta))})` : ""
      }, beban operasional ${money(latest.opex)}.`;
      const novHpp = postedOnly(snap.journals)
        .filter((j) => j.date.slice(0, 7) === latest.month && j.lines.some((l) => l.account_code === "5-1000"))
        .sort((a, b) => b.seq - a.seq)
        .slice(0, 2)
        .map((j) => j.id);
      citations = [
        {
          label: "Laporan laba rugi — Laba periode berjalan",
          statement_id: "profit_loss",
          detail: `${money(core.netProfit)} untuk periode ${cs.period.label}`,
          journal_id: novHpp[0],
        },
        {
          label: "Laporan laba rugi — Beban pokok penjualan",
          statement_id: "profit_loss",
          detail: `HPP ${money(core.cogs)}`,
          journal_id: novHpp[1] ?? novHpp[0],
        },
      ];
    } else {
      answer = "Belum ada data laba rugi pada periode ini.";
    }
  } else if (has("kas", "bank", "cash", "posisi kas", "saldo")) {
    intent = "cash";
    const cf = scanCashFlows(snap, core);
    const bankIds = idsFor(core, ["1-1000", "1-1100"]);
    answer = `Kas dan setara kas per 30 November 2026 sebesar ${money(core.cashTotal)} (Kas ${money(core.cash)}; Bank ${money(core.bank)}). Arus kas neto dari operasi ${money(cf.operatingNet)}; pendanaan (setoran modal) ${money(cf.financingNet)}; perubahan neto ${money(cf.netChange)} menyambung ke saldo kas.`;
    citations = [
      {
        label: "Laporan posisi keuangan — Kas dan setara kas",
        statement_id: "financial_position",
        detail: money(core.cashTotal),
        journal_id: bankIds[bankIds.length - 1],
      },
      fw === "SAK_EP"
        ? {
            label: "Laporan arus kas — Arus kas neto operasi",
            statement_id: "cash_flow",
            detail: money(cf.operatingNet),
          }
        : {
            label: "Laporan posisi keuangan — Jumlah aset",
            statement_id: "financial_position",
            detail: money(core.totalAssets),
          },
    ];
  } else if (has("konfirmasi", "catatan", "perlu", "hambatan", "blok", "tinjau", "kepatuhan", "disclosure")) {
    intent = "disclosures";
    const pending = buildDisclosureTexts(cs, snap)
      .filter((d) => disclosureApplicable(d, fw))
      .filter((d) => d.status === "needs_human" || d.status === "ai_draft");
    answer =
      pending.length > 0
        ? `Ada ${pending.length} catatan yang perlu dikonfirmasi sebelum periode ditutup: ${pending
            .map((d) => `${d.ref} ${d.title}${d.status === "ai_draft" ? " (draf AI siap)" : ""}`)
            .join("; ")}. Pemeriksaan lain: ${summary.checks_pass} lulus, ${summary.checks_warn} peringatan, ${summary.checks_fail} gagal.`
        : `Semua ${summary.disclosures_total} catatan sudah terkonfirmasi dan tidak ada hambatan periode. Peringatan tersisa: ${summary.warnings}.`;
    citations = pending.slice(0, 2).map((d) => ({
      label: `${d.ref} ${d.title}`,
      detail: d.status === "ai_draft" ? "Draf AI menunggu konfirmasi" : "Perlu dikonfirmasi",
      page: `/kepatuhan?tab=catatan&item=${d.id}`,
    }));
  } else if (has("pajak", "pph", "ppn", "fiskal", "tax")) {
    intent = "tax";
    answer = `Regime ${tax.regime_label}: ${tax.tax_label} ${money(tax.tax_due)} (${tax.rate_label} atas ${tax.base_label} ${money(tax.base)}). Laba komersial ${money(tax.laba_komersial)}; ${tax.notes[1] ?? tax.notes[0]}`;
    citations = [
      {
        label: "Rekonsiliasi fiskal — " + tax.tax_label,
        detail: `${money(tax.tax_due)} · ${tax.regime_label}`,
        page: "/laporan?tab=tax",
      },
      {
        label: "Kebijakan pajak — " + tax.policy_title,
        detail: tax.regime_label,
        page: "/kepatuhan?tab=kebijakan",
      },
    ];
  } else if (has("ekuitas", "modal", "equity")) {
    intent = "equity";
    answer = `Total ekuitas per 30 November 2026 sebesar ${money(core.totalEquity)}, terdiri atas modal pemilik ${money(core.modal)} dan saldo laba ${money(core.retained)}. Tidak ada dividen/prive pada periode ini.`;
    citations = [
      {
        label: "Laporan posisi keuangan — Total ekuitas",
        statement_id: "financial_position",
        detail: money(core.totalEquity),
      },
    ];
    if (fw === "SAK_EP") {
      citations.push({
        label: "Laporan perubahan ekuitas — Total ekuitas akhir",
        statement_id: "equity",
        detail: money(core.totalEquity),
        journal_id: idsFor(core, ["3-1000"])[0],
      });
    }
  } else if (has("aset", "liabilitas", "posisi keuangan", "neraca", "utang", "balance")) {
    intent = "position";
    answer = `Per 30 November 2026, jumlah aset ${money(core.totalAssets)} (terutama kas dan setara kas ${money(core.cashTotal)}), liabilitas ${money(core.totalLiabilities)}, dan ekuitas ${money(core.totalEquity)}. Posisi seimbang: ${money(core.totalAssets)} = ${money(core.totalLiabilities)} + ${money(core.totalEquity)}.`;
    citations = [
      {
        label: "Laporan posisi keuangan — Jumlah aset",
        statement_id: "financial_position",
        detail: money(core.totalAssets),
      },
    ];
  } else {
    answer = `Belum ada data untuk pertanyaan itu di laporan periode ini. Coba tanyakan tentang laba, kas, ekuitas, pajak, atau catatan yang perlu dikonfirmasi.`;
  }

  const result: ReportQuestionResult = {
    question,
    answer,
    intent,
    citations: citations.slice(0, 3),
    disclaimer,
  };
  const audit: ComplianceAudit = {
    actor: "user",
    action: "report.question_asked",
    entity: "report",
    entity_id: cs.period.key,
    summary: `Pertanyaan tentang laporan dijawab (${intent}): ${question.slice(0, 120)}`,
    detail: { intent, framework: fw, period: cs.period.key, citations: result.citations.length },
  };
  return { result, audit };
}
