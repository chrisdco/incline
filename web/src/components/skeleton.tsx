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

/** Title, then row cards (routines, plans) or, `plain`, hairline rows (workouts, exercises). */
export function ListSkeleton({ rows = 6, plain = false }: { rows?: number; plain?: boolean }) {
  return (
    <Shell>
      <Bar className="h-8 w-40" />
      <div className={plain ? "divide-y divide-hairline border-y border-hairline" : "flex flex-col gap-3"}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className={plain ? "h-[66px]" : cn(box, "h-[74px]")} />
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
            <Bar key={i} className="h-12" />
          ))}
        </div>
      ) : null}
      {Array.from({ length: sections }, (_, i) => (
        <div key={i} className={cn(box, "h-64")} />
      ))}
    </Shell>
  );
}
