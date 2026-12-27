// API client + shared response types (mirrors backend/internal/app/types.go).
// By default the app talks to the in-browser mock backend so the UI works with
// zero setup. Set NEXT_PUBLIC_USE_API=1 to call the real Go API instead.
import { attachMockArtifact, mockGet, mockSend, resetMockState } from "./mock/engine";
import { clearGuideStore } from "./guide";
import { clearLocalArtifacts, inferArtifactMime, putLocalArtifact, sha256Hex } from "./artifact-store";

export type Direction = "in" | "out";
export type JournalStatus = "draft" | "posted" | "rejected" | "reversed";

export interface CashAccount {
  id: number;
  name: string;
  kind: "cash" | "bank";
  account_code: string;
  last4?: string;
  opening_balance: number;
  active?: boolean;
  created_at?: string;
}

export interface Company {
  name: string;
  currency: string;
  approval_limit: number;
  auto_post_confidence: number;
  pkp?: boolean;
  created_at?: string;
  onboarding_completed?: boolean;
  cash_accounts?: CashAccount[];
}

export interface OnboardingAccountInput {
  name: string;
  kind: "cash" | "bank";
  last4?: string;
  opening_balance: number;
}

export interface OnboardingSetupRequest {
  company_name: string;
  framework: "SAK_EMKM" | "SAK_EP";
  start_date?: string;
  year_end?: string;
  purpose?: ReportingPurpose;
  preparer?: string;
  approver?: string;
  tax_regime?: "pp23_final" | "badan_31e";
  pkp?: boolean;
  approval_limit?: number;
  auto_post_confidence?: number;
  accounts: OnboardingAccountInput[];
}

export interface OnboardingSetupResult {
  company: Company;
  framework: string;
  opening_journal_id?: string;
  opening_total: number;
  accounts: CashAccount[];
}

export interface Account {
  code: string;
  name: string;
  type: string;
}

export interface Counterparty {
  id: string;
  name: string;
  normalized_name: string;
  aliases: string[];
  default_account_code: string;
  default_account_name?: string;
  default_direction: "in" | "out";
  tax_pkp: boolean | null;
  hit_count: number;
  last_seen_at: string;
  updated_at: string;
}

export interface JournalLine {
  account_code: string;
  debit: number;
  credit: number;
  memo?: string;
}

export interface JournalSource {
  document_id: string;
  filename?: string;
  quote: string;
  artifact_url?: string;
  artifact_mime?: string;
  artifact_sha256?: string;
}

export interface RequiredDoc {
  key: string;
  label: string;
  hint?: string;
}

export interface ManualRequirementsResponse {
  intent: "out" | "in" | "transfer";
  account_code: string;
  amount: number;
  pkp: boolean;
  required_docs: RequiredDoc[];
  tax_memos: string[];
}

export interface Journal {
  id: string;
  seq: number;
  date: string;
  description: string;
  status: JournalStatus;
  confidence: number;
  reasoning?: string;
  auto_posted: boolean;
  source_item_id?: number;
  created_at: string;
  posted_at?: string;
  rejected_at?: string;
  reject_reason?: string;
  reverse_of?: string;
  reversed_by?: string;
  can_reverse: boolean;
  reversible_until?: string;
  amount: number;
  entry_mode?: "agent" | "manual";
  intent?: "out" | "in" | "transfer";
  required_docs?: RequiredDoc[];
  tax_memos?: string[];
  attached_doc_types?: string[];
  missing_docs?: RequiredDoc[];
  has_evidence?: boolean;
  lines: JournalLine[];
  sources: JournalSource[];
}

export interface SourceItem {
  id: number;
  document_id: string;
  filename?: string;
  document_kind?: string;
  kind: string;
  date: string;
  description: string;
  counterparty?: string;
  reference?: string;
  amount: number;
  tax_amount?: number;
  direction: Direction;
  raw: string;
  processed: boolean;
  match_status?: string;
  journal_id?: string;
}

export interface Document {
  id: string;
  kind: string;
  filename: string;
  uploaded_at: string;
  item_count: number;
  artifact_url?: string;
  artifact_mime?: string;
  artifact_sha256?: string;
}

export interface AuditEvent {
  id: number;
  at: string;
  actor: string;
  action: string;
  entity: string;
  entity_id: string;
  summary: string;
  detail?: unknown;
}

export interface MonthPL {
  month: string;
  label: string;
  revenue: number;
  cogs: number;
  opex: number;
  gross_profit: number;
  net_profit: number;
  gross_margin: number;
  net_margin: number;
}

export interface DayPL {
  date: string;
  day: number;
  revenue: number;
  cogs: number;
  opex: number;
  net_profit: number;
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface TrialBalance {
  rows: TrialBalanceRow[];
  total_debit: number;
  total_credit: number;
  balanced: boolean;
}

export interface LedgerRow {
  id: number;
  journal_id: string;
  date: string;
  description: string;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  posted_at: string;
}

export interface AnswerSource {
  journal_id: string;
  label: string;
  amount: number;
}

export interface TaxReport {
  output_vat: number;
  input_vat: number;
  payable: number;
  output_sources: AnswerSource[];
  input_sources: AnswerSource[];
}

export interface AskContext {
  route?: string;
  route_label?: string;
  tab?: string;
  month?: string;
  journal_id?: string;
  draft_id?: string;
}

export interface AskAction {
  label: string;
  href: string;
}

export interface AskResult {
  question: string;
  intent: string;
  answer: string;
  sources: AnswerSource[];
  scope_label?: string;
  actions?: AskAction[];
}

export interface Metrics {
  bank_balance: number;
  cash_balance: number;
  latest_month: string;
  latest_label: string;
  revenue_latest: number;
  revenue_previous: number;
  revenue_change_pct: number;
  net_profit_latest: number;
  gross_margin_latest: number;
  gross_margin_prior: number;
  margin_delta_pts: number;
}

export interface CashAccountBalance {
  account_code: string;
  name: string;
  kind: "cash" | "bank";
  last4?: string;
  balance: number;
}

export interface BatchApproveResult {
  approved_count: number;
  approved_ids: string[];
  skipped_count: number;
  skipped_ids: string[];
}

export interface ReconciliationItem {
  source_item_id: number;
  document_id: string;
  date: string;
  description: string;
  amount: number;
  direction: string;
  reference?: string;
  match_status: string;
  journal_id?: string;
  journal_status?: string;
}

export interface ReconciliationView {
  total_count: number;
  matched_count: number;
  unmatched_count: number;
  unmatched_total: number;
  items: ReconciliationItem[];
}

export interface AgingItem {
  journal_id: string;
  date: string;
  description: string;
  account_code: string;
  side: "ar" | "ap";
  amount: number;
  days_old: number;
  bucket: "0-30" | "31-60" | "61-90" | ">90";
}

export interface AgingBucketSummary {
  bucket: string;
  label: string;
  ar_total: number;
  ar_count: number;
  ap_total: number;
  ap_count: number;
}

export interface AgingReport {
  as_of_date: string;
  ar_total: number;
  ap_total: number;
  buckets: AgingBucketSummary[];
  ar_items: AgingItem[];
  ap_items: AgingItem[];
}

export interface ExpenseBreakdownRow {
  account_code: string;
  account_name: string;
  latest: number;
  previous: number;
  delta: number;
  change_pct: number;
  share_pct: number;
}

export interface ExpenseBreakdownReport {
  latest_month: string;
  latest_label: string;
  previous_month?: string;
  previous_label?: string;
  total_latest: number;
  total_previous: number;
  rows: ExpenseBreakdownRow[];
}

export interface Overview {
  company: Company;
  metrics: Metrics;
  months: MonthPL[];
  daily_month?: string;
  daily_pl?: DayPL[];
  cash_balances?: CashAccountBalance[];
  pending: Journal[];
  recent_audit: AuditEvent[];
  documents: number;
  journals: number;
  posted: number;
  reversed: number;
  pending_count: number;
  unprocessed_items: number;
  needs_onboarding?: boolean;
}

export interface IngestResult {
  document: Document;
  items: SourceItem[];
}

export interface RunResult {
  processed_items: number;
  drafts_created: number;
  auto_posted: number;
  pending_approval: number;
  matched: number;
  journal_ids: string[];
}

export interface SeedSummary {
  documents: number;
  journals: number;
  pending: number;
  posted: number;
  reversed: number;
}

// ---------------------------------------------------------------- SAK EP compliance
// The compliance layer is deterministic: statements, tax figures and checks are
// derived from posted journals; only decisions (profile, policies, disclosure
// texts/statuses, period/transition state) are stored. AI output is a draft until
// a human confirms it.

export type AccountingFramework = "SAK_EP" | "SAK_EMKM";
export type ReportingPurpose = "bank" | "investor" | "internal" | "tax";
export type CheckStatus = "pass" | "warn" | "fail" | "todo";
export type ComplianceArea = "jurnal" | "laporan" | "catatan" | "pajak" | "transisi" | "kebijakan";
export type DisclosureStatus = "confirmed" | "needs_human" | "ai_draft" | "not_applicable";
export type DisclosureOrigin = "ledger" | "template" | "ai" | "human";

export interface CompliancePeriod {
  key: string;
  label: string;
  start: string;
  end: string;
  status: "open" | "closed";
  closed_at?: string;
  closed_by?: string;
}

export interface ComplianceProfile {
  framework: AccountingFramework;
  framework_label: string;
  purpose: ReportingPurpose;
  purpose_label: string;
  year_end: string;
  year_end_label: string;
  first_time_adoption: boolean;
  transition_date: string;
  transition_date_label: string;
  preparer: string;
  approver: string;
  updated_at?: string;
  updated_by?: string;
}

export interface ComplianceProfilePatch {
  framework?: AccountingFramework;
  purpose?: ReportingPurpose;
  year_end?: string;
  transition_date?: string;
  preparer?: string;
  approver?: string;
  first_time_adoption?: boolean;
}

export interface ComplianceCheck {
  id: string;
  label: string;
  detail: string;
  status: CheckStatus;
  blocking: boolean;
  area: ComplianceArea;
  link?: string;
}

export interface AttentionItem {
  id: string;
  label: string;
  detail: string;
  severity: "blocking" | "warning";
  href: string;
  cta: string;
}

export interface ComplianceStatusSummary {
  checks_total: number;
  checks_pass: number;
  checks_warn: number;
  checks_fail: number;
  checks_todo: number;
  blockers: number;
  warnings: number;
  disclosures_total: number;
  disclosures_confirmed: number;
  disclosures_pending: number;
  policies_total: number;
  policies_reviewed: number;
  ready_to_close: boolean;
  closed: boolean;
}

export interface ComplianceOverview {
  profile: ComplianceProfile;
  period: CompliancePeriod;
  closed_periods?: CompliancePeriod[];
  framework: AccountingFramework;
  framework_label: string;
  status: ComplianceStatusSummary;
  checks: ComplianceCheck[];
  attention: AttentionItem[];
  pending_disclosure_titles: string[];
}

export interface StatementLine {
  key: string;
  label: string;
  amount: number;
  level: 0 | 1 | 2;
  memo?: string;
  emphasis?: "subtotal" | "total";
  source_journal_ids?: string[];
  note_ref?: string;
}

export interface StatementBlock {
  key: string;
  label: string;
  lines: StatementLine[];
}

export interface StatementTieOut {
  status: "pass" | "warn" | "fail";
  label: string;
  detail: string;
}

export type StatementId = "profit_loss" | "financial_position" | "equity" | "cash_flow";

export interface Statement {
  id: StatementId;
  title: string;
  standard_ref: string;
  basis: string;
  blocks: StatementBlock[];
  tie_out: StatementTieOut;
  note?: string;
}

export interface StatementValidation {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface FinancialStatements {
  framework: AccountingFramework;
  framework_label: string;
  period: CompliancePeriod;
  generated_at: string;
  status: "draft" | "final";
  statements: Statement[];
  validations: StatementValidation[];
  omitted_note?: string;
}

export type TaxRegime = "pp23_final" | "badan_31e";

export interface TaxCorrection {
  label: string;
  amount: number;
  kind: "positive" | "negative";
  note?: string;
}

export interface TaxReconciliation {
  regime: TaxRegime;
  regime_label: string;
  policy_id: string;
  policy_title: string;
  laba_komersial: number;
  corrections: TaxCorrection[];
  pkp: number;
  base: number;
  base_label: string;
  rate: number;
  rate_label: string;
  tax_due: number;
  tax_label: string;
  effective_rate: number;
  notes: string[];
  journal_sources: string[];
}

export interface PolicyOption {
  value: string;
  label: string;
  summary: string;
}

export interface AccountingPolicy {
  id: string;
  area: string;
  title: string;
  standard_ref: string;
  options: PolicyOption[];
  value: string;
  applies_to: AccountingFramework[];
  updated_at?: string;
  updated_by?: string;
  affects_disclosure?: boolean;
}

export interface DisclosureAiMeta {
  model: string;
  prompt_version: string;
  generated_at: string;
  fact_count: number;
}

export interface Disclosure {
  id: string;
  ref: string;
  section: string;
  title: string;
  requirement: string;
  applies_to: AccountingFramework[];
  status: DisclosureStatus;
  origin: DisclosureOrigin;
  facts: string[];
  draft?: string;
  text?: string;
  ai_meta?: DisclosureAiMeta;
  confirmed_at?: string;
  confirmed_by?: string;
  reason?: string;
}

export interface MappingRow {
  account_code: string;
  account_name: string;
  account_type: string;
  statement: string;
  line: string;
  note_ref: string;
  tax_tag?: string;
  frameworks: AccountingFramework[];
}

export interface MappingResponse {
  framework: AccountingFramework;
  framework_label: string;
  rows: MappingRow[];
  note: string;
}

export type TransitionStepStatus = "done" | "active" | "todo";

export interface TransitionStep {
  id: string;
  order: number;
  title: string;
  body: string;
  status: TransitionStepStatus;
  evidence?: string;
  updated_at?: string;
}

export interface TransitionPlan {
  framework: AccountingFramework;
  framework_label: string;
  mode: "first_time" | "upgrade";
  mode_label: string;
  status: "in_progress" | "completed";
  transition_date: string;
  transition_date_label: string;
  steps: TransitionStep[];
  reconciliation: Array<{ label: string; amount: number; kind?: "subtotal" | "total" }>;
  reconciliation_note: string;
  completion_note: string;
}

export interface DisclosuresResponse {
  framework: AccountingFramework;
  framework_label: string;
  period: CompliancePeriod;
  disclosures: Disclosure[];
}

export interface PoliciesResponse {
  framework: AccountingFramework;
  framework_label: string;
  policies: AccountingPolicy[];
}

export interface ReportQuestionResult {
  question: string;
  answer: string;
  intent: string;
  citations: Array<{ label: string; statement_id?: StatementId; detail?: string; journal_id?: string; page?: string }>;
  disclaimer: string;
}

type JsonObject = Record<string, unknown>;

function errorMessage(data: unknown, status: number): string {
  if (data && typeof data === "object" && "error" in (data as JsonObject)) {
    const err = (data as JsonObject).error;
    if (typeof err === "string" && err.trim() !== "") return err;
  }
  return `Permintaan gagal (HTTP ${status}).`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error("Tidak dapat terhubung ke server API. Pastikan backend berjalan (default http://localhost:8080).");
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    throw new Error(errorMessage(data, res.status));
  }
  return data as T;
}

export const USE_MOCK_DATA = process.env.NEXT_PUBLIC_USE_API !== "1";

/** True when the app is driven by the in-browser mock backend. */
export function isMockData(): boolean {
  return USE_MOCK_DATA;
}

/** Reset the in-browser demo state to its freshly seeded dataset. */
export function resetDemoData(): void {
  resetMockState();
  clearGuideStore();
  void clearLocalArtifacts();
}

export function getJSON<T>(path: string): Promise<T> {
  if (USE_MOCK_DATA) return mockGet<T>(path);
  return request<T>(path, { cache: "no-store" });
}

export function sendJSON<T>(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
  if (USE_MOCK_DATA) return mockSend<T>(path, method, body);
  return request<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function uploadFile<T>(path: string, file: File): Promise<T> {
  if (USE_MOCK_DATA) {
    return file.text().then((content) => mockSend<T>(path, "POST", { filename: file.name, content }));
  }
  const form = new FormData();
  form.append("file", file);
  return request<T>(path, { method: "POST", body: form });
}

/** Persist the raw binary artifact alongside an ingested document (GCS/disk in API mode, IndexedDB in mock mode). */
export async function uploadDocumentArtifact(docId: string, file: File): Promise<Document | null> {
  const mime = inferArtifactMime(file);
  if (!mime || file.size === 0 || file.size > 5 * 1024 * 1024) return null;
  if (USE_MOCK_DATA) {
    await putLocalArtifact(docId, file);
    const sha = await sha256Hex(file);
    return attachMockArtifact(docId, `indexeddb://${docId}`, mime, sha);
  }
  const form = new FormData();
  form.append("file", file);
  return request<Document>(`/api/documents/${encodeURIComponent(docId)}/artifact`, {
    method: "POST",
    body: form,
  });
}

/** Attach supporting binary proof directly onto a manual/existing journal without triggering OCR parsing. */
export async function uploadJournalEvidence(journalId: string, file: File, docType: string): Promise<Journal> {
  const mime = inferArtifactMime(file);
  if (!mime || file.size === 0 || file.size > 5 * 1024 * 1024) {
    throw new Error("Gunakan file PDF, JPG, PNG, WebP, DOCX, atau XLSX (maks 5 MB).");
  }
  if (USE_MOCK_DATA) {
    const docId = `DOC-EV-${Date.now().toString(36).toUpperCase()}`;
    await putLocalArtifact(docId, file);
    const sha = await sha256Hex(file);
    return mockSend<Journal>(`/api/journals/${encodeURIComponent(journalId)}/evidence`, "POST", {
      document_id: docId,
      filename: file.name,
      mime,
      sha256: sha,
      doc_type: docType,
    });
  }
  const form = new FormData();
  form.append("file", file);
  form.append("doc_type", docType);
  return request<Journal>(`/api/journals/${encodeURIComponent(journalId)}/evidence`, {
    method: "POST",
    body: form,
  });
}
