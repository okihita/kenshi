"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { Badge, Drawer, cx } from "./ui";
import FoldSend from "./reactbits/FoldSend";
import { sendJSON, type FinancialStatements, type ReportQuestionResult, type StatementId } from "@/lib/api";

type Citation = ReportQuestionResult["citations"][number];

interface ReportChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  intent?: string;
  citations?: Citation[];
  disclaimer?: string;
  error?: boolean;
}

const SUGGESTIONS = [
  "Kenapa laba November turun?",
  "Bagaimana posisi kas?",
  "Apa yang perlu saya konfirmasi?",
];

const INTENT_LABEL: Record<string, string> = {
  margin: "Laba rugi",
  cash: "Kas",
  disclosures: "Catatan",
  tax: "Pajak",
  equity: "Ekuitas",
  position: "Posisi keuangan",
  unknown: "Di luar data",
};

export default function ReportAssistantDrawer({
  open,
  onClose,
  statements,
  onSelectTab,
  onOpenJournal,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  statements: FinancialStatements;
  onSelectTab: (id: StatementId) => void;
  onOpenJournal: (id: string) => void;
  onNavigate: (href: string) => void;
}) {
  const nextId = useRef(1);
  const [messages, setMessages] = useState<ReportChatMessage[]>([
    {
      id: 0,
      role: "assistant",
      text: `Tanya tentang laporan ${statements.framework_label} periode ${statements.period.label}. Jawaban dihitung dari laporan ini dan menyebut baris atau jurnal sumbernya — saya tidak mengubah angka.`,
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const hasUserMessage = messages.some((m) => m.role === "user");

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open, sending]);

  const ask = async (raw: string) => {
    const q = raw.trim();
    if (!q || sending) return;
    setInput("");
    const userId = nextId.current++;
    setMessages((prev) => [...prev, { id: userId, role: "user", text: q }]);
    setSending(true);
    try {
      const res = await sendJSON<ReportQuestionResult>("/api/compliance/ask", "POST", { question: q });
      setMessages((prev) => [
        ...prev,
        {
          id: nextId.current++,
          role: "assistant",
          text: res.answer,
          intent: res.intent,
          citations: res.citations,
          disclaimer: res.disclaimer,
        },
      ]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId.current++,
          role: "assistant",
          text: e instanceof Error ? e.message : "Gagal menghitung jawaban dari laporan.",
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleCitation = (c: Citation) => {
    if (c.journal_id) {
      onOpenJournal(c.journal_id);
      return;
    }
    if (c.page) {
      onNavigate(c.page);
      return;
    }
    if (c.statement_id) onSelectTab(c.statement_id);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Tanya laporan ini"
      subtitle={`${statements.framework_label} · ${statements.period.label} · belum diaudit`}
      footer={
        <p className="w-full text-[10.5px] leading-relaxed text-muted">
          Dihitung dari laporan periode ini. Bukan nasihat pajak, audit, atau hukum. AI tidak mengubah angka atau
          memposting jurnal.
        </p>
      }
    >
      <div className="flex min-h-[420px] flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral" icon="shield">
            Konteks: laporan {statements.period.label}
          </Badge>
          <Badge tone="sky" icon="lock">
            Hanya data posted
          </Badge>
        </div>

        <div ref={scrollRef} className="mt-4 max-h-[44vh] flex-1 space-y-4 overflow-y-auto pr-1">
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[86%] rounded-lg rounded-br-sm bg-forest px-3.5 py-2.5 text-[13px] leading-relaxed text-white">
                  {m.text}
                </div>
              </div>
            ) : (
              <div key={m.id} className="flex items-start gap-3">
                <span
                  className={cx(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
                    m.error ? "bg-rust-soft text-rust-ink" : "bg-forest text-lime",
                  )}
                  aria-hidden="true"
                >
                  {m.error ? <Icon name="alert" className="h-3.5 w-3.5" /> : <Icon name="book" className="h-3.5 w-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-semibold text-ink">Asisten</span>
                    {m.intent ? <Badge tone="sky">{INTENT_LABEL[m.intent] ?? m.intent}</Badge> : null}
                  </div>
                  <div
                    className={cx(
                      "mt-1.5 rounded-lg rounded-tl-sm border px-3.5 py-3 text-[13px] leading-relaxed",
                      m.error ? "border-rust-line bg-rust-soft text-rust-ink" : "border-line bg-paper/60 text-ink",
                    )}
                  >
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    {m.citations && m.citations.length > 0 ? (
                      <div className="mt-3 border-t border-line pt-2.5">
                        <p className="text-[11px] font-semibold text-muted">Sumber di laporan</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {m.citations.map((c, i) => (
                            <button
                              key={`${c.label}-${i}`}
                              type="button"
                              onClick={() => handleCitation(c)}
                              className="group inline-flex max-w-full cursor-pointer items-center gap-2 rounded-md border border-line bg-card px-2.5 py-1.5 text-left text-[11.5px] transition-colors hover:border-forest/35 hover:bg-paper active:translate-y-px"
                            >
                              <Icon
                                name={c.journal_id ? "file-text" : c.page ? "arrow-right" : "book"}
                                className="h-3.5 w-3.5 shrink-0 text-forest"
                              />
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-ink">{c.label}</span>
                                {c.detail ? <span className="block truncate text-[10.5px] text-muted">{c.detail}</span> : null}
                              </span>
                              <Icon name="chevron-right" className="h-3 w-3 shrink-0 text-muted/55" />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                  {m.disclaimer ? (
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">{m.disclaimer}</p>
                  ) : null}
                </div>
              </div>
            ),
          )}

          {sending ? (
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-forest text-lime" aria-hidden="true">
                <Icon name="book" className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <span className="text-[12px] font-semibold text-ink">Asisten</span>
                <div className="mt-1.5 inline-flex items-center gap-2 rounded-lg rounded-tl-sm border border-line bg-paper/60 px-3.5 py-3">
                  <span className="flex items-center gap-1" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-forest"
                        style={{ animationDelay: `${i * 220}ms` }}
                      />
                    ))}
                  </span>
                  <span className="text-[12.5px] text-muted">Menghitung dari laporan…</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {!hasUserMessage && !sending ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {SUGGESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void ask(q)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-[12px] text-ink-soft transition-colors hover:border-forest/30 hover:bg-paper active:translate-y-px"
              >
                {q}
                <Icon name="arrow-up-right" className="h-3.5 w-3.5 text-muted" />
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-4 border-t border-line pt-3.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
            className="flex items-end gap-2"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              rows={1}
              placeholder="Tanya tentang laporan periode ini…"
              aria-label="Tulis pertanyaan tentang laporan"
              className="max-h-28 min-h-[44px] flex-1 resize-none rounded-lg border border-line-strong bg-card px-3 py-2.5 text-[13px] leading-relaxed text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] placeholder:text-muted/60 focus:border-forest/50 focus:outline-none focus:ring-2 focus:ring-forest/15"
            />
            <FoldSend
              label="Tanya"
              pendingLabel="Menghitung"
              successLabel="Terjawab"
              retryLabel="Ulangi"
              failedLabel="Gagal mengirim"
              width={100}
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
          <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-muted">
            <Icon name="lock" className="h-3 w-3" />
            Enter untuk kirim · Shift+Enter baris baru · jawaban hanya dari laporan periode ini
          </p>
        </div>
      </div>
    </Drawer>
  );
}
