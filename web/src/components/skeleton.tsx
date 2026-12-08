import { cn } from "@/lib/cn";

/**
 * Route loading shells (loading.tsx). Each mirrors its page's layout so the
 * swap to real content doesn't jump; Next shows them instantly on navigation
 * and keeps them reusable from the client cache.
 */

function Bar({ className }: { className?: string }) {
  return <div className={cn("rounded-lg bg-surface-2", className)} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex animate-pulse flex-col gap-4 motion-reduce:animate-none" role="status" aria-live="polite" aria-label="Loading…">
      {children}
    </div>
  );
}

const box = "rounded-2xl border border-hairline bg-surface-1";

/** Title, then a stack of row cards: workouts, routines, programs, exercises. */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Shell>
      <Bar className="h-8 w-40" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className={cn(box, "h-[74px]")} />
        ))}
      </div>
    </Shell>
  );
}

/** Title + subtitle, stat row, then section cards: detail and dashboard-like pages. */
export function DetailSkeleton({ stats = 3, sections = 2 }: { stats?: number; sections?: number }) {
  return (
    <Shell>
      <div className="flex flex-col gap-2">
        <Bar className="h-8 w-56" />
        <Bar className="h-4 w-36" />
      </div>
      {stats > 0 ? (
        <div className={cn("grid grid-cols-2 gap-3", stats >= 4 ? "md:grid-cols-4" : "md:grid-cols-3")}>
          {Array.from({ length: stats }, (_, i) => (
            <div key={i} className={cn(box, "h-24")} />
          ))}
        </div>
      ) : null}
      {Array.from({ length: sections }, (_, i) => (
        <div key={i} className={cn(box, "h-64")} />
      ))}
    </Shell>
  );
}
