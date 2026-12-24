import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { ChevronLeft, Info, Plus } from 'lucide-react-native';
import { Tappable } from '@/components/ui/tappable';
import { cn } from '@/lib/cn';

import { Body, Caption, Heading, Text } from '@/components/common/text';
import { SectionLabel } from '@/components/layout';
import { Icon } from '@/components/common/icon';
import { Button } from '@/components/ui/button';
import { SearchBar } from '@/components/common/search-bar';
import { muscleLabel } from '@/components/exercise/muscle-badge';
import { EQUIPMENT_LABELS } from '@/lib/labels';
import { CreateExerciseForm } from '@/components/exercise/create-exercise-form';
import {
  ExerciseFilterBar,
  hasExerciseFilters,
  type ExerciseFilterValues,
} from '@/components/exercise/exercise-filter-bar';
import { EmptyState } from '@/components/common/states';
import { PrimaryActivityIndicator } from '@/components/common/primary-activity-indicator';
import { useHaptics } from '@/hooks/use-haptics';
import { useToast } from '@/components/ui/toast';
import { catalogQuery } from '@/lib/query-keys';
import {
  addExerciseToWorkout,
  getExercise,
  getExerciseSubstitutes,
  getRecentExercises,
  replaceExerciseInWorkout,
  searchExercises,
} from '@/db/queries';
import type { Exercise } from '@/db/types';
import { sessionEngine } from '@/features/session';

type Params = {
  logId: string;
  mode?: string;
  exerciseId?: string;
  name?: string;
  logged?: string;
};

/**
 * Full-screen exercise chooser for live sessions (add + replace).
 * Local-first: catalog browse, ranked search, recents, and substitutes all
 * come from SQLite — no network wait in the gym. Tap a row to apply and go
 * back; the session refreshes on focus. The `i` affordance opens details.
 */
export default function PickExerciseScreen() {
  const { logId, mode, exerciseId, name, logged } = useLocalSearchParams<Params>();
  const router = useRouter();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const sessionId = Number(logId);
  const isReplace = mode === 'replace';
  const replaceId = exerciseId != null ? Number(exerciseId) : null;
  const loggedCount = Math.max(0, Number(logged ?? 0) || 0);

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filters, setFilters] = useState<ExerciseFilterValues>({ muscle: null, equipment: null, pattern: null });
  const filtersActive = hasExerciseFilters(filters);
  // Cached-first: the catalog query lives for the app's lifetime (prefetched
  // at launch), so opens render synchronously; catalog writes invalidate it.
  const catalog = useQuery(catalogQuery).data ?? null;
  const [results, setResults] = useState<Exercise[] | null>(null);
  const [suggested, setSuggested] = useState<Exercise[] | null>(null);
  const [recent, setRecent] = useState<Exercise[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const recents = await getRecentExercises(8);
        if (active) setRecent(recents);
      } catch {
        // recents are a nicety; the catalog stands alone
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isReplace || replaceId == null || Number.isNaN(replaceId)) return;
    let active = true;
    void getExerciseSubstitutes(replaceId, 3)
      .then((subs) => {
        if (active) setSuggested(subs);
      })
      .catch(() => {
        if (active) setSuggested([]);
      });
    return () => {
      active = false;
    };
  }, [isReplace, replaceId]);

  useEffect(() => {
    // Filters alone (no text) still narrow via SQLite — same query path as
    // text search so add and replace share one behavior.
    if (!debounced && !filtersActive) {
      setResults(null);
      return;
    }
    let active = true;
    const activeFilters = filtersActive
      ? {
          muscle: filters.muscle ?? undefined,
          equipment: filters.equipment ?? undefined,
          pattern: filters.pattern ?? undefined,
        }
      : undefined;
    void searchExercises(debounced, activeFilters)
      .then((hits) => {
        if (active) setResults(hits.map((h) => h.exercise));
      })
      .catch(() => {
        if (active) setResults([]);
      });
    return () => {
      active = false;
    };
  }, [debounced, filtersActive, filters.muscle, filters.equipment, filters.pattern]);

  const applyExercise = useCallback(
    async (ex: Exercise) => {
      if (applying || Number.isNaN(sessionId)) return;
      setApplying(true);
      impact();
      // Computed outside the try: the compiler can't lower conditionals inside one.
      const replaceTarget = isReplace ? replaceId : null;
      try {
        if (replaceTarget != null) {
          await replaceExerciseInWorkout(sessionId, replaceTarget, ex.id);
          sessionEngine.onReplaced(sessionId, replaceTarget, ex.id);
          toast({
            title: `Replaced with ${ex.name}`,
            description: 'Completed sets on the original stay in the log.',
            variant: 'info',
          });
        } else {
          await addExerciseToWorkout(sessionId, ex.id);
          sessionEngine.unskipExercise(ex.id);
          toast({ title: `${ex.name} added`, variant: 'success' });
        }
        router.back();
      } catch {
        toast({ title: 'Could not update workout', variant: 'destructive' });
        setApplying(false);
      }
    },
    [applying, sessionId, isReplace, replaceId, impact, toast, router],
  );

  const openDetails = useCallback(
    (ex: Exercise) => {
      router.push(`/exercise/${ex.id}` as Href);
    },
    [router],
  );

  const rows = useMemo(() => {
    if (debounced || filtersActive) return results ?? [];
    return catalog ?? [];
  }, [debounced, filtersActive, results, catalog]);

  // Stable by-id callbacks so memoized rows skip re-renders on keystrokes.
  // Map syncs in an effect: callbacks only run on press, always post-render.
  const exerciseById = useRef(new Map<number, Exercise>());
  useEffect(() => {
    exerciseById.current = new Map(
      [...(catalog ?? []), ...(results ?? []), ...(suggested ?? []), ...(recent ?? [])].map((ex) => [ex.id, ex]),
    );
  });
  const applyById = useCallback((id: number) => {
    const ex = exerciseById.current.get(id);
    if (ex) void applyExercise(ex);
  }, [applyExercise]);
  const infoById = useCallback((id: number) => {
    const ex = exerciseById.current.get(id);
    if (ex) openDetails(ex);
  }, [openDetails]);

  const searching = debounced !== '' || filtersActive;
  const loading = catalog == null || (searching && results == null);
  const showSections = !searching && !creating;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-2 px-4 pb-2 pt-3">
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back to workout"
          className="p-1">
          <Icon icon={ChevronLeft} size={24} color="foreground" />
        </Pressable>
        <View className="flex-1">
          <Heading className="text-lg">{isReplace ? 'Replace exercise' : 'Add exercise'}</Heading>
          {isReplace && name ? (
            <Caption numberOfLines={1}>
              Replacing {name}
              {loggedCount > 0
                ? ` · ${loggedCount} logged set${loggedCount === 1 ? '' : 's'} stay${loggedCount === 1 ? 's' : ''} in your log`
                : ' · takes this spot'}
            </Caption>
          ) : null}
        </View>
      </View>

      <View className="gap-3 px-4 pb-2">
        <SearchBar value={query} onChangeText={setQuery} placeholder="Search exercises" />
        <ExerciseFilterBar value={filters} onChange={setFilters} />
      </View>

      {creating ? (
        <View className="flex-1 px-4">
          <CreateExerciseForm
            searched={query}
            // Made from here means wanted here: into the workout, not back to the list.
            onCreated={(id) => void getExercise(id).then((ex) => (ex ? applyExercise(ex) : setCreating(false)))}
            onCancel={() => setCreating(false)}
          />
        </View>
      ) : loading ? (
        <View className="flex-1 items-center justify-center">
          <PrimaryActivityIndicator />
        </View>
      ) : (
        <FlashList
          data={rows}
          keyExtractor={(item) => `${item.id}`}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            showSections ? (
              <View className="gap-5 pb-3">
                {suggested != null && suggested.length > 0 ? (
                  <View>
                    <SectionLabel>Suggested replacements</SectionLabel>
                    <View>
                      {suggested.map((ex, i) => (
                        <ExercisePickRow
                          key={ex.id}
                          divider={i > 0}
                          exerciseId={ex.id}
                          name={ex.name}
                          primaryMuscle={ex.primaryMuscle}
                          equipment={ex.equipment}
                          isCustom={ex.isCustom}
                          badge="Suggested"
                          disabled={applying}
                          onPick={applyById}
                          onInfo={infoById}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}
                {recent != null && recent.length > 0 ? (
                  <View>
                    <SectionLabel>Recent</SectionLabel>
                    <View>
                      {recent.map((ex, i) => (
                        <ExercisePickRow
                          key={ex.id}
                          divider={i > 0}
                          exerciseId={ex.id}
                          name={ex.name}
                          primaryMuscle={ex.primaryMuscle}
                          equipment={ex.equipment}
                          isCustom={ex.isCustom}
                          disabled={applying}
                          onPick={applyById}
                          onInfo={infoById}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}
                <View>
                  <SectionLabel>All exercises</SectionLabel>
                  <Button
                    variant="outline"
                    leftIcon={<Icon icon={Plus} size={16} color="primary" />}
                    onPress={() => setCreating(true)}>
                    Create custom exercise
                  </Button>
                </View>
              </View>
            ) : (
              <View className="pb-3">
                <Button
                  variant="outline"
                  leftIcon={<Icon icon={Plus} size={16} color="primary" />}
                  onPress={() => setCreating(true)}>
                  Create custom exercise
                </Button>
              </View>
            )
          }
          renderItem={({ item, index }) => (
            <View>
              <ExercisePickRow
                divider={index > 0}
                exerciseId={item.id}
                name={item.name}
                primaryMuscle={item.primaryMuscle}
                equipment={item.equipment}
                isCustom={item.isCustom}
                disabled={applying}
                onPick={applyById}
                onInfo={infoById}
              />
            </View>
          )}
          ListEmptyComponent={
            <EmptyState
              title={searching ? 'No exercises found' : 'No exercises yet'}
              description={searching ? 'Try a different search or loosen the filters.' : 'Create a custom exercise to get started.'}
              actionLabel={searching ? 'Clear search & filters' : undefined}
              onAction={
                searching
                  ? () => {
                      setQuery('');
                      setFilters({ muscle: null, equipment: null, pattern: null });
                    }
                  : undefined
              }
            />
          }
        />
      )}
    </SafeAreaView>
  );
}

/** Memoized on primitives: catalog browsing re-renders the list per keystroke. */
const ExercisePickRow = memo(function ExercisePickRow({
  exerciseId,
  name,
  primaryMuscle,
  equipment,
  isCustom,
  badge,
  divider,
  disabled,
  onPick,
  onInfo,
}: {
  exerciseId: number;
  name: string;
  primaryMuscle: Exercise['primaryMuscle'];
  equipment: string;
  isCustom: boolean;
  badge?: string;
  divider?: boolean;
  disabled?: boolean;
  onPick: (exerciseId: number) => void;
  onInfo: (exerciseId: number) => void;
}) {
  return (
    // Flat row, hairline above (SYSTEM.md §2; Hevy/Strong pickers are plain lists).
    <View className={cn('flex-row items-center gap-2 py-3', divider && 'border-t border-divider')}>
      <Tappable
        onPress={() => onPick(exerciseId)}
        disabled={disabled}
        pressedOpacity={0.55} style={{ flex: 1 }}
        android_ripple={{ color: 'rgba(0,0,0,0.08)', borderless: false }}
        accessibilityRole="button"
        accessibilityLabel={`Choose ${name}`}
        className="flex-row items-center gap-3">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="flex-1 text-base font-medium text-foreground" numberOfLines={1}>
              {name}
            </Text>
            {badge ? (
              <View className="rounded-full bg-primary/15 px-2 py-0.5">
                <Text className="text-2xs font-semibold text-primary-text">{badge}</Text>
              </View>
            ) : null}
          </View>
          <Text className="mt-0.5 text-sm text-muted-foreground" numberOfLines={1}>
            {muscleLabel(primaryMuscle)} · {EQUIPMENT_LABELS[equipment as keyof typeof EQUIPMENT_LABELS] ?? equipment}
          </Text>
        </View>
      </Tappable>
      <Pressable
        onPress={() => onInfo(exerciseId)}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={`About ${name}`}
        className="p-2">
        <Icon icon={Info} size={18} color="muted-foreground" />
      </Pressable>
      {isCustom ? (
        <Body className="text-2xs font-semibold text-muted-foreground">Custom</Body>
      ) : null}
    </View>
  );
});
