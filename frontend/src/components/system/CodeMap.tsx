"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Kicker, SectionTitle } from "@/components/ui";
import { toneBadge, type Tone } from "@/lib/labels";
import {
  CODE_MAP_ENTRIES,
  CODE_MAP_GROUPS,
  codeMapStats,
  filterCodeMapEntries,
  shortCodePath,
  type CodeMapEndpoint,
  type CodeMapEntry,
  type CodeMapLayer,
} from "@/lib/code-map";

const LAYER_TONE: Record<CodeMapLayer, Tone> = {
  HTTP: "mint",
  APP: "sky",
  AGENT: "violet",
  STORE: "amber",
  ROUTE: "neutral",
};

const METHOD_TONE: Record<CodeMapEndpoint["method"], Tone> = {
  GET: "neutral",
  POST: "sky",
  PATCH: "amber",
  DELETE: "rust",
};

const stats = codeMapStats();

function EndpointChip({ endpoint }: { endpoint: CodeMapEndpoint }) {
  return (
    <span
      className={[
        "inline-flex max-w-full items-center gap-1.5 rounded-[5px] border px-1.5 py-0.5 font-mono text-[10.5px] leading-4",
        toneBadge[METHOD_TONE[endpoint.method]],
      ].join(" ")}
    >
      <span className="font-semibold">{endpoint.method}</span>
      <span className="break-all">{endpoint.path}</span>
    </span>
  );
}

function CodeMapEntryCard({ entry }: { entry: CodeMapEntry }) {
  return (
    <article className="grid gap-3.5 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_252px] lg:gap-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <h3 className="text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-ink">{entry.title}</h3>
          <div className="flex flex-wrap gap-1.5">
            {entry.endpoints.map((endpoint) => (
              <EndpointChip key={`${endpoint.method} ${endpoint.path}`} endpoint={endpoint} />
            ))}
          </div>
        </div>
        <p className="mt-1.5 max-w-[70ch] text-[12.5px] leading-relaxed text-muted">{entry.summary}</p>
        <ul className="mt-3 space-y-2.5">
          {entry.functions.map((fn) => (
            <li key={`${fn.file}-${fn.symbol}`} className="flex items-start gap-2.5">
              <span
                className={[
                  "mt-0.5 inline-flex w-[46px] shrink-0 justify-center rounded-[4px] border py-0.5 font-mono text-[9.5px] font-semibold leading-3 tracking-[0.02em]",
                  toneBadge[LAYER_TONE[fn.layer]],
                ].join(" ")}
              >
                {fn.layer}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <code className="font-mono text-[11.5px] font-semibold text-ink">{fn.symbol}</code>
                  <span className="break-all font-mono text-[10px] text-muted/85">{shortCodePath(fn.file)}</span>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{fn.does}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="min-w-0 self-start rounded-lg border border-line bg-paper/40 p-3">
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.04em] text-muted">Tautan UI</p>
        <div className="mt-1.5 flex flex-col gap-0.5">
          {entry.ui.map((link) => (
            <Link
              key={`${link.href}-${link.label}`}
              href={link.href}
              className="group -mx-1.5 flex items-start justify-between gap-2 rounded-md px-1.5 py-1.5 transition-colors duration-100 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 active:translate-y-px"
            >
              <span className="min-w-0">
                <span className="block text-[12px] font-medium leading-snug text-ink transition-colors group-hover:text-forest">
                  {link.label}
                </span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-muted">{link.detail}</span>
                <span className="mt-0.5 block break-all font-mono text-[10px] text-forest/80">{link.href}</span>
              </span>
              <Icon
                name="arrow-up-right"
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted transition-colors group-hover:text-forest"
              />
            </Link>
          ))}
        </div>
      </div>
    </article>
  );
}

export function CodeMapCard() {
  const searchId = useId();
  const [group, setGroup] = useState("all");
  const [query, setQuery] = useState("");
  const visible = useMemo(() => filterCodeMapEntries(CODE_MAP_ENTRIES, group, query), [group, query]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of CODE_MAP_ENTRIES) map.set(entry.group, (map.get(entry.group) ?? 0) + 1);
    return map;
  }, []);
  const visibleGroups = CODE_MAP_GROUPS.map((g) => ({
    group: g,
    entries: visible.filter((entry) => entry.group === g.id),
  })).filter((section) => section.entries.length > 0);
  const filtered = Boolean(query.trim()) || group !== "all";

  const reset = () => {
    setGroup("all");
    setQuery("");
  };

  return (
    <section className="min-w-0 overflow-hidden rounded-[var(--radius-2xl)] border border-line bg-card shadow-[0_1px_2px_rgba(13,33,55,0.04)]">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Kicker>Peta kode</Kicker>
            <SectionTitle className="mt-1.5">Dari fungsi backend ke layar yang dipakainya</SectionTitle>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="sky" icon="layers">
              Go API · {stats.flows} alur
            </Badge>
            <Badge tone="neutral" icon="shield">
              {stats.goEndpoints} rute Go + {stats.nextEndpoints} opsional
            </Badge>
          </div>
        </div>
        <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-muted">
          Setiap baris menghubungkan handler HTTP, fungsi service/app, dan modul domain yang menghitungnya ke layar
          yang memanggilnya. Semua tautan di kolom kanan membuka halaman sebenarnya dengan tab yang sama. Sumber data
          ada di <span className="font-mono text-[11.5px] text-ink-soft">src/lib/code-map.ts</span>; tes node memeriksa
          file, simbol, dan cakupan {stats.goEndpoints} rute Go.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "Alur terpetakan", value: stats.flows },
            { label: "Fungsi & handler", value: stats.functions },
            { label: "Endpoint Go", value: stats.goEndpoints },
            { label: "Layar tertaut", value: stats.links },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-line bg-paper/40 px-3 py-2.5"
            >
              <p className="tnum font-mono text-[16px] font-semibold leading-none tracking-[-0.02em] text-ink">
                {item.value}
              </p>
              <p className="mt-1.5 text-[11px] leading-snug text-muted">{item.label}</p>
            </div>
          ))}
        </div>

        <div className="mt-3.5 flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <label htmlFor={searchId} className="sr-only">
              Cari peta kode
            </label>
            <Icon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            />
            <input
              id={searchId}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari fungsi, endpoint, atau layar…"
              autoComplete="off"
              className="h-9 w-full rounded-lg border border-line bg-card pl-8 pr-9 text-[12.5px] text-ink placeholder:text-muted/80 transition-colors focus:border-forest/50 focus:outline-none focus:ring-2 focus:ring-forest/15"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian peta kode"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
              >
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Saring kelompok peta kode">
            {[{ id: "all", label: "Semua" }, ...CODE_MAP_GROUPS].map((option) => {
              const count = option.id === "all" ? CODE_MAP_ENTRIES.length : (counts.get(option.id) ?? 0);
              const active = group === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setGroup(option.id)}
                  className={[
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors duration-100 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35",
                    active
                      ? "border-forest-deep/70 bg-forest text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                      : "border-line bg-card text-ink-soft hover:border-forest/30 hover:bg-paper/60",
                  ].join(" ")}
                >
                  <span>{option.label}</span>
                  <span
                    className={[
                      "tnum font-mono text-[10px]",
                      active ? "text-white/70" : "text-muted/80",
                    ].join(" ")}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <p role="status" aria-live="polite" className="mt-2.5 text-[11px] text-muted">
          Menampilkan <span className="tnum font-medium text-ink-soft">{visible.length}</span> dari{" "}
          <span className="tnum font-medium text-ink-soft">{CODE_MAP_ENTRIES.length}</span> alur
          {group !== "all" ? ` · ${CODE_MAP_GROUPS.find((g) => g.id === group)?.label ?? group}` : ""}
          {query.trim() ? ` · pencarian “${query.trim()}”` : ""}.
        </p>
      </div>

      <div className="mt-4 border-t border-line">
        {visibleGroups.length === 0 ? (
          <div className="px-4 py-10 text-center sm:px-5">
            <p className="text-[13px] font-medium text-ink">Tidak ada fungsi yang cocok</p>
            <p className="mt-1 text-[12px] text-muted">
              Coba nama fungsi seperti <span className="font-mono text-ink-soft">buildStatements</span>, endpoint{" "}
              <span className="font-mono text-ink-soft">/api/ask</span>, atau layar{" "}
              <span className="font-mono text-ink-soft">/kepatuhan</span>.
            </p>
            {filtered ? (
              <button
                type="button"
                onClick={reset}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11.5px] font-medium text-ink-soft transition-colors hover:border-forest/30 hover:text-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 active:translate-y-px"
              >
                <Icon name="refresh" className="h-3.5 w-3.5" />
                Reset saringan
              </button>
            ) : null}
          </div>
        ) : (
          visibleGroups.map(({ group: meta, entries }) => (
            <section key={meta.id} aria-labelledby={`code-map-${meta.id}`} className="border-b border-line last:border-b-0">
              <div className="border-b border-line bg-paper/35 px-4 py-2.5 sm:px-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2
                    id={`code-map-${meta.id}`}
                    className="font-mono text-[10.5px] font-medium uppercase tracking-[0.04em] text-ink-soft"
                  >
                    {meta.label}
                  </h2>
                  <span className="tnum font-mono text-[10px] text-muted">
                    {entries.length} dari {counts.get(meta.id) ?? entries.length}
                  </span>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{meta.description}</p>
              </div>
              <div className="divide-y divide-line">
                {entries.map((entry) => (
                  <CodeMapEntryCard key={entry.id} entry={entry} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      <p className="border-t border-line bg-paper/25 px-4 py-3 text-[11px] leading-relaxed text-muted sm:px-5">
        Arus data: browser → <span className="font-mono text-ink-soft">/api/*</span> di Next.js → Go API pada{" "}
        <span className="font-mono text-ink-soft">:8080</span> (Docker) → PostgreSQL <span className="font-mono text-ink-soft">kenshi</span>.
        Mock browser memakai bentuk respons yang sama; keputusan kepatuhan disimpan di{" "}
        <span className="font-mono text-ink-soft">compliance_state</span> dan setiap perubahan menulis audit dalam
        transaksi yang sama.
      </p>
    </section>
  );
}
