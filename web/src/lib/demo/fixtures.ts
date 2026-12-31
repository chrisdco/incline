import { SEED_EXERCISES } from "../../../../src/contracts/catalog/seed-exercises";
import { DEMO_NAME, DEMO_USER_ID } from "./flag";

/**
 * Demo data (lib/demo/db.ts): a believable intermediate lifter about ten
 * weeks into lifting three days a week, two-and-a-half weeks into a 12-week
 * plan. Everything is relative to now, so Today, streaks and "last 7 days"
 * always have something to show. `empty` is a brand-new account.
 * Deterministic: no Math.random, so screenshots compare cleanly.
 */

type Row = Record<string, unknown>;
const U = DEMO_USER_ID;
const DAY = 86_400_000;

function iso(ms: number) {
  return new Date(ms).toISOString();
}
function midnight(ms: number) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
let seq = 0;
const id = (p: string) => `${p}-${String(++seq).padStart(4, "0")}`;

const catalog = SEED_EXERCISES.map(([n, name, muscle, secondary, equipment]) => ({
  external_id: `seed:${n}`,
  name,
  body_part: muscle,
  equipment,
  target_muscle: muscle,
  secondary_muscles: secondary,
  movement_pattern: "",
  category: "strength",
  is_compound: secondary.length > 1,
  difficulty: "intermediate",
  instructions: [],
  gif_url: "",
  tips: "",
}));

/** [seed id, sets, reps min, reps max, start kg, kg added every 2 weeks] */
type Slot = [number, number, number, number, number, number];
const ROUTINES: { name: string; minutes: number; slots: Slot[] }[] = [
  { name: "Push A", minutes: 55, slots: [[1, 4, 5, 8, 70, 2.5], [4, 3, 6, 8, 42.5, 1.25], [15, 3, 8, 10, 24, 2], [10, 3, 12, 15, 8, 0], [12, 3, 10, 12, 25, 2.5]] },
  { name: "Pull A", minutes: 50, slots: [[5, 4, 6, 8, 60, 2.5], [6, 3, 6, 10, 0, 0], [8, 3, 8, 12, 55, 2.5], [14, 3, 12, 15, 20, 0], [11, 3, 10, 12, 12, 1]] },
  { name: "Legs A", minutes: 60, slots: [[2, 4, 5, 8, 90, 5], [7, 3, 8, 10, 80, 2.5], [13, 3, 10, 12, 140, 10], [27, 3, 10, 12, 35, 2.5], [29, 4, 12, 15, 60, 0]] },
];

export function demoTables(empty: boolean): Record<string, Row[]> {
  seq = 0;
  const now = Date.now();
  const today = midnight(now);
  const base: Record<string, Row[]> = {
    exercises: catalog,
    profiles: [
      {
        user_id: U,
        name: DEMO_NAME,
        goal: "muscle",
        bodyweight: empty ? null : 78.4,
        unit: "metric",
        experience_level: empty ? "beginner" : "intermediate",
        onboarding_completed: true,
        avatar_url: null,
        handle: empty ? null : "samlifts",
        bio: empty ? null : "Three days a week, chasing a 100 kg bench.",
        account_visibility: "private",
        visibility: null,
        pinned_lifts: empty ? [] : ["catalog:seed:1", "catalog:seed:2", "catalog:seed:3"],
      },
    ],
    user_preferences: [{ user_id: U, payload: empty ? {} : { weeklyWorkoutGoal: 3 }, updated_at: iso(now) }],
    workout_logs: [],
    set_entries: [],
    user_templates: [],
    user_template_exercises: [],
    user_programs: [],
    user_program_workouts: [],
    user_active_program: [],
    user_exercises: [],
    bodyweight_entries: [],
    body_measurements: [],
    inbox_items: [],
    threads: [],
    relationships: [],
    thread_messages: [],
    coach_memory: [],
    meal_logs: [],
    progression_decisions: [],
    account_deletions: [],
  };
  if (empty) return base;

  // Routines
  const routineIds = ROUTINES.map((r) => {
    const rid = id("rt");
    base.user_templates!.push({ id: rid, user_id: U, name: r.name, description: "", category: "strength", difficulty: "intermediate", estimated_minutes: r.minutes, deleted_at: null, created_at: iso(now - 80 * DAY), updated_at: iso(now - 20 * DAY) });
    r.slots.forEach(([ex, sets, lo, hi], i) =>
      base.user_template_exercises!.push({ id: id("rte"), user_id: U, template_id: rid, ref_type: "catalog", catalog_external_id: `seed:${ex}`, user_exercise_id: null, sort_order: i, target_sets: sets, target_reps_min: lo, target_reps_max: hi, rest_seconds: i === 0 ? 150 : 90, notes: "", superset_group: null, warmup_sets: i === 0 ? 2 : 0, deleted_at: null }),
    );
    return rid;
  });

  // A custom exercise, so custom rows render too.
  base.user_exercises!.push({ id: id("ux"), user_id: U, name: "Cable Y Raise", primary_muscle: "shoulders", movement_pattern: null, equipment: "cable", category: "strength", is_compound: false, tips: "", aliases: [], deleted_at: null, created_at: iso(now - 40 * DAY) });

  // Ten weeks of Mon/Wed/Fri, one missed session, the bench stalling the last three weeks.
  const firstMonday = today - ((new Date(today).getDay() + 6) % 7) * DAY - 9 * 7 * DAY;
  for (let w = 0; w < 10; w++) {
    for (let d = 0; d < 3; d++) {
      const day = firstMonday + (w * 7 + d * 2) * DAY;
      if (day > today) continue;
      if (w === 6 && d === 2) continue;
      const r = ROUTINES[d]!;
      const start = day + 18 * 3_600_000 + d * 600_000;
      const logId = id("wl");
      let volume = 0;
      let setIndex = 0;
      r.slots.forEach(([ex, sets, lo, hi, kg0, step]) => {
        const steps = Math.floor(w / 2);
        const stalled = ex === 1 && w >= 7;
        const kg = kg0 + (stalled ? Math.floor(6 / 2) : steps) * step;
        for (let s = 0; s < sets; s++) {
          const reps = stalled ? Math.max(lo, hi - 3 - s) : Math.max(lo, hi - s - (w % 2));
          volume += kg * reps;
          base.set_entries!.push({ id: id("se"), user_id: U, workout_log_id: logId, ref_type: "catalog", catalog_external_id: `seed:${ex}`, user_exercise_id: null, set_index: setIndex++, weight: kg, reps, completed: true, rest_seconds: null, superset_group: null, set_type: "working", rpe: s === sets - 1 ? 8.5 : 7.5, rep_quality: null, deleted_at: null, created_at: iso(start) });
        }
      });
      const minutes = r.minutes - 5 + ((w + d) % 4) * 3;
      base.workout_logs!.push({ id: logId, user_id: U, template_id: routineIds[d], name: r.name, started_at: iso(start), ended_at: iso(start + minutes * 60_000), duration_seconds: minutes * 60, total_volume: volume, unit: "metric", notes: w === 9 && d === 0 ? "Bench felt heavy, sleep was short." : "", deleted_at: null, created_at: iso(start) });
    }
  }

  // The active plan: 12 weeks, started 2.5 weeks ago, bench and squat as key lifts.
  const planId = id("pg");
  const startedAt = today - 17 * DAY;
  base.user_programs!.push({
    id: planId,
    user_id: U,
    name: "Winter arc",
    description: "Build through the winter: three full weeks of work, then a lighter one.",
    weeks: 12,
    goal: "build",
    body_goal: "gain",
    key_lifts: [
      { key: "catalog:seed:1", name: "Barbell Bench Press", target: { kg: 90, reps: 5 } },
      { key: "catalog:seed:2", name: "Barbell Back Squat", target: { kg: 120, reps: 5 } },
    ],
    steps_goal: 8000,
    deleted_at: null,
    created_at: iso(startedAt - DAY),
  });
  for (let wk = 1; wk <= 12; wk++)
    [1, 3, 5].forEach((day, i) =>
      base.user_program_workouts!.push({ id: id("pw"), user_id: U, program_id: planId, ref_type: "custom", user_template_id: routineIds[i], seed_template_id: null, week: wk, day, sort_order: 0, deleted_at: null }),
    );
  base.user_programs!.push({ id: id("pg"), user_id: U, name: "Summer cut", description: "", weeks: 8, goal: "cut", body_goal: "lose", key_lifts: [], steps_goal: 10000, deleted_at: null, created_at: iso(now - 200 * DAY) });
  base.user_active_program!.push({ user_id: U, custom_program_id: planId, started_at: iso(startedAt), deleted_at: null });

  // Bodyweight every 3 days, creeping up; waist monthly.
  for (let i = 0; i < 24; i++) {
    const t = today - (69 - i * 3) * DAY + 7 * 3_600_000;
    base.bodyweight_entries!.push({ id: id("bw"), user_id: U, weight: Math.round((76.6 + i * 0.08 + (i % 3 === 0 ? 0.3 : 0)) * 10) / 10, unit: "kg", recorded_at: iso(t), deleted_at: null });
  }
  for (let i = 0; i < 3; i++)
    base.body_measurements!.push({ id: id("bm"), user_id: U, metric: "waist", value: 82 + i * 0.4, unit: "cm", recorded_at: iso(today - (60 - i * 30) * DAY), deleted_at: null });

  const link = "c0000000-0000-4000-8000-000000000401";
  base.relationships!.push({ id: link, kind: "coach", from_user: "user_demo4", to_user: U, from_name: "Jamie", status: "pending", scopes: [], created_at: iso(now - DAY) });
  const thread = "c0000000-0000-4000-8000-000000000001";
  base.threads!.push({ id: thread, topic: "bug", subject: { type: "workout", id: "7", label: "Push day, 14 Dec" }, status: "answered", created_at: iso(now - 2 * DAY), updated_at: iso(now - DAY) });
  base.thread_messages!.push(
    { id: id("tm"), thread_id: thread, seq: 1, from_team: false, body: "The rest timer stopped when I locked my phone.", created_at: iso(now - 2 * DAY) },
    { id: id("tm"), thread_id: thread, seq: 2, from_team: true, body: "Thanks for telling us. Which phone do you have?", created_at: iso(now - DAY) },
  );
  base.inbox_items!.push(
    { id: id("in"), user_id: U, kind: "coach_invite", title: "Jamie wants to coach you", body: "Choose what they can see. Nothing is shared until you accept.", link: "coach", data: { link }, actor_id: "user_demo4", created_at: iso(now - DAY), read_at: null, deleted_at: null },
    { id: id("in"), user_id: U, kind: "message_reply", title: "Incline replied", body: "Thanks for telling us. Which phone do you have?", link: "thread", data: { thread }, actor_id: null, created_at: iso(now - DAY), read_at: null, deleted_at: null },
    { id: id("in"), user_id: U, kind: "announcement", title: "Plans can end now", body: "Set a goal and key lifts; Incline tells you when the plan is done.", link: "/programs", data: {}, actor_id: null, created_at: iso(now - 2 * DAY), read_at: null, deleted_at: null },
    { id: id("in"), user_id: U, kind: "ai_limit_warning", title: "80% of today's Ask allowance used", body: "It resets at midnight.", link: "/ai-limits", data: {}, actor_id: null, created_at: iso(now - 5 * 3_600_000), read_at: null, deleted_at: null },
    { id: id("in"), user_id: U, kind: "announcement", title: "Plan reminders", body: "Session days, phase starts and a Sunday check-in.", link: "/settings", data: {}, actor_id: null, created_at: iso(now - 9 * DAY), read_at: iso(now - 8 * DAY), deleted_at: null },
  );
  base.coach_memory!.push(
    { id: id("cm"), user_id: U, kind: "preference", text: "Trains Monday, Wednesday and Friday evenings.", source: "chat", status: "confirmed", created_at: iso(now - 30 * DAY), deleted_at: null },
    { id: id("cm"), user_id: U, kind: "injury", text: "Left shoulder gets cranky on dips.", source: "chat", status: "confirmed", created_at: iso(now - 50 * DAY), deleted_at: null },
  );
  return base;
}
