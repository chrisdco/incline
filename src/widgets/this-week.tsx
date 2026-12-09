/**
 * This week (2x2, resizable): sessions against the weekly goal, Mon–Sun dots
 * (filled = trained, ring = today). Same facts and words as Home's "This
 * week" card ("1 of 4 sessions").
 * Reference: Hevy "Last workouts", Lyfta streak calendar.
 *
 * Layout rules for every widget (docs/design/SYSTEM.md → Home-screen widgets):
 * the expo-widgets Android renderer supports only Box/Row/Column/Text/Button/
 * Spacer with padding, size, width, height, fillMax*, background and
 * cornerRadius. `weight`, `border` and `spaceBetween` are silently dropped,
 * so distribution is explicit: column widths come from `environment.width`
 * (dp, expo-widgets patch), top and bottom blocks are two full-size Boxes
 * aligned top and bottom, and rings are a fill Box inside a fill Box.
 * Spacing and type come from `props.ui` (src/lib/widgets/scale.ts).
 *
 * Isolated runtime: props only, no module scope; copy and palettes are built
 * in src/lib/widgets/build-this-week.ts.
 */
import { Box, Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  height,
  paddingAll,
  size,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { ThisWeekProps } from '@/lib/widgets/build-this-week';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const ThisWeekWidget = (
  props: ThisWeekProps,
  environment: { colorScheme?: 'light' | 'dark'; width?: number; height?: number },
) => {
  'widget';
  const c = environment.colorScheme === 'dark' ? props.dark : props.light;
  const u = props.ui;
  const t = u.type;
  const w = environment.width || 170;
  const h = environment.height || 170;
  const pad = h < 120 ? u.padCompact : u.pad;
  const inner = w - pad * 2;
  const cell = Math.floor(inner / 7);
  const dot = Math.max(12, Math.min(20, Math.floor(cell * 0.3) * 2));
  const roomy = h >= 180 && w >= 150;
  const showFooter = h >= 150;
  return (
    <Button
      {...({ target: 'open:incline:///calendar' } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Box contentAlignment="topStart" modifiers={[fillMaxSize()]}>
          <Column>
            <Text color={c.muted} maxLines={1} style={{ fontSize: t.label, fontWeight: '500' }}>
              {props.eyebrow}
            </Text>
            <Row verticalAlignment="bottom">
              <Text
                color={c.foreground}
                maxLines={1}
                style={{ fontSize: roomy ? t.heroLg : t.hero, fontWeight: '700' }}>
                {props.count}
              </Text>
              <Spacer modifiers={[width(u.gapXs)]} />
              <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                {props.countLabel}
              </Text>
            </Row>
          </Column>
        </Box>
        <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
          <Column>
            <Row modifiers={[fillMaxWidth()]}>
              {props.days.map((d, i) => (
                <Column key={i} horizontalAlignment="center" modifiers={[width(cell)]}>
                  <Box
                    contentAlignment="center"
                    modifiers={[
                      size(dot, dot),
                      cornerRadius(dot),
                      background(d.trained || d.isToday ? c.primary : c.track),
                    ]}>
                    {d.isToday && !d.trained ? (
                      <Box
                        modifiers={[size(dot - 4, dot - 4), cornerRadius(dot), background(c.card)]}
                      />
                    ) : null}
                  </Box>
                  <Spacer modifiers={[height(u.gapXs)]} />
                  <Text
                    color={d.isToday ? c.foreground : c.muted}
                    style={{ fontSize: t.micro, fontWeight: d.isToday ? '700' : '400' }}>
                    {d.letter}
                  </Text>
                </Column>
              ))}
            </Row>
            {showFooter ? (
              <Column>
                <Spacer modifiers={[height(u.gap)]} />
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.micro }}>
                  {props.footer}
                </Text>
              </Column>
            ) : null}
          </Column>
        </Box>
      </Box>
    </Button>
  );
};

export default createWidget<ThisWeekProps>('ThisWeek', ThisWeekWidget, {
  eyebrow: 'This week',
  count: '0',
  countLabel: 'of 4 sessions',
  days: ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter) => ({
    letter,
    trained: false,
    isToday: false,
  })),
  footer: 'Open Incline once to sync',
  ...PLACEHOLDER_THEME,
});
