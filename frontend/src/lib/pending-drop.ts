let pendingDroppedFile: File | null = null;

/** Stage a file dropped on the homepage so /box can ingest it immediately. */
export function setPendingDroppedFile(file: File): void {
  pendingDroppedFile = file;
}

/** Read and clear the staged file once (safe against double-mount in StrictMode). */
export function consumePendingDroppedFile(): File | null {
  const file = pendingDroppedFile;
  pendingDroppedFile = null;
  return file;
}
