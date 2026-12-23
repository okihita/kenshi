"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  Kicker,
  PageHeader,
  SectionTitle,
  cx,
} from "@/components/ui";
import { JournalDrawer } from "@/components/JournalDetail";
import FoldSend from "@/components/reactbits/FoldSend";
import { formatIDR } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import { intentLabel } from "@/lib/labels";
import { sendJSON, type AnswerSource, type AskResult, type Overview } from "@/lib/api";

interface Message {
  id: number;
  role: "user" | "assistant";
  text: string;
  intent?: string;
  sources?: AnswerSource[];
  animate?: boolean;
  error?: boolean;
}

const PROMPTS: Array<{ q: string; tag: string; icon: IconName }> = [
  { q: "Kenapa margin November turun?", tag: "Margin", icon: "trending-down" },
  { q: "Ke mana uang pergi bulan ini?", tag: "Pengeluaran", icon: "wallet" },
  { q: "Berapa laba bersih November?", tag: "Laba", icon: "trending-up" },
  { q: "Berapa penjualan bulan ini?", tag: "Penjualan", icon: "receipt" },
  { q: "Berapa saldo kas dan bank?", tag: "Kas", icon: "bank" },
  { q: "Berapa pajak bulan ini?", tag: "PPN", icon: "shield" },
];

const HOW_IT_WORKS: Array<{ icon: IconName; title: string; body: string }> = [
  { icon: "book", title: "Dihitung dari buku besar", body: "Hanya jurnal berstatus posted yang dihitung — draf yang belum disetujui tidak ikut." },
  { icon: "shield", title: "Tanpa angka karangan", body: "Kalau datanya belum ada, jawabannya ya “belum ada”, lengkap dengan alasannya." },
  { icon: "file-text", title: "Selalu ada sumbernya", body: "Setiap jawaban menyebut ID jurnal yang bisa Anda buka dan periksa sendiri." },
];

const GREETING =
  "Tanya apa saja tentang pembukuan CV Kopi Lereng Merbabu. Jawaban dihitung ulang dari jurnal yang sudah diposting — draf yang belum disetujui tidak ikut dihitung, dan setiap angka menyebut sumbernya.";

export default function AskPage() {
  const nextId = useRef(1);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<Message[]>(() => [
    { id: nextId.current++, role: "assistant", text: GREETING },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const { data: overview } = useApi<Overview>("/api/overview");

  const ask = useCallback(
    async (question: string) => {
      const q = question.trim();
      if (!q || sending) return;
      setInput("");
      const userId = nextId.current++;
      setMessages((prev) => [...prev, { id: userId, role: "user", text: q }]);
      setSending(true);
      try {
        const res = await sendJSON<AskResult>("/api/ask", "POST", { question: q });
        const id = nextId.current++;
        setMessages((prev) => [
          ...prev,
          { id, role: "assistant", text: res.answer, intent: res.intent, sources: res.sources, animate: true },
        ]);
        setSending(false);
      } catch (e) {
        const id = nextId.current++;
        setMessages((prev) => [
          ...prev,
          {
            id,
            role: "assistant",
            text: `Maaf, pertanyaan belum bisa dijawab. ${e instanceof Error ? e.message : "Terjadi kesalahan."}`,
            error: true,
          },
        ]);
        setSending(false);
      }
    },
    [sending],
  );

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

  // Keep the conversation scrolled to the newest message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  const resetChat = () => {
    setMessages([{ id: nextId.current++, role: "assistant", text: GREETING }]);
    setInput("");
  };

  const submit = () => {
    if (!input.trim() || sending) return;
    void ask(input);
  };

  const hasUserMessages = messages.length > 1;

  return (
    <div>
      <PageHeader
        title="Tanya buku"
        description="Jawaban dihitung ulang dari jurnal yang sudah diposting, lalu dikutipkan sumbernya. Tidak ada tebakan — kalau datanya belum ada, Kenshi bilang belum ada."
      />

      <div className="grid grid-cols-12 gap-4">
        {/* ----------------------------------------------------------- Chat */}
        <Card className="col-span-12 flex h-[68vh] min-h-[540px] flex-col overflow-hidden sm:h-[660px] xl:col-span-8">
          {/* Chat header */}
          <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-forest font-mono text-[13px] font-semibold text-lime">
              K
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold leading-tight text-ink">Kenshi · Asisten buku besar</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-mint-ink" />
                Terhubung ke jurnal yang sudah diposting
              </p>
            </div>
            {hasUserMessages ? (
              <Button variant="ghost" size="sm" icon="refresh" onClick={resetChat} disabled={sending}>
                Percakapan baru
              </Button>
            ) : null}
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[86%] rounded-lg rounded-br-sm bg-forest px-3.5 py-2.5 text-[13.5px] leading-relaxed text-white">
                    {m.text}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="flex items-start gap-3">
                  <span
                    className={cx(
                      "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[13px] font-semibold",
                      m.error ? "bg-rust-soft text-rust-ink" : "bg-forest text-lime",
                    )}
                  >
                    {m.error ? <Icon name="alert" className="h-4 w-4" /> : "K"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] font-semibold text-ink">Kenshi</span>
                      {m.intent ? <Badge tone="sky">{intentLabel(m.intent)}</Badge> : null}
                    </div>
                    <div
                      className={cx(
                        "mt-1.5 inline-block rounded-lg rounded-tl-sm border px-3.5 py-3 text-[13.5px] leading-relaxed",
                        m.error
                          ? "border-rust-line bg-rust-soft text-rust-ink"
                          : "border-line bg-paper/60 text-ink",
                      )}
                    >
                      <p className="whitespace-pre-line">
                        <StreamText text={m.text} animate={Boolean(m.animate)} />
                      </p>
                    </div>

                    {m.sources && m.sources.length > 0 ? (
                      <div className="mt-3">
                        <Kicker className="text-[10px]">Sumber jurnal</Kicker>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {m.sources.map((s, i) => (
                            <button
                              key={`${s.journal_id}-${i}`}
                              type="button"
                              onClick={() => setDetailId(s.journal_id)}
                              className="group inline-flex max-w-full cursor-pointer items-center gap-2 rounded-md border border-line bg-card px-2.5 py-1.5 text-[11.5px] transition-colors hover:border-forest/35 hover:bg-paper active:translate-y-px"
                              title="Buka jurnal sumber"
                            >
                              <span className="font-mono text-[10.5px] font-semibold text-forest">{s.journal_id}</span>
                              <span className="max-w-[170px] truncate text-ink-soft">{s.label}</span>
                              <span className="tnum shrink-0 text-muted">{formatIDR(s.amount)}</span>
                              <Icon name="chevron-right" className="h-3 w-3 text-muted/55 transition-colors group-hover:text-forest" />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ),
            )}

            {sending ? (
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-forest font-mono text-[13px] font-semibold text-lime">
                  K
                </span>
                <div className="min-w-0">
                  <span className="text-[12px] font-semibold text-ink">Kenshi</span>
                  <div className="mt-1.5 inline-flex items-center gap-2 rounded-lg rounded-tl-sm border border-line bg-paper/60 px-3.5 py-3">
                    <span className="flex items-center gap-1">
                      {[0, 1, 2].map((i) => (
                        <span
                          key={i}
                          className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-forest"
                          style={{ animationDelay: `${i * 220}ms` }}
                        />
                      ))}
                    </span>
                    <span className="text-[12.5px] text-muted">Menghitung dari buku besar…</span>
                  </div>
                </div>
              </div>
            ) : null}

            {!sending && !hasUserMessages ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {PROMPTS.slice(0, 4).map((p) => (
                  <button
                    key={p.q}
                    type="button"
                    onClick={() => void ask(p.q)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-[12px] text-ink-soft transition-colors hover:border-forest/30 hover:bg-paper active:translate-y-px"
                  >
                    {p.q}
                    <Icon name="arrow-up-right" className="h-3.5 w-3.5 text-muted" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Composer */}
          <div className="border-t border-line bg-paper/45 px-3 py-3 sm:px-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
              className="flex items-end gap-2"
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={1}
                placeholder="Tanya apa saja tentang angka bisnis Anda…"
                aria-label="Tulis pertanyaan"
                className="max-h-32 min-h-[44px] flex-1 resize-none rounded-lg border border-line-strong bg-card px-3 py-2.5 text-[13.5px] leading-relaxed text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] placeholder:text-muted/60 focus:border-forest/50 focus:outline-none focus:ring-2 focus:ring-forest/15"
              />
              <FoldSend
                label="Kirim"
                pendingLabel="Menghitung"
                successLabel="Terjawab"
                retryLabel="Ulangi"
                failedLabel="Gagal mengirim"
                width={108}
                height={44}
                radius={8}
                background="#0f2c46"
                color="#ffffff"
                successColor="#157a5e"
                errorColor="#b02a1c"
                disabled={!input.trim() || sending}
                onSend={async () => {
                  await ask(input);
                }}
              />
            </form>
            <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[10.5px] text-muted">
              <Icon name="lock" className="h-3 w-3" />
              Enter untuk kirim · Shift+Enter baris baru · Jawaban hanya dari jurnal posted
            </p>
          </div>
        </Card>

        {/* ----------------------------------------------------- Side panel */}
        <div className="col-span-12 space-y-4 xl:col-span-4">
          <Card className="p-5 sm:p-6">
            <SectionTitle aside={<Badge tone="neutral">Hanya jurnal posted</Badge>}>Cakupan data</SectionTitle>
            <p className="mt-1 text-[12px] text-muted">Angka yang boleh dipakai Kenshi saat menjawab.</p>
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
            <SectionTitle>Cara Kenshi menjawab</SectionTitle>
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

/**
 * Reveals an answer progressively like a streaming response. Uses pure CSS
 * word-by-word animation (no timers): readers/tests see the complete text
 * immediately, and reduced-motion users get the whole answer at once.
 */
function StreamText({ text, animate }: { text: string; animate: boolean }) {
  if (!animate) return <>{text}</>;
  const parts = text.split(/(\s+)/);
  const words = parts.filter((p) => p.trim() !== "").length || 1;
  const total = Math.min(1700, Math.max(420, words * 26));
  let wordIndex = 0;
  return (
    <>
      {parts.map((part, i) => {
        if (part.trim() === "") return <span key={i}>{part}</span>;
        const delay = Math.round((wordIndex++ / words) * total);
        return (
          <span key={i} className="animate-word-in" style={{ animationDelay: `${delay}ms` }}>
            {part}
          </span>
        );
      })}
    </>
  );
}
