"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Button, Card, buttonStyles } from "@/components/ui";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[64vh] items-center justify-center py-8">
      <Card className="max-w-lg p-6 text-center sm:p-8">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-rust-line bg-rust-soft text-rust-ink">
          <Icon name="alert" className="h-5 w-5" />
        </span>
        <h1 className="mt-4 text-[22px] font-semibold leading-tight tracking-[-0.01em] text-ink">
          Ada yang tidak beres.
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          Halaman ini gagal ditampilkan. Data demo Anda masih aman di browser — coba muat ulang tampilan ini.
        </p>
        {error?.message ? (
          <p className="mt-3 rounded-lg border border-line bg-paper/60 px-3 py-2 font-mono text-[11.5px] leading-relaxed text-ink-soft">
            {error.message}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Button onClick={reset} icon="refresh">
            Coba lagi
          </Button>
          <Link href="/" className={buttonStyles("secondary", "md")}>
            <Icon name="home" className="h-4 w-4" />
            Kembali ke ringkasan
          </Link>
        </div>
      </Card>
    </div>
  );
}
