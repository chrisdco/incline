-- Profile identity + visibility settings (docs/decisions/PROFILE.md).
-- Idempotent; run after sync-schema.sql. Additive and nullable/defaulted, so
-- current apps keep syncing (sync_push writes only the columns a row carries).
--
-- Nobody but the owner can read any of this yet: profiles keeps its
-- profiles_own policy. Reads by followers arrive with `social-profiles`
-- (WORK-QUEUE step 9) and must mirror src/contracts/social/visibility.ts.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS handle TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS account_visibility TEXT NOT NULL DEFAULT 'private';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS visibility JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS pinned_lifts JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_account_visibility_chk
    CHECK (account_visibility IN ('private', 'public'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_bio_len_chk CHECK (char_length(bio) <= 150);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_handle ON profiles (handle) WHERE handle IS NOT NULL;

-- Every handle ever claimed. The current one has released_at NULL; a released
-- one is held for its owner until held_until, then anyone may take it.
CREATE TABLE IF NOT EXISTS handles (
  handle TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  released_at TIMESTAMPTZ,
  held_until TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_handles_user ON handles (user_id, claimed_at DESC);
ALTER TABLE handles ENABLE ROW LEVEL SECURITY;
-- No policies: only the security-definer functions below touch it.

-- profiles.handle only changes inside claim_handle. A sync push or a direct
-- PostgREST write that carries `handle` keeps the stored value.
CREATE OR REPLACE FUNCTION public.profiles_guard_handle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('incline.claiming_handle', true), '') <> 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.handle := NULL;
    ELSE
      NEW.handle := OLD.handle;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_guard_handle ON profiles;
CREATE TRIGGER profiles_guard_handle
  BEFORE INSERT OR UPDATE OF handle ON profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_handle();

-- Rules mirror src/contracts/social/handle.ts (HANDLE_RE, RESERVED_HANDLES,
-- HANDLE_CHANGES_PER_WINDOW = 2, HANDLE_WINDOW_DAYS = 14).
CREATE OR REPLACE FUNCTION public.handle_is_valid(p text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p ~ '^[a-z][a-z0-9_.]{2,19}$'
    AND position('..' in p) = 0
    AND right(p, 1) <> '.'
    AND left(p, 7) <> 'incline'
    AND p <> ALL (ARRAY[
      'about','account','admin','administrator','ai','api','app','ask','auth','billing',
      'blog','changelog','coach','connected','contact','dashboard','edit','everyone',
      'explore','export','feed','followers','following','help','home','import','inbox',
      'legal','login','logout','me','mcp','measurements','mod','moderator','new',
      'null','official','owner','privacy','profile','progress','reports','root',
      'routines','programs','search','security','settings','signin','signup','staff',
      'status','support','system','team','terms','tilt','u','undefined','user',
      'users','workouts','www','exercises'
    ]);
$$;

-- Live check while typing. true = valid and free (or already yours).
CREATE OR REPLACE FUNCTION public.handle_available(p_handle text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.handle_is_valid(lower(btrim(p_handle)))
    AND NOT EXISTS (
      SELECT 1 FROM handles h
      WHERE h.handle = lower(btrim(p_handle))
        AND h.user_id <> coalesce(auth.jwt() ->> 'sub', '')
        AND (h.released_at IS NULL OR h.held_until > now())
    );
$$;

-- Claim or change the caller's handle. Returns {ok, handle} or {ok:false, reason}
-- with reason in ('signed_out', 'invalid', 'taken', 'limit'); see CLAIM_REFUSAL_COPY.
CREATE OR REPLACE FUNCTION public.claim_handle(p_handle text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub text := auth.jwt() ->> 'sub';
  v_h text := lower(btrim(regexp_replace(coalesce(p_handle, ''), '^@+', '')));
  v_current text;
  v_changes integer;
  v_row handles%ROWTYPE;
  v_exists boolean;
BEGIN
  IF v_sub IS NULL OR v_sub = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'signed_out');
  END IF;
  IF NOT public.handle_is_valid(v_h) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
  END IF;

  -- One claim at a time per handle and per user.
  PERFORM pg_advisory_xact_lock(hashtext('handle:' || v_h));
  PERFORM pg_advisory_xact_lock(hashtext('handle-user:' || v_sub));

  SELECT handle INTO v_current FROM handles WHERE user_id = v_sub AND released_at IS NULL;
  IF v_current = v_h THEN
    RETURN jsonb_build_object('ok', true, 'handle', v_h);
  END IF;

  SELECT * INTO v_row FROM handles WHERE handle = v_h;
  v_exists := FOUND;
  IF v_exists AND v_row.user_id <> v_sub AND (v_row.released_at IS NULL OR v_row.held_until > now()) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'taken');
  END IF;

  -- Changes in the window: claims after the user's first ever claim.
  IF v_current IS NOT NULL THEN
    SELECT count(*) INTO v_changes FROM handles
    WHERE user_id = v_sub
      AND claimed_at > now() - interval '14 days'
      AND claimed_at > (SELECT min(claimed_at) FROM handles WHERE user_id = v_sub);
    IF v_changes >= 2 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'limit');
    END IF;
    UPDATE handles SET released_at = now(), held_until = now() + interval '14 days'
    WHERE user_id = v_sub AND released_at IS NULL;
  END IF;

  IF v_exists AND v_row.user_id <> v_sub THEN
    DELETE FROM handles WHERE handle = v_h; -- an expired hold of someone else's
  END IF;
  INSERT INTO handles (handle, user_id, claimed_at)
  VALUES (v_h, v_sub, now())
  ON CONFLICT (handle) DO UPDATE
    SET user_id = excluded.user_id, claimed_at = now(), released_at = NULL, held_until = NULL;

  PERFORM set_config('incline.claiming_handle', 'on', true);
  -- No profile row yet: a placeholder at the epoch, so the phone's next push wins LWW.
  INSERT INTO profiles (user_id, handle, updated_at)
  VALUES (v_sub, v_h, 'epoch')
  ON CONFLICT (user_id) DO UPDATE SET handle = excluded.handle, updated_at = greatest(profiles.updated_at, now());
  PERFORM set_config('incline.claiming_handle', 'off', true);

  RETURN jsonb_build_object('ok', true, 'handle', v_h);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_handle(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_handle(text) TO authenticated;
REVOKE ALL ON FUNCTION public.handle_available(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handle_available(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
