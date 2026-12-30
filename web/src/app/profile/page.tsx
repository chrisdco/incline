import Link from "next/link";
import { Lock } from "lucide-react";

import { getProfile, getProfilePage } from "@/lib/queries";
import { saveBioAction, savePrivacyAction } from "@/lib/profile-actions";
import { Card, SectionTitle } from "@/components/ui";
import { Mascot } from "@/components/mascot";
import { HandleForm } from "@/components/handle-form";
import { formatDate, formatVolume, formatWeight } from "@/lib/format";
import { cn } from "@/lib/cn";
import { getMyAccess } from "@/lib/access";
import { localToday } from "@/lib/viewer-day";
import { IntentLink } from "@/components/intent-link";
import { showsFeature } from "../../../../src/contracts/access/features";
import {
  AUDIENCES,
  AUDIENCE_COPY,
  DEFAULT_ACCOUNT_VISIBILITY,
  SECTION_COPY,
  SECTION_KEYS,
  hiddenSections,
  isAccountVisibility,
  isLockedFor,
  resolveVisibility,
  visibleSections,
  type Viewer,
} from "../../../../src/contracts/social/visibility";
import { BIO_MAX, bucketValue, profileMood, weekGoalStates, type WeeklyMetric } from "../../../../src/contracts/social/profile";

export const dynamic = "force-dynamic";

const GOAL_LABELS: Record<string, string> = {
  build_muscle: "Build muscle",
  gain_strength: "Gain strength",
  lose_fat: "Lose fat",
  improve_endurance: "Improve endurance",
};
const METRICS: { value: WeeklyMetric; label: string }[] = [
  { value: "volume", label: "Volume" },
  { value: "duration", label: "Duration" },
  { value: "sessions", label: "Sessions" },
];

function minutes(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/**
 * Your profile on the web (docs/decisions/PROFILE.md §6): same header, body
 * and visibility contract as the app. `?as=follower|signed_in` previews it.
 */
export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string; metric?: string }>;
}) {
  const params = await searchParams;
  const profile = await getProfile();
  if (!profile) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-2xl font-extrabold tracking-tight">Profile</h1>
        <p className="text-sm text-zinc-500">No profile yet. Finish onboarding in the mobile app first.</p>
      </div>
    );
  }
  const [page, { access }, { tz }] = await Promise.all([getProfilePage(profile), getMyAccess(), localToday()]);
  const viewer: Viewer = params.as === "follower" || params.as === "signed_in" ? params.as : "self";
  const metric: WeeklyMetric = METRICS.some((m) => m.value === params.metric) ? (params.metric as WeeklyMetric) : "volume";
  const own = viewer === "self";
  const account = isAccountVisibility(profile.account_visibility) ? profile.account_visibility : DEFAULT_ACCOUNT_VISIBILITY;
  const map = resolveVisibility(profile.visibility);
  const can = visibleSections(viewer, account, map);
  const locked = isLockedFor(viewer, account);
  const hidden = own ? [] : hiddenSections(viewer, account, map);
  const unit = profile.unit ?? "metric";
  const name = profile.name?.trim() || "Athlete";
  const thisWeek = page.weeks[page.weeks.length - 1]?.sessions ?? 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const trainedToday = page.recent.some((l) => Date.parse(l.started_at) >= today.getTime());
  const mood = profileMood({ trainedToday, recentPr: false, streakAtRisk: page.streakWeeks > 0 && thisWeek === 0 && (today.getDay() + 6) % 7 >= 4, restDay: false });
  const max = Math.max(1, ...page.weeks.map((w) => bucketValue(w, metric)));
  const latest = page.weeks[page.weeks.length - 1];
  const fmt = (v: number) => (metric === "volume" ? formatVolume(v, unit) : metric === "duration" ? minutes(v) : `${v} sessions`);
  const href = (q: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const next = { as: params.as, metric: params.metric, ...q };
    for (const [k, v] of Object.entries(next)) if (v) sp.set(k, v);
    const s = sp.toString();
    return s ? `/profile?${s}` : "/profile";
  };

  return (
    <div className="flex flex-col gap-6">
      {!own ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-teal-600/15 px-4 py-3 text-sm font-semibold text-teal-700 dark:text-teal-300">
          <span>Viewing your profile as</span>
          <span className="flex gap-2">
            <Link href={href({ as: "follower" })} className={cn("rounded-lg px-2 py-1", viewer === "follower" && "bg-teal-600/20")}>A follower</Link>
            <Link href={href({ as: "signed_in" })} className={cn("rounded-lg px-2 py-1", viewer === "signed_in" && "bg-teal-600/20")}>Not following</Link>
            <Link href={href({ as: undefined })} className="rounded-lg px-2 py-1">Done</Link>
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold tracking-tight">Profile</h1>
          <div className="flex gap-2">
            {showsFeature(access, "social.follow") ? <IntentLink href="/people" className="rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium">Friends</IntentLink> : null}
            <Link href={href({ as: "follower" })} className="rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium">View as others</Link>
          </div>
        </div>
      )}

      <Card className="p-0">
        <div className="relative h-28 overflow-hidden rounded-t-2xl bg-surface-2" aria-hidden />
        <div className="px-5 pb-5">
          <div className="relative -mt-10 flex h-20 w-20 items-center justify-center rounded-full border-4 border-surface-1 bg-zinc-500 text-2xl font-bold text-white">
            {name.slice(0, 1).toUpperCase()}
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <h2 className="text-xl font-bold">{name}</h2>
            {own ? <Mascot mood={mood.mood} size={20} /> : null}
          </div>
          {profile.handle ? <p className="text-sm text-zinc-500">@{profile.handle}</p> : own ? <p className="text-sm text-zinc-500">No username yet</p> : null}
          {profile.bio?.trim() ? <p className="mt-2 text-sm">{profile.bio.trim()}</p> : null}
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {can.goal && !locked ? <span className="rounded-xl bg-surface-2 px-3 py-1">{GOAL_LABELS[profile.goal] ?? profile.goal}</span> : null}
            {own ? (
              <span className="flex items-center gap-1 rounded-xl bg-surface-2 px-3 py-1">
                {account === "private" ? <Lock aria-hidden className="h-3 w-3" /> : null}
                {account === "private" ? "Private account" : "Public account"}
              </span>
            ) : null}
          </div>
          <dl className="mt-5 grid grid-cols-3 border-y border-hairline py-3 text-center">
            <div><dt className="text-xs text-zinc-500">Workouts</dt><dd className="text-lg font-semibold tabular-nums">{page.totalWorkouts}</dd></div>
            {can.stats ? <div><dt className="text-xs text-zinc-500">This week</dt><dd className="text-lg font-semibold tabular-nums">{thisWeek}</dd></div> : null}
            {can.stats ? <div><dt className="text-xs text-zinc-500">Streak</dt><dd className="text-lg font-semibold tabular-nums">{page.streakWeeks} wk</dd></div> : null}
          </dl>
        </div>
      </Card>

      {locked ? (
        <Card className="flex flex-col items-center py-10 text-center">
          <Lock aria-hidden className="h-6 w-6 text-zinc-500" />
          <p className="mt-3 font-semibold">This account is private</p>
          <p className="text-sm text-zinc-500">Follow to see workouts, records and stats.</p>
        </Card>
      ) : (
        <>
          {hidden.length ? (
            <p className="flex items-center gap-2 rounded-xl bg-surface-1 px-3 py-2 text-xs text-zinc-500">
              <Lock aria-hidden className="h-3 w-3" /> Hidden from them: {hidden.map((k) => SECTION_COPY[k].title.toLowerCase()).join(", ")}
            </p>
          ) : null}

          {can.stats && page.totalWorkouts > 0 ? (
            <Card>
              <SectionTitle
                action={
                  <span className="flex gap-1 text-xs">
                    {METRICS.map((m) => (
                      <Link key={m.value} href={href({ metric: m.value })} className={cn("rounded-lg px-2 py-1", metric === m.value ? "bg-surface-2 font-semibold" : "text-zinc-500")}>
                        {m.label}
                      </Link>
                    ))}
                  </span>
                }
              >
                Last 12 weeks
              </SectionTitle>
              <p className="text-xl font-semibold tabular-nums">{latest ? fmt(bucketValue(latest, metric)) : "0"} <span className="text-sm font-normal text-zinc-500">this week</span></p>
              <div className="mt-3 flex h-28 items-end gap-1" role="img" aria-label={`${metric} per week, last 12 weeks`}>
                {page.weeks.map((w, i) => (
                  <div
                    key={w.start}
                    title={`${new Date(w.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })}: ${fmt(bucketValue(w, metric))}`}
                    className={cn("flex-1 rounded-md", i === page.weeks.length - 1 ? "bg-teal-500" : "bg-teal-500/45")}
                    style={{ height: `${Math.max(3, (bucketValue(w, metric) / max) * 100)}%` }}
                  />
                ))}
              </div>
              <div className="mt-4 flex gap-1" aria-label="Weekly goal">
                {weekGoalStates(page.weeks, 1).map((s, i) => (
                  <span key={page.weeks[i]!.start} className={cn("aspect-square flex-1 rounded-sm", s === "none" ? "bg-surface-2" : "bg-teal-500")} />
                ))}
              </div>
            </Card>
          ) : null}

          {can.records && page.pinned.length ? (
            <Card>
              <SectionTitle>Pinned lifts</SectionTitle>
              <ul className="divide-y divide-hairline">
                {page.pinned.map((r) => (
                  <li key={r.key} className="flex justify-between py-2">
                    <span>
                      <span className="font-medium">{r.name}</span>
                      <span className="block text-xs text-zinc-500">Heaviest {formatWeight(r.heaviest, unit)}</span>
                    </span>
                    <span className="text-right font-semibold tabular-nums">
                      {formatWeight(r.bestE1rm, unit)}
                      <span className="block text-xs font-normal text-zinc-500">e1RM</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {can.workouts && page.recent.length ? (
            <Card>
              <SectionTitle action={own ? <Link href="/workouts" className="text-sm text-teal-600">See all</Link> : undefined}>Workouts</SectionTitle>
              <ul className="divide-y divide-hairline">
                {page.recent.map((l) => (
                  <li key={l.id}>
                    <Link href={`/workouts/${l.id}`} className="flex justify-between py-2 hover:opacity-80">
                      <span className="font-medium">{l.name}</span>
                      <span className="text-sm text-zinc-500">{formatDate(l.started_at, tz)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </>
      )}

      {own ? (
        <>
          <Card>
            <SectionTitle>Edit</SectionTitle>
            <div className="flex flex-col gap-4">
              <HandleForm current={profile.handle ?? null} />
              <form action={saveBioAction} className="flex flex-col gap-2">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-zinc-500">Bio</span>
                  <textarea
                    name="bio"
                    defaultValue={profile.bio ?? ""}
                    maxLength={BIO_MAX}
                    rows={2}
                    className="rounded-xl border border-zinc-300 bg-white px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </label>
                <button type="submit" className="self-start rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium">Save bio</button>
              </form>
              <p className="text-xs text-zinc-500">Photo, banner and pinned lifts are set in the app for now.</p>
            </div>
          </Card>

          <Card>
            <SectionTitle>Privacy</SectionTitle>
            <form action={savePrivacyAction} className="flex flex-col gap-3 text-sm">
              <label className="flex items-center justify-between gap-3">
                <span>
                  <span className="font-medium">Account</span>
                  <span className="block text-xs text-zinc-500">Private: people ask to follow; you approve</span>
                </span>
                <select name="account_visibility" defaultValue={account} className="rounded-xl border border-zinc-300 bg-white px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950">
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                </select>
              </label>
              {SECTION_KEYS.map((key) => (
                <label key={key} className="flex items-center justify-between gap-3 border-t border-hairline pt-3">
                  <span>
                    <span className="font-medium">{SECTION_COPY[key].title}</span>
                    {SECTION_COPY[key].hint ? <span className="block text-xs text-zinc-500">{SECTION_COPY[key].hint}</span> : null}
                  </span>
                  <select name={key} defaultValue={map[key]} className="rounded-xl border border-zinc-300 bg-white px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950">
                    {AUDIENCES.map((a) => (
                      <option key={a} value={a}>{AUDIENCE_COPY[a]}</option>
                    ))}
                  </select>
                </label>
              ))}
              <p className="text-xs text-zinc-500">
                A private account shows Everyone settings to followers only. You always see all of your own data.
                Others can find you only after you turn on Friends.
              </p>
              <button type="submit" className="self-start rounded-xl bg-teal-600 px-4 py-2 font-semibold text-white">Save privacy</button>
            </form>
          </Card>
        </>
      ) : null}
    </div>
  );
}
