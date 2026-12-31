import { useIsFocused } from 'expo-router';

import { parseCredits, type Credit } from '@/contracts/social/save';
import { useAppAuth } from '@/auth/use-app-auth';
import { useFeature } from '@/lib/access';
import { useKnownMe, useSocialQuery } from '@/lib/social';
import { useFriends } from '@/store/friends-store';

const NOBODY: Record<string, Credit> = {};

/**
 * Who made the workouts these routines were saved from. Offline: the last
 * answer. A name the server no longer gives is gone here too.
 */
export function useCredits(sources: readonly (string | null | undefined)[]): Record<string, Credit> {
  const { userId } = useAppAuth();
  // Asked again on coming back to the screen: a block or a new @name shows without a restart.
  const onScreen = useIsFocused();
  const friends = useFeature('social.follow');
  const ids = [...new Set(sources.flatMap((s) => s ?? []))].sort();
  const on = useKnownMe(friends && ids.length > 0, true)?.on === true;
  useSocialQuery(['credits', ids], async (call) => {
    const { wipes, save } = useFriends.getState();
    const fresh = parseCredits(await call('social_credits', { p_ids: ids }));
    if (userId) {
      const { credits } = useFriends.getState();
      const others = Object.entries(credits).filter(([id]) => !ids.includes(id));
      save(userId, wipes, { credits: { ...Object.fromEntries(others), ...fresh } });
    }
    return fresh;
  }, on && ids.length > 0, onScreen);
  return useFriends((s) => (on && s.userId === userId ? s.credits : NOBODY));
}
