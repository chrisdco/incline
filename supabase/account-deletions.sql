-- Account deletion with a 30-day grace period (free-tier design).
-- Idempotent: safe to re-run.
--
-- Model: scheduling is self-serve (RLS), purge is privileged (cron route).
-- The CHECK constraint caps the window so clients cannot forge it; the app
-- never UPDATEs these rows (immutable window), cancel = DELETE.
CREATE TABLE IF NOT EXISTS account_deletions (
  user_id TEXT PRIMARY KEY,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  purge_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT purge_window CHECK (purge_at > requested_at AND purge_at <= requested_at + INTERVAL '31 days')
);

-- The server sets the dates, whatever was sent: nobody can shorten the 30 days.
CREATE OR REPLACE FUNCTION public.account_deletion_dates() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.requested_at := now();
  NEW.created_at := now();
  NEW.purge_at := now() + INTERVAL '30 days';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.account_deletion_dates() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS account_deletion_dates ON account_deletions;
CREATE TRIGGER account_deletion_dates BEFORE INSERT ON account_deletions
  FOR EACH ROW EXECUTE FUNCTION public.account_deletion_dates();

ALTER TABLE account_deletions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "account_deletions_select_own" ON account_deletions;
CREATE POLICY "account_deletions_select_own" ON account_deletions
  FOR SELECT TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "account_deletions_insert_own" ON account_deletions;
CREATE POLICY "account_deletions_insert_own" ON account_deletions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS "account_deletions_delete_own" ON account_deletions;
CREATE POLICY "account_deletions_delete_own" ON account_deletions
  FOR DELETE TO authenticated
  USING (user_id = (select auth.jwt() ->> 'sub'));
