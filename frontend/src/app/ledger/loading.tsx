import { Skeleton } from "@/components/ui";

export default function LedgerLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat Buku besar">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="mt-2 h-4 w-[380px] max-w-full" />
      <Skeleton className="mt-5 h-10 w-[420px] max-w-full rounded-lg" />
      <Skeleton className="mt-4 h-[460px] rounded-2xl" />
    </div>
  );
}
