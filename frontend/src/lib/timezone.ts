"use client";

import { useEffect, useState } from "react";

export interface TimezoneOption {
  id: "Asia/Jakarta" | "Asia/Makassar" | "Asia/Jayapura" | "UTC";
  short: "WIB" | "WITA" | "WIT" | "UTC";
  label: string;
}

export const TIMEZONE_OPTIONS: TimezoneOption[] = [
  { id: "Asia/Jakarta", short: "WIB", label: "WIB (UTC+7 · Jakarta)" },
  { id: "Asia/Makassar", short: "WITA", label: "WITA (UTC+8 · Makassar)" },
  { id: "Asia/Jayapura", short: "WIT", label: "WIT (UTC+9 · Jayapura)" },
  { id: "UTC", short: "UTC", label: "UTC (UTC+0)" },
];

export const DEFAULT_TIMEZONE: TimezoneOption["id"] = "Asia/Jakarta";
const STORAGE_KEY = "kenshi.timezone";
const CHANGE_EVENT = "kenshi:timezone-change";

export function timezoneShortLabel(id: string | undefined | null): string {
  return TIMEZONE_OPTIONS.find((t) => t.id === id)?.short ?? "WIB";
}

function readStoredTimezone(): TimezoneOption["id"] {
  if (typeof window === "undefined") return DEFAULT_TIMEZONE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const match = TIMEZONE_OPTIONS.find((t) => t.id === raw);
    return match ? match.id : DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function setStoredTimezone(id: TimezoneOption["id"]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<TimezoneOption["id"]>(CHANGE_EVENT, { detail: id }));
  }
}

export function useTimezone(): [TimezoneOption["id"], (next: TimezoneOption["id"]) => void] {
  const [tz, setTz] = useState<TimezoneOption["id"]>(DEFAULT_TIMEZONE);

  useEffect(() => {
    const timer = window.setTimeout(() => setTz(readStoredTimezone()), 0);
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<TimezoneOption["id"]>).detail;
      if (TIMEZONE_OPTIONS.some((t) => t.id === next)) setTz(next);
    };
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(CHANGE_EVENT, onChange);
    };
  }, []);

  const update = (next: TimezoneOption["id"]) => {
    setTz(next);
    setStoredTimezone(next);
  };

  return [tz, update];
}
