"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Button, Card, PageHeader, buttonStyles } from "@/components/ui";
import { useToast } from "@/components/toast";

const ACCOUNTING_FEATURES = [
  "AI Box: PDF, foto struk (OCR), Word, Excel — mutasi bank, faktur, tagihan vendor",
  "Klasifikasi dengan aturan + alasan, keyakinan, sumber",
  "Pencocokan invoice ↔ bank (nominal, arah, tanggal, referensi)",
  "Draf jurnal seimbang, PPN Masukan & Keluaran dari dokumen",
  "Persetujuan, batas otomatis, dan 24 jam pembatalan",
  "Buku besar append-only, laba rugi, neraca saldo, tanya jawab",
];

const PAYROLL_FEATURES = [
  "Slip gaji otomatis dari data kehadiran",
  "BPJS Kesehatan & Ketenagakerjaan",
  "PPh 21 dengan skema TER + rekap bulanan",
  "Persetujuan sebelum transfer gaji",
];

const INVENTORY_FEATURES = [
  "Stok bahan baku, kemasan, dan menu jadi",
  "HPP bergerak: FIFO atau rata-rata",
  "Stok opname dengan jurnal penyesuaian",
  "Peringatan stok menipis ke AI Box",
];

export default function RoadmapPage() {
  const toast = useToast();
  const [interested, setInterested] = useState<string[]>([]);

  const register = (name: string) => {
    if (interested.includes(name)) return;
    setInterested((prev) => [...prev, name]);
    toast.push({
      tone: "info",
      title: `Ketertarikan pada ${name} dicatat`,
      description:
        process.env.NEXT_PUBLIC_USE_API === "1"
          ? "Mode API — minat disimpan sebagai toast demo; tidak ada data yang dikirim ke luar server lokal."
          : "Mode demo — tidak ada data yang dikirim keluar dari browser ini.",
    });
  };

  return (
    <div>
      <PageHeader
        title="Peta jalan"
        description="Kami membangun satu hal dengan benar sebelum menambah yang lain. Setiap modul berikutnya bermuara ke buku besar yang sama — sumber angka yang sama, aturan persetujuan yang sama."
      />

      <div className="grid grid-cols-12 gap-4">
        {/* Accounting — live */}
        <section className="col-span-12 overflow-hidden rounded-2xl border border-white/10 bg-forest-deep p-6 text-paper lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <Badge tone="lime" icon="check-circle">
              Tersedia sekarang
            </Badge>
            <span className="font-mono text-[10.5px] text-white/45">Fase 01</span>
          </div>
          <h2 className="mt-5 text-[28px] font-semibold leading-none tracking-[-0.01em]">Akuntansi</h2>
          <p className="mt-3 max-w-lg text-[13px] leading-relaxed text-white/65">
            Back office yang bekerja seperti lini produksi: dokumen masuk, agen menyusun, Anda memutuskan, buku besar
            menyimpan. Semuanya bisa ditelusuri sampai baris dokumen aslinya.
          </p>
          <ul className="mt-5 space-y-2.5">
            {ACCOUNTING_FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-[12.5px] leading-snug text-white/85">
                <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime" strokeWidth={2.2} />
                {f}
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href="/box" className={buttonStyles("accent", "md")}>
              <Icon name="inbox" className="h-4 w-4" />
              Coba AI Box
            </Link>
            <Link
              href="/ledger"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium text-white/65 transition-colors hover:text-white active:translate-y-px"
            >
              Lihat buku besar
              <Icon name="arrow-right" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* Payroll — soon */}
        <Card className="col-span-12 flex flex-col p-5 sm:p-6 md:col-span-6 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <Badge tone="amber" dot>
              Segera hadir
            </Badge>
            <span className="font-mono text-[10.5px] text-muted">Fase 02</span>
          </div>
          <span className="mt-4 flex h-9 w-9 items-center justify-center rounded-lg border border-amber-line bg-amber-soft text-amber-ink">
            <Icon name="wallet" className="h-4 w-4" />
          </span>
          <h2 className="mt-3.5 text-[19px] font-semibold leading-none tracking-[-0.01em] text-ink">Penggajian</h2>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            Gaji, BPJS, dan PPh 21 dalam satu alur persetujuan yang sama dengan buku besar.
          </p>
          <ul className="mt-4 space-y-2">
            {PAYROLL_FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2 text-[12.5px] leading-snug text-ink-soft">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-amber" />
                {f}
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-5">
            <Button
              variant="secondary"
              onClick={() => register("Penggajian")}
              disabled={interested.includes("Penggajian")}
              icon={interested.includes("Penggajian") ? "check" : "mail"}
              className="w-full"
            >
              {interested.includes("Penggajian") ? "Tertarik — tercatat" : "Saya tertarik"}
            </Button>
          </div>
        </Card>

        {/* Inventory — soon */}
        <Card className="col-span-12 flex flex-col p-5 sm:p-6 md:col-span-6 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <Badge tone="amber" dot>
              Segera hadir
            </Badge>
            <span className="font-mono text-[10.5px] text-muted">Fase 03</span>
          </div>
          <span className="mt-4 flex h-9 w-9 items-center justify-center rounded-lg border border-amber-line bg-amber-soft text-amber-ink">
            <Icon name="layers" className="h-4 w-4" />
          </span>
          <h2 className="mt-3.5 text-[19px] font-semibold leading-none tracking-[-0.01em] text-ink">Persediaan</h2>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            Stok bahan baku dan kemasan yang bergerak bersama setiap penjualan dan pembelian.
          </p>
          <ul className="mt-4 space-y-2">
            {INVENTORY_FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2 text-[12.5px] leading-snug text-ink-soft">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-amber" />
                {f}
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-5">
            <Button
              variant="secondary"
              onClick={() => register("Persediaan")}
              disabled={interested.includes("Persediaan")}
              icon={interested.includes("Persediaan") ? "check" : "mail"}
              className="w-full"
            >
              {interested.includes("Persediaan") ? "Tertarik — tercatat" : "Saya tertarik"}
            </Button>
          </div>
        </Card>

        {/* Closing note */}
        <Card className="col-span-12 p-5 sm:p-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <p className="text-[11.5px] font-semibold text-muted">Prinsip yang tidak berubah</p>
              <p className="mt-2 text-[16px] font-medium leading-relaxed tracking-[-0.01em] text-ink">
                Tidak ada angka tanpa sumber. Tidak ada perubahan tanpa persetujuan.
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
                Penggajian dan persediaan akan memakai antrean persetujuan, jejak audit, dan jurnal balik yang sama seperti
                akuntansi hari ini — bukan sistem terpisah yang aturannya berbeda.
              </p>
            </div>
            <Link href="/" className={buttonStyles("secondary", "md")}>
              <Icon name="home" className="h-4 w-4" />
              Kembali ke ringkasan
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
