"use client";

import { useState } from "react";
import { Icon } from "./icons";
import { Button, Input, Slider, cx } from "./ui";
import { useToast } from "./toast";
import { sendJSON, type Company } from "@/lib/api";
import { notifyDataChanged } from "@/lib/hooks";
import { formatIDR } from "@/lib/format";

const PRESETS = [
  { label: "Rp500 rb", value: 500_000 },
  { label: "Rp1 jt", value: 1_000_000 },
  { label: "Rp2 jt", value: 2_000_000 },
  { label: "Rp5 jt", value: 5_000_000 },
];

/** Approval limit + confidence threshold editor (used in Review modal & Settings). */
export default function ApprovalRulesForm({
  company,
  onSaved,
  fillHeight = false,
}: {
  company: Company;
  onSaved?: (company: Company) => void;
  /** Settings card: stretch to the card height and pin the save row to the bottom. */
  fillHeight?: boolean;
}) {
  const toast = useToast();
  const [limit, setLimit] = useState(company.approval_limit);
  const [conf, setConf] = useState(Math.round(company.auto_post_confidence * 100));
  const [saving, setSaving] = useState(false);

  const valid = Number.isFinite(limit) && limit >= 0 && limit <= 10_000_000_000 && conf >= 50 && conf <= 100;
  const dirty = limit !== company.approval_limit || conf !== Math.round(company.auto_post_confidence * 100);

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try {
      const updated = await sendJSON<Company>("/api/company", "PATCH", {
        approval_limit: Math.round(limit),
        auto_post_confidence: conf / 100,
      });
      toast.push({
        tone: "success",
        title: "Aturan persetujuan disimpan",
        description: `Otomatis: ≤ ${formatIDR(updated.approval_limit)} dan keyakinan ≥ ${Math.round(updated.auto_post_confidence * 100)}%.`,
      });
      onSaved?.(updated);
      notifyDataChanged();
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal menyimpan aturan",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={cx(fillHeight ? "flex flex-1 flex-col gap-5" : "space-y-5")}>
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Limit */}
        <div>
          <label htmlFor="rule-limit" className="mb-1.5 block text-[11.5px] font-medium text-muted">
            Batas persetujuan
          </label>
          <div className="flex h-11 items-center rounded-lg border border-line-strong bg-card px-3 shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] focus-within:border-forest/50 focus-within:ring-2 focus-within:ring-forest/15">
            <span className="mr-2 font-mono text-[13px] text-muted">Rp</span>
            <Input
              id="rule-limit"
              type="number"
              min={0}
              step={50_000}
              value={limit}
              onChange={(e) => setLimit(e.target.value === "" ? 0 : Number(e.target.value))}
              className="tnum h-full min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-[16px] font-medium shadow-none focus-visible:border-transparent focus-visible:ring-0"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setLimit(p.value)}
                className="cursor-pointer rounded-md border border-line bg-paper px-2.5 py-1 text-[11.5px] text-ink-soft transition-colors hover:border-forest/25 hover:bg-lime-soft hover:text-forest active:translate-y-px"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Confidence */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="rule-conf" className="text-[11.5px] font-medium text-muted">
              Ambang keyakinan
            </label>
            <span className="tnum font-mono text-[14px] font-semibold text-forest">{conf}%</span>
          </div>
          <div className="flex h-11 items-center rounded-lg border border-line-strong bg-card px-4 shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)]">
            <Slider
              id="rule-conf"
              value={[conf]}
              onValueChange={(v) => setConf(v[0] ?? conf)}
              min={50}
              max={100}
              step={1}
              aria-label="Ambang keyakinan"
              className="w-full"
            />
          </div>
          <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-muted">
            <span>50% · lebih banyak otomatis</span>
            <span>100% · selalu ditinjau</span>
          </div>
        </div>
      </div>

      {/* Live preview */}
      <div className="rounded-lg border border-line bg-paper/60 p-4">
        <div className="flex items-center gap-2">
          <Icon name="shield" className="h-4 w-4 text-forest" />
          <span className="text-[11.5px] font-semibold text-ink-soft">Aturan yang berlaku</span>
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink">
          Jurnal <span className="font-semibold">diposting otomatis</span> jika nominalnya ≤{" "}
          <span className="tnum font-semibold">{formatIDR(limit)}</span> dan keyakinannya ≥{" "}
          <span className="font-semibold">{conf}%</span>. Di luar itu, agen menaruh draf di antrean Anda.
        </p>
        <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
          <div className="flex items-start gap-2 rounded-md border border-mint-line bg-mint px-3 py-2.5 text-[12px] leading-snug text-mint-ink">
            <Icon name="check-circle" className="mt-0.5 h-3.5 w-3.5" />
            <span>
              <span className="tnum font-semibold">{formatIDR(Math.round(limit * 0.8))}</span> · keyakinan{" "}
              {Math.min(100, conf + 4)}% → <span className="font-semibold">otomatis</span>
            </span>
          </div>
          <div className="flex items-start gap-2 rounded-md border border-amber-line bg-amber-soft px-3 py-2.5 text-[12px] leading-snug text-amber-ink">
            <Icon name="clock" className="mt-0.5 h-3.5 w-3.5" />
            <span>
              <span className="tnum font-semibold">{formatIDR(limit + 500_000)}</span> →{" "}
              <span className="font-semibold">menunggu Anda</span>
            </span>
          </div>
        </div>
      </div>

      {!valid ? (
        <p className="text-[12px] text-rust-ink">Batas harus ≥ 0 dan ambang antara 50–100%.</p>
      ) : null}

      <div className={cx("flex flex-wrap items-center justify-end gap-3", fillHeight && "mt-auto")}>
        <span className="mr-auto text-[11.5px] text-muted">
          {dirty ? "Ada perubahan yang belum disimpan." : "Tersimpan di pengaturan ruang kerja."}
        </span>
        <Button onClick={save} loading={saving} disabled={!valid || !dirty} icon="check">
          Simpan aturan
        </Button>
      </div>
    </div>
  );
}
