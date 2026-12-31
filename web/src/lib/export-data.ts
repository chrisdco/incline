import type { SupabaseClient } from "@supabase/supabase-js";

import { EXPORT_PHOTO_SECONDS, readAllRows, readFriends, readPhotos } from "../../../src/contracts/export/parts";
import { MEDIA_BUCKET } from "../../../src/contracts/social/media";

/** Everything of yours on the server, table by table. Deleted rows stay out. */
const TABLES = {
  routines: ["user_templates", "id,name,description,created_at,updated_at"],
  routineExercises: [
    "user_template_exercises",
    "id,template_id,ref_type,catalog_external_id,user_exercise_id,sort_order,warmup_sets,target_sets,target_reps_min,target_reps_max,rest_seconds,superset_group,notes",
  ],
  plans: ["user_programs", "id,name,description,weeks,goal,created_at,updated_at"],
  planDays: ["user_program_workouts", "id,program_id,ref_type,user_template_id,seed_template_id,week,day,sort_order"],
  customExercises: ["user_exercises", "id,name,primary_muscle,secondary_muscles,equipment,created_at"],
  bodyweight: ["bodyweight_entries", "id,weight,unit,recorded_at"],
  bodyMeasurements: ["body_measurements", "id,metric,value,unit,recorded_at"],
  gyms: ["gyms", "id,name,unit,bar_weight,plates"],
} as const;

type Row = { id: string } & Record<string, unknown>;

async function readTable(db: SupabaseClient, userId: string, table: string, columns: string): Promise<Row[]> {
  return readAllRows<Row>(async (lastId) => {
    let query = db.from(table).select(columns).eq("user_id", userId).is("deleted_at", null).order("id").limit(1000);
    if (lastId) query = query.gt("id", lastId);
    const { data, error } = await query;
    if (error) throw new Error("Couldn't read everything, so nothing was saved. Try again.");
    return (data ?? []) as unknown as Row[];
  });
}

export async function readWorkouts(db: SupabaseClient, userId: string) {
  const [logs, allSets] = await Promise.all([
    readTable(db, userId, "workout_logs", "id,name,started_at,ended_at,duration_seconds,total_volume,unit,notes"),
    readTable(
      db,
      userId,
      "set_entries",
      "id,workout_log_id,ref_type,catalog_external_id,user_exercise_id,set_index,weight,reps,completed,rest_seconds,set_type,rpe",
    ),
  ]);
  const workouts = logs
    .filter((l) => l.ended_at != null)
    .sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
  const finished = new Set(workouts.map((w) => w.id));
  return { workouts, sets: allSets.filter((s) => finished.has(String(s.workout_log_id))) };
}

export async function readEverything(db: SupabaseClient, userId: string) {
  const names = Object.keys(TABLES) as (keyof typeof TABLES)[];
  const [log, tables, friends, profile] = await Promise.all([
    readWorkouts(db, userId),
    Promise.all(names.map((name) => {
      const [table, columns] = TABLES[name];
      return readTable(db, userId, table, columns);
    })),
    readFriends(async (kind) => {
      const { data, error } = await db.rpc("social_list", { p_kind: kind });
      if (error) throw new Error("Couldn't read your Friends lists, so nothing was saved. Try again.");
      return data;
    }, async () => {
      const { data, error } = await db.rpc("comments_export");
      if (error) throw new Error("Couldn't read your comments, so nothing was saved. Try again.");
      return data;
    }, async () => {
      const failed = () => new Error("Couldn't read your profile photo, so nothing was saved. Try again.");
      const { data, error } = await db.rpc("media_mine");
      if (error) throw failed();
      return readPhotos(data, async (paths) => {
        const { data: links, error: refused } = await db.storage.from(MEDIA_BUCKET).createSignedUrls(paths, EXPORT_PHOTO_SECONDS);
        if (refused) throw failed();
        return links.map((l) => l.signedUrl);
      });
    }),
    db.from("profiles").select("name,handle,bio,goal,unit,account_visibility").eq("user_id", userId).maybeSingle(),
  ]);
  if (profile.error) throw new Error("Couldn't read your profile, so nothing was saved. Try again.");
  return {
    app: "incline" as const,
    exportedAt: new Date().toISOString(),
    profile: profile.data,
    ...log,
    ...(Object.fromEntries(names.map((name, i) => [name, tables[i]])) as Record<keyof typeof TABLES, Row[]>),
    friends,
  };
}

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function setsCsv({ workouts, sets }: { workouts: Row[]; sets: Row[] }): string {
  const byId = new Map(workouts.map((w) => [w.id, w]));
  const order = new Map(workouts.map((w, i) => [w.id, i]));
  const at = (s: Row) => order.get(String(s.workout_log_id)) ?? 0;
  const lines = ["workout_id,workout_name,date,exercise_ref,weight,reps,completed,set_type"];
  for (const s of [...sets].sort((a, b) => at(a) - at(b) || Number(a.set_index) - Number(b.set_index))) {
    const log = byId.get(String(s.workout_log_id));
    const ref = s.ref_type === "catalog" ? s.catalog_external_id : s.user_exercise_id;
    lines.push([log?.id, log?.name, String(log?.started_at ?? "").slice(0, 10), ref, s.weight, s.reps, s.completed, s.set_type].map(csvCell).join(","));
  }
  return lines.join("\n");
}
