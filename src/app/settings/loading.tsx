import { Skeleton } from "@/components/ui/Skeleton";

/**
 * The shape of the You page while it reads the ledger: a title, the
 * marks strip, and the five groups under it. Sized to what lands, so
 * nothing jumps when the figures arrive.
 */
export default function SettingsLoading() {
  return (
    <div className="mx-auto flex max-w-[430px] flex-col gap-4 p-5">
      <Skeleton className="h-8 w-32 rounded-lg" />
      <Skeleton className="h-16 rounded-lg" />
      {[212, 74, 162, 112, 295].map((h, i) => (
        <Skeleton key={i} className="rounded-lg" style={{ height: h }} />
      ))}
    </div>
  );
}
