// API client + shared response types (mirrors backend/internal/app/types.go).
// By default the app talks to the in-browser mock backend so the UI works with
// zero setup. Set NEXT_PUBLIC_USE_API=1 to call the real Go API instead.
import { attachMockArtifact, mockGet, mockSend, resetMockState } from "../mock/engine";
import { clearGuideStore } from "../guide";
import { clearLocalArtifacts, inferArtifactMime, putLocalArtifact, sha256Hex } from "../artifact-store";
import type { Document, Journal } from "./types";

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
