"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

const THUMB_CACHE = new Map<string, string>();
const MAX_CACHE_ENTRIES = 60;
let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

function setCachedThumb(key: string, dataUrl: string) {
  if (THUMB_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldest = THUMB_CACHE.keys().next().value;
    if (oldest !== undefined) THUMB_CACHE.delete(oldest);
  }
  THUMB_CACHE.set(key, dataUrl);
}

function isAllowedPdfUrl(url: string): boolean {
  return (
    url.startsWith("/") ||
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    url.startsWith("blob:")
  );
}

function loadPdfJs(): Promise<typeof import("pdfjs-dist")> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

/**
 * Renders page 1 of a PDF artifact to a cached, downsized image thumbnail
 * client-side using the existing pdfjs-dist worker. Falls back cleanly while
 * loading or if the PDF cannot be fetched/decoded.
 */
export function PdfThumbnail({
  url,
  cacheKey,
  alt,
  className,
  fallback,
}: {
  url: string;
  cacheKey?: string;
  alt: string;
  className?: string;
  fallback: ReactNode;
}) {
  const key = cacheKey || url;
  const hostRef = useRef<HTMLSpanElement | null>(null);
  const [rendered, setRendered] = useState<{ key: string; url: string } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const unsupported = !url || !isAllowedPdfUrl(url);
  const dataUrl = THUMB_CACHE.get(key) ?? (rendered?.key === key ? rendered.url : null);
  const failed = unsupported || failedKey === key;

  useEffect(() => {
    if (unsupported || THUMB_CACHE.has(key)) return;

    let cancelled = false;
    let started = false;
    const controller = new AbortController();
    let renderTask: { cancel: () => void } | null = null;

    const render = async () => {
      if (started || cancelled) return;
      started = true;
      let task: ReturnType<typeof import("pdfjs-dist")["getDocument"]> | null = null;
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (cancelled) return;

        const pdfjs = await loadPdfJs();
        if (cancelled) return;

        task = pdfjs.getDocument({ data: bytes });
        const pdf = await task.promise;
        if (cancelled) {
          await task.destroy().catch(() => undefined);
          return;
        }

        const page = await pdf.getPage(1);
        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 140;
        const scale = targetWidth / Math.max(1, baseViewport.width);
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas context unavailable");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const activeRender = page.render({ canvas, canvasContext: ctx, viewport });
        renderTask = activeRender;
        await activeRender.promise;
        renderTask = null;
        if (cancelled) return;

        const out = canvas.toDataURL("image/jpeg", 0.78);
        setCachedThumb(key, out);
        setRendered({ key, url: out });
      } catch {
        if (!cancelled) setFailedKey(key);
      } finally {
        if (task) {
          await task.destroy().catch(() => undefined);
        }
      }
    };

    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      void render();
      return () => {
        cancelled = true;
        controller.abort();
        renderTask?.cancel();
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          void render();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      controller.abort();
      renderTask?.cancel();
      observer.disconnect();
    };
  }, [key, url, unsupported]);

  if (dataUrl && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={dataUrl} alt={alt} className={className} />
    );
  }

  return (
    <span ref={hostRef} className="flex h-full w-full items-center justify-center">
      {fallback}
    </span>
  );
}
