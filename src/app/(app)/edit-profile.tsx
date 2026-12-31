import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, usePreventRemove, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { documentDirectory, makeDirectoryAsync, copyAsync } from 'expo-file-system/legacy';
import { Camera, Check } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Caption, Text } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Chip } from '@/components/common/chip';
import { SegmentedControl } from '@/components/common/segmented-control';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { ListGroup, ListRow, Section } from '@/components/layout';
import { BannerPhoto } from '@/components/social/banner-photo';
import { useAllTimeRecords, useProfile } from '@/hooks/use-data';
import { useSettings } from '@/store/settings-store';
import { commitInputToKg, displayToKg, kgToInput } from '@/lib/units';
import { useToast } from '@/components/ui/toast';
import { saveProfile, listProgressPhotos } from '@/db/queries';
import { useMyPhotos, usePutOnline, type MyPhoto } from '@/lib/profile-media';
import { exerciseRefKeys } from '@/db/queries/profile-page';
import { EXPERIENCE_LABELS, GOAL_LABELS } from '@/lib/labels';
import { SCREEN_CONTENT } from '@/lib/layout';
import { cn } from '@/lib/cn';
import type { ExperienceLevel, Goal, ProgressPhoto } from '@/db/types';
import { ScreenHeader } from '@/components/layout/screen-header';
import { cleanDecimalInput } from '@/lib/decimal-input';
import { useAppAuth } from '@/auth/use-app-auth';
import { claimHandle, isHandleAvailable } from '@/lib/handle';
import { HANDLE_CHANGES_PER_WINDOW, HANDLE_WINDOW_DAYS, normalizeHandle, suggestHandle, validateHandle } from '@/contracts/social/handle';
import { BIO_MAX, NAME_MAX, PINNED_LIFTS_MAX } from '@/contracts/social/profile';

const GOALS: Goal[] = ['build_muscle', 'gain_strength', 'lose_fat', 'improve_endurance'];
const LEVELS: ExperienceLevel[] = ['beginner', 'intermediate', 'advanced'];
type BannerSource = 'plain' | 'photos';
const BANNER_SOURCES: { value: BannerSource; label: string }[] = [
  { value: 'plain', label: 'Plain' },
  { value: 'photos', label: 'Your photos' },
];

const PHOTO_NOTES: Record<MyPhoto['state'], string> = {
  fine: 'Shown to others when you use Friends.',
  waiting: 'Not online yet. It goes with the next sync.',
  onlyHere: 'Only you see this one.',
  broken: 'This photo can’t be read, so others don’t see it. Pick another one.',
};
const photoNote = (state: MyPhoto['state']) => PHOTO_NOTES[state];

async function copyInto(folder: string, from: string): Promise<string> {
  const dir = `${documentDirectory}${folder}/`;
  await makeDirectoryAsync(dir, { intermediates: true });
  const to = `${dir}${folder}_${Date.now()}.jpg`;
  await copyAsync({ from, to });
  return to;
}

/** Local exercise ids → stored ref keys; nothing when pins weren't touched. */
async function pinnedPatch(ids: number[] | null): Promise<{ pinnedLifts?: string[] }> {
  if (!ids) return {};
  const keys = await exerciseRefKeys(ids);
  return { pinnedLifts: ids.flatMap((id) => (keys.has(id) ? [keys.get(id)!] : [])) };
}

export default function EditProfileScreen() {
  const router = useRouter();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const { toast } = useToast();
  const { getToken, isSignedIn } = useAppAuth();
  const unit = useSettings((s) => s.unit);
  const showBodyweight = useSettings((s) => s.enabledBodyMetrics.includes('bodyweight'));
  const { data: profile, refetch } = useProfile();
  const { data: records } = useAllTimeRecords();

  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [goal, setGoal] = useState<Goal>('build_muscle');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('intermediate');
  const [bodyweight, setBodyweight] = useState('');
  // undefined: not touched here, so the one I have shows, also when it only is online.
  const [newAvatar, setAvatarUrl] = useState<string | null | undefined>(undefined);
  const [newBanner, setBannerUrl] = useState<string | null | undefined>(undefined);
  const mine = useMyPhotos(profile);
  const putOnline = usePutOnline();
  const avatarUrl = newAvatar === undefined ? mine.avatar.uri : newAvatar;
  const bannerUrl = newBanner === undefined ? mine.banner.uri : newBanner;
  const [pickedSource, setBannerSource] = useState<BannerSource | null>(null);
  const bannerSource = pickedSource ?? (bannerUrl ? 'photos' : 'plain');
  const [photos, setPhotos] = useState<ProgressPhoto[] | null>(null);
  const [pinnedIds, setPinnedIds] = useState<number[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [pinnedTouched, setPinnedTouched] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  const [handleDraft, setHandleDraft] = useState('');
  // A suggestion nobody touched is not an edit.
  const [handleTyped, setHandleTyped] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile || loaded) return;
    setName(profile.name ?? '');
    setBio(profile.bio);
    setGoal(profile.goal ?? 'build_muscle');
    setExperienceLevel(profile.experienceLevel ?? 'intermediate');
    setBodyweight(profile.bodyweight != null ? String(kgToInput(profile.bodyweight, unit)) : '');
    setHandleDraft(profile.handle ?? suggestHandle(profile.name ?? ''));
    setLoaded(true);
  }, [profile, unit, loaded]);

  // Pinned lifts come back as ref keys; map to local ids via the records list.
  const pinnedKeys = profile?.pinnedLifts;
  useEffect(() => {
    if (!records || !pinnedKeys || pinnedIds !== null) return;
    void exerciseRefKeys(records.map((r) => r.exerciseId)).then((keys) => {
      const byKey = new Map([...keys].map(([id, k]) => [k, id]));
      setPinnedIds(pinnedKeys.flatMap((k) => (byKey.has(k) ? [byKey.get(k)!] : [])));
    });
  }, [records, pinnedKeys, pinnedIds]);

  useEffect(() => {
    if (bannerSource !== 'photos' || photos) return;
    void listProgressPhotos({ limit: 30 }).then(setPhotos);
  }, [bannerSource, photos]);

  // Live availability, debounced; only when the draft differs from the claimed handle.
  const normalized = normalizeHandle(handleDraft);
  const check = validateHandle(handleDraft);
  const unchangedHandle = profile?.handle === normalized;
  useEffect(() => {
    setAvailable(null);
    if (!check.ok || unchangedHandle || !isSignedIn) return;
    const t = setTimeout(() => {
      void isHandleAvailable(normalized, getToken).then(setAvailable);
    }, 400);
    return () => clearTimeout(t);
  }, [normalized, check.ok, unchangedHandle, isSignedIn, getToken]);

  // Off the screen (discarded while a claim was running): the rest of Save stops.
  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  const pickAvatar = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to set a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (result.canceled || !result.assets?.[0]) return;
    setAvatarUrl(await copyInto('avatars', result.assets[0].uri));
  }, []);

  const pickBannerFromLibrary = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to set a banner.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 1], quality: 0.7 });
    if (result.canceled || !result.assets?.[0]) return;
    setBannerUrl(await copyInto('banners', result.assets[0].uri));
  }, []);

  // A copy, so the source photo keeps its own visibility (PROFILE.md §1).
  const pickBannerPhoto = async (p: ProgressPhoto) => {
    try {
      setBannerUrl(await copyInto('banners', p.uri));
    } catch {
      toast({ title: 'Could not use that photo', variant: 'destructive' });
    }
  };

  const togglePin = (exerciseId: number) => {
    setPinnedIds((ids) => {
      const cur = ids ?? [];
      if (cur.includes(exerciseId)) return cur.filter((x) => x !== exerciseId);
      if (cur.length >= PINNED_LIFTS_MAX) {
        toast({ title: `Pin up to ${PINNED_LIFTS_MAX} lifts` });
        return cur;
      }
      return [...cur, exerciseId];
    });
  };

  const onClaim = async () => {
    setClaiming(true);
    setClaimError(null);
    const res = await claimHandle(handleDraft, getToken);
    setClaiming(false);
    if (res.ok) {
      setHandleDraft(res.handle);
      setHandleTyped(false);
      refetch();
      toast({ title: `You're @${res.handle}`, variant: 'success' });
    } else {
      setClaimError(res.message);
    }
  };

  const bodyweightKg = (): number | null => {
    const bw = bodyweight.trim() ? parseFloat(bodyweight.replace(',', '.')) : null;
    const prevKg = profile?.bodyweight ?? null;
    if (!Number.isFinite(bw as number)) return null;
    return prevKg != null ? (commitInputToKg(bw as number, prevKg, unit) ?? prevKg) : displayToKg(bw as number, unit);
  };

  const handleEdited = handleTyped && !unchangedHandle && normalized !== '';
  // Sent here to pick a username: Save takes the suggestion too.
  const claimOnSave = handleEdited || (focus === 'handle' && !unchangedHandle && normalized !== '');

  const dirty =
    loaded &&
    !!profile &&
    (handleEdited ||
      name.trim() !== (profile.name ?? '').trim() ||
      bio.trim() !== profile.bio.trim() ||
      goal !== profile.goal ||
      experienceLevel !== profile.experienceLevel ||
      newAvatar !== undefined ||
      newBanner !== undefined ||
      (bodyweight.trim() ? bodyweightKg() !== profile.bodyweight : profile.bodyweight != null) ||
      pinnedTouched);

  // Leaving with edits asks first: nothing is dropped without a word.
  usePreventRemove(dirty && !saving && !discarding, ({ repeat }) => {
    Alert.alert('Discard changes?', 'Your profile edits are not saved.', [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setDiscarding(true);
          repeat();
        },
      },
    ]);
  });

  /** False: refused, and the reason is under the field. */
  const claimFirst = async (): Promise<boolean> => {
    setClaiming(true);
    setClaimError(null);
    const res = await claimHandle(handleDraft, getToken).catch(() => ({ ok: false as const, message: 'Could not claim it. Try again.' }));
    if (!onScreen.current) return false;
    setClaiming(false);
    if (!res.ok) {
      setClaimError(res.message);
      toast({ title: 'Username not saved', description: res.message, variant: 'destructive' });
      return false;
    }
    setHandleDraft(res.handle);
    setHandleTyped(false);
    return true;
  };

  const save = async () => {
    if (claimOnSave && !(await claimFirst())) return;
    setSaving(true);
    const savedBodyweight = bodyweightKg();
    const patch = {
      name: name.trim(),
      bio: bio.trim(),
      goal,
      experienceLevel,
      bodyweight: savedBodyweight,
      ...(newAvatar === undefined ? null : { avatarUrl: newAvatar }),
      ...(newBanner === undefined ? null : { bannerUrl: newBanner }),
    };
    const pins = pinnedTouched ? pinnedIds : null;
    try {
      await saveProfile({ ...patch, ...(await pinnedPatch(pins)) });
      if (newAvatar !== undefined) putOnline('avatar', newAvatar);
      if (newBanner !== undefined) putOnline('banner', newBanner);
      refetch();
      toast({ title: 'Profile updated', variant: 'success' });
      router.back();
    } catch {
      toast({ title: 'Could not save profile', variant: 'destructive' });
      setSaving(false);
    }
  };

  const handleStatus = (() => {
    if (claimError) return { text: claimError, tone: 'error' as const };
    if (!check.ok) return { text: check.message, tone: 'error' as const };
    if (unchangedHandle) return { text: 'Your username', tone: 'ok' as const };
    if (!isSignedIn) return { text: 'Sign in to claim a username', tone: 'muted' as const };
    if (available === true) return { text: 'Available', tone: 'ok' as const };
    if (available === false) return { text: 'Taken', tone: 'error' as const };
    return { text: 'Needs a connection to claim', tone: 'muted' as const };
  })();

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title="Edit profile" />

      <ScrollView
        contentContainerStyle={SCREEN_CONTENT}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag">
        <View className="items-center py-4">
          <Pressable onPress={pickAvatar} accessibilityRole="button" accessibilityLabel="Change profile photo" className="relative">
            <InitialsAvatar name={name || profile?.name || ''} uri={avatarUrl} size={96} />
            <View className="absolute bottom-0 right-0 h-8 w-8 items-center justify-center rounded-full bg-primary">
              <Icon icon={Camera} size={14} color="primary-foreground" />
            </View>
          </Pressable>
          {avatarUrl ? (
            <Button variant="ghost" size="sm" className="mt-1" onPress={() => setAvatarUrl(null)}>
              Remove photo
            </Button>
          ) : (
            <Caption className="mt-3">Tap to add a photo</Caption>
          )}
          <Caption className="text-center text-xs">
            {photoNote(newAvatar === undefined ? mine.avatar.state : 'fine')}
          </Caption>
          {newAvatar === undefined && mine.avatar.state === 'onlyHere' ? (
            <Button variant="outline" size="sm" className="mt-2" onPress={() => setAvatarUrl(mine.avatar.uri)}>
              Show it to others
            </Button>
          ) : null}
        </View>

        <View className="gap-5">
          <View className="gap-1.5">
            <Caption>Username</Caption>
            <View className="flex-row items-center gap-2">
              <View className="flex-1">
                <Input
                  value={handleDraft}
                  onChangeText={(t) => {
                    setClaimError(null);
                    setHandleTyped(true);
                    setHandleDraft(t.replace(/\s/g, '').toLowerCase());
                  }}
                  placeholder="username"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus={focus === 'handle'}
                  maxLength={21}
                />
              </View>
              {!unchangedHandle ? (
                <Button size="sm" onPress={() => void onClaim()} disabled={!check.ok || claiming || available === false || !isSignedIn}>
                  {claiming ? 'Claiming…' : profile?.handle ? 'Change' : 'Claim'}
                </Button>
              ) : null}
            </View>
            <Text
              className={cn(
                'text-xs',
                handleStatus.tone === 'error' ? 'text-destructive' : handleStatus.tone === 'ok' ? 'text-primary-text' : 'text-muted-foreground',
              )}>
              {handleStatus.text}
            </Text>
            <Caption className="text-xs">
              3–20 letters, numbers, _ or . · lowercase · change it {HANDLE_CHANGES_PER_WINDOW} times every {HANDLE_WINDOW_DAYS} days.
            </Caption>
          </View>

          <View className="gap-1.5">
            <Caption>Name</Caption>
            <Input value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" maxLength={NAME_MAX} />
          </View>

          <View className="gap-1.5">
            <View className="flex-row justify-between">
              <Caption>Bio</Caption>
              <Caption className="text-xs">{bio.length}/{BIO_MAX}</Caption>
            </View>
            <Input value={bio} onChangeText={setBio} placeholder="What you train for" multiline maxLength={BIO_MAX} />
          </View>

          <View className="gap-1.5">
            <Caption>Banner</Caption>
            <SegmentedControl
              values={BANNER_SOURCES}
              value={bannerSource}
              onChange={(v) => {
                setBannerSource(v);
                if (v === 'plain' && bannerUrl) setBannerUrl(null);
              }}
            />
            {bannerSource === 'photos' ? (
              <>
                {bannerUrl ? (
                  <View className="mt-2 h-24 overflow-hidden rounded-2xl bg-surface2">
                    <BannerPhoto photo={{ ...mine.banner, uri: bannerUrl }} />
                  </View>
                ) : null}
                <View className="mt-2 flex-row flex-wrap gap-1">
                  {(photos ?? []).map((p) => (
                    <Pressable
                      key={p.id}
                      onPress={() => void pickBannerPhoto(p)}
                      accessibilityRole="button"
                      accessibilityLabel={`Use photo from ${p.workoutName}`}
                      className="w-1/4 p-0.5 active:opacity-70">
                      <Image source={{ uri: p.uri }} className="aspect-square w-full rounded-xl" accessibilityIgnoresInvertColors />
                    </Pressable>
                  ))}
                </View>
                {photos && photos.length === 0 ? <Caption className="mt-1">No workout photos yet.</Caption> : null}
                <Button variant="outline" size="sm" className="mt-2" onPress={() => void pickBannerFromLibrary()}>
                  Choose from library
                </Button>
                <Caption className="text-xs">
                  {photoNote(newBanner === undefined ? mine.banner.state : 'fine')}
                  {newBanner === undefined && mine.banner.state !== 'fine' ? '' : ' It is a copy: the original photo stays yours.'}
                </Caption>
                {newBanner === undefined && mine.banner.state === 'onlyHere' ? (
                  <Button variant="outline" size="sm" onPress={() => setBannerUrl(mine.banner.uri)}>
                    Show it to others
                  </Button>
                ) : null}
              </>
            ) : null}
          </View>

          <View className="gap-1.5">
            <Caption>Goal</Caption>
            <View className="flex-row flex-wrap gap-2">
              {GOALS.map((g) => (
                <Chip key={g} label={GOAL_LABELS[g]} selected={goal === g} onPress={() => setGoal(g)} />
              ))}
            </View>
          </View>

          <View className="gap-1.5">
            <Caption>Experience</Caption>
            <View className="flex-row flex-wrap gap-2">
              {LEVELS.map((level) => (
                <Chip key={level} label={EXPERIENCE_LABELS[level]} selected={experienceLevel === level} onPress={() => setExperienceLevel(level)} />
              ))}
            </View>
          </View>

          {showBodyweight ? (
            <View className="gap-1.5">
              <Caption>Bodyweight ({unit === 'metric' ? 'kg' : 'lb'})</Caption>
              <Input value={bodyweight} onChangeText={(t) => setBodyweight(cleanDecimalInput(t))} placeholder="Optional" keyboardType="decimal-pad" />
            </View>
          ) : null}
        </View>

        <Section title={`Pinned lifts · up to ${PINNED_LIFTS_MAX}`}>
          {records && records.length > 0 ? (
            <ListGroup>
              {records.slice(0, 30).map((r) => {
                const on = (pinnedIds ?? []).includes(r.exerciseId);
                return (
                  <ListRow
                    key={r.exerciseId}
                    title={r.exerciseName}
                    onPress={() => {
                      setPinnedTouched(true);
                      togglePin(r.exerciseId);
                    }}
                    accessibilityLabel={`${on ? 'Unpin' : 'Pin'} ${r.exerciseName}`}>
                    {on ? <Icon icon={Check} size={18} color="primary" /> : <View />}
                  </ListRow>
                );
              })}
            </ListGroup>
          ) : (
            <Caption>Log a few working sets and your lifts show up here to pin.</Caption>
          )}
        </Section>

        <Section title="Who sees what">
          <ListGroup>
            <ListRow
              title="Privacy"
              subtitle={profile?.accountVisibility === 'public' ? 'Public account' : 'Private account'}
              onPress={() => router.push('/(app)/privacy' as Href)}
            />
          </ListGroup>
        </Section>

        <Button className="mt-8" onPress={() => void save()} disabled={saving || claiming}>
          {saving || claiming ? 'Saving…' : 'Save'}
        </Button>
      </ScrollView>
    </SafeAreaView>
  );
}
