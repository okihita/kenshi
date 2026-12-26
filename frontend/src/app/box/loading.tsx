import { Skeleton } from "@/components/ui";

export default function BoxLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat AI Box">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="mt-2 h-4 w-[320px] max-w-full" />
      <div className="mt-5 grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-[420px] rounded-2xl lg:col-span-7" />
        <Skeleton className="h-[420px] rounded-2xl lg:col-span-5" />
      </div>
    </div>
  );
}
