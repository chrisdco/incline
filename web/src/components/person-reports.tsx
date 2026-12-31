import { RemoveReported } from "@/components/remove-reported";
import { getReports } from "@/lib/report-actions";

const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

/** What people reported about this account, with the words it was about. Nothing at all when nobody did. */
export async function PersonReports({ person }: { person: string }) {
  const reports = await getReports(person);
  if (reports?.length === 0) return null;
  return (
    <section className="rounded-2xl border border-hairline p-4" aria-labelledby="reports-title">
      <h2 id="reports-title" className="text-sm font-semibold">
        Reports
      </h2>
      {reports ? (
        <ul className="mt-2 divide-y divide-hairline">
          {reports.map((r) => (
            <li key={r.id} className="py-3 text-sm">
              <p className="font-medium">{r.reason}</p>
              <p className="text-zinc-500">
                {r.from ? `@${r.from}, ` : ""}
                {day.format(new Date(r.at))}
              </p>
              {r.note ? <p className="mt-1 break-words">{r.note}</p> : null}
              {r.quote ? (
                <>
                  <blockquote className="mt-2 rounded-xl bg-surface-2 p-3 break-words whitespace-pre-wrap">{r.quote}</blockquote>
                  {r.there ? <RemoveReported report={r.id} person={person} /> : <p className="mt-2 text-zinc-500">This comment is gone.</p>}
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-zinc-500">Couldn&apos;t load the reports. Reload to try again.</p>
      )}
    </section>
  );
}
