"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/icons";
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
  Skeleton,
  cx,
} from "@/components/ui";
import { useApi, useClientNow } from "@/lib/hooks";
import { formatDateTime, formatTime } from "@/lib/format";
import { timezoneShortLabel, useTimezone } from "@/lib/timezone";
import { actionMeta, actorLabel, toneBadge } from "@/lib/labels";
import type { AuditEvent } from "@/lib/api";

type ActorFilter = "all" | "user" | "agent" | "system";

const JAKARTA = "Asia/Jakarta";

function dayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: JAKARTA, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );
}

function dayTitle(key: string, now: Date | null): { label: string; sub: string } {
  if (now) {
    const today = dayKey(now.toISOString());
    const yesterday = dayKey(new Date(now.getTime() - 86_400_000).toISOString());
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
  const { data, error, loading, reload } = useApi<{ events: AuditEvent[] }>("/api/audit?limit=400");

  const [q, setQ] = useState("");
  const [actor, setActor] = useState<ActorFilter>("all");
  const [visible, setVisible] = useState(60);
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const [timeZone] = useTimezone();
  const now = useClientNow();

  const events = useMemo(() => data?.events ?? [], [data]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return events.filter((e) => {
      if (actor !== "all" && e.actor !== actor) return false;
      if (!needle) return true;
      return `${e.summary} ${e.entity} ${e.entity_id} ${e.action}`.toLowerCase().includes(needle);
    });
  }, [events, q, actor]);

  const shown = filtered.slice(0, visible);

  const grouped = useMemo(() => {
    const out: Array<{ key: string; items: AuditEvent[] }> = [];
    for (const e of shown) {
      const key = dayKey(e.at);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(e);
      else out.push({ key, items: [e] });
    }
    return out;
  }, [shown]);

  const counts = useMemo(() => {
    return {
      all: events.length,
      user: events.filter((e) => e.actor === "user").length,
      agent: events.filter((e) => e.actor === "agent").length,
      system: events.filter((e) => e.actor === "system").length,
    };
  }, [events]);

  return (
    <div>
      <PageHeader
        title="Jejak audit"
        description="Siapa melakukan apa, kapan, pada data mana. Setiap perubahan tercatat dalam transaksi yang sama dengan datanya — tidak ada perubahan diam-diam."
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
              setVisible(60);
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
                  setVisible(60);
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
                    setVisible(60);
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
                    setVisible(60);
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
                const title = dayTitle(group.key, now);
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
                              className="-mx-2 grid w-[calc(100%+16px)] cursor-pointer grid-cols-[44px_64px_minmax(0,1fr)_16px] items-start gap-3 rounded-md px-2 py-3 text-left transition-colors hover:bg-paper/60 active:translate-y-px sm:grid-cols-[52px_76px_minmax(0,1fr)_20px]"
                            >
                              <span className="tnum pt-0.5 font-mono text-[11px] text-muted" title={timezoneShortLabel(timeZone)}>
                                {formatTime(e.at, { timeZone })}
                              </span>
                              <span className="pt-0.5 text-[11.5px] text-ink-soft">{actorLabel(e.actor)}</span>
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <Badge tone={meta.tone} dot>
                                    {meta.label}
                                  </Badge>
                                  <span className="text-[12.5px] leading-snug text-ink-soft">{e.summary}</span>
                                </span>
                                <span className="mt-1 block font-mono text-[10.5px] text-muted">
                                  {e.action} · {e.entity}/{e.entity_id}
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

              {visible < filtered.length ? (
                <div className="flex flex-col items-center gap-2 pt-1">
                  <Button variant="secondary" onClick={() => setVisible((v) => v + 60)}>
                    Tampilkan 60 peristiwa lagi
                    <Icon name="chevron-down" className="h-4 w-4" />
                  </Button>
                  <span className="text-[11.5px] text-muted">
                    Menampilkan {Math.min(visible, filtered.length)} dari {filtered.length} peristiwa terbaru
                  </span>
                </div>
              ) : (
                <p className="pb-1 text-center text-[11.5px] text-muted">
                  Akhir jejak — {filtered.length} peristiwa ditampilkan.
                </p>
              )}
            </div>
          )}
        </>
      )}

      <AuditDetailModal event={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function AuditDetailModal({ event, onClose }: { event: AuditEvent | null; onClose: () => void }) {
  if (!event) return null;
  const meta = actionMeta(event.action);
  return (
    <Modal
      open
      onClose={onClose}
      title={meta.label}
      subtitle={`${formatDateTime(event.at)} · oleh ${actorLabel(event.actor)}`}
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
            <dd className="mt-1 font-medium text-ink">{actorLabel(event.actor)}</dd>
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
            <dd className="mt-1 font-medium text-ink">{formatDateTime(event.at)}</dd>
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
