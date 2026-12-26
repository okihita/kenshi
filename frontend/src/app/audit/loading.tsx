import { Skeleton } from "@/components/ui";

export default function AuditLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat Jejak audit">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="mt-2 h-4 w-[380px] max-w-full" />
      <Skeleton className="mt-5 h-10 rounded-lg" />
      <div className="mt-4 space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
