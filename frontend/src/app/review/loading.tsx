import { Skeleton } from "@/components/ui";

export default function ReviewLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat Persetujuan">
      <Skeleton className="h-7 w-44" />
      <Skeleton className="mt-2 h-4 w-[360px] max-w-full" />
      <Skeleton className="mt-5 h-11 rounded-lg" />
      <div className="mt-4 space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[180px] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
