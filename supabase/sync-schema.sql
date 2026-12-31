-- Incline user-data sync tables (run in Supabase SQL Editor after catalog schema).
-- Idempotent: safe to re-run. Tables/indexes use IF NOT EXISTS; policies are dropped then recreated.
-- RLS: Clerk JWT `sub` must equal user_id. Configure Clerk as a Supabase third-party
-- JWT provider (or JWT template) so auth.jwt()->>'sub' is the Clerk user id.

-- Profiles (one row per Clerk user)
CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  goal TEXT NOT NULL DEFAULT 'build_muscle',
  bodyweight DOUBLE PRECISION,
  unit TEXT NOT NULL DEFAULT 'metric',
  experience_level TEXT NOT NULL DEFAULT 'intermediate',
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  avatar_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

-- Custom exercises only (catalog stays in public.exercises)
CREATE TABLE IF NOT EXISTS user_exercises (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  primary_muscle TEXT NOT NULL,
  movement_pattern TEXT,
  equipment TEXT NOT NULL,
  category TEXT NOT NULL,
  is_compound BOOLEAN NOT NULL DEFAULT false,
  tips TEXT DEFAULT '',
  aliases TEXT[] DEFAULT '{}',
  secondary_muscles TEXT[] DEFAULT '{}',
  instructions TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_user_exercises_user_updated
  ON user_exercises (user_id, updated_at);

CREATE TABLE IF NOT EXISTS user_templates (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'strength',
  difficulty TEXT NOT NULL DEFAULT 'intermediate',
  estimated_minutes INTEGER NOT NULL DEFAULT 45,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_user_templates_user_updated
  ON user_templates (user_id, updated_at);

CREATE TABLE IF NOT EXISTS user_template_exercises (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  template_id UUID NOT NULL REFERENCES user_templates(id),
  ref_type TEXT NOT NULL CHECK (ref_type IN ('catalog', 'custom')),
  catalog_external_id TEXT,
  user_exercise_id UUID REFERENCES user_exercises(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  target_sets INTEGER NOT NULL DEFAULT 3,
  target_reps_min INTEGER NOT NULL DEFAULT 8,
  target_reps_max INTEGER NOT NULL DEFAULT 12,
  rest_seconds INTEGER NOT NULL DEFAULT 90,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_user_template_exercises_user_updated
  ON user_template_exercises (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_user_template_exercises_template
  ON user_template_exercises (template_id);
ALTER TABLE user_template_exercises ADD COLUMN IF NOT EXISTS superset_group INTEGER;
ALTER TABLE user_template_exercises ADD COLUMN IF NOT EXISTS warmup_sets INTEGER NOT NULL DEFAULT 0 CHECK (warmup_sets BETWEEN 0 AND 10);

CREATE TABLE IF NOT EXISTS workout_logs (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  template_id UUID REFERENCES user_templates(id),
  name TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  total_volume DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'metric',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_workout_logs_user_updated
  ON workout_logs (user_id, updated_at);

CREATE TABLE IF NOT EXISTS set_entries (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  workout_log_id UUID NOT NULL REFERENCES workout_logs(id),
  ref_type TEXT NOT NULL CHECK (ref_type IN ('catalog', 'custom')),
  catalog_external_id TEXT,
  user_exercise_id UUID REFERENCES user_exercises(id),
  set_index INTEGER NOT NULL DEFAULT 0,
  weight DOUBLE PRECISION NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT false,
  rest_seconds INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
ALTER TABLE set_entries ADD COLUMN IF NOT EXISTS superset_group INTEGER;
ALTER TABLE set_entries ADD COLUMN IF NOT EXISTS set_type TEXT NOT NULL DEFAULT 'working';
ALTER TABLE set_entries ADD COLUMN IF NOT EXISTS rpe INTEGER;
-- Rep quality ('dirty' = form broke / forced reps). NULL = not marked.
ALTER TABLE set_entries ADD COLUMN IF NOT EXISTS rep_quality TEXT CHECK (rep_quality IN ('dirty'));
CREATE INDEX IF NOT EXISTS idx_set_entries_user_updated
  ON set_entries (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_set_entries_log
  ON set_entries (workout_log_id);

CREATE TABLE IF NOT EXISTS bodyweight_entries (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  weight DOUBLE PRECISION NOT NULL,
  unit TEXT NOT NULL DEFAULT 'kg',
  recorded_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_bodyweight_user_updated
  ON bodyweight_entries (user_id, updated_at);

CREATE TABLE IF NOT EXISTS body_measurements (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  metric TEXT NOT NULL,
  value DOUBLE PRECISION NOT NULL,
  unit TEXT NOT NULL DEFAULT 'cm',
  recorded_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_body_measurements_user_updated
  ON body_measurements (user_id, updated_at);

-- Gym profiles (#243; docs/migrations/gyms.sql)
CREATE TABLE IF NOT EXISTS gyms (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'metric',
  bar_weight DOUBLE PRECISION NOT NULL,
  plates JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_gyms_user_updated
  ON gyms (user_id, updated_at);

ALTER TABLE workout_logs ADD COLUMN IF NOT EXISTS gym_uuid TEXT;

-- Progression decisions (docs/decisions/PROGRESSION.md §4; supabase/progression.sql)
CREATE TABLE IF NOT EXISTS progression_decisions (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  exercise_ref TEXT NOT NULL CHECK (char_length(exercise_ref) <= 200),
  exercise_name TEXT NOT NULL DEFAULT '' CHECK (char_length(exercise_name) <= 120),
  remedy TEXT NOT NULL CHECK (remedy IN ('reset', 'add_set', 'rep_range', 'swap', 'deload', 'keep_going')),
  params JSONB,
  status TEXT NOT NULL CHECK (status IN ('proposed', 'applied', 'declined', 'done', 'reverted')),
  source TEXT NOT NULL CHECK (source ~ '^(coach|user|web|app_ai|mcp:[a-z0-9._-]{1,64})$'),
  rationale TEXT NOT NULL DEFAULT '' CHECK (char_length(rationale) <= 600),
  rule_version TEXT NOT NULL DEFAULT '',
  resume_after_sessions INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_progression_decisions_user_updated
  ON progression_decisions (user_id, updated_at);

-- Ask memory (docs/decisions/AI-CHAT.md §5): facts the user owns
CREATE TABLE IF NOT EXISTS coach_memory (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('goal', 'constraint', 'preference', 'equipment', 'schedule', 'other')),
  text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 200),
  source TEXT NOT NULL CHECK (source IN ('user', 'chat', 'extraction', 'feedback')),
  source_ref TEXT CHECK (char_length(source_ref) <= 100),
  confidence REAL NOT NULL DEFAULT 1 CHECK (confidence BETWEEN 0 AND 1),
  status TEXT NOT NULL CHECK (status IN ('suggested', 'confirmed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_coach_memory_user_updated
  ON coach_memory (user_id, updated_at);

-- Meals logged from Claude (docs/decisions/HEALTH.md "Meals"). `items` holds the
-- foods, each with its own id (src/contracts/nutrition/meals.ts).
CREATE TABLE IF NOT EXISTS meal_logs (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')),
  eaten_at TIMESTAMPTZ NOT NULL,
  items JSONB NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) BETWEEN 1 AND 20
    AND octet_length(items::text) <= 16000),
  source TEXT NOT NULL DEFAULT '' CHECK (char_length(source) <= 60),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_meal_logs_user_eaten
  ON meal_logs (user_id, eaten_at DESC);

-- Row Level Security
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_template_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE set_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE bodyweight_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE body_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE gyms ENABLE ROW LEVEL SECURITY;
ALTER TABLE progression_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE coach_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_logs ENABLE ROW LEVEL SECURITY;

-- Clerk JWT sub == user_id
DROP POLICY IF EXISTS "profiles_own" ON profiles;
CREATE POLICY "profiles_own" ON profiles
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "user_exercises_own" ON user_exercises;
CREATE POLICY "user_exercises_own" ON user_exercises
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "user_templates_own" ON user_templates;
CREATE POLICY "user_templates_own" ON user_templates
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "user_template_exercises_own" ON user_template_exercises;
CREATE POLICY "user_template_exercises_own" ON user_template_exercises
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "workout_logs_own" ON workout_logs;
CREATE POLICY "workout_logs_own" ON workout_logs
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "set_entries_own" ON set_entries;
CREATE POLICY "set_entries_own" ON set_entries
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "bodyweight_entries_own" ON bodyweight_entries;
CREATE POLICY "bodyweight_entries_own" ON bodyweight_entries
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "body_measurements_own" ON body_measurements;
CREATE POLICY "body_measurements_own" ON body_measurements
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "gyms_own" ON gyms;
CREATE POLICY "gyms_own" ON gyms
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "progression_decisions_own" ON progression_decisions;
CREATE POLICY "progression_decisions_own" ON progression_decisions
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "coach_memory_own" ON coach_memory;
CREATE POLICY "coach_memory_own" ON coach_memory
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "meal_logs_own" ON meal_logs;
CREATE POLICY "meal_logs_own" ON meal_logs
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

CREATE TABLE IF NOT EXISTS user_programs (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  weeks INTEGER NOT NULL DEFAULT 4,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
-- What the plan is for (PLANS.md §12). Nullable / defaulted: older apps omit them.
ALTER TABLE user_programs ADD COLUMN IF NOT EXISTS goal TEXT CHECK (goal IN ('muscle','strength','general'));
ALTER TABLE user_programs ADD COLUMN IF NOT EXISTS body_goal TEXT CHECK (body_goal IN ('gain','lose','maintain'));
ALTER TABLE user_programs ADD COLUMN IF NOT EXISTS key_lifts JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE user_programs ADD COLUMN IF NOT EXISTS steps_goal INTEGER CHECK (steps_goal IS NULL OR steps_goal BETWEEN 1000 AND 50000);
CREATE INDEX IF NOT EXISTS idx_user_programs_user_updated
  ON user_programs (user_id, updated_at);

CREATE TABLE IF NOT EXISTS user_program_workouts (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  program_id UUID NOT NULL REFERENCES user_programs(id),
  ref_type TEXT NOT NULL CHECK (ref_type IN ('custom', 'seed')),
  user_template_id UUID REFERENCES user_templates(id),
  seed_template_id INTEGER,
  week INTEGER NOT NULL DEFAULT 1,
  day INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_user_program_workouts_user_updated
  ON user_program_workouts (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_user_program_workouts_program
  ON user_program_workouts (program_id);

CREATE TABLE IF NOT EXISTS user_active_program (
  user_id TEXT PRIMARY KEY,
  custom_program_id UUID REFERENCES user_programs(id),
  seed_program_id INTEGER,
  started_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
-- Plans shift (PLANS.md §4a). starts_on is the start as a calendar date (the
-- server has no viewer timezone; started_at is the phone's local midnight).
-- adjustments: what the person decided (skips, "not today", keep dates).
-- Older apps omit both; readers trust starts_on only within a day of started_at.
ALTER TABLE user_active_program ADD COLUMN IF NOT EXISTS starts_on DATE;
ALTER TABLE user_active_program ADD COLUMN IF NOT EXISTS adjustments JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE user_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_program_workouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_active_program ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_programs_own" ON user_programs;
CREATE POLICY "user_programs_own" ON user_programs
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "user_program_workouts_own" ON user_program_workouts;
CREATE POLICY "user_program_workouts_own" ON user_program_workouts
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "user_active_program_own" ON user_active_program;
CREATE POLICY "user_active_program_own" ON user_active_program
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_preferences_own" ON user_preferences;
CREATE POLICY "user_preferences_own" ON user_preferences
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

CREATE TABLE IF NOT EXISTS workout_photos (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  workout_log_id UUID NOT NULL REFERENCES workout_logs(id),
  storage_path TEXT,
  content_type TEXT NOT NULL DEFAULT 'image/jpeg',
  byte_size INTEGER,
  checksum TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_workout_photos_user_updated
  ON workout_photos (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_workout_photos_log
  ON workout_photos (workout_log_id);

ALTER TABLE workout_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workout_photos_own" ON workout_photos;
CREATE POLICY "workout_photos_own" ON workout_photos
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

-- A row only ever belongs to something of the same person: a set to their own workout,
-- a routine row to their own routine. A plain reference checks that the id exists, not whose it is.
DO $$
DECLARE l record; parent text;
BEGIN
  FOREACH parent IN ARRAY ARRAY['workout_logs', 'user_templates', 'user_exercises', 'user_programs'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = parent || '_owner_key') THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I UNIQUE (user_id, id)', parent, parent || '_owner_key');
    END IF;
  END LOOP;
  FOR l IN SELECT * FROM (VALUES
    ('set_entries', 'workout_log_id', 'workout_logs'),
    ('set_entries', 'user_exercise_id', 'user_exercises'),
    ('workout_photos', 'workout_log_id', 'workout_logs'),
    ('workout_logs', 'template_id', 'user_templates'),
    ('user_template_exercises', 'template_id', 'user_templates'),
    ('user_template_exercises', 'user_exercise_id', 'user_exercises'),
    ('user_program_workouts', 'program_id', 'user_programs'),
    ('user_program_workouts', 'user_template_id', 'user_templates'),
    ('user_active_program', 'custom_program_id', 'user_programs')
  ) AS v (child, col, parent) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = l.child || '_' || l.col || '_own') THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (user_id, %I) REFERENCES %I (user_id, id)',
        l.child, l.child || '_' || l.col || '_own', l.col, l.parent);
    END IF;
  END LOOP;
END $$;

-- Photos only, 10 MB each (the app sends JPEGs well under 1 MB).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('workout-photos', 'workout-photos', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "workout_photos_storage_own" ON storage.objects;
CREATE POLICY "workout_photos_storage_own" ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'workout-photos'
    AND (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
  )
  WITH CHECK (
    bucket_id = 'workout-photos'
    AND (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
  );

-- Where each device's pull has got to (TECH-DECISIONS §13): the server's own
-- time of the last write, on every synced table. updated_at says which edit is
-- newer and is stamped by the phone, so a workout logged offline arrives with an
-- old one, behind the place other devices have already read to.
-- The lock makes one person's writes take turns, so a row never appears behind
-- a later synced_at that was already read. Clients can't set it.
--
-- field_times (docs/decisions/SYNC-MERGE.md): when each column last changed, by
-- the clock of whoever changed it: {"name": time, "*": time of all the others}.
-- NULL = every column changed at updated_at. sync_push writes it. For anyone
-- who updates a table directly (web, MCP, claim_handle) the trigger does.
DO $$
DECLARE
  t text;
BEGIN
  -- Before the trigger function below reads it.
  FOREACH t IN ARRAY ARRAY['profiles', 'user_exercises', 'user_templates', 'user_template_exercises', 'user_programs',
    'user_program_workouts', 'user_active_program', 'user_preferences', 'workout_logs', 'set_entries', 'workout_photos',
    'bodyweight_entries', 'body_measurements', 'gyms', 'progression_decisions', 'coach_memory', 'meal_logs'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ', t);
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS field_times JSONB', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.stamp_synced_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  -- Columns that only make sense together change together: the same list as
  -- TOGETHER in src/sync/merge.ts (server-model.test.ts compares them).
  c_together constant jsonb := '{
    "user_template_exercises": [["ref_type", "catalog_external_id", "user_exercise_id"], ["target_reps_min", "target_reps_max"]],
    "user_program_workouts": [["ref_type", "user_template_id", "seed_template_id"], ["week", "day"]],
    "workout_logs": [["started_at", "ended_at", "duration_seconds"]],
    "set_entries": [["ref_type", "catalog_external_id", "user_exercise_id"]],
    "bodyweight_entries": [["weight", "unit"]],
    "body_measurements": [["metric", "value", "unit"]],
    "gyms": [["unit", "bar_weight", "plates"]],
    "coach_memory": [["kind", "text", "source", "source_ref", "confidence", "status", "expires_at"]],
    "progression_decisions": [["exercise_ref", "exercise_name", "remedy", "params", "status", "source", "rationale",
      "rule_version", "resume_after_sessions", "resolved_at"]],
    "user_active_program": [["custom_program_id", "seed_program_id", "started_at", "starts_on", "adjustments", "deleted_at"]]
  }';
  v_changed jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('sync:' || NEW.user_id, 0));
  NEW.synced_at := clock_timestamp();
  IF TG_OP = 'UPDATE' AND NEW.field_times IS NOT DISTINCT FROM OLD.field_times THEN
    SELECT jsonb_object_agg(n.key, to_jsonb(NEW.updated_at)) INTO v_changed
    FROM jsonb_each(to_jsonb(NEW)) AS n
    JOIN jsonb_each(to_jsonb(OLD)) AS o ON o.key = n.key
    WHERE n.value IS DISTINCT FROM o.value
      AND n.key NOT IN ('id', 'user_id', 'updated_at', 'synced_at', 'field_times');
    IF v_changed IS NOT NULL THEN
      SELECT v_changed || coalesce(jsonb_object_agg(c.name, to_jsonb(NEW.updated_at)), '{}'::jsonb) INTO v_changed
      FROM jsonb_array_elements(coalesce(c_together -> TG_TABLE_NAME::text, '[]'::jsonb)) AS g(cols)
      CROSS JOIN LATERAL jsonb_array_elements_text(g.cols) AS c(name)
      WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(g.cols) AS x(name) WHERE v_changed ? x.name);
      NEW.field_times := jsonb_build_object('*', OLD.updated_at) || coalesce(OLD.field_times, '{}'::jsonb) || v_changed;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles', 'user_exercises', 'user_templates', 'user_template_exercises', 'user_programs',
    'user_program_workouts', 'user_active_program', 'user_preferences', 'workout_logs', 'set_entries', 'workout_photos',
    'bodyweight_entries', 'body_measurements', 'gyms', 'progression_decisions', 'coach_memory', 'meal_logs'] LOOP
    EXECUTE format('UPDATE %I SET synced_at = least(updated_at, now()) WHERE synced_at IS NULL', t);
    EXECUTE format('DROP TRIGGER IF EXISTS stamp_synced_at ON %I', t);
    EXECUTE format('CREATE TRIGGER stamp_synced_at BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION public.stamp_synced_at()', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (user_id, synced_at)', 'idx_' || t || '_user_synced', t);
  END LOOP;
END $$;

-- Batched last-write-wins push (#139 / #143). The client sends one call per
-- table chunk: p_ops = [{"op": "upsert" | "delete", "row": {...cloud columns}}].
-- Returns one (idx, status, message) per op, idx = 0-based position in p_ops:
--   applied  row written, or at least one of its changed columns
--   stale    cloud row is as new or newer (ties keep the incumbent), or the
--            profile guard refused an empty placeholder over a named profile
--   absent   delete for a row the cloud never had (nothing to tombstone)
--   error    this row failed (message = SQLSTATE: text); other rows still apply
-- An op may say which columns it really changed and when (SYNC-MERGE.md):
-- "changed": {column: time}. Each of those columns is written if its time is
-- later than the one the row has for it; the others are left alone. An op
-- without it (older app versions) is compared and written as a whole row.
-- SECURITY INVOKER: every write runs under the caller's RLS policies. user_id
-- is forced to the JWT sub, so a client can never write as someone else.
-- Upserts write only the columns present in the row (missing ones take their
-- default on insert and keep their value on update), but the row must still
-- be insertable: Postgres checks NOT NULL before resolving the conflict.
-- Deletes are tombstone-only updates (their payloads carry no full row).
CREATE OR REPLACE FUNCTION public.sync_push(p_table text, p_ops jsonb)
RETURNS TABLE (idx integer, status text, message text)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_sub text := auth.jwt() ->> 'sub';
  v_pk text;
  v_rel regclass;
  v_guard text := '';
  v_op jsonb;
  v_row jsonb;
  v_cols text;
  v_sel text;
  v_set text;
  v_hit boolean;
  v_n integer;
  v_changed jsonb;
  v_times jsonb;
  v_won jsonb;
  v_cur jsonb;
BEGIN
  IF v_sub IS NULL OR v_sub = '' THEN
    RAISE EXCEPTION 'sync_push: request has no authenticated subject'
      USING ERRCODE = '28000';
  END IF;

  v_pk := CASE p_table
    WHEN 'profiles' THEN 'user_id'
    WHEN 'user_active_program' THEN 'user_id'
    WHEN 'user_preferences' THEN 'user_id'
    WHEN 'user_exercises' THEN 'id'
    WHEN 'user_templates' THEN 'id'
    WHEN 'user_template_exercises' THEN 'id'
    WHEN 'user_programs' THEN 'id'
    WHEN 'user_program_workouts' THEN 'id'
    WHEN 'workout_logs' THEN 'id'
    WHEN 'set_entries' THEN 'id'
    WHEN 'workout_photos' THEN 'id'
    WHEN 'bodyweight_entries' THEN 'id'
    WHEN 'body_measurements' THEN 'id'
    WHEN 'gyms' THEN 'id'
    WHEN 'progression_decisions' THEN 'id'
    WHEN 'coach_memory' THEN 'id'
    WHEN 'meal_logs' THEN 'id'
  END;
  IF v_pk IS NULL THEN
    RAISE EXCEPTION 'sync_push: unknown table %', p_table USING ERRCODE = '22023';
  END IF;
  v_rel := format('public.%I', p_table)::regclass;

  -- Never clobber a named cloud profile with an empty local placeholder
  -- (fresh install / post-wipe device before onboarding).
  IF p_table = 'profiles' THEN
    v_guard := ' AND NOT (btrim(coalesce(excluded.name, '''')) = '''''
      || ' AND NOT coalesce(excluded.onboarding_completed, false)'
      || ' AND (btrim(t.name) <> '''' OR t.onboarding_completed))';
  END IF;

  -- The lock every write below takes anyway (stamp_synced_at), taken before the
  -- first read, so a merge never works from a row that is about to change.
  PERFORM pg_advisory_xact_lock(hashtextextended('sync:' || v_sub, 0));

  FOR idx, v_op IN
    SELECT (e.ord - 1)::integer, e.value
    FROM jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) WITH ORDINALITY AS e(value, ord)
  LOOP
    status := NULL;
    message := NULL;
    BEGIN
      v_row := (coalesce(v_op -> 'row', '{}'::jsonb) - 'field_times' - 'synced_at') || jsonb_build_object('user_id', v_sub);
      IF v_row ->> v_pk IS NULL THEN
        RAISE EXCEPTION 'missing %', v_pk USING ERRCODE = '22023';
      END IF;
      IF v_row ->> 'updated_at' IS NULL THEN
        RAISE EXCEPTION 'missing updated_at' USING ERRCODE = '22023';
      END IF;

      v_changed := CASE WHEN jsonb_typeof(v_op -> 'changed') = 'object' THEN v_op -> 'changed' END;
      v_cur := NULL;
      IF v_changed IS NOT NULL THEN
        EXECUTE format('SELECT to_jsonb(t) FROM %1$s AS t, jsonb_populate_record(NULL::%1$s, $1) AS r WHERE t.%2$I = r.%2$I',
          v_rel, v_pk) INTO v_cur USING v_row;
      END IF;

      IF v_cur IS NOT NULL THEN
        -- Column by column. A placeholder profile never wins (see v_guard).
        v_times := jsonb_build_object('*', v_cur -> 'updated_at')
          || coalesce(nullif(v_cur -> 'field_times', 'null'::jsonb), '{}'::jsonb);
        SELECT string_agg(format('%1$I = r.%1$I', a.attname), ', '), jsonb_object_agg(a.attname, v_changed -> a.attname::text)
        INTO v_set, v_won
        FROM pg_attribute AS a
        WHERE a.attrelid = v_rel AND a.attnum > 0 AND NOT a.attisdropped
          AND a.attname::text NOT IN ('id', 'user_id', 'updated_at', 'synced_at', 'field_times')
          AND v_row ? a.attname::text
          AND (v_changed ->> a.attname::text)::timestamptz
            > coalesce(v_times ->> a.attname::text, v_times ->> '*')::timestamptz;
        IF v_set IS NULL OR (p_table = 'profiles'
          AND btrim(coalesce(v_row ->> 'name', '')) = '' AND NOT coalesce((v_row ->> 'onboarding_completed')::boolean, false)
          AND (btrim(v_cur ->> 'name') <> '' OR (v_cur ->> 'onboarding_completed')::boolean)) THEN
          status := 'stale';
        ELSE
          EXECUTE format(
            'UPDATE %1$s AS t SET %3$s, updated_at = greatest(t.updated_at, r.updated_at), field_times = $2
               FROM jsonb_populate_record(NULL::%1$s, $1) AS r WHERE t.%2$I = r.%2$I',
            v_rel, v_pk, v_set) USING v_row, v_times || v_won;
          status := 'applied';
        END IF;
      ELSIF coalesce(v_op ->> 'op', 'upsert') = 'delete' THEN
        EXECUTE format(
          'UPDATE %1$s AS t
             SET deleted_at = coalesce(r.deleted_at, r.updated_at), updated_at = r.updated_at
             FROM jsonb_populate_record(NULL::%1$s, $1) AS r
             WHERE t.%2$I = r.%2$I AND r.updated_at > t.updated_at',
          v_rel, v_pk) USING v_row;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n > 0 THEN
          status := 'applied';
        ELSE
          EXECUTE format(
            'SELECT EXISTS (SELECT 1 FROM %1$s AS t, jsonb_populate_record(NULL::%1$s, $1) AS r
               WHERE t.%2$I = r.%2$I)',
            v_rel, v_pk) INTO v_hit USING v_row;
          status := CASE WHEN v_hit THEN 'stale' ELSE 'absent' END;
        END IF;
      ELSE
        -- A whole row: every column is as new as the row, unless the op says older.
        SELECT jsonb_object_agg(c.key, c.value) INTO v_times
        FROM jsonb_each_text(coalesce(v_changed, '{}'::jsonb)) AS c
        WHERE c.value::timestamptz <> (v_row ->> 'updated_at')::timestamptz AND v_row ? c.key;
        v_row := v_row || jsonb_build_object('field_times',
          jsonb_build_object('*', v_row -> 'updated_at') || coalesce(v_times, '{}'::jsonb));
        SELECT
          string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum),
          string_agg('r.' || quote_ident(a.attname), ', ' ORDER BY a.attnum),
          string_agg(
            CASE WHEN a.attname <> v_pk
              THEN quote_ident(a.attname) || ' = excluded.' || quote_ident(a.attname) END,
            ', ' ORDER BY a.attnum)
        INTO v_cols, v_sel, v_set
        FROM pg_attribute AS a
        WHERE a.attrelid = v_rel AND a.attnum > 0 AND NOT a.attisdropped
          AND v_row ? a.attname::text;

        v_hit := NULL;
        EXECUTE format(
          'INSERT INTO %1$s AS t (%2$s)
             SELECT %3$s FROM jsonb_populate_record(NULL::%1$s, $1) AS r
           ON CONFLICT (%4$I) DO UPDATE SET %5$s
             WHERE excluded.updated_at > t.updated_at%6$s
           RETURNING true',
          v_rel, v_cols, v_sel, v_pk, v_set, v_guard) INTO v_hit USING v_row;
        status := CASE WHEN v_hit THEN 'applied' ELSE 'stale' END;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      status := 'error';
      message := SQLSTATE || ': ' || SQLERRM;
    END;
    RETURN NEXT;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_push(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_push(text, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.sync_push(text, jsonb) TO authenticated;

-- Make PostgREST see the new function without a restart.
NOTIFY pgrst, 'reload schema';

-- Tombstone GC (run periodically via Edge Function / cron after 90 days):
-- DELETE FROM set_entries WHERE deleted_at IS NOT NULL AND deleted_at < now() - interval '90 days';
-- (and similarly for other sync tables, children before parents).

-- Foreign-key covering indexes (Supabase advisor 0001, 2026-11-30): keep
-- deletes on the parent and joins from it off sequential scans.
CREATE INDEX IF NOT EXISTS idx_set_entries_user_exercise ON set_entries (user_exercise_id);
CREATE INDEX IF NOT EXISTS idx_user_template_exercises_user_exercise ON user_template_exercises (user_exercise_id);
CREATE INDEX IF NOT EXISTS idx_workout_logs_template ON workout_logs (template_id);
CREATE INDEX IF NOT EXISTS idx_user_program_workouts_user_template ON user_program_workouts (user_template_id);
CREATE INDEX IF NOT EXISTS idx_user_active_program_custom_program ON user_active_program (custom_program_id);
