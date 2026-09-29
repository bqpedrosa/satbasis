import { Skeleton } from "@/components/ui";

const SKELETON_ROWS = ["a", "b", "c", "d", "e", "f"];

export const LedgerTableSkeleton = () => (
  <div
    data-testid="activity-loading"
    className="flex flex-col gap-3 rounded-xl border p-4"
  >
    <Skeleton className="h-8 w-40" />
    {SKELETON_ROWS.map((row) => (
      <Skeleton key={row} className="h-10 w-full" />
    ))}
  </div>
);
