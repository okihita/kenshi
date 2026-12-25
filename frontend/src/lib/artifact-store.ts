// Client-side IndexedDB storage for raw uploaded document blobs in mock mode,
// plus shared artifact formatting & resolution helpers used by /review and /box.

const DB_NAME = "kenshi-artifacts-v1";
const STORE_NAME = "blobs";

const SUPPORTED_EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function inferArtifactMime(file: Pick<File, "name" | "type">): string | null {
  const clean = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (Object.values(SUPPORTED_EXT_MIME).includes(clean)) return clean;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return SUPPORTED_EXT_MIME[ext] ?? null;
}

export function artifactFormatLabel(mime?: string, filename?: string): string {
  const m = (mime ?? "").toLowerCase();
  const ext = (filename ?? "").split(".").pop()?.toLowerCase() ?? "";
  if (m === "application/pdf" || ext === "pdf") return "PDF";
  if (m === "image/jpeg" || ext === "jpg" || ext === "jpeg") return "JPG";
  if (m === "image/png" || ext === "png") return "PNG";
  if (m === "image/webp" || ext === "webp") return "WEBP";
  if (m.includes("wordprocessingml") || ext === "docx") return "DOCX";
  if (m.includes("spreadsheetml") || ext === "xlsx" || ext === "xls") return "XLSX";
  if (ext) return ext.toUpperCase().slice(0, 4);
  return "FILE";
}

export function artifactKind(mime?: string, filename?: string): "pdf" | "image" | "docx" | "xlsx" | "other" {
  const label = artifactFormatLabel(mime, filename);
  if (label === "PDF") return "pdf";
  if (label === "JPG" || label === "PNG" || label === "WEBP") return "image";
  if (label === "DOCX") return "docx";
  if (label === "XLSX") return "xlsx";
  return "other";
}

export function shortHash(sha?: string): string {
  if (!sha) return "";
  return sha.length > 10 ? sha.slice(0, 10) : sha;
}

function openDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function sha256Hex(file: Blob): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) return "";
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function putLocalArtifact(docId: string, file: Blob): Promise<boolean> {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(file, docId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getLocalArtifact(docId: string): Promise<Blob | null> {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(docId);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearLocalArtifacts(): Promise<void> {
  const db = await openDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
