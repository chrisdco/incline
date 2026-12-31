import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { Body, Caption } from '@/components/common/text';
import { CardLink } from '@/components/home/go-lighter';
import { Tappable } from '@/components/ui/tappable';
import type { CoachSuggestion } from '@/db/queries/coach-suggestions';
import { cn } from '@/lib/cn';

/** Two on Home at most, the one on today's card included; the inbox has them all. */
const ON_HOME = 2;

/** What a coach suggests: on today's card for today's workout, else naming the routine. */
export function CoachRow({ suggestion: s, today, className }: { suggestion: CoachSuggestion; today?: boolean; className?: string }) {
  const router = useRouter();
  const title = `${s.from.split(/\s+/)[0]} suggests ${s.total} change${s.total === 1 ? '' : 's'}${today ? '' : ` to ${s.title}`}`;
  return (
    <Tappable
      onPress={() => router.push(`/(app)/coach/suggestion/${s.id}` as Href)}
      pressedOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${s.reason}`}
      className={cn('min-h-14 flex-row items-center gap-3 py-2', className)}>
      <InitialsAvatar name={s.from} size={32} />
      <View className="min-w-0 flex-1">
        <Body className="text-sm font-medium text-foreground" numberOfLines={2}>{title}</Body>
        <Caption numberOfLines={1}>{s.reason}</Caption>
      </View>
      <Icon icon={ChevronRight} size={18} color="muted-foreground" />
    </Tappable>
  );
}

/** Under today's card: suggestions for other routines. */
export function CoachRows({ suggestions, onCard }: { suggestions: readonly CoachSuggestion[]; onCard: CoachSuggestion | undefined }) {
  const router = useRouter();
  const rest = suggestions.filter((s) => s.id !== onCard?.id);
  const shown = rest.slice(0, ON_HOME - (onCard ? 1 : 0));
  if (!rest.length) return null;
  return (
    <View>
      {shown.map((s) => <CoachRow key={s.id} suggestion={s} />)}
      {rest.length > shown.length ? <CardLink label={`${rest.length - shown.length} more`} onPress={() => router.push('/inbox' as Href)} /> : null}
    </View>
  );
}
