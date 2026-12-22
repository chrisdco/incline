import { useState } from 'react';
import { View } from 'react-native';
import { FlashList, type FlashListProps } from '@shopify/flash-list';
import { Search as SearchIcon } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';

import { Caption } from '@/components/common/text';
import { SearchBar } from '@/components/common/search-bar';
import {
  ExerciseFilterBar,
  hasExerciseFilters,
  type ExerciseFilterValues,
} from '@/components/exercise/exercise-filter-bar';
import { EmptyState } from '@/components/common/states';
import { ListSkeleton } from '@/components/common/skeleton';
import { ExerciseListItem } from '@/components/exercise/exercise-list-item';
import { useSearchExercises } from '@/hooks/use-data';
import { useDebounce } from '@/hooks/use-debounce';
import { SCREEN_CONTENT } from '@/lib/layout';

type LibraryProps = Pick<
  FlashListProps<unknown>,
  'contentContainerStyle' | 'onScroll' | 'scrollEventThrottle'
>;

/**
 * The exercise library: search, filters, list. Shown as a tab in Workouts and
 * at /exercises (links from help, Ask and empty states).
 */
export function ExerciseLibrary({ contentContainerStyle = SCREEN_CONTENT, ...scroll }: LibraryProps) {
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<ExerciseFilterValues>({ muscle: null, equipment: null, pattern: null });
  const debouncedQuery = useDebounce(query);

  const active = hasExerciseFilters(filters);
  const exercises = useSearchExercises(
    debouncedQuery,
    active
      ? {
          muscle: filters.muscle ?? undefined,
          equipment: filters.equipment ?? undefined,
          pattern: filters.pattern ?? undefined,
        }
      : undefined,
  );

  const clearAll = () => {
    setQuery('');
    setFilters({ muscle: null, equipment: null, pattern: null });
  };

  return (
      <FlashList
        {...scroll}
        data={exercises.data ?? []}
        renderItem={({ item }) => <ExerciseListItem exercise={item.exercise} />}
        keyExtractor={(item) => String(item.exercise.id)}
        contentContainerStyle={contentContainerStyle}
        ItemSeparatorComponent={() => <View className="ml-14 h-px bg-hairline" />}
        ListHeaderComponent={
          <View className="mb-3 gap-3">
            <SearchBar value={query} onChangeText={setQuery} placeholder="Search exercises" />
            <ExerciseFilterBar value={filters} onChange={setFilters} />
            <Caption>{exercises.data?.length ?? 0} exercises{active ? ' · filtered' : ''}</Caption>
          </View>
        }
        ListEmptyComponent={
          exercises.loading ? (
            <ListSkeleton count={4} />
          ) : (
            <EmptyState
              mood="idle"
              act="search"
              icon={<Icon icon={SearchIcon} size={28} color="muted-foreground" />}
              title="No exercises found"
              description="Try a different search or filter."
              actionLabel="Clear"
              onAction={clearAll}
            />
          )
        }
      />
  );
}
