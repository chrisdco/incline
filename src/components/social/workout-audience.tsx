import { useState } from 'react';
import { View } from 'react-native';
import { Check, Eye, EyeOff } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Caption } from '@/components/common/text';
import { ListRow } from '@/components/layout';
import { Sheet } from '@/components/ui/sheet';
import { Tappable } from '@/components/ui/tappable';
import { useToast } from '@/components/ui/toast';
import { audienceChoice, HIDDEN, WORKOUT_AUDIENCES, whoSees } from '@/contracts/social/feed';
import type { Audience } from '@/contracts/social/visibility';
import { setWorkoutAudience } from '@/db/queries';
import type { WorkoutLog } from '@/db/types';
import { useProfile } from '@/hooks/use-data';
import { useFeature } from '@/lib/access';
import { useKnownMe } from '@/lib/social';

/**
 * Who sees this one workout, with a way to change it. Only for someone with
 * Friends on. Saved on the phone like any edit, so it works offline.
 */
export function WorkoutAudience({ log }: { log: WorkoutLog }) {
  const allowed = useFeature('social.follow');
  const me = useKnownMe(allowed, true);
  const profile = useProfile().data;
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  if (!allowed || !me?.on || !profile) return null;
  const item = log.audience ?? null;
  const section = profile.visibility.workouts;
  const line = whoSees({ account: profile.accountVisibility, section, item, startedAt: log.startedAt, since: me.since, shareOlder: me.shareOlder });
  const choose = (choice: Audience | null) => {
    setOpen(false);
    if (choice !== item) setWorkoutAudience(log.id, choice).catch(() => toast({ title: 'Could not save that', variant: 'destructive' }));
  };
  return (
    <>
      <Tappable
        onPress={() => setOpen(true)}
        pressedOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel={`${line}. Change`}
        className="mt-1 min-h-11 flex-row items-center gap-2">
        <Icon icon={line.startsWith(HIDDEN) ? EyeOff : Eye} size={16} color="muted-foreground" />
        <Caption className="min-w-0 shrink">{line}</Caption>
        <Caption className="font-medium text-primary-text">Change</Caption>
      </Tappable>
      <Sheet open={open} onOpenChange={setOpen} title="Who can see this workout" mode="fit">
        <View className="pb-4">
          {WORKOUT_AUDIENCES.map((choice) => {
            const { title, hint } = audienceChoice(choice, profile.accountVisibility, section);
            return (
              <ListRow key={title} title={title} subtitle={hint} accessibilityLabel={choice === item ? `${title}, chosen` : title} onPress={() => choose(choice)}>
                <View className="w-5">{choice === item ? <Icon icon={Check} size={20} color="primary" /> : null}</View>
              </ListRow>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}
