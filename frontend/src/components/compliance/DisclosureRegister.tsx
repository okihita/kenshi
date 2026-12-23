"use client";

import { useEffect, useId, useState } from "react";
import { Icon } from "@/components/icons";
import { Badge, Button, Card, ErrorBox, Skeleton, cx } from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { formatDateTime } from "@/lib/format";
import { sendJSON, type Disclosure, type DisclosuresResponse } from "@/lib/api";

const STATUS_META: Record<
  Disclosure["status"],
  { label: string; tone: "mint" | "amber" | "neutral" | "sky"; icon: "check-circle" | "alert" | "clock" | "x" }
> = {
  confirmed: { label: "Terkonfirmasi", tone: "mint", icon: "check-circle" },
  ai_draft: { label: "Draf AI — perlu konfirmasi", tone: "amber", icon: "alert" },
  needs_human: { label: "Perlu dikonfirmasi", tone: "amber", icon: "alert" },
  not_applicable: { label: "Tidak relevan", tone: "neutral", icon: "x" },
};

function originLabel(d: Disclosure): string {
  switch (d.origin) {
    case "ledger":
      return "Dihitung dari buku besar";
    case "ai":
      return "Dikonfirmasi dari draf AI";
    case "human":
      return "Ditulis dan dikonfirmasi manual";
    default:
      return "Template · dikonfirmasi";
  }
}

export default function DisclosureRegister({
  closed,
  focusId,
}: {
  closed: boolean;
  focusId?: string | null;
}) {
  const api = useApi<DisclosuresResponse>("/api/compliance/disclosures");
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    if (!focusId) return;
    const timer = window.setTimeout(() => {
      setExpanded(focusId);
      document.getElementById(`disc-${focusId}`)?.scrollIntoView({ block: "start" });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [focusId, api.data]);

  if (api.error && !api.data) {
    return <ErrorBox message={api.error} onRetry={api.reload} />;
  }
  if (api.loading && !api.data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-[84px] rounded-2xl" />
        <Skeleton className="h-[84px] rounded-2xl" />
        <Skeleton className="h-[84px] rounded-2xl" />
      </div>
    );
  }
  if (!api.data) return null;

  const { disclosures, framework_label, period } = api.data;
  const active = disclosures.filter((d) => d.status !== "not_applicable");
  const confirmed = active.filter((d) => d.status === "confirmed").length;
  const pending = active.filter((d) => d.status === "needs_human" || d.status === "ai_draft").length;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-card px-4 py-3.5 shadow-[0_1px_2px_rgba(13,33,55,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] font-medium text-ink">
            {confirmed} dari {active.length} catatan terkonfirmasi · {framework_label} · {period.label}
          </p>
          <Badge tone={pending > 0 ? "amber" : "mint"} dot>
            {pending > 0 ? `${pending} perlu konfirmasi` : "Semua terkonfirmasi"}
          </Badge>
        </div>
        <p className="mt-1.5 max-w-4xl text-[11.5px] leading-relaxed text-muted">
          Catatan wajib disusun dari fakta buku besar. AI boleh membuat draf, tetapi tidak dapat mengonfirmasi,
          mengubah angka, atau memposting jurnal — keputusan ada di tombol Konfirmasi. Catatan yang sudah dikonfirmasi
          terkunci; perubahan kebijakan terkait akan membukanya kembali.
        </p>
      </div>

      <div className="space-y-3">
        {disclosures.map((d) => (
          <DisclosureCard
            key={`${d.id}-${d.status}-${d.origin}-${d.ai_meta?.generated_at ?? "x"}-${(d.draft ?? d.text ?? "").length}-${d.confirmed_at ?? ""}`}
            disclosure={d}
            open={expanded === d.id}
            closed={closed}
            onToggle={() => setExpanded(expanded === d.id ? null : d.id)}
          />
        ))}
      </div>

      <p className="px-1 text-[11px] leading-relaxed text-muted">
        Semua tindakan (minta draf, konfirmasi, tidak relevan) dicatat di Jejak audit dengan aktor, model draf, dan
        fakta yang dipakai. Data demo ilustratif; bukan nasihat hukum atau pajak.
      </p>
    </div>
  );
}

function DisclosureCard({
  disclosure: d,
  open,
  closed,
  onToggle,
}: {
  disclosure: Disclosure;
  open: boolean;
  closed: boolean;
  onToggle: () => void;
}) {
  const toast = useToast();
  const panelId = useId();
  const textareaId = useId();
  const reasonId = useId();
  const meta = STATUS_META[d.status];

  const [text, setText] = useState(d.draft ?? d.text ?? "");
  const [busy, setBusy] = useState<"draft" | "confirm" | "not-applicable" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");

  const editable = d.status === "needs_human" || d.status === "ai_draft";
  const canAct = editable && !closed && !busy;

  const run = async (
    action: "draft" | "confirm" | "not-applicable",
    body?: Record<string, unknown>,
    successToast?: { title: string; description: string },
  ) => {
    if (busy || closed) return;
    setBusy(action);
    setError(null);
    try {
      await sendJSON<Disclosure>(
        `/api/compliance/disclosures/${encodeURIComponent(d.id)}/${action}`,
        "POST",
        body,
      );
      if (successToast) toast.push({ tone: action === "draft" ? "info" : "success", ...successToast });
      notifyDataChanged();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Tindakan gagal.";
      setError(message);
      toast.push({ tone: "error", title: "Tindakan gagal", description: message });
    } finally {
      setBusy(null);
    }
  };

  const draft = () =>
    run("draft", undefined, {
      title: "Draf AI dibuat",
      description: `${d.ref} ${d.title} masih berstatus draf — periksa, sunting bila perlu, lalu konfirmasi. AI tidak dapat mengonfirmasi sendiri.`,
    });

  const confirm = () =>
    run(
      "confirm",
      { text },
      {
        title: "Catatan dikonfirmasi",
        description: `${d.ref} ${d.title} disimpan sebagai catatan final periode; tercatat di jejak audit.`,
      },
    );

  const markNotApplicable = () => {
    if (reason.trim().length < 5) return;
    void run(
      "not-applicable",
      { reason: reason.trim() },
      {
        title: "Catatan ditandai tidak relevan",
        description: `${d.ref} ${d.title} tidak termasuk catatan periode ini; alasan tersimpan di audit.`,
      },
    );
  };

  return (
    <Card id={`disc-${d.id}`} className="scroll-mt-24 overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-paper/50 active:translate-y-px sm:px-5"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-[10.5px] font-semibold text-muted">{d.ref}</span>
            <span className="text-[13.5px] font-semibold leading-snug text-ink">{d.title}</span>
            <Badge tone={meta.tone} icon={meta.icon}>
              {meta.label}
            </Badge>
          </div>
          <p className="mt-1 text-[11.5px] text-muted">{d.section}</p>
        </div>
        <Icon
          name="chevron-down"
          className={cx("mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")}
        />
      </button>

      {open ? (
        <div id={panelId} className="border-t border-line px-4 pb-4 pt-4 sm:px-5">
          <p className="text-[11.5px] leading-relaxed text-muted">{d.requirement}</p>

          {d.facts.length > 0 ? (
            <div className="mt-3">
              <p className="text-[11px] font-semibold text-muted">Fakta buku besar &amp; kebijakan</p>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {d.facts.map((f, i) => (
                  <li
                    key={`${f}-${i}`}
                    className="rounded-md border border-line bg-paper/50 px-2 py-1 text-[11px] leading-snug text-ink-soft"
                  >
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {d.status === "confirmed" ? (
            <div className="mt-3.5 rounded-lg border border-line bg-paper/50 px-3.5 py-3">
              <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink">{d.text}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/70 pt-2 text-[10.5px] text-muted">
                <span className="flex items-center gap-1">
                  <Icon name="lock" className="h-3 w-3" />
                  {originLabel(d)}
                </span>
                {d.confirmed_by ? (
                  <span>
                    Dikonfirmasi {d.confirmed_by}
                    {d.confirmed_at ? ` · ${formatDateTime(d.confirmed_at)}` : ""}
                  </span>
                ) : null}
              </div>
            </div>
          ) : d.status === "not_applicable" ? (
            <div className="mt-3.5 rounded-lg border border-line bg-paper/50 px-3.5 py-3">
              <p className="text-[12.5px] text-ink-soft">Ditandai tidak relevan untuk periode ini.</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">Alasan: {d.reason ?? "—"}</p>
              {d.confirmed_at ? (
                <p className="mt-2 text-[10.5px] text-muted">
                  {d.confirmed_by ?? "Pemilik"} · {formatDateTime(d.confirmed_at)}
                </p>
              ) : null}
            </div>
          ) : (
            <>
              {d.status === "ai_draft" && d.ai_meta ? (
                <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-t-lg border border-b-0 border-amber-line bg-amber-soft px-3.5 py-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-forest font-mono text-[10px] font-semibold text-lime" aria-hidden="true">
                    K
                  </span>
                  <span className="text-[11.5px] font-semibold text-amber-ink">Draf AI · perlu konfirmasi Anda</span>
                  <span className="font-mono text-[10px] text-amber-ink/75">
                    {d.ai_meta.model} · {d.ai_meta.prompt_version} · {d.ai_meta.fact_count} fakta ·{" "}
                    {formatDateTime(d.ai_meta.generated_at)}
                  </span>
                </div>
              ) : null}

              <label htmlFor={textareaId} className="sr-only">
                Teks catatan {d.ref} {d.title}
              </label>
              <textarea
                id={textareaId}
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={closed || Boolean(busy)}
                rows={d.status === "ai_draft" ? 7 : 4}
                placeholder={
                  d.status === "ai_draft"
                    ? "Draf AI muncul di sini. Sunting bila perlu sebelum dikonfirmasi."
                    : "Tulis catatan, atau minta draf AI dari fakta buku besar."
                }
                className={cx(
                  "mt-0 block w-full resize-y border border-line-strong bg-card px-3 py-2.5 text-[12.5px] leading-relaxed text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] placeholder:text-muted/60 focus:border-forest/50 focus:outline-none focus:ring-2 focus:ring-forest/15 disabled:cursor-not-allowed disabled:bg-paper/60 disabled:text-muted",
                  d.status === "ai_draft" && d.ai_meta
                    ? "rounded-b-lg border-amber-line/70 focus:border-amber"
                    : "mt-2 rounded-lg",
                )}
              />
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-muted">
                <span>
                  {d.status === "ai_draft"
                    ? "Draf AI belum final. Konfirmasi menyimpan teks ini apa adanya; sisanya dianggap ditulis manual."
                    : "Catatan ini belum dikonfirmasi. Teks tidak masuk laporan sampai Anda menekan Konfirmasi."}
                </span>
                <span className="tnum">{text.trim().length} karakter · min 20</span>
              </div>

              {closed ? (
                <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted">
                  <Icon name="lock" className="h-3.5 w-3.5" />
                  Periode sudah ditutup — catatan terkunci.
                </p>
              ) : (
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="zap"
                    loading={busy === "draft"}
                    disabled={!canAct}
                    onClick={() => void draft()}
                  >
                    {d.status === "ai_draft" ? "Buat ulang draf AI" : "Minta draf AI"}
                  </Button>
                  <Button
                    size="sm"
                    icon="check"
                    loading={busy === "confirm"}
                    disabled={!canAct || text.trim().length < 20}
                    onClick={() => void confirm()}
                  >
                    Konfirmasi catatan
                  </Button>
                  <button
                    type="button"
                    onClick={() => setRejectOpen((v) => !v)}
                    disabled={!canAct}
                    className="cursor-pointer rounded-md px-2 py-1 text-[11.5px] font-medium text-muted underline underline-offset-2 transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Tandai tidak relevan
                  </button>
                </div>
              )}

              {rejectOpen && !closed ? (
                <div className="mt-3 rounded-lg border border-line bg-paper/50 px-3.5 py-3">
                  <label htmlFor={reasonId} className="text-[11.5px] font-medium text-ink">
                    Alasan tidak relevan
                  </label>
                  <textarea
                    id={reasonId}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    disabled={Boolean(busy)}
                    rows={2}
                    placeholder="Contoh: Tidak ada transaksi pihak berelasi pada periode ini."
                    className="mt-1.5 block w-full resize-y rounded-lg border border-line-strong bg-card px-3 py-2 text-[12px] leading-relaxed text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] placeholder:text-muted/60 focus:border-forest/50 focus:outline-none focus:ring-2 focus:ring-forest/15"
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={busy === "not-applicable"}
                      disabled={Boolean(busy) || reason.trim().length < 5}
                      onClick={markNotApplicable}
                    >
                      Simpan tidak relevan
                    </Button>
                    <button
                      type="button"
                      onClick={() => setRejectOpen(false)}
                      disabled={Boolean(busy)}
                      className="cursor-pointer rounded-md px-2 py-1 text-[11.5px] font-medium text-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          )}

          {error ? (
            <p className="mt-2 rounded-lg border border-rust-line bg-rust-soft px-3 py-2 text-[11.5px] text-rust-ink" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
