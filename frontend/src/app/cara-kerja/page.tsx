"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Card, Kicker, PageHeader, SectionTitle } from "@/components/ui";
import {
  ACCOUNTING_WORKFLOW_DESCRIPTION,
  ACCOUNTING_WORKFLOW_MERMAID,
  SYSTEM_ARCHITECTURE_DESCRIPTION,
  SYSTEM_ARCHITECTURE_MERMAID,
  SYSTEM_LIMITS,
} from "@/lib/system-diagram";

function DiagramSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex h-[300px] items-center justify-center rounded-xl border border-line bg-paper/40 px-4 text-center text-[12px] text-muted"
    >
      {label}
    </div>
  );
}

const MermaidDiagram = dynamic(() => import("@/components/system/MermaidDiagram"), {
  ssr: false,
  loading: () => <DiagramSkeleton label="Memuat diagram Mermaid…" />,
});

export default function CaraKerjaPage() {
  return (
    <div>
      <PageHeader
        title="Cara kerja"
        description="Dari dokumen mentah sampai laporan SAK EP: apa yang dihitung mesin, di mana manusia memutuskan, dan bagian mana yang opsional. Semua angka berasal dari buku besar yang sama."
        meta={
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="mint" icon="shield">
              Deterministik dulu
            </Badge>
            <Badge tone="violet" icon="sparkles">
              LLM hanya frasa
            </Badge>
            <Badge tone="neutral" icon="layers">
              Data fiktif
            </Badge>
          </div>
        }
      />

      <div className="space-y-5">
        {/* 1 — Accounting workflow (Mermaid, left to right) */}
        <Card className="min-w-0 overflow-hidden">
          <div className="px-4 pt-4 sm:px-5 sm:pt-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Kicker>Alur akuntansi</Kicker>
                <SectionTitle className="mt-1.5">Dari dokumen mentah ke buku besar</SectionTitle>
              </div>
            </div>
            <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-muted">
              Dokumen masuk ke AI Box, agen menyusun draf jurnal seimbang, gerbang persetujuan memutuskan apa yang
              boleh langsung diposting, lalu buku besar append-only menjadi sumber semua laporan. Setiap langkah
              meninggalkan jejak.
            </p>
          </div>
          <div className="px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
            <MermaidDiagram
              id="alur-akuntansi"
              source={ACCOUNTING_WORKFLOW_MERMAID}
              description={ACCOUNTING_WORKFLOW_DESCRIPTION}
              caption={
                <>
                  Dokumen yang ditolak tetap tercatat di{" "}
                  <span className="font-medium text-ink-soft">Jejak audit</span>, tetapi tidak pernah masuk buku
                  besar. Tidak ada langkah yang melewati gerbang persetujuan.
                </>
              }
            />
          </div>
        </Card>

        {/* 2 — Architecture map (Mermaid, left to right) */}
        <Card className="min-w-0 overflow-hidden">
          <div className="px-4 pt-4 sm:px-5 sm:pt-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Kicker>Peta sistem</Kicker>
                <SectionTitle className="mt-1.5">Satu UI, dua backend, satu jalur opsional</SectionTitle>
              </div>
            </div>
            <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-muted">
              UI berbicara lewat adaptor bertipe ke backend mock di browser (default) atau Go API + SQLite
              (opsional). Jalur Command Code hanya merapikan jawaban yang sudah dihitung mesin deterministik dan
              tidak pernah memegang kuncinya di sisi klien.
            </p>
          </div>
          <div className="px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
            <MermaidDiagram
              id="arsitektur-sistem"
              source={SYSTEM_ARCHITECTURE_MERMAID}
              description={SYSTEM_ARCHITECTURE_DESCRIPTION}
              caption={
                <>
                  Garis putus-putus adalah jalur opsional. Route{" "}
                  <span className="font-mono text-[11.5px] text-ink-soft">/llm/chat</span> hanya dipanggil setelah
                  jawaban resmi deterministik tersedia; tanpa kunci atau saat terjadi galat, UI tetap memakai
                  jawaban deterministik. Backend Go belum mencakup endpoint{" "}
                  <span className="font-mono text-[11.5px] text-ink-soft">/api/compliance/*</span>.
                </>
              }
            />
          </div>
        </Card>

        {/* 3 — Honest limits */}
        <section>
          <div className="mb-3">
            <Kicker>Batas yang jujur</Kicker>
            <SectionTitle className="mt-1.5">Apa yang belum ada</SectionTitle>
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
          Ingin tahu modul apa yang dibangun berikutnya?{" "}
          <Link href="/roadmap" className="font-medium text-ink underline-offset-4 hover:underline">
            Lihat peta jalan
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
