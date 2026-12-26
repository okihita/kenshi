"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { ActorAvatar } from "@/components/ActorAvatar";
import { Pagination } from "@/components/Pagination";
import { useToast } from "@/components/toast";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Input,
  Kicker,
  Modal,
  PageHeader,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  cx,
} from "@/components/ui";
import { useApi, useClientNow } from "@/lib/hooks";
import { formatDateTime, formatTime } from "@/lib/format";
import { timezoneShortLabel, useTimezone } from "@/lib/timezone";
import { actionMeta, actorLabel, toneBadge } from "@/lib/labels";
import type { AuditEvent } from "@/lib/api";

type ActorFilter = "all" | "user" | "agent" | "system";

const AUDIT_PAGE_SIZE_KEY = "kenshi.audit.pageSize";
const ALLOWED_PAGE_SIZES = [10, 25, 50];

function dayKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function dayTitle(key: string, now: Date | null, timeZone: string): { label: string; sub: string } {
  if (now) {
    const today = dayKey(now.toISOString(), timeZone);
    const yesterday = dayKey(new Date(now.getTime() - 86_400_000).toISOString(), timeZone);
    if (key === today) {
      const [y, m, d] = key.split("-").map(Number);
      return {
        label: "Hari ini",
        sub: new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
          new Date(Date.UTC(y, m - 1, d)),
        ),
      };
    }
    if (key === yesterday) {
      const [y, m, d] = key.split("-").map(Number);
      return {
        label: "Kemarin",
        sub: new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
          new Date(Date.UTC(y, m - 1, d)),
        ),
      };
    }
  }
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const long = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
  const short = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(dt);
  return { label: short, sub: long };
}

export default function AuditPage() {
  const toast = useToast();
  const { data, error, loading, reload } = useApi<{ events: AuditEvent[] }>("/api/audit?limit=400");

  const [q, setQ] = useState("");
  const [actor, setActor] = useState<ActorFilter>("all");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const [timeZone] = useTimezone();
  const now = useClientNow();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = Number(window.localStorage.getItem(AUDIT_PAGE_SIZE_KEY));
        if (ALLOWED_PAGE_SIZES.includes(saved)) setPageSize(saved);
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const changePageSize = (next: number) => {
    setPageSize(next);
    setPage(1);
    try {
      window.localStorage.setItem(AUDIT_PAGE_SIZE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const events = useMemo(() => data?.events ?? [], [data]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return events.filter((e) => {
      if (actor !== "all" && e.actor !== actor) return false;
      if (!needle) return true;
      return `${e.summary} ${e.entity} ${e.entity_id} ${e.action}`.toLowerCase().includes(needle);
    });
  }, [events, q, actor]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const startIdx = (safePage - 1) * pageSize;
  const shown = filtered.slice(startIdx, startIdx + pageSize);

  const grouped = useMemo(() => {
    const out: Array<{ key: string; items: AuditEvent[] }> = [];
    for (const e of shown) {
      const key = dayKey(e.at, timeZone);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(e);
      else out.push({ key, items: [e] });
    }
    return out;
  }, [shown, timeZone]);

  const counts = useMemo(() => {
    return {
      all: events.length,
      user: events.filter((e) => e.actor === "user").length,
      agent: events.filter((e) => e.actor === "agent").length,
      system: events.filter((e) => e.actor === "system").length,
    };
  }, [events]);

  const exportAuditCsv = () => {
    const esc = (v: string | number): string => {
      let s = String(v);
      if (/^[\t\r\n]|^\s*[=+\-@]/.test(s)) s = `'${s}`;
      return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ["ID", "Waktu", "Aktor", "Label", "Aksi", "Entitas", "Entity ID", "Ringkasan"];
    const body = filtered.map((e) => [
      e.id,
      formatDateTime(e.at, timeZone),
      actorLabel(e.actor),
      actionMeta(e.action).label,
      e.action,
      e.entity,
      e.entity_id,
      e.summary,
    ]);
    const csv = `\uFEFF${[header, ...body].map((r) => r.map(esc).join(",")).join("\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "jejak-audit-kenshi.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.push({
      tone: "success",
      title: "CSV jejak audit diunduh",
      description: `${filtered.length} peristiwa diekspor.`,
    });
  };

  return (
    <div>
      <PageHeader
        title="Jejak audit"
        description="Siapa melakukan apa, kapan, pada data mana. Setiap perubahan tercatat dalam transaksi yang sama dengan datanya — tidak ada perubahan diam-diam."
        actions={
          <Button
            variant="secondary"
            size="md"
            icon="download"
            disabled={filtered.length === 0}
            onClick={exportAuditCsv}
          >
            Ekspor CSV
          </Button>
        }
      />

      {error && !data ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="space-y-3">
          <Skeleton className="h-10 rounded-lg" />
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <Segmented<ActorFilter>
            value={actor}
            onChange={(v) => {
              setActor(v);
              setPage(1);
            }}
            options={[
              { value: "all", label: "Semua", count: counts.all },
              { value: "user", label: "Anda", count: counts.user },
              { value: "agent", label: "Agen", count: counts.agent },
              { value: "system", label: "Sistem", count: counts.system || undefined },
            ]}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative w-full sm:w-[300px]">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari aktivitas, entitas, ID…"
                aria-label="Cari jejak audit"
                className="h-9 pl-9 pr-9 text-[12.5px]"
              />
              {q ? (
                <button
                  type="button"
                  onClick={() => {
                    setQ("");
                    setPage(1);
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink"
                >
                  <Icon name="x" className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {q.trim() || actor !== "all" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setQ("");
                    setActor("all");
                    setPage(1);
                  }}
                >
                  Reset filter
                </Button>
              ) : null}
              <Badge tone="neutral">
                {filtered.length} dari {events.length} peristiwa
              </Badge>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon="search"
                title="Tidak ada jejak yang cocok"
                description="Coba aktor lain atau kata kunci yang berbeda."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQ("");
                      setActor("all");
                    }}
                  >
                    Reset filter
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {grouped.map((group) => {
                const title = dayTitle(group.key, now, timeZone);
                return (
                  <Card key={group.key} className="overflow-hidden">
                    <div className="flex flex-wrap items-center gap-3 border-b border-line bg-paper/50 px-4 py-3 sm:px-5">
                      <h2 className="text-[14px] font-semibold leading-none tracking-[-0.01em] text-ink">{title.label}</h2>
                      <span className="text-[12px] text-muted">{title.sub}</span>
                      <Badge tone="neutral" className="ml-auto">
                        {group.items.length} peristiwa
                      </Badge>
                    </div>

                    <ol className="divide-y divide-line/70 px-4 sm:px-5">
                      {group.items.map((e) => {
                        const meta = actionMeta(e.action);
                        return (
                          <li key={e.id}>
                            <button
                              type="button"
                              onClick={() => setSelected(e)}
                              className="-mx-2 grid w-[calc(100%+16px)] cursor-pointer grid-cols-[44px_76px_minmax(0,1fr)_16px] items-start gap-3 rounded-md px-2 py-3 text-left transition-colors hover:bg-paper/60 active:translate-y-px sm:grid-cols-[52px_88px_minmax(0,1fr)_20px]"
                            >
                              <span className="tnum pt-0.5 font-mono text-[11px] text-muted" title={timezoneShortLabel(timeZone)}>
                                {formatTime(e.at, { timeZone })}
                              </span>
                              <span className="flex items-center gap-1.5 text-[11.5px] text-ink-soft">
                                <ActorAvatar actor={e.actor} size="xs" />
                                <span className="truncate">{actorLabel(e.actor)}</span>
                              </span>
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <Badge tone={meta.tone} dot>
                                    {meta.label}
                                  </Badge>
                                  <span className="text-[12.5px] leading-snug text-ink-soft">{e.summary}</span>
                                </span>
                                <span className="mt-1 block font-mono text-[10.5px] text-muted">
                                  {e.entity}/{e.entity_id}
                                </span>
                              </span>
                              <Icon name="chevron-right" className="mt-0.5 h-4 w-4 text-muted/50" />
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </Card>
                );
              })}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2.5 text-[11.5px] text-muted">
                  <span className="tnum">
                    Menampilkan {startIdx + 1}–{Math.min(startIdx + pageSize, filtered.length)} dari {filtered.length} peristiwa
                  </span>
                  <span aria-hidden="true">·</span>
                  <div className="flex items-center gap-1.5">
                    <span>Per halaman</span>
                    <Select
                      value={String(pageSize)}
                      onValueChange={(v) => changePageSize(Number(v))}
                    >
                      <SelectTrigger
                        aria-label="Jumlah peristiwa per halaman"
                        className="h-7 w-[68px] px-2 text-[11.5px]"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ALLOWED_PAGE_SIZES.map((n) => (
                          <SelectItem key={n} value={String(n)}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Pagination
                  page={safePage}
                  pageCount={pageCount}
                  onPageChange={(next) => {
                    setPage(next);
                    if (typeof window !== "undefined") {
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }
                  }}
                  label="Paginasi jejak audit"
                />
              </div>
            </div>
          )}
        </>
      )}

      <AuditDetailModal event={selected} timeZone={timeZone} onClose={() => setSelected(null)} />
    </div>
  );
}

function AuditDetailModal({
  event,
  timeZone,
  onClose,
}: {
  event: AuditEvent | null;
  timeZone: string;
  onClose: () => void;
}) {
  if (!event) return null;
  const meta = actionMeta(event.action);
  return (
    <Modal
      open
      onClose={onClose}
      title={meta.label}
      subtitle={`${formatDateTime(event.at, timeZone)} · oleh ${actorLabel(event.actor)}`}
      width="max-w-lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-line bg-paper/50 px-4 py-3.5">
          <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border", toneBadge[meta.tone])}>
            <Icon name={meta.icon} className="h-4 w-4" />
          </span>
          <p className="text-[13.5px] leading-relaxed text-ink">{event.summary}</p>
        </div>

        <dl className="grid grid-cols-2 gap-2.5 text-[12.5px]">
          <div className="rounded-lg border border-line bg-card px-3.5 py-3">
            <dt className="text-[11px] font-medium text-muted">Aktor</dt>
            <dd className="mt-1 flex items-center gap-1.5 font-medium text-ink">
              <ActorAvatar actor={event.actor} size="xs" />
              {actorLabel(event.actor)}
            </dd>
          </div>
          <div className="rounded-lg border border-line bg-card px-3.5 py-3">
            <dt className="text-[11px] font-medium text-muted">Aksi</dt>
            <dd className="mt-1 font-mono text-[11.5px] font-medium text-ink">{event.action}</dd>
          </div>
          <div className="rounded-lg border border-line bg-card px-3.5 py-3">
            <dt className="text-[11px] font-medium text-muted">Entitas</dt>
            <dd className="mt-1 font-medium text-ink">
              {event.entity} <span className="font-mono text-[11.5px] text-muted">/ {event.entity_id}</span>
            </dd>
          </div>
          <div className="rounded-lg border border-line bg-card px-3.5 py-3">
            <dt className="text-[11px] font-medium text-muted">Waktu</dt>
            <dd className="mt-1 font-medium text-ink">{formatDateTime(event.at, timeZone)}</dd>
          </div>
        </dl>

        <div>
          <Kicker className="text-ink-soft">Detail teknis</Kicker>
          {event.detail !== undefined && event.detail !== null ? (
            <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-forest-deep p-3.5 font-mono text-[11.5px] leading-relaxed text-[#dbe5ec]">
              {JSON.stringify(event.detail, null, 2)}
            </pre>
          ) : (
            <p className="mt-2 rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-4 text-[12.5px] text-muted">
              Tidak ada detail tambahan untuk peristiwa ini.
            </p>
          )}
        </div>

        <p className="flex items-center gap-1.5 font-mono text-[10.5px] text-muted">
          <Icon name="shield" className="h-3.5 w-3.5 text-forest" />
          Peristiwa #{event.id} · dicatat atomik bersama perubahannya
        </p>
      </div>
    </Modal>
  );
}
