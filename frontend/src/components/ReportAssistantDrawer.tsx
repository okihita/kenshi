"use client";

import { useRef, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { Icon } from "./icons";
import { Badge, Drawer, cx } from "./ui";
import AssistantAvatar from "./AssistantAvatar";
import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from "./shadcn/attachment";
import { Bubble, BubbleContent, BubbleGroup } from "./shadcn/bubble";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "./shadcn/input-group";
import { Marker, MarkerContent, MarkerIcon } from "./shadcn/marker";
import { Message, MessageContent, MessageHeader } from "./shadcn/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "./shadcn/message-scroller";
import { Spinner } from "./shadcn/spinner";
import { sendJSON, type FinancialStatements, type ReportQuestionResult, type StatementId } from "@/lib/api";
import { refineGroundedAnswer } from "@/lib/llm";
import { notifyDataChanged } from "@/lib/hooks";

type Citation = ReportQuestionResult["citations"][number];

interface ReportChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  intent?: string;
  citations?: Citation[];
  disclaimer?: string;
  error?: boolean;
  provider?: "commandcode";
  model?: string;
}

const SUGGESTIONS = [
  "Kenapa laba periode ini berubah?",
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

  const hasUserMessage = messages.some((m) => m.role === "user");

  const ask = async (raw: string) => {
    const q = raw.trim();
    if (!q || sending) return;
    setInput("");
    const userId = nextId.current++;
    setMessages((prev) => [...prev, { id: userId, role: "user", text: q }]);
    setSending(true);
    try {
      const res = await sendJSON<ReportQuestionResult>("/api/compliance/ask", "POST", { question: q });
      notifyDataChanged();
      const refined = await refineGroundedAnswer({
        mode: "report",
        question: q,
        official: res.answer,
        details: { intent: res.intent, citations: res.citations, disclaimer: res.disclaimer },
      });
      setMessages((prev) => [
        ...prev,
        {
          id: nextId.current++,
          role: "assistant",
          text: refined?.answer ?? res.answer,
          intent: res.intent,
          citations: res.citations,
          disclaimer: res.disclaimer,
          provider: refined?.provider,
          model: refined?.model,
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
      <div className="flex h-[min(72vh,620px)] min-h-[420px] flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral" icon="shield">
            Konteks: laporan {statements.period.label}
          </Badge>
          <Badge tone="sky" icon="lock">
            Hanya data posted
          </Badge>
        </div>

        <div className="relative mt-4 min-h-0 flex-1">
          <MessageScrollerProvider autoScroll>
            <MessageScroller className="min-h-0">
              <MessageScrollerViewport aria-label="Riwayat pertanyaan tentang laporan">
                <MessageScrollerContent className="gap-4 px-1 py-1 pr-2">
                  {messages.map((m) =>
                    m.role === "user" ? (
                      <MessageScrollerItem key={m.id} messageId={String(m.id)} scrollAnchor>
                        <Message align="end">
                          <MessageContent>
                            <Bubble align="end">
                              <BubbleContent className="rounded-lg rounded-br-sm px-3.5 py-2.5 text-[13px] leading-relaxed">
                                {m.text}
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    ) : (
                      <MessageScrollerItem key={m.id} messageId={String(m.id)}>
                        <Message align="start">
                          <AssistantAvatar size="sm" error={m.error} className="mt-0.5" />
                          <MessageContent className="gap-2">
                            <MessageHeader className="gap-2 px-0 text-[12px] font-normal">
                              <span className="font-semibold text-ink">Asisten</span>
                              {m.intent ? (
                                <Badge tone="sky">{INTENT_LABEL[m.intent] ?? m.intent}</Badge>
                              ) : null}
                              {m.provider === "commandcode" ? (
                                <span
                                  title={
                                    m.model
                                      ? `Dijawab dengan Command Code · ${m.model}`
                                      : "Dijawab dengan Command Code"
                                  }
                                >
                                  <Badge tone="violet">Command Code</Badge>
                                </span>
                              ) : null}
                            </MessageHeader>

                            <Bubble
                              variant={m.error ? "destructive" : "outline"}
                              className="max-w-full"
                            >
                              <BubbleContent
                                className={cx(
                                  "rounded-lg rounded-tl-sm px-3.5 py-3 text-[13px] leading-relaxed",
                                  m.error ? "border-rust-line" : "border-line text-ink",
                                )}
                              >
                                <p className="whitespace-pre-wrap">{m.text}</p>
                                {m.citations && m.citations.length > 0 ? (
                                  <div className="mt-3 border-t border-line pt-2.5">
                                    <p className="text-[11px] font-semibold text-muted">Sumber di laporan</p>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                      {m.citations.map((c, i) => (
                                        <Attachment
                                          key={`${c.label}-${i}`}
                                          size="xs"
                                          className="max-w-full border-line bg-card hover:border-forest/35"
                                        >
                                          <AttachmentMedia>
                                            <Icon
                                              name={c.journal_id ? "file-text" : c.page ? "arrow-right" : "book"}
                                              className="size-3.5 shrink-0 text-forest"
                                            />
                                          </AttachmentMedia>
                                          <AttachmentContent>
                                            <AttachmentTitle className="max-w-[180px] text-[11.5px] font-medium text-ink">
                                              {c.label}
                                            </AttachmentTitle>
                                            {c.detail ? (
                                              <AttachmentDescription className="max-w-[180px] text-[10.5px]">
                                                {c.detail}
                                              </AttachmentDescription>
                                            ) : null}
                                          </AttachmentContent>
                                          <AttachmentTrigger
                                            onClick={() => handleCitation(c)}
                                            aria-label={`Buka sumber ${c.label}`}
                                            title={c.detail ?? c.label}
                                          />
                                        </Attachment>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}
                              </BubbleContent>
                            </Bubble>

                            {m.disclaimer ? (
                              <Marker className="min-h-0 gap-1.5 text-[10.5px] leading-relaxed text-muted">
                                <MarkerIcon className="h-3 w-3">
                                  <Icon name="lock" className="size-3 shrink-0" />
                                </MarkerIcon>
                                <MarkerContent>{m.disclaimer}</MarkerContent>
                              </Marker>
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
                        <MarkerContent>Menghitung dari laporan…</MarkerContent>
                      </Marker>
                    </MessageScrollerItem>
                  ) : null}

                  {!hasUserMessage && !sending ? (
                    <MessageScrollerItem>
                      <BubbleGroup className="flex-row flex-wrap items-start gap-2">
                        {SUGGESTIONS.map((q) => (
                          <Bubble key={q} variant="outline" align="start">
                            <BubbleContent
                              asChild
                              className="cursor-pointer rounded-lg px-3 py-2 text-[12px] text-ink-soft transition-colors active:translate-y-px"
                            >
                              <button type="button" onClick={() => void ask(q)}>
                                {q}
                                <Icon
                                  name="arrow-up-right"
                                  className="ml-1.5 inline size-3.5 align-[-2px] text-muted"
                                />
                              </button>
                            </BubbleContent>
                          </Bubble>
                        ))}
                      </BubbleGroup>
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
        </div>

        <div className="mt-4 border-t border-line pt-3.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
            className="w-full"
          >
            <InputGroup className="h-auto items-end rounded-xl border-line-strong bg-card shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] has-[[data-slot=input-group-control]:focus-visible]:border-forest/50 has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-forest/15">
              <InputGroupTextarea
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
                className="max-h-28 min-h-[44px] flex-1 resize-none text-[13px]"
              />
              <InputGroupAddon align="inline-end" className="mr-0 self-end p-1">
                <InputGroupButton
                  type="submit"
                  variant="default"
                  size="icon-sm"
                  disabled={!input.trim() || sending}
                  aria-label="Kirim pertanyaan tentang laporan"
                  title="Tanya"
                  className="size-9 rounded-lg border border-forest-deep/70 bg-forest p-0 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_1.5px_rgba(8,28,47,0.35)] hover:bg-[#173a5a] active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] [&_svg]:size-4"
                >
                  {sending ? (
                    <Spinner aria-hidden="true" className="size-4 text-white" />
                  ) : (
                    <ArrowUpIcon />
                  )}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </form>
          <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-muted">
            <Icon name="lock" className="size-3" />
            Enter untuk kirim · Shift+Enter baris baru · jawaban hanya dari laporan periode ini
          </p>
        </div>
      </div>
    </Drawer>
  );
}
