import { IntentLink } from "@/components/intent-link";
import { Mascot } from "@/components/mascot";
import { getDashboard } from "@/lib/queries";
import { formatDate, formatVolume, toDisplayWeight } from "@/lib/format";
import { localToday } from "@/lib/viewer-day";
import { weekSoFar } from "@/lib/week-so-far";
import { PageHeader, ROW_LINK, ROWS, SectionTitle, StatRow } from "@/components/ui";
import { periodMood } from "../../../../src/contracts/visual/mascot";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const [dashboard, { tz }] = await Promise.all([getDashboard(), localToday()]);
  const unit = dashboard.profile?.unit ?? "metric";
  // A running week is compared with the same days of the last one, never with all seven (contracts/progress/so-far).
  const { soFar, volume, sessions } = weekSoFar(dashboard);
  const lastWeek = {
    sessions: dashboard.weekSessionsByDay.previous.reduce((a, n) => a + n, 0),
    volume: dashboard.weekByDay.previous.reduce((a, n) => a + n, 0),
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Reports" context="Your week so far and the one before. Month reports are in the app." />

      <div>
        <SectionTitle>This week, since {formatDate(dashboard.weekStartsOn, "UTC")}</SectionTitle>
        <StatRow
          stats={[
            { label: "Workouts", value: String(dashboard.weekSessions) },
            { label: "Volume", value: formatVolume(dashboard.weekVolume, unit) },
          ]}
        />
        <p className="mt-3 flex items-start gap-2 text-sm text-zinc-500">
          <span className="shrink-0">
            <Mascot mood={periodMood({ sessions: dashboard.weekSessions, records: 0, volumeDeltaPct: soFar.deltaPct })} size={20} />
          </span>
          <span>
            {volume ? (volume.change ? `Volume is ${volume.change} ${volume.text}. ` : volume.text.replace(/\.?$/, ". ")) : ""}
            {sessions ? `${sessions}. ` : ""}Warm-ups don&apos;t count.
          </span>
        </p>
      </div>

      <div>
        <SectionTitle>Last week</SectionTitle>
        {lastWeek.sessions === 0 ? (
          <p className="text-sm text-zinc-500">No workouts.</p>
        ) : (
          <StatRow
            stats={[
              { label: "Workouts", value: String(lastWeek.sessions) },
              { label: "Volume", value: formatVolume(lastWeek.volume, unit) },
            ]}
          />
        )}
      </div>

      <div>
        <SectionTitle>Latest workouts</SectionTitle>
        {dashboard.recent.length === 0 ? (
          <p className="text-sm text-zinc-500">No workouts yet.</p>
        ) : (
          <div className={ROWS}>
            {dashboard.recent.slice(0, 5).map((log) => (
              <IntentLink key={log.id} href={`/workouts/${log.id}`} className={ROW_LINK}>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{log.name}</span>
                  <span className="block text-xs text-zinc-500">{formatDate(log.started_at, tz)}</span>
                </span>
                <span className="shrink-0 text-sm font-medium tabular-nums">
                  {formatVolume(dashboard.workingVolumeByLog[log.id] ?? toDisplayWeight(log.total_volume, log.unit, unit), unit)}
                </span>
              </IntentLink>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
