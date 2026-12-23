"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Kicker, cx } from "@/components/ui";
import FoldSend from "@/components/reactbits/FoldSend";
import { formatIDR } from "@/lib/format";
import { intentLabel } from "@/lib/labels";
import type { AssistantMessage } from "./AssistantProvider";

/**
 * The single grounded-assistant thread body: messages, citation chips, action
 * links, suggestions and the composer. Hosted by the /ask page (variant
 * "page") and by the global right-side panel (variant "panel"). Both use the
 * same thread state from AssistantProvider.
 */
export default function AskThread({
  messages,
  sending,
  suggestions,
  onAsk,
  onOpenJournal,
  variant = "page",
}: {
  messages: AssistantMessage[];
  sending: boolean;
  suggestions: string[];
  onAsk: (question: string) => void;
  onOpenJournal: (journalId: string) => void;
  variant?: "page" | "panel";
}) {
  const compact = variant === "panel";
  const scrollRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState("");
  const hasUserMessages = messages.some((m) => m.role === "user");

  // Keep the conversation scrolled to the newest message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  const submit = () => {
    const q = input.trim();
    if (!q || sending) return;
    setInput("");
    onAsk(q);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Messages */}
      <div
        ref={scrollRef}
        className={cx("flex-1 space-y-6 overflow-y-auto", compact ? "px-4 py-4" : "px-4 py-5 sm:px-6")}
      >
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
                  "mt-0.5 flex shrink-0 items-center justify-center rounded-md",
                  compact ? "h-7 w-7" : "h-8 w-8",
                  m.error ? "bg-rust-soft text-rust-ink" : "bg-forest text-lime",
                )}
                aria-hidden="true"
              >
                {m.error ? (
                  <Icon name="alert" className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
                ) : (
                  <Icon name="book" className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-semibold text-ink">Asisten</span>
                  {m.intent ? <Badge tone="sky">{intentLabel(m.intent)}</Badge> : null}
                </div>
                <div
                  className={cx(
                    "mt-1.5 inline-block rounded-lg rounded-tl-sm border px-3.5 py-3 text-[13px] leading-relaxed sm:text-[13.5px]",
                    m.error
                      ? "border-rust-line bg-rust-soft text-rust-ink"
                      : "border-line bg-paper/60 text-ink",
                  )}
                >
                  <p className="whitespace-pre-line">
                    <StreamText text={m.text} animate={Boolean(m.animate)} />
                  </p>
                </div>

                {!m.error && m.scopeLabel ? (
                  <p className="mt-1.5 flex items-center gap-1.5 text-[10.5px] leading-snug text-muted">
                    <Icon name="lock" className="h-3 w-3 shrink-0" />
                    {m.scopeLabel}
                  </p>
                ) : null}

                {m.sources && m.sources.length > 0 ? (
                  <div className="mt-3">
                    <Kicker className="text-[10px]">Sumber jurnal</Kicker>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {m.sources.map((s, i) => (
                        <button
                          key={`${s.journal_id}-${i}`}
                          type="button"
                          onClick={() => onOpenJournal(s.journal_id)}
                          className="group inline-flex max-w-full cursor-pointer items-center gap-2 rounded-md border border-line bg-card px-2.5 py-1.5 text-[11.5px] transition-colors hover:border-forest/35 hover:bg-paper active:translate-y-px"
                          title="Buka jurnal sumber"
                        >
                          <span className="font-mono text-[10.5px] font-semibold text-forest">{s.journal_id}</span>
                          <span className="max-w-[170px] truncate text-ink-soft">{s.label}</span>
                          <span className="tnum shrink-0 text-muted">{formatIDR(s.amount)}</span>
                          <Icon
                            name="chevron-right"
                            className="h-3 w-3 text-muted/55 transition-colors group-hover:text-forest"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {m.actions && m.actions.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {m.actions.map((a) => (
                      <Link
                        key={`${a.href}-${a.label}`}
                        href={a.href}
                        className="inline-flex items-center gap-1.5 rounded-md border border-line-strong bg-card px-2.5 py-1.5 text-[11.5px] font-medium text-ink shadow-[0_1px_2px_rgba(13,33,55,0.06)] transition-colors hover:border-forest/40 hover:bg-paper active:translate-y-px"
                      >
                        {a.label}
                        <Icon name="arrow-right" className="h-3 w-3 text-forest" />
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ),
        )}

        {sending ? (
          <div className="flex items-start gap-3">
            <span
              className={cx(
                "mt-0.5 flex shrink-0 items-center justify-center rounded-md bg-forest text-lime",
                compact ? "h-7 w-7" : "h-8 w-8",
              )}
              aria-hidden="true"
            >
              <Icon name="book" className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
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
                <span className="text-[12.5px] text-muted">Menghitung dari buku besar…</span>
              </div>
            </div>
          </div>
        ) : null}

        {!sending && !hasUserMessages && suggestions.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {suggestions.slice(0, 4).map((q) => (
              <SuggestionChip key={q} onClick={() => onAsk(q)}>
                {q}
              </SuggestionChip>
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
            autoFocus={compact}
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
              const q = input.trim();
              if (!q || sending) return;
              setInput("");
              onAsk(q);
            }}
          />
        </form>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[10.5px] text-muted">
          <Icon name="lock" className="h-3 w-3" />
          Enter untuk kirim · Shift+Enter baris baru · Jawaban hanya dari jurnal posted
        </p>
      </div>
    </div>
  );
}

function SuggestionChip({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-[12px] text-ink-soft transition-colors hover:border-forest/30 hover:bg-paper active:translate-y-px"
    >
      {children}
      <Icon name="arrow-up-right" className="h-3.5 w-3.5 text-muted" />
    </button>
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
