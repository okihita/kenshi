"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  push: (toast: { title: string; description?: string; tone?: ToastTone }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast harus dipakai di dalam <ToastProvider>.");
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const push = useCallback((toast: { title: string; description?: string; tone?: ToastTone }) => {
    const id = nextId.current++;
    const item: ToastItem = { id, title: toast.title, description: toast.description, tone: toast.tone ?? "success" };
    setToasts((prev) => [...prev.slice(-3), item]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4600);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-24 z-[80] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto flex w-full max-w-sm animate-slide-up items-start gap-3 rounded-2xl border border-white/10 bg-forest-deep px-4 py-3.5 text-paper shadow-[0_18px_50px_-12px_rgba(11,42,33,0.55)]"
          >
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                t.tone === "error" ? "bg-rust text-paper" : t.tone === "info" ? "bg-paper/15 text-paper" : "bg-lime text-forest-deep"
              }`}
            >
              <Icon
                name={t.tone === "error" ? "alert" : t.tone === "info" ? "info" : "check"}
                className="h-3.5 w-3.5"
                strokeWidth={2.2}
              />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-snug">{t.title}</p>
              {t.description ? <p className="mt-0.5 text-xs leading-relaxed text-paper/70">{t.description}</p> : null}
            </div>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="mt-0.5 rounded-full p-1 text-paper/50 transition hover:bg-white/10 hover:text-paper"
            >
              <Icon name="x" className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
