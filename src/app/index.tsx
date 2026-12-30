import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { accountReachable, SIGN_OUT_OFFLINE } from '@/auth/reachable';
import { useAppAuth } from '@/auth/use-app-auth';
import { clearCoachNarrationCache } from '@/coaching/narrate-client';

import { PrimaryActivityIndicator } from '@/components/common/primary-activity-indicator';
import { releaseSplash } from '@/lib/splash';
import { AccountLoadFailedScreen } from '@/components/auth/account-load-failed';
import { DeletionScheduledScreen } from '@/components/auth/deletion-scheduled-screen';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { bindLocalAccount, completeAccountSwitch, prepareAccountSwitch } from '@/db/account';
import { useDatabaseReady } from '@/hooks/use-database';
import { useProfile } from '@/hooks/use-data';
import { cancelDeletion, getDeletionStatus, type DeletionStatus } from '@/lib/account-deletion';
import { isDevAuthBypassEnabled } from '@/lib/env';
import { afterFirstDownload } from '@/lib/first-download';
import { ACCOUNT_DELETION_ENABLED } from '@/constants/config';
import { getSyncStatus, isLocalProfileReady, runSync, syncBackendReady } from '@/sync';

/**
 * Root gate: routes based on auth state → deletion check → onboarding → app.
 * Flow: unauthenticated → (auth)/sign-in → (onboarding) → (app)/(tabs)
 */
// Module-level so the bind effect's try block stays free of logical
// expressions, which React Compiler can't lower inside try/catch.
function switchWouldDropUploads(prepared: { switched: boolean; pending: number }): boolean {
  return prepared.switched && prepared.pending > 0;
}

export default function Gate() {
  const ready = useDatabaseReady();
  const { isSignedIn, isLoaded: authLoaded, userId, getToken, signOut } = useAppAuth();
  const { data: profile, loading: profileLoading, refetch: refetchProfile } = useProfile();
  const router = useRouter();
  const segments = useSegments();
  const [bound, setBound] = useState(false);
  const [deletion, setDeletion] = useState<DeletionStatus | null | undefined>(undefined);
  // A different account signed in while the previous owner's uploads never
  // finished. Routing holds here until the user picks: lose them or stay.
  const [switchGuard, setSwitchGuard] = useState<{ pending: number } | null>(null);
  const [switching, setSwitching] = useState(false);
  // The account couldn't be opened or downloaded: say so, never setup or a spinner.
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const { toast } = useToast();
  const getTokenRef = useRef(getToken);

  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);

  // Bind Clerk identity to local SQLite owner before routing into the app.
  // Different Clerk user → wipe local workouts/profile so accounts never share history.
  // Tail after the owner is settled (fresh claim or completed switch): narration
  // clear, grace-period check, cloud pull, then route. Shared by the automatic
  // flow and the switch-guard dialog resume.
  const finishBindFlow = useCallback(async (uid: string, switched: boolean) => {
    if (switched) {
      try {
        await clearCoachNarrationCache();
      } catch {
        // narration cache is best-effort; bind must not fail on it
      }
    }
    // Grace-period check before any sync (skipped while the feature ships
    // dark). Unknown (offline, misconfigured backend) allows local app use
    // but skips this boot's sync — never mistaken for "clear".
    const check = ACCOUNT_DELETION_ENABLED
      ? await getDeletionStatus(uid, (opts) => getTokenRef.current(opts))
      : { ok: true, scheduled: null } as const;
    setDeletion(check.ok ? check.scheduled : null);
    if (check.ok && check.scheduled) {
      setBound(true);
      return;
    }
    // Same account with a filled-in local profile: open on local data now.
    // The app shell's CloudSyncProvider syncs on mount, so waiting here only
    // ran the same sync twice and held the spinner for every round trip
    // (a minute on a slow connection, Nov 2026). SQLite is the source of
    // truth; pulled rows refresh screens through the table-change event.
    const localReady = !switched && (await isLocalProfileReady());
    // Otherwise pull cloud profile/workouts before routing so a returning
    // account does not land in empty onboarding after a local wipe.
    // Skipped under the dev auth bypass (no token by design — stays local).
    const downloadNeeded = !localReady && syncBackendReady() && !isDevAuthBypassEnabled();
    if (downloadNeeded) {
      // Asked first: without a connection the sync itself retries for minutes.
      if (check.ok && (await accountReachable((opts) => getTokenRef.current(opts)))) {
        await runSync({
          userId: uid,
          getToken: (opts) => getTokenRef.current(opts),
        });
      }
      const next = afterFirstDownload({
        profileReady: await isLocalProfileReady(),
        downloadNeeded,
        downloadFinished: (await getSyncStatus()).lastPullAt != null,
      });
      if (next === 'error') {
        setLoadFailed(true);
        setBound(true);
        return;
      }
    } else if (switched) {
      console.info('[gate] account switched; sync backend not configured — local wipe only');
    }
    await refetchProfile();
    setBound(true);
  }, [refetchProfile]);

  useEffect(() => {
    if (!ready || !authLoaded || !isSignedIn || !userId) {
      setBound(!isSignedIn);
      if (!isSignedIn) {
        setDeletion(undefined);
        setLoadFailed(false);
      }
      return;
    }
    let active = true;
    setBound(false);
    setDeletion(undefined);
    setSwitchGuard(null);
    setLoadFailed(false);
    (async () => {
      try {
        const prepared = await prepareAccountSwitch(userId);
        if (!active) return;
        if (switchWouldDropUploads(prepared)) {
          // Hold: completing the switch destroys these uploads. The dialog
          // below resumes via confirmSwitch.
          setSwitchGuard({ pending: prepared.pending });
          setBound(true);
          return;
        }
        const result = await bindLocalAccount(userId);
        if (!active) return;
        await finishBindFlow(userId, result.switched);
      } catch (err) {
        console.warn('[gate] bindLocalAccount failed', err);
        if (active) {
          setLoadFailed(true);
          setBound(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [ready, authLoaded, isSignedIn, userId, refetchProfile, finishBindFlow, attempt]);

  const confirmSwitch = async () => {
    if (!userId || switching) return;
    setSwitching(true);
    try {
      await completeAccountSwitch(userId);
      setSwitchGuard(null);
      await finishBindFlow(userId, true);
    } catch (err) {
      console.warn('[gate] account switch failed', err);
      // Try again starts over, and asks again if there is still something to lose.
      setSwitchGuard(null);
      setLoadFailed(true);
    }
    setSwitching(false);
  };

  const stayOnAuth = async () => {
    // Local data was never wiped (phase 2 didn't run): signing out the new
    // identity leaves the previous owner's data intact for their next login.
    setSwitchGuard(null);
    try {
      await signOut();
    } catch (error) {
      router.replace('/(auth)/sign-in');
      throw error;
    }
    router.replace('/(auth)/sign-in');
  };

  const leaveFailed = async () => {
    setLeaving(true);
    if (!(await accountReachable(getToken))) {
      setLeaving(false);
      toast({ ...SIGN_OUT_OFFLINE, variant: 'warning' });
      return;
    }
    await signOut().catch(() => undefined);
    setLeaving(false);
    router.replace('/(auth)/sign-in');
  };

  useEffect(() => {
    if (loadFailed) {
      releaseSplash();
      return;
    }
    // The deletion check only runs for a signed-in user, so only they wait on
    // it. Signed out it stays undefined, and gating on it left a fresh
    // install spinning here forever instead of reaching sign-in (alpha 2).
    if (!ready || !authLoaded || !bound || (isSignedIn && (deletion === undefined || profileLoading))) return;
    // Account-switch guard open: hold routing until the user picks.
    if (switchGuard) {
      releaseSplash();
      return;
    }

    const inAuth = segments[0] === '(auth)';
    const inOnboarding = segments[0] === '(onboarding)';
    const inApp = segments[0] === '(app)';

    // Not signed in → auth screen
    if (!isSignedIn) {
      if (!inAuth) router.replace('/(auth)/sign-in');
      releaseSplash();
      return;
    }

    // Deletion scheduled → the screen renders instead of any route.
    if (deletion) {
      releaseSplash();
      return;
    }

    // Signed in but no profile row yet (first login) → onboarding
    if (!profile) {
      if (!inOnboarding) router.replace('/(onboarding)');
      releaseSplash();
      return;
    }

    // Signed in, profile exists, onboarding not completed → onboarding
    // But also skip onboarding if essential fields (name) are already filled
    const needsOnboarding = !profile.onboardingCompleted && !profile.name;
    if (needsOnboarding && !inOnboarding) {
      router.replace('/(onboarding)');
      releaseSplash();
    } else if ((profile.onboardingCompleted || profile.name) && !inApp) {
      router.replace('/(app)/(tabs)');
    }
  }, [ready, authLoaded, bound, deletion, isSignedIn, profileLoading, profile, segments, router, switchGuard, loadFailed]);

  if (loadFailed && isSignedIn) {
    return <AccountLoadFailedScreen busy={leaving} onRetry={() => setAttempt((n) => n + 1)} onSignOut={() => void leaveFailed()} />;
  }

  if (deletion && userId) {
    return (
      <DeletionScheduledScreen
        purgeAt={deletion.purge_at}
        onUndo={async () => {
          await cancelDeletion(userId, (opts) => getTokenRef.current(opts));
          setDeletion(null);
          await refetchProfile();
          if (syncBackendReady() && !isDevAuthBypassEnabled()) {
            await runSync({ userId, getToken: (opts) => getTokenRef.current(opts) });
          }
        }}
        onSignOut={() => {
          setDeletion(undefined);
          void signOut().finally(() => {
            router.replace('/(auth)/sign-in');
          });
        }}
      />
    );
  }

  return (
    <View className="flex-1 items-center justify-center bg-background">
      <PrimaryActivityIndicator />
      <Dialog
        open={switchGuard != null}
        onOpenChange={(open) => { if (!open && !switching) void stayOnAuth(); }}
        title="Switch accounts?"
        description={
          switchGuard
            ? `${switchGuard.pending} change${switchGuard.pending === 1 ? '' : 's'} from the previous account never uploaded. Switching now loses ${switchGuard.pending === 1 ? 'it' : 'them'} permanently. Sign back in as that account on a connection to save ${switchGuard.pending === 1 ? 'it' : 'them'} first.`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onPress={() => { void stayOnAuth(); }} disabled={switching}>
              Stay
            </Button>
            <Button variant="destructive" onPress={() => { void confirmSwitch(); }} disabled={switching} loading={switching}>
              {switching ? 'Switching…' : 'Lose & switch'}
            </Button>
          </>
        }
      />
    </View>
  );
}
