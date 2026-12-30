import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronRight, Play } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Caption, Text, Title } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { MuscleThumb } from '@/components/workout/muscle-thumb';
import { useIsDark } from '@/lib/use-color-scheme';
import type { MuscleGroup } from '@/db/types';

/** Side of the muscle picture: as high as the title and its two lines. */
const PICTURE = 72;

/**
 * Home's primary card: the one thing to do today. Anatomy, top to bottom:
 * eyebrow (source) → title, one sentence (muscles, time, last done) and one
 * quiet meta line, with a small muscle picture beside them (tap: the workout)
 * → what is different today → full-width primary action → optional footnote.
 *
 * Program slot and suggested routine share it, so both read identically.
 */
export function TodayCard({
  eyebrow,
  trailing,
  title,
  sentence,
  meta,
  muscles,
  onPreview,
  actionLabel = 'Start workout',
  actionIcon,
  actionVariant = 'default',
  onAction,
  disabled,
  footnote,
  titleAccessory,
  children,
  below,
}: {
  eyebrow: string;
  trailing?: string | null;
  title: string;
  /** What it is and when you last did it, as one sentence (workoutSentence). */
  sentence?: string | null;
  meta?: string | null;
  muscles?: MuscleGroup[];
  onPreview?: () => void;
  actionLabel?: string;
  actionIcon?: ReactNode;
  actionVariant?: 'default' | 'outline';
  onAction: () => void;
  disabled?: boolean;
  footnote?: string;
  /** Small glyph after the title (the character on a rest day). */
  titleAccessory?: ReactNode;
  /** What is different today, above the action (LighterToday). */
  children?: ReactNode;
  /** A quiet offer under the action (LighterNudge). */
  below?: ReactNode;
}) {
  // One step off the card it sits on (SYSTEM.md, layers).
  const dark = useIsDark();
  const heading = (
    <View className="mt-1 flex-row gap-3">
      <View className="min-w-0 flex-1">
        <View className="flex-row items-center gap-2">
          <Title numberOfLines={2} className="flex-shrink">{title}</Title>
          {titleAccessory}
          {onPreview ? <Icon icon={ChevronRight} size={20} color="muted-foreground" /> : null}
        </View>
        {sentence ? <Text className="mt-1 text-sm text-foreground">{sentence}</Text> : null}
        {meta ? <Caption numberOfLines={2} className="mt-1">{meta}</Caption> : null}
      </View>
      {muscles && muscles.length > 0 ? <MuscleThumb muscles={muscles} size={PICTURE} className={dark ? 'bg-surface3' : 'bg-surface2'} /> : null}
    </View>
  );
  return (
    <Card elevation="raised">
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-medium text-primary-text">{eyebrow}</Text>
        {trailing ? <Caption className="text-xs">{trailing}</Caption> : null}
      </View>
      {onPreview ? (
        <Pressable
          onPress={onPreview}
          accessibilityRole="button"
          accessibilityLabel={['Preview ' + title, sentence, meta].filter(Boolean).join('. ')}
          className="active:opacity-70">
          {heading}
        </Pressable>
      ) : (
        heading
      )}
      {children}
      <Button
        className="mt-4"
        variant={actionVariant}
        leftIcon={actionIcon ?? <Icon icon={Play} size={16} color="primary-foreground" />}
        onPress={onAction}
        disabled={disabled}>
        {actionLabel}
      </Button>
      {below}
      {footnote ? <Caption className="mt-3 text-center text-xs">{footnote}</Caption> : null}
    </Card>
  );
}
