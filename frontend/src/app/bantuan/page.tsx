"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Card, Kicker, PageHeader, SectionTitle, buttonStyles } from "@/components/ui";
import {
  ACCOUNTING_WORKFLOW_DESCRIPTION,
  ACCOUNTING_WORKFLOW_MERMAID,
} from "@/lib/system-diagram";

const MermaidDiagram = dynamic(() => import("@/components/system/MermaidDiagram"), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="flex h-[260px] items-center justify-center rounded-xl border border-line bg-paper/40 px-4 text-center text-[12px] text-muted"
    >
      Memuat alur akuntansi…
    </div>
  ),
});

const FAQ_ITEMS = [
  {
    q: "Kenapa draf belum masuk laporan keuangan?",
    a: "Tidak ada jurnal yang menyentuh buku besar sebelum Anda menyetujuinya di Persetujuan (atau memenuhi aturan posting otomatis di Pengaturan).",
  },
  {
    q: "Kenapa Pinjaman dan Modal tidak berwarna hijau seperti Pendapatan?",
    a: "Kenshi memisahkan arus kas operasi dan pendanaan. Pendapatan berwarna hijau zamrud, beban berwarna terakota, sedangkan Pinjaman, Cicilan pokok, Modal, dan Prive berwarna biru batu tulis agar utang tidak terlihat seperti omzet.",
  },
  {
    q: "Kapan usaha wajib menjadi PKP?",
    a: "Wajib bila omzet bruto melebihi Rp4,8 miliar dalam satu tahun buku. Di bawah batas itu, usaha bisa tetap Non-PKP dan memilih PP 23/2018 (PPh Final 0,5%) atau tarif umum PPh Badan.",
  },
  {
    q: "Bagaimana jika saya salah menyetujui jurnal?",
    a: "Selama 24 jam setelah posting, Anda dapat membatalkannya lewat jurnal balik di Persetujuan tab Diposting. Buku besar bersifat append-only sehingga riwayat asli tetap terlacak.",
  },
  {
    q: "Apakah transaksi manual wajib melampirkan bukti saat input?",
    a: "Tidak wajib saat mencatat — Anda bisa simpan sebagai draf terlebih dulu. Sistem akan menandainya Kurang bukti di Persetujuan agar Anda dapat melampirkan PDF/JPG/PNG/DOCX/XLSX menyusul.",
  },
  {
    q: "Apa arti kode warna pada nominal transaksi?",
    a: "Hijau (+) = kas masuk operasi, terakota (-) = kas keluar operasi, biru (+/-) = pendanaan (pinjaman/modal/prive), hitam = mutasi internal atau jurnal non-kas (akrual/penyusutan).",
  },
];

export default function BantuanPage() {
  return (
    <div>
      <PageHeader
        title="Bantuan"
        description="Panduan praktis memakai Kenshi untuk pencatatan harian, persetujuan draf, dan tutup periode."
        actions={
          <>
            <Link href="/box?mode=manual" className={buttonStyles("secondary", "md")}>
              Catat manual
            </Link>
            <Link href="/box" className={buttonStyles("primary", "md")}>
              <Icon name="plus" className="h-4 w-4" />
              Masukkan dokumen
            </Link>
          </>
        }
      />

      <div className="space-y-5">
        <Card className="min-w-0 overflow-hidden">
          <div className="px-4 pt-4 sm:px-5 sm:pt-5">
            <Kicker>Alur harian</Kicker>
            <SectionTitle className="mt-1.5">Dari dokumen ke laporan</SectionTitle>
            <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-muted">
              Unggah PDF/foto/spreadsheet di AI Box (atau catat manual berdasarkan maksud), tinjau draf di
              Persetujuan, lalu semua laporan keuangan dan cek kepatuhan ikut terbarui otomatis.
            </p>
          </div>
          <div className="px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
            <MermaidDiagram
              id="alur-akuntansi-bantuan"
              source={ACCOUNTING_WORKFLOW_MERMAID}
              description={ACCOUNTING_WORKFLOW_DESCRIPTION}
              caption="Dokumen yang ditolak tetap tercatat di Jejak audit dan tidak pernah masuk buku besar."
            />
          </div>
        </Card>

        <section>
          <div className="mb-3">
            <Kicker>Pertanyaan umum</Kicker>
            <SectionTitle className="mt-1.5">Ringkasan aturan main</SectionTitle>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {FAQ_ITEMS.map((item) => (
              <Card key={item.q} className="p-4 sm:p-5">
                <h3 className="text-[13.5px] font-semibold leading-snug text-ink">{item.q}</h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{item.a}</p>
              </Card>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-card px-4 py-3 text-[12.5px] text-muted">
          <span>Mencari diagram arsitektur, peta kode Go, atau evaluasi teknis?</span>
          <Link href="/system-design" className={buttonStyles("secondary", "sm")}>
            Buka System Design
            <Icon name="arrow-right" className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
