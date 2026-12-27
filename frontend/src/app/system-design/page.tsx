"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Card, Kicker, PageHeader, SectionTitle } from "@/components/ui";
import { CodeMapCard } from "@/components/system/CodeMap";
import {
  FOLDER_RELATIONS_DESCRIPTION,
  FOLDER_RELATIONS_MERMAID,
  SYSTEM_ARCHITECTURE_DESCRIPTION,
  SYSTEM_ARCHITECTURE_MERMAID,
  SYSTEM_LIMITS,
} from "@/lib/system-diagram";

const MermaidDiagram = dynamic(() => import("@/components/system/MermaidDiagram"), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="flex h-[300px] items-center justify-center rounded-xl border border-line bg-paper/40 px-4 text-center text-[12px] text-muted"
    >
      Memuat diagram arsitektur…
    </div>
  ),
});

const EVAL_METRICS = [
  { label: "Classification accuracy", value: "25/25", detail: "100% golden dataset" },
  { label: "Balanced journal drafts", value: "25/25", detail: "Debit = Kredit invariant" },
  { label: "Required-doc rules", value: "7/7", detail: "Deterministic, zero LLM" },
  { label: "Backend surface", value: "57 routes", detail: "Go API + PostgreSQL" },
];

export default function SystemDesignPage() {
  return (
    <div>
      <PageHeader
        title="System Design"
        description="Technical architecture, deterministic accounting invariants, Go-to-UI code map, deployment topology, and honest trade-offs."
        meta={
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="mint" icon="shield">
              Deterministic core
            </Badge>
            <Badge tone="violet" icon="sparkles">
              LLM phrase-only
            </Badge>
            <Badge tone="neutral" icon="layers">
              PostgreSQL SSOT
            </Badge>
          </div>
        }
      />

      <div className="space-y-5">
        {/* Evaluation snapshot */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {EVAL_METRICS.map((m) => (
            <Card key={m.label} className="p-4">
              <p className="text-[11px] font-medium text-muted">{m.label}</p>
              <p className="tnum mt-1.5 text-[22px] font-semibold leading-none tracking-[-0.01em] text-ink">
                {m.value}
              </p>
              <p className="mt-1.5 text-[11.5px] text-muted">{m.detail}</p>
            </Card>
          ))}
        </div>

        {/* Architecture map */}
        <Card className="min-w-0 overflow-hidden">
          <div className="px-4 pt-4 sm:px-5 sm:pt-5">
            <Kicker>Architecture</Kicker>
            <SectionTitle className="mt-1.5">One UI, typed adapter, optional LLM sidecar</SectionTitle>
            <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-muted">
              Next.js talks through a typed API adapter to either browser localStorage mock mode or the Go API
              backed by PostgreSQL (Neon in production, Docker Postgres locally). LLM routes only polish phrasing
              and handle scanned-document OCR; keys never reach the browser.
            </p>
          </div>
          <div className="px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
            <MermaidDiagram
              id="arsitektur-sistem"
              source={SYSTEM_ARCHITECTURE_MERMAID}
              description={SYSTEM_ARCHITECTURE_DESCRIPTION}
              caption={
                <>
                  Dashed paths are optional. Routes{" "}
                  <span className="font-mono text-[11.5px] text-ink-soft">/llm/chat</span> and{" "}
                  <span className="font-mono text-[11.5px] text-ink-soft">/llm/ocr</span> degrade cleanly to
                  deterministic answers without keys or on provider errors.
                </>
              }
            />
          </div>
        </Card>

        {/* Folder & feature relations */}
        <Card className="min-w-0 overflow-hidden">
          <div className="px-4 pt-4 sm:px-5 sm:pt-5">
            <Kicker>Module Boundaries</Kicker>
            <SectionTitle className="mt-1.5">Folder & feature dependency graph</SectionTitle>
            <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-muted">
              Each layer has a single responsibility. HTTP transport splits by domain under{" "}
              <span className="font-mono text-[12px] text-ink-soft">httpapi/</span>, business rules and compliance
              computations live in <span className="font-mono text-[12px] text-ink-soft">app/</span>, and UI screens
              compose focused feature modules under <span className="font-mono text-[12px] text-ink-soft">components/</span>.
            </p>
          </div>
          <div className="px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
            <MermaidDiagram
              id="relasi-modul"
              source={FOLDER_RELATIONS_MERMAID}
              description={FOLDER_RELATIONS_DESCRIPTION}
              caption="Dependency direction flows strictly left to right: UI -> HTTP transport -> domain services -> pure accounting/agent engines -> storage."
            />
          </div>
        </Card>

        {/* Code map */}
        <CodeMapCard />

        {/* Runtime & deployment topology */}
        <Card className="min-w-0 overflow-hidden">
          <div className="px-4 pt-4 sm:px-5 sm:pt-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <Kicker>Deployment</Kicker>
                <SectionTitle className="mt-1.5">Local Docker, Neon branching, and Cloud Run</SectionTitle>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="mint" icon="shield">
                  Additive migrations
                </Badge>
                <Badge tone="neutral" icon="lock">
                  Non-root
                </Badge>
              </div>
            </div>
          </div>
          <div className="grid gap-3 px-4 pb-4 pt-4 sm:px-5 sm:pb-5 md:grid-cols-3">
            <div className="rounded-xl border border-line bg-paper/40 p-3.5">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.04em] text-muted">Services</p>
              <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-muted">
                <li>
                  <span className="font-mono text-[11px] font-semibold text-ink">web</span> · Next.js 16 standalone,
                  proxying /api/* to Go API.
                </li>
                <li>
                  <span className="font-mono text-[11px] font-semibold text-ink">api</span> · Go 1.27, runs idempotent
                  additive SQL migrations inside store.Open().
                </li>
                <li>
                  <span className="font-mono text-[11px] font-semibold text-ink">storage</span> · GCS in production,
                  local disk in dev (SHA-256 + magic-byte sniffing).
                </li>
              </ul>
            </div>
            <div className="rounded-xl border border-line bg-paper/40 p-3.5">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.04em] text-muted">Commands</p>
              <pre className="mt-2 overflow-x-auto rounded-md bg-card p-2.5 font-mono text-[10.5px] leading-relaxed text-ink-soft">
                <code>{`make dev-blank   # clean local Postgres
make dev-demo    # Neon branch / env.local
make docker-up   # full compose stack
make check       # vet, test, eval, build`}</code>
              </pre>
            </div>
            <div className="rounded-xl border border-line bg-paper/40 p-3.5">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.04em] text-muted">Invariants</p>
              <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-muted">
                <li>Append-only posted ledger; undo via balanced reversal entries (24h window).</li>
                <li>Manual intent entries always enter as drafts and route through Persetujuan.</li>
                <li>Zero raw SQL string concatenation; atomic transactions on every posting.</li>
              </ul>
            </div>
          </div>
        </Card>

        {/* Honest limits */}
        <section>
          <div className="mb-3">
            <Kicker>Trade-offs</Kicker>
            <SectionTitle className="mt-1.5">Current limits</SectionTitle>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {SYSTEM_LIMITS.map((item) => (
              <Card key={item.title} className="p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-forest">
                    <Icon name={item.icon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[13px] font-semibold leading-snug tracking-[-0.01em] text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{item.body}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <p className="text-[12.5px] leading-relaxed text-muted">
          Looking for the user guide?{" "}
          <Link href="/bantuan" className="font-medium text-ink underline-offset-4 hover:underline">
            Open Bantuan
          </Link>
          {" · "}
          <Link href="/roadmap" className="font-medium text-ink underline-offset-4 hover:underline">
            Roadmap
          </Link>
        </p>
      </div>
    </div>
  );
}
