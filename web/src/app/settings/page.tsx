import Link from "next/link";

import { IntentLink } from "@/components/intent-link";
import { sharedText } from "../../../../src/contracts/people/coach";
import { getMyAccess } from "@/lib/access";
import { showsAnyAi, showsFeature } from "../../../../src/contracts/access/features";
import { getPrefs, getProfile, updateProfileAction } from "@/lib/queries";
import { getCoachLinks } from "@/lib/coach-actions";
import { getDeletionStatusAction } from "@/lib/account-actions";
import { setAutonomyAction } from "@/lib/progression-actions";
import { setMascotAction } from "@/lib/prefs-actions";
import { DEFAULT_MASCOT, isMascotPref, MASCOT_ABOUT, MASCOT_STYLE_COPY, MASCOT_STYLES, type MascotPref } from "../../../../src/contracts/visual/mascot";
import { Mascot } from "@/components/mascot";
import { AUTONOMY_COPY, PROGRESSION_AUTONOMY, isProgressionAutonomy } from "../../../../src/contracts/coaching/progression";
import DangerZone from "@/components/danger-zone";
import { SaveProfileButton } from "@/components/save-button";
import { Card, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

const GOALS = ["build_muscle", "gain_strength", "lose_fat", "improve_endurance"];

export default async function SettingsPage() {
  // Shipped dark until real users: no status query, no danger zone, no extra
  // network. Flip ACCOUNT_DELETION_ENABLED to expose the whole flow.
  const deletionEnabled = process.env.ACCOUNT_DELETION_ENABLED === "true";
  const [{ access }, profile, prefs, coaches, deletion] = await Promise.all([
    getMyAccess(),
    getProfile(),
    getPrefs(),
    getCoachLinks(),
    deletionEnabled ? getDeletionStatusAction() : Promise.resolve(null),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-extrabold tracking-tight">Settings</h1>

      <Card>
        <SectionTitle>Profile</SectionTitle>
        {!profile ? (
          <p className="text-sm text-zinc-500">No profile yet. Finish setting up in the app first.</p>
        ) : (
          <form action={updateProfileAction} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-zinc-500">Name</span>
              <input
                name="name"
                autoComplete="name"
                spellCheck={false}
                defaultValue={profile.name}
                required
                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-950"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-zinc-500">Goal</span>
                <select
                  name="goal"
                  defaultValue={profile.goal}
                  className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {GOALS.map((g) => (
                    <option key={g} value={g}>{g.replace(/_/g, " ")}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-zinc-500">Units</span>
                <select
                  name="unit"
                  defaultValue={profile.unit}
                  className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="metric">Metric (kg)</option>
                  <option value="imperial">Imperial (lb)</option>
                </select>
              </label>
            </div>
            <SaveProfileButton />
          </form>
        )}
      </Card>

      <Card>
        <SectionTitle>Coaching</SectionTitle>
        {coaches?.length ? (
          <ul className="mb-4 divide-y divide-hairline border-b border-hairline">
            {coaches.map((c) => (
              <li key={c.id}>
                <IntentLink
                  href={`/coach/${c.id}`}
                  className="-mx-2 block rounded-xl px-2 py-3 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <span className="block text-sm font-medium">{c.status === "pending" ? `${c.from_name} wants to coach you` : `${c.from_name}, your coach`}</span>
                  <span className="block text-xs text-zinc-500">{sharedText(c)}</span>
                </IntentLink>
              </li>
            ))}
          </ul>
        ) : null}
        <form action={setAutonomyAction} className="flex flex-col gap-3">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Plateau fixes</legend>
            {PROGRESSION_AUTONOMY.map((m) => (
              <label key={m} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="autonomy"
                  value={m}
                  defaultChecked={(isProgressionAutonomy(prefs.progressionAutonomy) ? prefs.progressionAutonomy : "ask") === m}
                  className="mt-1 accent-teal-600"
                />
                <span>
                  <span className="font-medium">{AUTONOMY_COPY[m].label}</span>
                  <span className="block text-zinc-500">{AUTONOMY_COPY[m].detail}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <button className="self-start rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600">
            Save
          </button>
          <p className="text-xs text-zinc-500">Syncs to your phone.{showsAnyAi(access) ? " Suggestions from Claude or Ask always wait for you." : null}</p>
        </form>
      </Card>

      <Card>
        <SectionTitle>Character</SectionTitle>
        <form action={setMascotAction} className="flex flex-col gap-3">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm text-zinc-500">{MASCOT_ABOUT}</legend>
            {([...MASCOT_STYLES, "off"] as MascotPref[]).map((m) => (
              <label key={m} className="flex items-center gap-3 text-sm">
                <input
                  type="radio"
                  name="mascot"
                  value={m}
                  defaultChecked={(isMascotPref(prefs.mascot) ? prefs.mascot : DEFAULT_MASCOT) === m}
                  className="accent-teal-600"
                />
                <span className="inline-flex size-7 items-center justify-center">
                  {m === "off" ? <span className="size-1.5 rounded-full bg-zinc-400" /> : <Mascot look={m} mood="happy" size={24} />}
                </span>
                <span>
                  <span className="font-medium">{MASCOT_STYLE_COPY[m].label}</span>
                  <span className="block text-zinc-500">{MASCOT_STYLE_COPY[m].hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <button className="self-start rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600">
            Save
          </button>
        </form>
      </Card>

      <Card>
        <SectionTitle>Your data</SectionTitle>
        <p className="mb-3 text-sm text-zinc-500">Bring workouts in from Strong or Hevy, or take everything out as a file.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/import" className="rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            Import
          </Link>
          <Link href="/export" className="rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            Export
          </Link>
          <Link href="/privacy" className="rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            Privacy
          </Link>
        </div>
        <p className="mt-3 text-sm text-zinc-500">
          Want your account and data gone?{" "}
          <Link href="/privacy#delete" className="font-medium text-foreground underline underline-offset-4 hover:text-teal-600 focus-visible:ring-2 focus-visible:ring-teal-600">
            How to delete your account
          </Link>
        </p>
      </Card>

      <Card>
        <SectionTitle>Messages</SectionTitle>
        <p className="mb-3 text-sm text-zinc-500">Report a problem, share an idea or ask a question, and read the replies.</p>
        <Link href="/messages" className="inline-block rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
          Message Incline
        </Link>
      </Card>

      {showsFeature(access, "mcp") ? (
        <Card>
          <SectionTitle>Connected AI</SectionTitle>
          <p className="mb-3 text-sm text-zinc-500">Connect Claude and other AI apps, choose what they can change, and undo what they did.</p>
          <Link href="/connected-ai" className="inline-block rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            Manage connections
          </Link>
        </Card>
      ) : null}

      {showsFeature(access, "ai.ask") || showsFeature(access, "mcp") ? (
        <Card>
          <SectionTitle>What Incline knows</SectionTitle>
          <p className="mb-3 text-sm text-zinc-500">Facts Ask and Claude use to tailor answers, like an injury or the equipment you have. Edit or delete any of them.</p>
          <Link href="/memory" className="inline-block rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            See memory
          </Link>
        </Card>
      ) : null}

      {(["ai.ask", "ai.narrate", "ai.plans"] as const).some((k) => showsFeature(access, k)) ? (
        <Card>
          <SectionTitle>AI limits</SectionTitle>
          <p className="mb-3 text-sm text-zinc-500">Today&apos;s allowance for each AI feature, and asking for more.</p>
          <Link href="/ai-limits" className="inline-block rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            See limits
          </Link>
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Synced preferences (read-only)</SectionTitle>
        <p className="mb-2 text-sm text-zinc-500">Account-level prefs sync from mobile. Device settings stay on-device.</p>
        <pre className="overflow-x-auto rounded-xl bg-zinc-100 p-3 text-xs dark:bg-zinc-900">
          {JSON.stringify(prefs, null, 2)}
        </pre>
      </Card>

      <DangerZone status={deletionEnabled ? deletion : null} enabled={deletionEnabled} />
    </div>
  );
}
