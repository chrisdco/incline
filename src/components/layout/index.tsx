/**
 * Layout primitives — the hierarchy layer of the design system
 * (docs/design/SYSTEM.md). Screens compose these instead of hand-rolling
 * labels, row anatomy and stat blocks, so every screen shares one rhythm:
 *
 *   Screen padding 16 · Section gap 24 · label → content 8 · row padding 12
 */
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import { cn } from '@/lib/cn';
import { SCREEN_PAD } from '@/lib/layout';
import { Icon } from '@/components/common/icon';
import { Card } from '@/components/ui/card';
import { Body, Caption, Text } from '@/components/common/text';

/** Group label above a block ("Workout", "Recent"): sentence case, flush with the cards below. */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text
      accessibilityRole="header"
      className={cn('mb-2 text-base font-semibold text-foreground', className)}>
      {children}
    </Text>
  );
}

/**
 * A labelled block. Sections own the vertical rhythm: 24 above each one
 * except the first (`first`), 8 between label and content.
 */
export function Section({
  title,
  action,
  first,
  children,
  className,
}: {
  title?: ReactNode;
  /** Trailing node on the label line (e.g. "See all"). */
  action?: ReactNode;
  first?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <View className={cn(first ? undefined : 'mt-6', className)}>
      {title || action ? (
        <View className="flex-row items-baseline justify-between">
          {title ? <SectionLabel>{title}</SectionLabel> : <View />}
          {action ? <View className="mb-2">{action}</View> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Icon tile used by list rows (36pt, control radius). */
export function RowIcon({ children }: { children: ReactNode }) {
  return <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">{children}</View>;
}

/**
 * Standard list row: icon · title/subtitle · trailing control.
 * `stacked` puts the control under the text (wrapping chip groups).
 * `onPress` makes the whole row a button with a chevron unless a trailing
 * node is given.
 */
export function ListRow({
  icon,
  title,
  subtitle,
  children,
  stacked,
  onPress,
  accessibilityLabel,
  tone = 'default',
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  children?: ReactNode;
  stacked?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** `destructive` reds the title (delete / clear rows). */
  tone?: 'default' | 'destructive';
}) {
  // flex-1 only beside a trailing control: in the stacked column it means
  // flexBasis 0 and the title block collapses to zero height.
  const head = (
    <View className={cn('min-w-0 flex-row items-center gap-3', !stacked && 'flex-1')}>
      {icon ? <RowIcon>{icon}</RowIcon> : null}
      <View className="min-w-0 flex-1">
        <Body className={cn('font-medium', tone === 'destructive' ? 'text-destructive' : 'text-foreground')}>{title}</Body>
        {subtitle ? <Caption className="mt-0.5">{subtitle}</Caption> : null}
      </View>
    </View>
  );
  const trailing = children ?? (onPress ? <Icon icon={ChevronRight} size={18} color="muted-foreground" /> : null);
  const body = stacked ? (
    <View className="gap-3 py-3">
      {head}
      {children}
    </View>
  ) : (
    <View className="flex-row items-center gap-3 py-3">
      {head}
      {trailing}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      className="active:opacity-70">
      {body}
    </Pressable>
  );
}

/**
 * Label over value (over an optional comparison line). The workhorse of
 * session / summary / progress strips: value carries the weight, label and
 * comparison stay quiet.
 */
export function StatBlock({
  label,
  value,
  sub,
  align = 'center',
  tone = 'default',
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  align?: 'start' | 'center';
  tone?: 'default' | 'primary';
  className?: string;
}) {
  return (
    <View className={cn('flex-1', align === 'center' ? 'items-center' : 'items-start', className)}>
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text
        className={cn(
          'mt-1 text-lg font-semibold tabular-nums',
          tone === 'primary' ? 'text-primary-text' : 'text-foreground',
        )}>
        {value}
      </Text>
      {sub ? <Caption className="mt-0.5 text-xs">{sub}</Caption> : null}
    </View>
  );
}

/**
 * Totals for a period, straight on the page: numbers in a line, no box and no
 * icon each (SYSTEM.md "Content treatment"). "138.3k kg" keeps its unit small.
 */
export function StatRow({ stats, className }: { stats: readonly { label: string; value: string | number; sub?: ReactNode }[]; className?: string }) {
  return (
    <View className={cn('flex-row', className)}>
      {stats.map((s) => {
        const [value, unit] = typeof s.value === 'string' ? splitUnit(s.value) : [s.value, undefined];
        return (
          <StatBlock
            key={s.label}
            align="start"
            label={s.label}
            value={<Num value={value} unit={unit} className="text-lg font-semibold" />}
            sub={s.sub}
          />
        );
      })}
    </View>
  );
}

/**
 * One container for a run of rows (iOS inset-grouped list): rows sit flat
 * inside a single card, separated by hairlines inset to the text. Use this
 * instead of a card per row (SYSTEM.md §2).
 */
export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <Card className={cn('px-4 py-0', className)}>
      {rows.map((row, i) => (
        <Fragment key={row.key ?? i}>
          {i > 0 ? <View className="h-px bg-hairline" /> : null}
          {row}
        </Fragment>
      ))}
    </Card>
  );
}

/**
 * Full-width band for repeated top-level content (SYSTEM.md "Content
 * treatment"): a logged exercise, a past session or a feed post spans the
 * screen like a Hevy workout or an Instagram post. Not for charts or stat
 * groups (Card) or tables and bars (plain rows on the page). Items stack with a
 * `gap-2` of background between them; rows inside keep the 16pt text inset.
 * Use only inside a parent with the standard `SCREEN_PAD` inset.
 */
export function Bleed({ children, className }: { children: ReactNode; className?: string }) {
  // Exact SCREEN_PAD, not `-mx-4`: NativeWind's rem is 14, so `-mx-4` left a
  // 2pt strip of background at each edge.
  return (
    <View className={cn('bg-card py-3', className)} style={BLEED_STYLE}>
      {children}
    </View>
  );
}
const BLEED_STYLE = { marginHorizontal: -SCREEN_PAD, paddingHorizontal: SCREEN_PAD };
/** Spread onto a View to break out of the screen inset (photos, feed lists). */
export const BLEED_MARGIN = { marginHorizontal: -SCREEN_PAD } as const;

/**
 * Rows straight on the page (a records list, a table, "Next time"), hairlines
 * between, no box and no band: like Hevy's Set Records. Use `ListGroup` when
 * the rows are a standalone callout that should read as one object.
 */
export function FlushGroup({ children, className }: { children: ReactNode; className?: string }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View className={className}>
      {rows.map((row, i) => (
        <Fragment key={row.key ?? i}>
          {i > 0 ? <View className="h-px bg-hairline" /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

/** Split a formatted "138.3k kg" into value and unit for `<Num>`. */
export function splitUnit(formatted: string): [string, string | undefined] {
  const m = /^(.*\S)\s+([a-zA-Z%]+)$/.exec(formatted);
  return m ? [m[1], m[2]] : [formatted, undefined];
}

/**
 * A typeset number: value in the current weight, unit smaller and muted on
 * the same baseline so `369.0k kg` never wraps (SYSTEM.md §3.4).
 */
export function Num({
  value,
  unit,
  className,
  unitClassName,
}: {
  value: ReactNode;
  unit?: string;
  className?: string;
  unitClassName?: string;
}) {
  return (
    <Text numberOfLines={1} className={cn('tabular-nums text-foreground', className)}>
      {value}
      {unit ? (
        <Text className={cn('text-sm font-normal text-muted-foreground', unitClassName)}>
          {` ${unit}`}
        </Text>
      ) : null}
    </Text>
  );
}
