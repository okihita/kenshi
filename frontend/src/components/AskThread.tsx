"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { Icon } from "@/components/icons";
import { Badge, Kicker } from "@/components/ui";
import AssistantAvatar from "@/components/AssistantAvatar";
import { Attachment, AttachmentContent, AttachmentTitle, AttachmentTrigger } from "@/components/shadcn/attachment";
import { Bubble, BubbleContent } from "@/components/shadcn/bubble";
import { Button } from "@/components/shadcn/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/shadcn/input-group";
import { Marker, MarkerContent, MarkerIcon } from "@/components/shadcn/marker";
import { Message, MessageContent, MessageHeader } from "@/components/shadcn/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/shadcn/message-scroller";
import { Spinner } from "@/components/shadcn/spinner";
import { formatIDR } from "@/lib/format";
import { intentLabel } from "@/lib/labels";
import type { AssistantMessage } from "./AssistantProvider";

/**
 * The single grounded-assistant thread body, built on shadcn/ui chat
 * primitives (MessageScroller, Message, Bubble, Marker, Attachment,
 * InputGroup, Spinner). Hosted by the /ask page (variant "page") and by the
 * global right-side panel (variant "panel"). Both use the same thread state
 * from AssistantProvider.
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
  const [input, setInput] = useState("");
  const hasUserMessages = messages.some((m) => m.role === "user");
  const avatarSize = compact ? "sm" : "md";

  const submit = () => {
    const q = input.trim();
    if (!q || sending) return;
    setInput("");
    onAsk(q);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Messages */}
      <MessageScrollerProvider autoScroll>
        <MessageScroller className="min-h-0 flex-1">
          <MessageScrollerViewport aria-label="Riwayat percakapan Tanya buku">
            <MessageScrollerContent className={compact ? "gap-5 px-4 py-4" : "gap-6 px-4 py-5 sm:px-6"}>
              {messages.map((m) =>
                m.role === "user" ? (
                  <MessageScrollerItem key={m.id} messageId={String(m.id)} scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble align="end">
                          <BubbleContent className="rounded-lg rounded-br-sm px-3.5 py-2.5 text-[13.5px] leading-relaxed">
                            {m.text}
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ) : (
                  <MessageScrollerItem key={m.id} messageId={String(m.id)}>
                    <Message align="start">
                      <AssistantAvatar size={avatarSize} error={m.error} className="mt-0.5" />
                      <MessageContent className="gap-2">
                        <MessageHeader className="gap-2 px-0 text-[12px] font-normal">
                          <span className="font-semibold text-ink">Asisten</span>
                          {m.intent ? <Badge tone="sky">{intentLabel(m.intent)}</Badge> : null}
                        </MessageHeader>

                        {m.error ? (
                          <div className="rounded-lg border border-rust-line bg-rust-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-rust-ink">
                            <FormattedText text={m.text} />
                          </div>
                        ) : (
                          <div className="space-y-2 text-[13px] leading-[1.6] text-ink sm:text-[13.5px]">
                            <FormattedText text={m.text} />
                          </div>
                        )}

                        {!m.error && m.scopeLabel ? (
                          <p className="text-[10.5px] leading-snug text-muted">{m.scopeLabel}</p>
                        ) : null}

                        {m.sources && m.sources.length > 0 ? (
                          <div className="flex flex-col gap-1.5">
                            <Kicker className="text-[10px]">Sumber jurnal</Kicker>
                            <div className="flex flex-wrap gap-2">
                              {m.sources.map((s, i) => (
                                <Attachment
                                  key={`${s.journal_id}-${i}`}
                                  size="xs"
                                  className="max-w-full border-line bg-card hover:border-forest/35"
                                >
                                  <AttachmentContent className="flex flex-row items-center gap-2">
                                    <AttachmentTitle className="shrink-0 font-mono text-[10.5px] font-semibold text-forest">
                                      {s.journal_id}
                                    </AttachmentTitle>
                                    <span className="max-w-[170px] truncate text-[11.5px] text-ink-soft">{s.label}</span>
                                    <span className="tnum shrink-0 text-[11.5px] text-muted">{formatIDR(s.amount)}</span>
                                    <Icon name="chevron-right" className="size-3 shrink-0 text-muted/55" />
                                  </AttachmentContent>
                                  <AttachmentTrigger
                                    onClick={() => onOpenJournal(s.journal_id)}
                                    aria-label={`Buka jurnal ${s.journal_id}`}
                                    title="Buka jurnal sumber"
                                  />
                                </Attachment>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {m.actions && m.actions.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {m.actions.map((a) => (
                              <Button
                                key={`${a.href}-${a.label}`}
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-auto gap-1.5 rounded-md border-line-strong bg-card px-2.5 py-1.5 text-[11.5px] font-medium text-ink shadow-[0_1px_2px_rgba(13,33,55,0.06)] hover:border-forest/40 hover:bg-paper"
                              >
                                <Link href={a.href}>
                                  {a.label}
                                  <Icon name="arrow-right" className="size-3 text-forest" />
                                </Link>
                              </Button>
                            ))}
                          </div>
                        ) : null}
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ),
              )}

              {sending ? (
                <MessageScrollerItem>
                  <Marker role="status" className="min-h-0 gap-2 text-[12.5px] text-muted">
                    <MarkerIcon>
                      <Spinner aria-hidden="true" className="size-3.5 text-forest" />
                    </MarkerIcon>
                    <MarkerContent>Menghitung dari buku besar…</MarkerContent>
                  </Marker>
                </MessageScrollerItem>
              ) : null}

              {!sending && !hasUserMessages && suggestions.length > 0 ? (
                <MessageScrollerItem>
                  <div className="space-y-1.5 pt-1">
                    <p className="px-0.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-muted">
                      Contoh pertanyaan
                    </p>
                    <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-paper/45">
                      {suggestions.slice(0, 4).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => onAsk(q)}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-[12.5px] text-ink-soft transition-colors hover:bg-card hover:text-ink"
                        >
                          <span className="min-w-0 truncate">{q}</span>
                          <Icon name="arrow-up-right" className="size-3.5 shrink-0 text-muted/70" />
                        </button>
                      ))}
                    </div>
                  </div>
                </MessageScrollerItem>
              ) : null}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton className="border-line-strong bg-card text-ink shadow-[0_6px_18px_-8px_rgba(8,28,47,0.35)]">
            <ArrowDownIcon className="size-4" />
            <span className="sr-only">Gulir ke pesan terbaru</span>
          </MessageScrollerButton>
        </MessageScroller>
      </MessageScrollerProvider>

      {/* Composer */}
      <div className="border-t border-line bg-card px-3.5 py-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="w-full"
        >
          <InputGroup className="h-auto items-end rounded-xl border border-line-strong bg-paper/45 shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-forest/55 has-[[data-slot=input-group-control]:focus-visible]:bg-card has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-forest/15">
            <InputGroupTextarea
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
              placeholder="Tanya angka bisnis Anda…"
              aria-label="Tulis pertanyaan"
              className="max-h-32 min-h-[42px] flex-1 resize-none text-[13px]"
            />
            <InputGroupAddon align="inline-end" className="mr-0 self-end p-1">
              <InputGroupButton
                type="submit"
                variant="default"
                size="icon-sm"
                disabled={!input.trim() || sending}
                aria-label="Kirim pertanyaan"
                title="Kirim"
                className="size-8 rounded-lg border-0 bg-forest p-0 text-white shadow-none transition-colors hover:bg-[#173a5a] disabled:opacity-40 [&_svg]:size-4"
              >
                {sending ? (
                  <Spinner aria-hidden="true" className="size-3.5 text-white" />
                ) : (
                  <ArrowUpIcon />
                )}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </form>
        <p className="mt-1.5 text-center text-[10.5px] text-muted">
          Enter kirim · Shift+Enter baris baru
        </p>
      </div>
    </div>
  );
}

/**
 * Safe, zero-dependency markdown renderer for assistant messages.
 * Supports paragraphs, unordered/ordered lists, **bold**, *italic*, and `code`.
 * Normalizes any stray em/en dashes to clean punctuation.
 */
function FormattedText({ text }: { text: string }) {
  const clean = text.replace(/\s*[—–]\s*/g, ", ");
  const rawLines = clean.split("\n");
  const blocks: Array<{ kind: "p" | "ul" | "ol"; items: string[] }> = [];

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) {
      if (blocks.length > 0 && blocks[blocks.length - 1].kind !== "p") {
        // break list
      }
      blocks.push({ kind: "p", items: [] });
      continue;
    }
    const ulMatch = line.match(/^(?:[-*•])\s+(.*)$/);
    if (ulMatch) {
      const last = blocks[blocks.length - 1];
      if (last && last.kind === "ul") last.items.push(ulMatch[1]);
      else blocks.push({ kind: "ul", items: [ulMatch[1]] });
      continue;
    }
    const olMatch = line.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      const last = blocks[blocks.length - 1];
      if (last && last.kind === "ol") last.items.push(olMatch[1]);
      else blocks.push({ kind: "ol", items: [olMatch[1]] });
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.kind === "p" && last.items.length > 0) {
      last.items.push(line);
    } else if (last && last.kind === "p" && last.items.length === 0) {
      last.items.push(line);
    } else {
      blocks.push({ kind: "p", items: [line] });
    }
  }

  const nonEmpty = blocks.filter((b) => b.items.length > 0);
  if (nonEmpty.length === 0) return null;

  return (
    <>
      {nonEmpty.map((block, bi) => {
        if (block.kind === "ul") {
          return (
            <ul key={bi} className="list-disc space-y-1 pl-4 marker:text-muted">
              {block.items.map((item, ii) => (
                <li key={ii}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.kind === "ol") {
          return (
            <ol key={bi} className="list-decimal space-y-1 pl-4 marker:text-muted">
              {block.items.map((item, ii) => (
                <li key={ii}>{renderInline(item)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={bi}>
            {block.items.map((line, li) => (
              <span key={li}>
                {li > 0 ? <br /> : null}
                {renderInline(line)}
              </span>
            ))}
          </p>
        );
      })}
    </>
  );
}

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g);
  return tokens.map((tok, i) => {
    if (!tok) return null;
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={i} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded border border-line bg-paper px-1 py-px font-mono text-[11.5px] text-ink-soft"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{tok}</span>;
  });
}
