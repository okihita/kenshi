"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/icons";
import { Badge, Button, Card, ErrorBox, RadioGroup, RadioGroupItem, Skeleton, cx } from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { sendJSON, type AccountingPolicy, type PoliciesResponse } from "@/lib/api";

function currentLabel(p: AccountingPolicy): string {
  return p.options.find((o) => o.value === p.value)?.label ?? p.value;
}

export default function PolicyRegister({
  closed,
  onUpdated,
}: {
  closed: boolean;
  onUpdated?: () => void;
}) {
  const toast = useToast();
  const api = useApi<PoliciesResponse>("/api/compliance/policies");
  const [expanded, setExpanded] = useState<string | null>(null);

  if (api.error && !api.data) {
    return <ErrorBox message={api.error} onRetry={api.reload} />;
  }
  if (api.loading && !api.data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-[88px] rounded-2xl" />
        <Skeleton className="h-[88px] rounded-2xl" />
        <Skeleton className="h-[88px] rounded-2xl" />
      </div>
    );
  }
  if (!api.data) return null;

  const { policies, framework_label } = api.data;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-card px-4 py-3 shadow-[0_1px_2px_rgba(13,33,55,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] font-medium text-ink">
            {policies.length} kebijakan akuntansi untuk {framework_label}
          </p>
          <Badge tone={closed ? "neutral" : "mint"} dot>
            {closed ? "Terkunci" : "Dapat diubah"}
          </Badge>
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
          Pilihan kebijakan dipakai untuk menyusun catatan C-02 dan laporan. Mengubah kebijakan yang memengaruhi
          catatan akan mengembalikan catatan itu ke <span className="font-medium text-ink-soft">perlu dikonfirmasi</span>{" "}
          agar tidak ada teks yang basi.
        </p>
      </div>

      {policies.map((policy) => {
        const open = expanded === policy.id;
        return (
          <PolicyCard
            key={`${policy.id}-${policy.value}-${policy.updated_at ?? "seed"}`}
            policy={policy}
            open={open}
            closed={closed}
            onToggle={() => setExpanded(open ? null : policy.id)}
            onSaved={(updated, optionLabel) => {
              toast.push({
                tone: "success",
                title: `${policy.title} diperbarui`,
                description:
                  policy.affects_disclosure === false
                    ? `Regime ${optionLabel}. Rekonsiliasi fiskal dihitung ulang.`
                    : `${optionLabel}. Catatan C-02 perlu ditinjau ulang sebelum periode ditutup.`,
              });
              notifyDataChanged();
              onUpdated?.();
              setExpanded(policy.id);
            }}
            onError={(message) => {
              toast.push({ tone: "error", title: "Gagal memperbarui kebijakan", description: message });
            }}
          />
        );
      })}
    </div>
  );
}

function PolicyCard({
  policy,
  open,
  closed,
  onToggle,
  onSaved,
  onError,
}: {
  policy: AccountingPolicy;
  open: boolean;
  closed: boolean;
  onToggle: () => void;
  onSaved: (updated: AccountingPolicy, optionLabel: string) => void;
  onError: (message: string) => void;
}) {
  const groupId = useId();
  const [selected, setSelected] = useState(policy.value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = selected !== policy.value;
  const selectedOption = policy.options.find((o) => o.value === selected);
  const currentOption = policy.options.find((o) => o.value === policy.value);

  const apply = async () => {
    if (!dirty || saving || closed) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await sendJSON<AccountingPolicy>(`/api/compliance/policies/${encodeURIComponent(policy.id)}`, "POST", {
        value: selected,
      });
      onSaved(updated, selectedOption?.label ?? selected);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Gagal menyimpan kebijakan.";
      setError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`${groupId}-panel`}
        className="flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-paper/50 active:translate-y-px sm:px-5"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[13.5px] font-semibold leading-snug text-ink">{policy.title}</span>
            <span className="font-mono text-[10.5px] text-muted">{policy.standard_ref}</span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
            <span>Pilihan aktif:</span>
            <span className="font-medium text-ink-soft">{currentLabel(policy)}</span>
            {policy.affects_disclosure === false ? (
              <span className="rounded-[4px] bg-sky-soft px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wide text-sky-ink">
                memengaruhi pajak
              </span>
            ) : null}
          </p>
        </div>
        <Icon
          name="chevron-down"
          className={cx("mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")}
        />
      </button>

      {open ? (
        <div id={`${groupId}-panel`} className="border-t border-line px-4 pb-4 pt-4 sm:px-5">
          <fieldset disabled={closed || saving} className="min-w-0">
            <legend className="sr-only">{policy.title} — pilih kebijakan</legend>
            <RadioGroup
              value={selected}
              onValueChange={setSelected}
              disabled={closed || saving}
              className="space-y-2"
            >
              {policy.options.map((opt) => {
                const active = selected === opt.value;
                const isCurrent = policy.value === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={cx(
                      "flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors",
                      active
                        ? "border-forest bg-lime-soft"
                        : "border-line bg-paper/40 hover:border-forest/30 hover:bg-paper",
                      (closed || saving) && "cursor-not-allowed opacity-70",
                    )}
                  >
                    <RadioGroupItem
                      value={opt.value}
                      className="mt-0.5 size-3.5 border-line-strong data-checked:border-forest data-checked:bg-forest"
                    />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[12.5px] font-medium text-ink">{opt.label}</span>
                        {isCurrent ? (
                          <span className="rounded-[4px] bg-forest px-1.5 py-px font-mono text-[9.5px] uppercase tracking-wide text-white">
                            aktif
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-1 block text-[11.5px] leading-relaxed text-muted">{opt.summary}</span>
                    </span>
                  </label>
                );
              })}
            </RadioGroup>

            {!closed ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
                <p className="text-[11px] text-muted">
                  {policy.updated_at
                    ? `Terakhir diubah oleh ${policy.updated_by ?? "Pemilik"}.`
                    : "Menggunakan pilihan awal data demo."}
                  {policy.affects_disclosure === false ? null : " Mengubah pilihan membuka kembali catatan C-02."}
                </p>
                <Button
                  onClick={() => void apply()}
                  loading={saving}
                  disabled={!dirty || closed}
                  icon="check"
                  size="sm"
                >
                  Terapkan kebijakan
                </Button>
              </div>
            ) : (
              <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted">
                <Icon name="lock" className="h-3.5 w-3.5" />
                Periode sudah ditutup — kebijakan tidak dapat diubah.
              </p>
            )}
            {error ? (
              <p className="mt-2 rounded-lg border border-rust-line bg-rust-soft px-3 py-2 text-[11.5px] text-rust-ink" role="alert">
                {error}
              </p>
            ) : null}
          </fieldset>
          {closed ? (
            <p className="mt-2 text-[11px] text-muted">
              Pilihan saat ini: {currentOption?.label ?? policy.value}.
            </p>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
