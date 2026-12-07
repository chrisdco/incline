import type { Metadata } from "next";
import Link from "next/link";

import { changelog, KIND_LABELS, kindOf, levelOf, type ChangelogDay, type WhatsNewItem } from "../../../../src/contracts/releases/whats-new";
import { InclineMark } from "@/components/incline-mark";
import { ChangelogEntry } from "@/components/ui-stacks/changelog-entry";

export const metadata: Metadata = {
  title: "Changelog",
  description: "Every Incline update, newest first, each change marked New, Improved or Fixed.",
};

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A build cover (id build-N) names the install; any other day is an over-the-air update. */
function lead(day: ChangelogDay): { lead: WhatsNewItem; version: string } {
  const cover = day.items.find((i) => /^build-\d+$/.test(i.id));
  if (cover) return { lead: cover, version: cover.title.split(":")[0] };
  return { lead: day.items.find((i) => levelOf(i) !== "note") ?? day.items[0], version: "Update" };
}

/**
 * Public changelog: the same `changelog()` pack as the app's What's new
 * screen, Claude (get_changelog) and Ask, one entry per day. Each day's lead
 * item heads the entry; the rest are tagged with their kind.
 */
export default function ChangelogPage() {
  const days = changelog();
  return (
    <article className="mx-auto w-full max-w-2xl px-5 py-12 md:py-20">
      <Link href="/" className="inline-flex items-end gap-1.5 text-sm font-semibold" aria-label="Incline home">
        <InclineMark size={15} className="mb-[2px]" /> Incline
      </Link>
      <h1 className="font-display mt-8 text-5xl">Changelog</h1>
      <p className="mt-3 text-muted">Every update to the app and the web, newest first.</p>

      <ol className="mt-12 flex flex-col">
        {days.map((day) => {
          const { lead: top, version } = lead(day);
          const rest = day.items.filter((i) => i.id !== top.id);
          return (
            <li key={day.date} className="border-t border-hairline py-10 first:border-t-0 first:pt-0">
              <ChangelogEntry
                version={version}
                date={DATE.format(new Date(`${day.date}T00:00:00Z`))}
                dateTime={day.date}
                headingLevel={2}
                title={top.title}
                description={top.body}
                kindLabels={KIND_LABELS}
                changes={rest.map((i) => ({
                  kind: kindOf(i),
                  text: (
                    <>
                      <span className="font-medium">{i.title}.</span> <span className="text-fg-muted">{i.body}</span>
                    </>
                  ),
                }))}
                details={
                  top.bullets?.length ? (
                    <ul className="list-disc pl-5 [&_li]:mt-1">
                      {top.bullets.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  ) : undefined
                }
                readMoreLabel={version === "Update" ? "More about this update" : `What's in ${version}`}
                readLessLabel="Less"
              />
            </li>
          );
        })}
      </ol>
    </article>
  );
}
