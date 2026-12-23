"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { buttonStyles } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-[64vh] flex-col items-center justify-center py-10 text-center">
      <span className="inline-flex items-center gap-2 rounded-md border border-line bg-card px-2.5 py-1 text-[11px] font-medium text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-amber" />
        Halaman tidak ditemukan · 404
      </span>
      <h1 className="mt-5 max-w-2xl text-[26px] font-semibold leading-tight tracking-[-0.015em] text-ink sm:text-[30px]">
        Halaman ini tidak ada di buku besar.
      </h1>
      <p className="mt-3 max-w-md text-[13.5px] leading-relaxed text-muted">
        Mungkin salah ketik, atau memang belum pernah ada. Jejak audit pun tidak mencatat halaman ini.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2.5">
        <Link href="/" className={buttonStyles("primary", "md")}>
          <Icon name="home" className="h-4 w-4" />
          Kembali ke ringkasan
        </Link>
        <Link href="/ask" className={buttonStyles("secondary", "md")}>
          <Icon name="chat" className="h-4 w-4" />
          Tanya buku
        </Link>
      </div>
    </div>
  );
}
