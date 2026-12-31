import { DetailSkeleton, ListSkeleton } from "@/components/skeleton";

/**
 * Each page's loading outline, in one place: its loading.tsx and the click
 * feedback (pending-main.tsx) must draw the same one, or the page would jump.
 */
export function RouteSkeleton({ path }: { path: string }) {
  const [, root = "", id, under] = path.split("/");
  if (root === "coach") return <DetailSkeleton stats={0} sections={1} />;
  if (root === "coaching" && under) return <DetailSkeleton stats={0} sections={2} />;
  if (root === "coaching") return id ? <DetailSkeleton stats={4} sections={2} /> : <ListSkeleton rows={4} plain />;
  if (root === "people") return id && id !== "list" ? <DetailSkeleton stats={3} sections={2} /> : <ListSkeleton rows={4} plain />;
  if (id) return <DetailSkeleton stats={root === "workouts" || root === "exercises" ? 3 : 0} sections={root === "exercises" ? 2 : 3} />;
  switch (root) {
    case "ask":
    case "programs":
      return <ListSkeleton rows={4} />;
    case "routines":
    case "inbox":
    case "messages":
      return <ListSkeleton />;
    case "workouts":
      return <ListSkeleton rows={8} plain />;
    case "exercises":
      return <ListSkeleton rows={10} plain />;
    case "progress":
      return <DetailSkeleton stats={4} sections={3} />;
    case "settings":
      return <DetailSkeleton stats={0} sections={3} />;
    case "measurements":
      return <DetailSkeleton stats={0} sections={2} />;
    default:
      return <DetailSkeleton stats={4} sections={2} />;
  }
}
