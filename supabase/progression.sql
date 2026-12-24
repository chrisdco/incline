-- Progression decisions (docs/decisions/PROGRESSION.md §4). Additive and
-- idempotent: safe to re-run. Same shape as gyms (uuid id, Clerk user_id,
-- client-stamped updated_at for LWW, own-row RLS). sync-schema.sql carries the
-- same table, and is the only file with sync_push: a second copy here would put
-- an old version back.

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

ALTER TABLE progression_decisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "progression_decisions_own" ON progression_decisions;
CREATE POLICY "progression_decisions_own" ON progression_decisions
  FOR ALL TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

NOTIFY pgrst, 'reload schema';
