"use client";

import { Button, Modal } from "@/components/ui";

const SHORTCUTS: Array<{ keys: string[]; label: string; scope: string }> = [
  { keys: ["⌘", "K"], label: "Buka palet perintah & aksi cepat", scope: "Global" },
  { keys: ["⌘", "J"], label: "Buka / ciutkan Asisten buku besar", scope: "Global" },
  { keys: ["?"], label: "Tampilkan daftar pintasan keyboard", scope: "Global" },
  { keys: ["A"], label: "Setujui draf teratas", scope: "Persetujuan" },
  { keys: ["R"], label: "Tolak draf teratas", scope: "Persetujuan" },
  { keys: ["Esc"], label: "Tutup dialog, drawer, atau panel", scope: "Global" },
];

export function ShortcutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pintasan keyboard"
      subtitle="Navigasi cepat tanpa menyentuh mouse."
      width="max-w-md"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <ul className="divide-y divide-line">
        {SHORTCUTS.map((item) => (
          <li key={item.label} className="flex items-center justify-between gap-3 py-2.5 text-[12.5px]">
            <div className="min-w-0">
              <p className="font-medium text-ink">{item.label}</p>
              <p className="text-[11px] text-muted">{item.scope}</p>
            </div>
            <span className="flex shrink-0 items-center gap-1">
              {item.keys.map((k) => (
                <kbd
                  key={k}
                  className="inline-flex min-w-6 items-center justify-center rounded border border-line-strong bg-paper px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink"
                >
                  {k}
                </kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
