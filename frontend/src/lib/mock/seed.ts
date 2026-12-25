// Deterministic, richly populated demo dataset for the browser-only mock
// backend: CV Kopi Lereng Merbabu, June–November 2026.
// Every number is fictional; the shape mirrors what the real API returns.
import type {
  Account,
  AuditEvent,
  Company,
  Document,
  Journal,
  JournalLine,
  JournalSource,
  SourceItem,
} from "../api";
import {
  ACCOUNTS,
  APPROVAL_LIMIT,
  AUTO_POST_CONFIDENCE,
  COMPANY_NAME,
  SEED_VERSION,
} from "./catalog";
import { buildComplianceSeed, type ComplianceState } from "./compliance";

export interface SeedState {
  version: number;
  company: Company;
  accounts: Account[];
  documents: Document[];
  sourceItems: SourceItem[];
  journals: Journal[];
  audit: AuditEvent[];
  compliance: ComplianceState;
  seq: { journal: number; doc: number; item: number; audit: number };
  seededAt: string;
}

interface MonthPlan {
  key: string;
  tag: string;
  name: string;
  label: string;
  gofood: number;
  qris: number;
  kantor: number;
  beans: number;
  milk: number;
  litres: number;
  packaging: number;
  salary: number;
  pln: number;
  marketing: number;
  courier: number;
  beansInv: string;
  milkInv: string;
  kantorInv: string;
}

const RENT = 7_500_000;
const INTERNET = 800_000;
const ADMIN = 15_000;
const OPENING_BANK = 45_000_000;

const PLANS: MonthPlan[] = [
  { key: "2026-06", tag: "JUN", name: "Juni", label: "Jun 2026", gofood: 30_000_000, qris: 18_000_000, kantor: 24_000_000, beans: 8_600_000, milk: 3_900_000, litres: 130, packaging: 1_000_000, salary: 16_000_000, pln: 1_400_000, marketing: 800_000, courier: 700_000, beansInv: "INV-BBG-0611", milkInv: "INV-SSL-0610", kantorInv: "INV-KK-0601" },
  { key: "2026-07", tag: "JUL", name: "Juli", label: "Jul 2026", gofood: 32_000_000, qris: 19_000_000, kantor: 25_000_000, beans: 8_900_000, milk: 3_900_000, litres: 130, packaging: 1_100_000, salary: 16_000_000, pln: 1_500_000, marketing: 1_000_000, courier: 750_000, beansInv: "INV-BBG-0712", milkInv: "INV-SSL-0713", kantorInv: "INV-KK-0702" },
  { key: "2026-08", tag: "AGU", name: "Agustus", label: "Agu 2026", gofood: 33_600_000, qris: 20_000_000, kantor: 26_400_000, beans: 9_200_000, milk: 4_000_000, litres: 135, packaging: 1_200_000, salary: 16_500_000, pln: 1_550_000, marketing: 1_000_000, courier: 800_000, beansInv: "INV-BBG-0816", milkInv: "INV-SSL-0817", kantorInv: "INV-KK-0803" },
  { key: "2026-09", tag: "SEP", name: "September", label: "Sep 2026", gofood: 35_280_000, qris: 21_000_000, kantor: 27_720_000, beans: 9_500_000, milk: 4_200_000, litres: 140, packaging: 1_300_000, salary: 18_000_000, pln: 1_600_000, marketing: 1_100_000, courier: 850_000, beansInv: "INV-BBG-0919", milkInv: "INV-SSL-0920", kantorInv: "INV-KK-0904" },
  { key: "2026-10", tag: "OKT", name: "Oktober", label: "Okt 2026", gofood: 38_400_000, qris: 22_500_000, kantor: 29_100_000, beans: 9_360_000, milk: 4_200_000, litres: 140, packaging: 1_500_000, salary: 18_000_000, pln: 1_600_000, marketing: 1_200_000, courier: 900_000, beansInv: "INV-BBG-1127", milkInv: "INV-SSL-2210", kantorInv: "INV-KK-1001" },
  { key: "2026-11", tag: "NOV", name: "November", label: "Nov 2026", gofood: 36_800_000, qris: 21_300_000, kantor: 29_900_000, beans: 11_700_000, milk: 5_200_000, litres: 160, packaging: 1_600_000, salary: 18_000_000, pln: 1_750_000, marketing: 1_400_000, courier: 980_000, beansInv: "INV-BBG-1142", milkInv: "INV-SSL-2211", kantorInv: "INV-KK-1012" },
];

const SHORT_MONTH = ["jan", "feb", "mar", "apr", "mei", "jun", "jul", "agu", "sep", "okt", "nov", "des"];

/** 9360000 → "9.360.000" */
function thousands(n: number): string {
  const neg = n < 0;
  const s = Math.abs(Math.trunc(n)).toString();
  const grouped = s.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (neg ? "-" : "") + grouped;
}
function rp(n: number): string {
  return "Rp" + thousands(n);
}
function confPct(v: number): string {
  return `${Math.round(v * 100)}%`;
}
function plusMin(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}
function lastDay(key: string): number {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function kindLabel(kind: string): string {
  switch (kind) {
    case "bank_statement":
      return "mutasi bank";
    case "invoice":
      return "tagihan vendor";
    case "sales_invoice":
      return "faktur penjualan";
    default:
      return kind;
  }
}

type AuditDraft = Omit<AuditEvent, "id">;

/** Build the complete demo state. Pure (apart from Date.now() for "today"). */
export function buildSeedState(): SeedState {
  const now = Date.now();
  const isoAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();

  const company: Company = {
    name: COMPANY_NAME,
    currency: "IDR",
    approval_limit: APPROVAL_LIMIT,
    auto_post_confidence: AUTO_POST_CONFIDENCE,
    created_at: "2026-06-30T08:40:00.000Z",
  };

  const documents: Document[] = [];
  const sourceItems: SourceItem[] = [];
  const journals: Journal[] = [];
  const auditDrafts: AuditDraft[] = [];

  let docSeq = 0;
  let itemSeq = 0;
  let journalSeq = 0;

  const pushAudit = (e: AuditDraft) => {
    auditDrafts.push(e);
  };
  const pushDoc = (kind: string, filename: string, uploadedAt: string, count: number): Document => {
    const d: Document = { id: `DOC-${String(++docSeq).padStart(4, "0")}`, kind, filename, uploaded_at: uploadedAt, item_count: count };
    documents.push(d);
    pushAudit({
      at: uploadedAt,
      actor: "user",
      action: "document.ingested",
      entity: "document",
      entity_id: d.id,
      summary: `Dokumen ${filename} masuk ke AI Box: ${count} baris (${kindLabel(kind)})`,
      detail: { kind, filename, items: count },
    });
    return d;
  };
  const pushItem = (base: Omit<SourceItem, "id">): SourceItem => {
    const it: SourceItem = { ...base, id: ++itemSeq };
    sourceItems.push(it);
    return it;
  };

  interface JournalInput {
    date: string;
    description: string;
    status: Journal["status"];
    confidence: number;
    reasoning: string;
    auto_posted?: boolean;
    source_item_id?: number;
    at: string;
    lines: JournalLine[];
    sources: JournalSource[];
    reverse_of?: string;
    reversed_by?: string;
    audit: "auto" | "approved" | "draft" | "opening" | "none" | "reversed";
  }
  const pushJournal = (inp: JournalInput): Journal => {
    const seq = ++journalSeq;
    const id = `JR-${String(seq).padStart(4, "0")}`;
    const amount = inp.lines.reduce((s, l) => s + l.debit, 0);
    const j: Journal = {
      id,
      seq,
      date: inp.date,
      description: inp.description,
      status: inp.status,
      confidence: inp.confidence,
      reasoning: inp.reasoning,
      auto_posted: inp.auto_posted ?? false,
      source_item_id: inp.source_item_id,
      created_at: inp.at,
      posted_at: inp.status === "posted" || inp.status === "reversed" ? inp.at : undefined,
      reverse_of: inp.reverse_of,
      reversed_by: inp.reversed_by,
      can_reverse: false,
      amount,
      lines: inp.lines,
      sources: inp.sources,
    };
    journals.push(j);
    const brief = `${inp.description} (${rp(amount)}, keyakinan ${confPct(inp.confidence)})`;
    if (inp.audit === "auto") {
      pushAudit({ at: inp.at, actor: "agent", action: "journal.auto_posted", entity: "journal", entity_id: id, summary: `Jurnal ${id} diposting otomatis: ${brief}`, detail: { amount, confidence: inp.confidence } });
    } else if (inp.audit === "approved") {
      pushAudit({ at: inp.at, actor: "agent", action: "journal.drafted", entity: "journal", entity_id: id, summary: `Draf jurnal ${id} menunggu persetujuan: ${brief}`, detail: { amount, confidence: inp.confidence } });
      pushAudit({ at: plusMin(inp.at, 1), actor: "user", action: "journal.approved", entity: "journal", entity_id: id, summary: `Jurnal ${id} disetujui dan diposting: ${inp.description} (${rp(amount)})`, detail: { amount, confidence: inp.confidence } });
    } else if (inp.audit === "draft") {
      pushAudit({ at: inp.at, actor: "agent", action: "journal.drafted", entity: "journal", entity_id: id, summary: `Draf jurnal ${id} menunggu persetujuan: ${brief}`, detail: { amount, confidence: inp.confidence } });
    } else if (inp.audit === "opening") {
      pushAudit({ at: inp.at, actor: "user", action: "journal.opening", entity: "journal", entity_id: id, summary: `Jurnal pembuka ${id} diposting: ${inp.description} (${rp(amount)})`, detail: { amount } });
    }
    return j;
  };

  const shouldAuto = (amount: number, confidence: number) => amount <= APPROVAL_LIMIT && confidence >= AUTO_POST_CONFIDENCE;

  const srcOf = (it: SourceItem): JournalSource => {
    const doc = documents.find((d) => d.id === it.document_id);
    return {
      document_id: it.document_id,
      filename: it.filename,
      quote: it.raw,
      ...(doc?.artifact_url ? { artifact_url: doc.artifact_url } : {}),
      ...(doc?.artifact_mime ? { artifact_mime: doc.artifact_mime } : {}),
      ...(doc?.artifact_sha256 ? { artifact_sha256: doc.artifact_sha256 } : {}),
    };
  };

  // ---------------------------------------------------------------- opening
  pushJournal({
    date: "2026-06-01",
    description: "Saldo awal — modal pemilik dan saldo bank",
    status: "posted",
    confidence: 1,
    reasoning: "Jurnal pembuka dari data demo.",
    at: "2026-06-30T08:45:00.000Z",
    lines: [
      { account_code: "1-1100", debit: OPENING_BANK, credit: 0, memo: "Saldo awal — setoran modal" },
      { account_code: "3-1000", debit: 0, credit: OPENING_BANK, memo: "Saldo awal — setoran modal" },
    ],
    sources: [],
    audit: "opening",
  });
  pushAudit({
    at: "2026-06-30T08:42:00.000Z",
    actor: "user",
    action: "settings.updated",
    entity: "company",
    entity_id: "1",
    summary: "Batas persetujuan menjadi Rp1.000.000; ambang keyakinan 90%",
    detail: { approval_limit: APPROVAL_LIMIT, auto_post_confidence: AUTO_POST_CONFIDENCE },
  });

  // ------------------------------------------------------------ month loops
  for (const p of PLANS) {
    const [year, monthNum] = p.key.split("-").map(Number);
    const isNov = p.key === "2026-11";
    const day = (d: number) => `${p.key}-${String(d).padStart(2, "0")}`;
    const base = isNov ? isoAgo(4.5) : `${p.key}-${String(lastDay(p.key)).padStart(2, "0")}T09:00:00.000Z`;
    let tick = 2;

    // ---- documents & source items for this month
    interface BankRow {
      key: string;
      date: string;
      desc: string;
      amount: number; // signed
    }
    const bankRows: BankRow[] = [
      { key: "gofood", date: day(2), desc: `SETTLEMENT GOFOOD ${String(monthNum).padStart(2, "0")}01`, amount: p.gofood },
      { key: "qris", date: day(3), desc: `PEMBAYARAN QRIS ${String(monthNum).padStart(2, "0")}02`, amount: p.qris },
      { key: "kantor", date: day(5), desc: "TRANSFER MASUK DARI PT KOPI KANTOR", amount: p.kantor },
      { key: "beans", date: day(8), desc: `TRANSFER KE UD BIJI KOPI GAYO ${p.beansInv.slice(-4)}`, amount: -p.beans },
      { key: "rent", date: day(10), desc: `SEWA RUKO JL BRAGA ${p.tag}`, amount: -RENT },
      { key: "milk", date: day(12), desc: `TRANSFER KE CV SUSU SEGAR LEMBANG ${p.milkInv.slice(-4)}`, amount: -p.milk },
      { key: "packaging", date: day(15), desc: "PEMBELIAN KEMASAN CV KEMAS NUSANTARA", amount: -p.packaging },
      { key: "salary", date: day(20), desc: `GAJI KARYAWAN ${p.tag}`, amount: -p.salary },
      { key: "pln", date: day(22), desc: "TOKEN LISTRIK PLN", amount: -p.pln },
      { key: "internet", date: day(23), desc: "INTERNET INDIHOME", amount: -INTERNET },
      { key: "marketing", date: day(isNov ? 24 : 25), desc: `IKLAN META ADS ${p.tag}`, amount: -p.marketing },
    ];
    if (isNov) {
      bankRows.push({ key: "andi", date: day(26), desc: "TRANSFER KE ANDI 0921", amount: -350_000 });
    }
    bankRows.push({ key: "courier", date: day(28), desc: `PENGIRIMAN KURIR ${p.tag}`, amount: -p.courier });
    bankRows.push({ key: "admin", date: day(29), desc: "BIAYA ADMIN BANK", amount: -ADMIN });
    if (isNov) {
      bankRows.push({ key: "plndup", date: day(30), desc: "TOKEN LISTRIK PLN 3011", amount: -p.pln });
    }

    const bankFile = `mutasi-bca-${SHORT_MONTH[monthNum - 1]}-${year}.pdf`;
    const bankDoc = pushDoc("bank_statement", bankFile, base, bankRows.length);
    if (year === 2026 && (monthNum === 10 || monthNum === 11)) {
      bankDoc.artifact_url = `/samples/seed/${bankFile}`;
      bankDoc.artifact_mime = "application/pdf";
      bankDoc.artifact_sha256 = monthNum === 10
        ? "5ce133cbeeecf2f2c4675f35ac25aa23aa99465213bceffc9a765a9cdb6d79dd"
        : "04350ea1393d8e3adbe64b98544c46b6facb17731f96383effcff63cb55928d6";
    }
    const bankItem: Record<string, SourceItem> = {};
    for (const row of bankRows) {
      bankItem[row.key] = pushItem({
        document_id: bankDoc.id,
        filename: bankDoc.filename,
        document_kind: bankDoc.kind,
        kind: "bank",
        date: row.date,
        description: row.desc,
        counterparty: "",
        reference: "",
        amount: Math.abs(row.amount),
        direction: row.amount < 0 ? "out" : "in",
        raw: `${row.date} | ${row.desc} | ${row.amount < 0 ? "-" : ""}${thousands(Math.abs(row.amount))}`,
        processed: true,
        match_status: "bank",
        journal_id: "",
      });
    }

    const beansDesc = `Pembelian biji kopi Arabika Gayo 60 kg${isNov ? " (harga naik 12%)" : ""}`;
    const milkDesc = `Pembelian susu segar ${p.litres} liter`;
    const kantorDesc = `Paket kopi kantor ${p.name}`;

    const beansRaw = `vendor: UD Biji Kopi Gayo\ninvoice_no: ${p.beansInv}\ndate: ${day(7)}\ntotal: ${rp(p.beans)}\ndescription: ${beansDesc}`;
    const milkRaw = `vendor: CV Susu Segar Lembang\ninvoice_no: ${p.milkInv}\ndate: ${day(11)}\ntotal: ${rp(p.milk)}\ndescription: ${milkDesc}`;
    const kantorRaw = `customer: PT Kopi Kantor\ninvoice_no: ${p.kantorInv}\ntanggal: ${day(4)}\ntotal: ${rp(p.kantor)}\ndeskripsi: ${kantorDesc}`;

    const beansFile = `invoice-biji-kopi-${p.beansInv.slice(-4)}.pdf`;
    const milkFile = `nota-susu-${p.milkInv.slice(-4)}.jpg`;
    const kantorFile = `faktur-kopi-kantor-${p.kantorInv.slice(-4)}.pdf`;
    const beansDoc = pushDoc("invoice", beansFile, base, 1);
    const milkDoc = pushDoc("invoice", milkFile, base, 1);
    const kantorDoc = pushDoc("sales_invoice", kantorFile, base, 1);
    if (year === 2026 && (monthNum === 10 || monthNum === 11)) {
      beansDoc.artifact_url = `/samples/seed/${beansFile}`;
      beansDoc.artifact_mime = "application/pdf";
      milkDoc.artifact_url = `/samples/seed/${milkFile}`;
      milkDoc.artifact_mime = "image/jpeg";
      kantorDoc.artifact_url = `/samples/seed/${kantorFile}`;
      kantorDoc.artifact_mime = "application/pdf";
    }

    const beansItem = pushItem({
      document_id: beansDoc.id, filename: beansDoc.filename, document_kind: beansDoc.kind, kind: "doc",
      date: day(7), description: beansDesc, counterparty: "UD Biji Kopi Gayo", reference: p.beansInv,
      amount: p.beans, direction: "out", raw: beansRaw, processed: true, match_status: "matched", journal_id: "",
    });
    const milkItem = pushItem({
      document_id: milkDoc.id, filename: milkDoc.filename, document_kind: milkDoc.kind, kind: "doc",
      date: day(11), description: milkDesc, counterparty: "CV Susu Segar Lembang", reference: p.milkInv,
      amount: p.milk, direction: "out", raw: milkRaw, processed: true, match_status: "matched", journal_id: "",
    });
    const kantorItem = pushItem({
      document_id: kantorDoc.id, filename: kantorDoc.filename, document_kind: kantorDoc.kind, kind: "doc",
      date: day(4), description: kantorDesc, counterparty: "PT Kopi Kantor", reference: p.kantorInv,
      amount: p.kantor, direction: "in", raw: kantorRaw, processed: true, match_status: "matched", journal_id: "",
    });

    // ---- journals for this month
    let autoCount = 0;
    let pendingCount = 0;
    let matchedCount = 0;
    const monthJournalIds: string[] = [];
    const at = () => plusMin(base, tick++);

    const addBankJournal = (opts: {
      item: SourceItem;
      description: string;
      lines: JournalLine[];
      confidence: number;
      reasoning: string;
      auto?: boolean;
      draft?: boolean;
      sources?: JournalSource[];
      markMatched?: boolean;
    }): Journal => {
      const auto = opts.auto ?? shouldAuto(opts.item.amount, opts.confidence);
      const t = at();
      const j = pushJournal({
        date: opts.item.date,
        description: opts.description,
        status: opts.draft ? "draft" : "posted",
        confidence: opts.confidence,
        reasoning: opts.reasoning,
        auto_posted: auto,
        source_item_id: opts.item.id,
        at: t,
        lines: opts.lines,
        sources: opts.sources ?? [srcOf(opts.item)],
        audit: opts.draft ? "draft" : auto ? "auto" : "approved",
      });
      opts.item.journal_id = j.id;
      opts.item.match_status = opts.markMatched ? "matched" : "bank";
      monthJournalIds.push(j.id);
      if (opts.draft) pendingCount += 1;
      else if (auto) autoCount += 1;
      return j;
    };
    const twoLines = (debitAcct: string, creditAcct: string, amount: number, memo: string): JournalLine[] => [
      { account_code: debitAcct, debit: amount, credit: 0, memo },
      { account_code: creditAcct, debit: 0, credit: amount, memo },
    ];

    // 1. GoFood settlement
    addBankJournal({
      item: bankItem.gofood,
      description: bankItem.gofood.description,
      lines: twoLines("1-1100", "4-1000", p.gofood, bankItem.gofood.description),
      confidence: 0.93,
      reasoning: `Kata kunci "gofood" cocok dengan kategori Penjualan.`,
    });
    // 2. QRIS settlement
    addBankJournal({
      item: bankItem.qris,
      description: bankItem.qris.description,
      lines: twoLines("1-1100", "4-1000", p.qris, bankItem.qris.description),
      confidence: 0.93,
      reasoning: `Kata kunci "qris" cocok dengan kategori Penjualan.`,
    });
    // 3. Corporate transfer — matched to the sales invoice
    addBankJournal({
      item: bankItem.kantor,
      description: kantorDesc,
      lines: twoLines("1-1100", "4-1000", p.kantor, kantorDesc),
      confidence: 0.97,
      reasoning: `Kata kunci "transfer masuk" cocok dengan kategori Penjualan. Dicocokkan dengan ${p.kantorInv} · PT Kopi Kantor · selisih 1 hari (nominal sama).`,
      sources: [srcOf(bankItem.kantor), srcOf(kantorItem)],
      markMatched: true,
      auto: false,
    });
    kantorItem.journal_id = monthJournalIds[monthJournalIds.length - 1];
    matchedCount++;

    // 4. Coffee beans — matched to the vendor invoice
    addBankJournal({
      item: bankItem.beans,
      description: beansDesc,
      lines: twoLines("5-1000", "1-1100", p.beans, beansDesc),
      confidence: 0.97,
      reasoning: `Kata kunci "biji kopi" cocok dengan kategori HPP Bahan Baku. Dicocokkan dengan ${p.beansInv} · UD Biji Kopi Gayo · selisih 1 hari (nominal sama).`,
      sources: [srcOf(bankItem.beans), srcOf(beansItem)],
      markMatched: true,
      auto: false,
    });
    beansItem.journal_id = monthJournalIds[monthJournalIds.length - 1];
    matchedCount++;

    // 5. Rent — November's rent is left waiting for approval
    addBankJournal({
      item: bankItem.rent,
      description: bankItem.rent.description,
      lines: twoLines("6-1000", "1-1100", RENT, bankItem.rent.description),
      confidence: 0.96,
      reasoning: `Kata kunci "sewa" cocok dengan kategori Sewa.`,
      draft: isNov,
    });

    // 6. Milk — matched to the vendor invoice
    addBankJournal({
      item: bankItem.milk,
      description: milkDesc,
      lines: twoLines("5-1000", "1-1100", p.milk, milkDesc),
      confidence: 0.97,
      reasoning: `Kata kunci "susu" cocok dengan kategori HPP Bahan Baku. Dicocokkan dengan ${p.milkInv} · CV Susu Segar Lembang · selisih 1 hari (nominal sama).`,
      sources: [srcOf(bankItem.milk), srcOf(milkItem)],
      markMatched: true,
      auto: false,
    });
    milkItem.journal_id = monthJournalIds[monthJournalIds.length - 1];
    matchedCount++;

    // 7. Packaging
    addBankJournal({
      item: bankItem.packaging,
      description: bankItem.packaging.description,
      lines: twoLines("6-6000", "1-1100", p.packaging, bankItem.packaging.description),
      confidence: 0.92,
      reasoning: `Kata kunci "kemasan" cocok dengan kategori Kemasan & Perlengkapan.`,
    });
    // 8. Salary
    addBankJournal({
      item: bankItem.salary,
      description: bankItem.salary.description,
      lines: twoLines("6-2000", "1-1100", p.salary, bankItem.salary.description),
      confidence: 0.97,
      reasoning: `Kata kunci "gaji" cocok dengan kategori Gaji & Tunjangan.`,
    });
    // 9. Electricity
    addBankJournal({
      item: bankItem.pln,
      description: bankItem.pln.description,
      lines: twoLines("6-3000", "1-1100", p.pln, bankItem.pln.description),
      confidence: 0.95,
      reasoning: `Kata kunci "listrik" cocok dengan kategori Listrik & Internet.`,
    });
    // 10. Internet (auto-posted)
    addBankJournal({
      item: bankItem.internet,
      description: bankItem.internet.description,
      lines: twoLines("6-3000", "1-1100", INTERNET, bankItem.internet.description),
      confidence: 0.95,
      reasoning: `Kata kunci "internet" cocok dengan kategori Listrik & Internet.`,
    });
    // 11. Marketing
    addBankJournal({
      item: bankItem.marketing,
      description: bankItem.marketing.description,
      lines: twoLines("6-4000", "1-1100", p.marketing, bankItem.marketing.description),
      confidence: 0.92,
      reasoning: `Kata kunci "iklan" cocok dengan kategori Pemasaran.`,
    });
    // 12. Courier
    addBankJournal({
      item: bankItem.courier,
      description: bankItem.courier.description,
      lines: twoLines("6-5000", "1-1100", p.courier, bankItem.courier.description),
      confidence: 0.9,
      reasoning: `Kata kunci "pengiriman" cocok dengan kategori Transportasi & Pengiriman.`,
    });
    // 13. Bank admin fee
    addBankJournal({
      item: bankItem.admin,
      description: bankItem.admin.description,
      lines: twoLines("6-8000", "1-1100", ADMIN, bankItem.admin.description),
      confidence: 0.9,
      reasoning: `Kata kunci "biaya admin" cocok dengan kategori Biaya Bank & Administrasi.`,
    });

    if (isNov) {
      // 14. Ambiguous transfer — needs a human
      addBankJournal({
        item: bankItem.andi,
        description: bankItem.andi.description,
        lines: twoLines("6-9000", "1-1100", 350_000, bankItem.andi.description),
        confidence: 0.55,
        reasoning: "Belum ada kata kunci yang cukup kuat; perlu ditinjau.",
        draft: true,
      });

      // 15. Accidental duplicate PLN payment — approved, posted, then reversed.
      const dupAt = at();
      const dup = pushJournal({
        date: bankItem.plndup.date,
        description: bankItem.plndup.description,
        status: "posted",
        confidence: 0.95,
        reasoning: `Kata kunci "listrik" cocok dengan kategori Listrik & Internet.`,
        auto_posted: false,
        source_item_id: bankItem.plndup.id,
        at: dupAt,
        lines: twoLines("6-3000", "1-1100", p.pln, bankItem.plndup.description),
        sources: [srcOf(bankItem.plndup)],
        audit: "approved",
      });
      bankItem.plndup.journal_id = dup.id;
      monthJournalIds.push(dup.id);

      const revAt = plusMin(dupAt, 6);
      const rev = pushJournal({
        date: dup.date,
        description: `Pembatalan: ${dup.description}`,
        status: "posted",
        confidence: 1,
        reasoning: `Jurnal balik untuk ${dup.id} yang dibatalkan dalam batas 24 jam.`,
        at: revAt,
        lines: dup.lines.map((l) => ({ account_code: l.account_code, debit: l.credit, credit: l.debit, memo: l.memo })),
        sources: dup.sources.map((s) => ({ ...s })),
        reverse_of: dup.id,
        audit: "none",
      });
      dup.status = "reversed";
      dup.reversed_by = rev.id;
      monthJournalIds.push(rev.id);
      pushAudit({
        at: revAt,
        actor: "user",
        action: "journal.reversed",
        entity: "journal",
        entity_id: dup.id,
        summary: `Jurnal ${dup.id} dibatalkan dalam batas 24 jam; dibuat jurnal balik ${rev.id} (${rp(p.pln)})`,
        detail: { reversal_id: rev.id, amount: p.pln },
      });
      pushAudit({
        at: plusMin(revAt, 1),
        actor: "agent",
        action: "journal.posted",
        entity: "journal",
        entity_id: rev.id,
        summary: `Jurnal balik ${rev.id} diposting untuk membatalkan ${dup.id}`,
        detail: { reverse_of: dup.id, amount: p.pln },
      });

      // 16. Unpaid vendor bill (accrual draft) — posted to Utang Usaha once approved.
      const apDoc = pushDoc("invoice", "tagihan-kemas-nusantara.docx", base, 1);
      apDoc.artifact_url = "/samples/seed/tagihan-kemas-nusantara.docx";
      apDoc.artifact_mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      apDoc.artifact_sha256 = "f799b960e1729e5f5787ac93526227e9f9b8ebb7b07395e97cc5619f6c601218";
      const apRaw = `vendor: CV Kemas Nusantara\ninvoice_no: INV-KN-3390\ndate: ${day(28)}\ntotal: ${rp(1_850_000)}\ndescription: Kemasan cup 12 oz dan label`;
      const apItem = pushItem({
        document_id: apDoc.id, filename: apDoc.filename, document_kind: apDoc.kind, kind: "doc",
        date: day(28), description: "Kemasan cup 12 oz dan label", counterparty: "CV Kemas Nusantara",
        reference: "INV-KN-3390", amount: 1_850_000, direction: "out", raw: apRaw,
        processed: true, match_status: "standalone", journal_id: "",
      });
      const apJournal = pushJournal({
        date: day(28),
        description: "Kemasan cup 12 oz dan label",
        status: "draft",
        confidence: 0.874,
        reasoning: `Kata kunci "kemasan" cocok dengan kategori Kemasan & Perlengkapan. Dokumen belum cocok dengan mutasi bank; dibuat draf akrual.`,
        source_item_id: apItem.id,
        at: at(),
        lines: [
          { account_code: "6-6000", debit: 1_850_000, credit: 0, memo: "Kemasan cup 12 oz dan label" },
          { account_code: "2-1000", debit: 0, credit: 1_850_000, memo: "Kemasan cup 12 oz dan label" },
        ],
        sources: [srcOf(apItem)],
        audit: "draft",
      });
      apItem.journal_id = apJournal.id;
      monthJournalIds.push(apJournal.id);
      pendingCount += 1;

      // Keep the agent.run stats consistent with the extra journals above.
      pushAudit({
        at: plusMin(base, 1),
        actor: "agent",
        action: "agent.run",
        entity: "agent",
        entity_id: "run",
        summary: `Agen memproses ${bankRows.length + 4} item: ${monthJournalIds.length} jurnal dibuat (${autoCount} diposting otomatis, ${pendingCount} menunggu persetujuan), ${matchedCount} dicocokkan dengan dokumen`,
        detail: { processed: bankRows.length + 4, journals: monthJournalIds.length, auto_posted: autoCount, pending: pendingCount, matched: matchedCount },
      });
    } else {
      pushAudit({
        at: plusMin(base, 1),
        actor: "agent",
        action: "agent.run",
        entity: "agent",
        entity_id: "run",
        summary: `Agen memproses ${bankRows.length + 3} item: ${monthJournalIds.length} jurnal dibuat (${autoCount} diposting otomatis, ${pendingCount} menunggu persetujuan), ${matchedCount} dicocokkan dengan dokumen`,
        detail: { processed: bankRows.length + 3, journals: monthJournalIds.length, auto_posted: autoCount, pending: pendingCount, matched: matchedCount },
      });
    }
  }

  // A recent Q&A event, so the audit trail feels alive today.
  pushAudit({
    at: isoAgo(1.2),
    actor: "user",
    action: "question.asked",
    entity: "question",
    entity_id: "margin",
    summary: "Pertanyaan dijawab (margin): Kenapa margin November turun?",
    detail: { intent: "margin" },
  });

  // Sort the audit trail chronologically and assign ids (newest = highest id).
  auditDrafts.sort((a, b) => a.at.localeCompare(b.at));
  const audit: AuditEvent[] = auditDrafts.map((e, i) => ({ ...e, id: i + 1 }));

  return {
    version: SEED_VERSION,
    company,
    accounts: ACCOUNTS,
    documents,
    sourceItems,
    journals,
    audit,
    compliance: buildComplianceSeed(),
    seq: { journal: journalSeq, doc: docSeq, item: itemSeq, audit: audit.length },
    seededAt: new Date(now).toISOString(),
  };
}
