import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, Globe, Lock, Users, type LucideIcon } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Body, Caption, Text } from '@/components/common/text';
import { ListGroup, ListRow, Section } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Sheet } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { useCloudSync } from '@/hooks/use-cloud-sync';
import { useProfile } from '@/hooks/use-data';
import { FriendsPrivacy } from '@/components/social/friends-privacy';
import { goPublicQuestion } from '@/contracts/social/people';
import { SOCIAL_KEY, useSocialMe } from '@/lib/social';
import { useAnyAi, useFeature } from '@/lib/access';
import { sendChangeNow } from '@/lib/connection';
import { queryClient } from '@/lib/query-client';
import { listOutbox } from '@/sync';
import { useSettings } from '@/store/settings-store';
import { saveProfile } from '@/db/queries';
import { SCREEN_CONTENT } from '@/lib/layout';
import { cn } from '@/lib/cn';
import {
  AUDIENCES,
  AUDIENCE_COPY,
  SECTION_COPY,
  SECTION_KEYS,
  effectiveAudience,
  type Audience,
  type SectionKey,
} from '@/contracts/social/visibility';

const AUDIENCE_ICON: Record<Audience, LucideIcon> = { everyone: Globe, followers: Users, only_me: Lock };

async function profileWaiting(): Promise<boolean> {
  return (await listOutbox(5000)).some((row) => row.tableName === 'profiles');
}

/**
 * Settings → Privacy (PROFILE.md §3): account private/public and who sees
 * each section. Every change saves at once (no Save button to forget).
 */
export default function PrivacyScreen() {
  const { toast } = useToast();
  const { data: profile } = useProfile();
  const [editing, setEditing] = useState<SectionKey | null>(null);
  const usageEvents = useSettings((s) => s.usageEventsEnabled);
  const friends = useFeature('social.follow');
  const ai = useAnyAi();
  const { enabled: backupOn, syncNow } = useCloudSync({ auto: false });
  const social = useSocialMe(friends).data;
  const setUsageEvents = useSettings((s) => s.setUsageEventsEnabled);

  if (!profile) return <SafeAreaView className="flex-1 bg-background" />;
  const account = profile.accountVisibility;

  const save = async (patch: Parameters<typeof saveProfile>[0]) => {
    try {
      await saveProfile(patch);
    } catch {
      toast({ title: 'Could not save. Try again.', variant: 'destructive' });
      return;
    }
    // Others go by the server's copy, so it goes out now, not with the next sync.
    if (!backupOn) return;
    const sent = await sendChangeNow(syncNow, profileWaiting).catch(() => false);
    if (sent) void queryClient.invalidateQueries({ queryKey: SOCIAL_KEY });
    else {
      toast({
        title: 'Not changed for others yet',
        description: 'Saved on this phone. It goes out the next time Incline syncs.',
        variant: 'warning',
      });
    }
  };

  const setPrivate = (on: boolean) => {
    if (on || !social?.on) return void save({ accountVisibility: on ? 'private' : 'public' });
    const ask = goPublicQuestion(social.requests);
    Alert.alert(ask.title, ask.body, [
      { text: 'Cancel', style: 'cancel' },
      { text: ask.confirm, onPress: () => void save({ accountVisibility: 'public' }) },
    ]);
  };

  const pick = (audience: Audience) => {
    if (!editing) return;
    const key = editing;
    setEditing(null);
    void save({ visibility: { ...profile.visibility, [key]: audience } });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title="Privacy" />
      <ScrollView contentContainerStyle={SCREEN_CONTENT} showsVerticalScrollIndicator={false}>
        <Section first>
          <ListGroup>
            <ListRow
              title="Private account"
              subtitle={account === 'private' ? 'People ask to follow; you approve' : 'Anyone signed in can follow you'}>
              <Switch
                value={account === 'private'}
                onValueChange={setPrivate}
                accessibilityLabel="Private account"
              />
            </ListRow>
          </ListGroup>
        </Section>

        {friends ? <FriendsPrivacy /> : null}

        <Section title="Improving Incline">
          <ListGroup>
            <ListRow
              title="Share usage events"
              subtitle="A few events tied to your account (searches that found nothing, discarded workouts, app opens) so we can fix what you run into. Never notes, chats or health values. Kept 180 days.">
              <Switch value={usageEvents} onValueChange={setUsageEvents} accessibilityLabel="Share usage events" />
            </ListRow>
          </ListGroup>
        </Section>

        <Section title="Who can see">
          <ListGroup>
            <ListRow title="Profile header" subtitle="Photo, banner, name, @username, bio">
              <AudienceLabel audience="everyone" />
            </ListRow>
            {SECTION_KEYS.map((key) => {
              const chosen = profile.visibility[key];
              const effective = effectiveAudience(account, chosen);
              return (
                <ListRow
                  key={key}
                  title={SECTION_COPY[key].title}
                  subtitle={
                    effective !== chosen ? `${SECTION_COPY[key].hint ? `${SECTION_COPY[key].hint} · ` : ''}Followers while private` : SECTION_COPY[key].hint
                  }
                  onPress={() => setEditing(key)}>
                  <AudienceLabel audience={chosen} />
                </ListRow>
              );
            })}
          </ListGroup>
        </Section>

        <Caption className="mt-3">
          A private account shows Everyone settings to followers only. Coaches see only what you grant them.{' '}
          {ai ? 'You, Ask and your connected AI always see all of your own data.' : 'You always see all of your own data.'} Others see a
          change once this phone has been online.
          {friends ? ' Friends shows your header, goal and workouts for now; the rest follows later.' : ''}
        </Caption>
      </ScrollView>

      <Sheet open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} title={editing ? SECTION_COPY[editing].title : ''}>
        <View className="gap-1 px-4 pb-6">
          {AUDIENCES.map((a) => {
            const selected = editing ? profile.visibility[editing] === a : false;
            return (
              <Pressable
                key={a}
                onPress={() => pick(a)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                className={cn('flex-row items-center gap-3 rounded-xl px-3 py-3 active:opacity-70', selected && 'bg-primary/15')}>
                <Icon icon={AUDIENCE_ICON[a]} size={18} color={selected ? 'primary' : 'muted-foreground'} />
                <Body className="flex-1 font-medium text-foreground">{AUDIENCE_COPY[a]}</Body>
                {selected ? <Icon icon={Check} size={18} color="primary" /> : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

function AudienceLabel({ audience }: { audience: Audience }) {
  return (
    <View className="flex-row items-center gap-1">
      <Icon icon={AUDIENCE_ICON[audience]} size={14} color={audience === 'only_me' ? 'warning' : 'muted-foreground'} />
      <Text className={cn('text-sm', audience === 'only_me' ? 'text-warning' : 'text-foreground-secondary')}>{AUDIENCE_COPY[audience]}</Text>
    </View>
  );
}
