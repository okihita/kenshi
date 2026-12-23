"use client";

import { useCallback, useEffect, useState } from "react";
import { getJSON } from "./api";
import { jakartaMonthKey } from "./format";

interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

const DATA_EVENT = "kenshi:data-changed";

/** Tell every mounted screen that data changed (after a mutation). */
export function notifyDataChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DATA_EVENT));
}

/**
 * Tiny GET hook for the mock/real API. Re-fetches when `path` changes, when
 * `reload()` is called, or when any screen broadcasts a data change. Keeps
 * stale data visible while reloading so lists don't flash back to skeletons.
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(path !== null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    getJSON<T>(path)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "Gagal memuat data.");
        setLoading(false);
      });
    const onChange = () => setTick((t) => t + 1);
    window.addEventListener(DATA_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, onChange);
    };
  }, [path, tick]);

  const reload = useCallback(() => {
    setTick((t) => t + 1);
  }, []);

  return { data, error, loading, reload };
}

/**
 * Client-only clock. Returns null during SSR/prerender (so build-time
 * prerendering never freezes a date into static HTML) and the real Date after
 * mount. Cache Components forbids bare `new Date()` during prerender.
 */
export function useClientNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setNow(new Date()), 0);
    return () => window.clearTimeout(id);
  }, []);
  return now;
}

/** Current Jakarta month ("YYYY-MM") without reading the clock during prerender. */
export function useJakartaMonth(): string | null {
  const now = useClientNow();
  return now ? jakartaMonthKey(now) : null;
}

/** Format "today" in Indonesian, e.g. "Selasa, 23 Desember 2026". */
export function todayLabel(date: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

/** Indonesian long date for a given moment, without reading the clock. */
export function useTodayLabel(): string {
  const now = useClientNow();
  return now ? todayLabel(now) : "";
}
