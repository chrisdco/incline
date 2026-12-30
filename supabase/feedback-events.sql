-- Feedback and product events (contracts/telemetry/events.ts,
-- docs/decisions/TELEMETRY.md). The app records locally and uploads in
-- batches; both tables are insert-own. People read their own feedback (and
-- our reply); events are never readable from the client.

CREATE TABLE IF NOT EXISTS feedback (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bug', 'idea', 'question')),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 2000),
  screen TEXT CHECK (char_length(screen) <= 120),
  app_version TEXT CHECK (char_length(app_version) <= 40),
  platform TEXT CHECK (char_length(platform) <= 20),
  -- Small context: recent error count, sync state. No workout content.
  context JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(context) <= 2048),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'seen', 'planned', 'done', 'wont')),
  reply TEXT CHECK (char_length(reply) <= 2000),
  created_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS feedback_new ON feedback (status, received_at DESC);
CREATE INDEX IF NOT EXISTS feedback_user ON feedback (user_id, created_at DESC);
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "feedback_insert_own" ON feedback;
CREATE POLICY "feedback_insert_own" ON feedback
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub') AND status = 'new' AND reply IS NULL);
DROP POLICY IF EXISTS "feedback_read_own" ON feedback;
CREATE POLICY "feedback_read_own" ON feedback
  FOR SELECT TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'));

CREATE TABLE IF NOT EXISTS app_events (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (char_length(name) <= 40),
  props JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(props) <= 1024),
  screen TEXT CHECK (char_length(screen) <= 120),
  app_version TEXT CHECK (char_length(app_version) <= 40),
  platform TEXT CHECK (char_length(platform) <= 20),
  at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_events_name_day ON app_events (name, at DESC);
ALTER TABLE app_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "app_events_insert_own" ON app_events;
CREATE POLICY "app_events_insert_own" ON app_events
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

-- Retention: events 180 days (run daily by pg_cron where available).
CREATE OR REPLACE FUNCTION public.prune_app_events() RETURNS void LANGUAGE sql SET search_path = '' AS $$
  DELETE FROM public.app_events WHERE at < now() - interval '180 days';
$$;
REVOKE ALL ON FUNCTION public.prune_app_events() FROM public, anon, authenticated;

-- Daily at 03:20 UTC.
SELECT cron.schedule('app-events-prune', '20 3 * * *', 'SELECT prune_app_events()');
