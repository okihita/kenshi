"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Badge, Button, Card, PageHeader, SectionTitle } from "@/components/ui";
import AskThread from "@/components/AskThread";
import AssistantAvatar from "@/components/AssistantAvatar";
import { JournalDrawer } from "@/components/JournalDetail";
import { useAssistant } from "@/components/AssistantProvider";
import { Marker, MarkerContent, MarkerIcon } from "@/components/shadcn/marker";
import { useApi } from "@/lib/hooks";
import type { Overview } from "@/lib/api";

const PROMPTS = [
  "Kenapa margin bulan terakhir berubah?",
  "Ke mana uang pergi bulan ini?",
  "Berapa laba bersih bulan ini?",
  "Berapa penjualan bulan ini?",
  "Berapa saldo kas dan bank?",
  "Berapa pajak bulan ini?",
];

const HOW_IT_WORKS: Array<{ icon: IconName; title: string; body: string }> = [
  { icon: "book", title: "Dihitung dari buku besar", body: "Hanya jurnal berstatus posted yang dihitung — draf yang belum disetujui tidak ikut." },
  { icon: "shield", title: "Tanpa angka karangan", body: "Kalau datanya belum ada, jawabannya ya “belum ada”, lengkap dengan alasannya." },
  { icon: "file-text", title: "Selalu ada sumbernya", body: "Setiap jawaban menyebut ID jurnal yang bisa Anda buka dan periksa sendiri." },
];

export default function AskPage() {
  const { messages, sending, ask, reset } = useAssistant();
  const [detailId, setDetailId] = useState<string | null>(null);
  const { data: overview } = useApi<Overview>("/api/overview");

  const askRef = useRef(ask);
  useEffect(() => {
    askRef.current = ask;
  }, [ask]);

  // Deep link support: /ask?q=... asks immediately on arrival. (No ref guard:
  // in Strict Mode the effect runs, cleans up, and runs again — each pass
  // simply schedules its own timer, and the last one fires once.)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (!q) return;
    const t = window.setTimeout(() => {
      void askRef.current(q);
    }, 80);
    return () => window.clearTimeout(t);
  }, []);

  const hasUserMessages = messages.some((m) => m.role === "user");

  return (
    <div>
      <PageHeader
        title="Tanya buku"
        description="Jawaban dihitung ulang dari jurnal yang sudah diposting, lalu dikutipkan sumbernya. Tidak ada tebakan — kalau datanya belum ada, jawabannya memang belum ada."
      />

      <div className="grid grid-cols-12 gap-4">
        {/* ----------------------------------------------------------- Chat */}
        <Card className="col-span-12 flex h-[68vh] min-h-[540px] flex-col overflow-hidden sm:h-[660px] xl:col-span-8">
          {/* Chat header */}
          <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
            <AssistantAvatar />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold leading-tight text-ink">Asisten buku besar</p>
              <Marker className="mt-0.5 min-h-0 gap-1.5 text-[11.5px] text-muted">
                <MarkerIcon className="h-3 w-3">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-mint-ink" />
                </MarkerIcon>
                <MarkerContent>Terhubung ke jurnal yang sudah diposting</MarkerContent>
              </Marker>
            </div>
            {hasUserMessages ? (
              <Button variant="ghost" size="sm" icon="refresh" onClick={reset} disabled={sending}>
                Percakapan baru
              </Button>
            ) : null}
          </div>

          <AskThread
            messages={messages}
            sending={sending}
            suggestions={PROMPTS}
            onAsk={(q) => {
              void ask(q);
            }}
            onOpenJournal={setDetailId}
            variant="page"
          />
        </Card>

        {/* ----------------------------------------------------- Side panel */}
        <div className="col-span-12 space-y-4 xl:col-span-4">
          <Card className="p-5 sm:p-6">
            <SectionTitle aside={<Badge tone="neutral">Hanya jurnal posted</Badge>}>Cakupan data</SectionTitle>
            <p className="mt-1 text-[12px] text-muted">Angka yang dipakai asisten saat menjawab.</p>
            <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line">
              <div className="flex flex-col bg-card px-3 py-3">
                <dt className="min-h-[26px] text-[11px] font-medium leading-tight text-muted">Dokumen</dt>
                <dd className="tnum mt-1 text-[20px] font-semibold leading-none text-ink">{overview?.documents ?? "—"}</dd>
              </div>
              <div className="flex flex-col bg-card px-3 py-3">
                <dt className="min-h-[26px] text-[11px] font-medium leading-tight text-muted">Jurnal posted</dt>
                <dd className="tnum mt-1 text-[20px] font-semibold leading-none text-ink">{overview?.posted ?? "—"}</dd>
              </div>
              <div className="flex flex-col bg-card px-3 py-3">
                <dt className="min-h-[26px] text-[11px] font-medium leading-tight text-muted">Draf menunggu</dt>
                <dd className="tnum mt-1 text-[20px] font-semibold leading-none text-amber-ink">{overview?.pending_count ?? "—"}</dd>
              </div>
            </dl>
            <ul className="mt-4 space-y-2 border-t border-line pt-3.5 text-[12px] leading-snug text-ink-soft">
              <li className="flex items-start gap-2">
                <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" strokeWidth={2.1} />
                Draf yang belum disetujui tidak ikut dihitung.
              </li>
              <li className="flex items-start gap-2">
                <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" strokeWidth={2.1} />
                Pembatalan dihitung netral lewat jurnal balik, bukan dengan menghapus.
              </li>
              <li className="flex items-start gap-2">
                <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" strokeWidth={2.1} />
                Bila data belum ada, jawabannya memang “belum ada”.
              </li>
            </ul>
          </Card>

          <Card className="p-5 sm:p-6">
            <SectionTitle>Cara menjawab</SectionTitle>
            <ul className="mt-3.5 space-y-3.5">
              {HOW_IT_WORKS.map((h, i) => (
                <li key={h.title} className="flex items-start gap-2.5">
                  <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-forest/15 bg-lime-soft font-mono text-[11px] font-semibold text-forest">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
                      <Icon name={h.icon} className="h-3.5 w-3.5 text-forest" />
                      {h.title}
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted">{h.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3.5 rounded-lg border border-line bg-paper/50 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted">
              Ingin mencoba angka lain? Masukkan dokumen baru di AI Box, jalankan agen, lalu setujui di Persetujuan — buku
              besar langsung ikut berubah.
            </div>
          </Card>
        </div>
      </div>

      <JournalDrawer journalId={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}
