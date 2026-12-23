// API client + shared response types (mirrors backend/internal/app/types.go).
// By default the app talks to the in-browser mock backend so the UI works with
// zero setup. Set NEXT_PUBLIC_USE_API=1 to call the real Go API instead.
import { mockGet, mockSend, resetMockState } from "./mock/engine";

export type Direction = "in" | "out";
export type JournalStatus = "draft" | "posted" | "rejected" | "reversed";

export interface Company {
  name: string;
  currency: string;
  approval_limit: number;
  auto_post_confidence: number;
  created_at?: string;
}

export interface Account {
  code: string;
  name: string;
  type: string;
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

export interface AskResult {
  question: string;
  intent: string;
  answer: string;
  sources: AnswerSource[];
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

export interface Overview {
  company: Company;
  metrics: Metrics;
  months: MonthPL[];
  pending: Journal[];
  recent_audit: AuditEvent[];
  documents: number;
  journals: number;
  posted: number;
  reversed: number;
  pending_count: number;
  unprocessed_items: number;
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
}

export function getJSON<T>(path: string): Promise<T> {
  if (USE_MOCK_DATA) return mockGet<T>(path);
  return request<T>(path, { cache: "no-store" });
}

export function sendJSON<T>(path: string, method: "POST" | "PATCH", body?: unknown): Promise<T> {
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
