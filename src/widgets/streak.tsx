/**
 * Streak (2x1, resizes wider): consecutive weeks with a workout — the same
 * number as Home's Streak card and the calendar. The caption says what keeps
 * it alive ("Train this week to keep it"). Reference: Hevy / Lyfta "Streak".
 *
 * Layout rules: see this-week.tsx header. The flame only shows while the
 * streak is alive; the caption drops when the widget is too short for it.
 */
import { Box, Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { cornerRadius, fillMaxSize, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { StreakProps } from '@/lib/widgets/build-extra';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const StreakWidget = (
  props: StreakProps,
  environment: { colorScheme?: 'light' | 'dark'; width?: number; height?: number },
) => {
  'widget';
  const c = environment.colorScheme === 'dark' ? props.dark : props.light;
  const u = props.ui;
  const t = u.type;
  const w = environment.width || 170;
  const h = environment.height || 100;
  const pad = h < 120 ? u.padCompact : u.pad;
  const flame = props.active ? t.hero + u.gap : 0;
  const textW = Math.max(40, w - pad * 2 - flame);
  // label + value + caption at 1.2x line height must fit the inner height.
  const showCaption = (t.label + t.hero + t.micro) * 1.2 <= h - pad * 2;
  return (
    <Button
      {...({ target: 'open:incline:///progress' } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box contentAlignment="centerStart" modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Row verticalAlignment="center">
          <Column modifiers={[width(textW)]}>
            <Text color={c.muted} maxLines={1} style={{ fontSize: t.label, fontWeight: '500' }}>
              Streak
            </Text>
            <Row verticalAlignment="bottom">
              <Text color={c.foreground} maxLines={1} style={{ fontSize: t.hero, fontWeight: '700' }}>
                {props.value}
              </Text>
              <Spacer modifiers={[width(u.gapXs)]} />
              <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                {props.unit}
              </Text>
            </Row>
            {showCaption ? (
              <Text color={c.muted} maxLines={1} style={{ fontSize: t.micro }}>
                {props.caption}
              </Text>
            ) : null}
          </Column>
          {props.active ? (
            <Row>
              <Spacer modifiers={[width(u.gap)]} />
              <Text style={{ fontSize: t.hero }}>🔥</Text>
            </Row>
          ) : null}
        </Row>
      </Box>
    </Button>
  );
};

export default createWidget<StreakProps>('Streak', StreakWidget, {
  value: '0',
  unit: 'weeks',
  caption: 'Open Incline once to sync',
  active: false,
  ...PLACEHOLDER_THEME,
});
