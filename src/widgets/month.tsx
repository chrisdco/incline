/**
 * Month (4x2, resizable): calendar of trained days + this month's workouts,
 * duration and volume, each with the change vs the same point last month.
 * Reference: Hevy "Chart and stats", Lyfta "Monthly progress". Better: the
 * comparison is to-date (day 12 vs day 12), so mid-month never reads as a drop.
 *
 * Adapts to size:
 * - roomy (day cells ≥ 16 dp): calendar left, stats stacked right; stats drop
 *   when the calendar alone needs the width;
 * - short (a 4x1-ish height): no grid, the three stats in a row.
 *
 * Layout rules: see this-week.tsx header (explicit cell sizes so weekday
 * letters and days share columns, `props.ui` scale).
 */
import { Box, Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  height,
  paddingAll,
  size,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { MonthProps } from '@/lib/widgets/build-extra';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const MonthWidget = (
  props: MonthProps,
  environment: { colorScheme?: 'light' | 'dark'; width?: number; height?: number },
) => {
  'widget';
  const c = environment.colorScheme === 'dark' ? props.dark : props.light;
  const u = props.ui;
  const t = u.type;
  const w = environment.width || 340;
  const h = environment.height || 170;
  const pad = u.pad;
  const inner = w - pad * 2;
  const innerH = h - pad * 2;
  const rows = Math.max(1, props.weeks.length);
  // Title + letter row above the grid, at 1.2x line height.
  const head = t.title * 1.2 + u.gapXs + t.micro * 1.2 + u.gapXs;
  const statsW = Math.max(88, Math.min(132, Math.floor(inner * 0.32)));
  const cellFor = (calW: number) => Math.min(28, Math.floor(calW / 7), Math.floor((innerH - head) / rows));
  const withStats = cellFor(inner - statsW - u.gapLg) >= 16;
  const cell = cellFor(withStats ? inner - statsW - u.gapLg : inner);
  const grid = cell >= 16;
  const dayFont = cell >= 24 ? t.label : t.micro;
  const dot = cell - 2;

  const stat = (s: MonthProps['stats'][number], i: number, w0: number) => (
    <Column key={i} modifiers={[width(w0)]}>
      <Text color={c.foreground} maxLines={1} style={{ fontSize: t.title, fontWeight: '700' }}>
        {s.value}
      </Text>
      <Text color={c.muted} maxLines={1} style={{ fontSize: t.micro }}>
        {s.label}
      </Text>
      <Text
        color={s.up ? c.primaryText : c.muted}
        maxLines={1}
        style={{ fontSize: t.micro, fontWeight: '600' }}>
        {s.delta || ' '}
      </Text>
    </Column>
  );

  return (
    <Button
      {...({ target: 'open:incline:///calendar' } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box modifiers={[fillMaxSize(), paddingAll(pad)]}>
        {grid ? (
          <Row>
            <Column>
              <Text color={c.foreground} maxLines={1} style={{ fontSize: t.title, fontWeight: '700' }}>
                {props.title}
              </Text>
              <Spacer modifiers={[height(u.gapXs)]} />
              <Row>
                {props.weekdayLetters.map((l, i) => (
                  <Box key={i} contentAlignment="center" modifiers={[width(cell)]}>
                    <Text color={c.muted} style={{ fontSize: t.micro }}>
                      {l}
                    </Text>
                  </Box>
                ))}
              </Row>
              <Spacer modifiers={[height(u.gapXs)]} />
              {props.weeks.map((week, r) => (
                <Row key={r}>
                  {week.map((d, i) => (
                    <Box key={i} contentAlignment="center" modifiers={[size(cell, cell)]}>
                      <Box
                        contentAlignment="center"
                        modifiers={[
                          size(dot, dot),
                          cornerRadius(dot),
                          ...(d.trained ? [background(c.primary)] : []),
                        ]}>
                        <Text
                          color={d.trained ? c.onPrimary : d.isToday ? c.primaryText : c.foreground}
                          style={{ fontSize: dayFont, fontWeight: d.trained || d.isToday ? '700' : '400' }}>
                          {d.label}
                        </Text>
                      </Box>
                    </Box>
                  ))}
                </Row>
              ))}
            </Column>
            {withStats ? (
              <Row>
                <Spacer modifiers={[width(inner - statsW - cell * 7)]} />
                <Column modifiers={[width(statsW)]}>
                  {props.stats.map((s, i) => (
                    <Column key={i}>
                      {i > 0 ? <Spacer modifiers={[height(u.gap)]} /> : null}
                      {stat(s, i, statsW)}
                    </Column>
                  ))}
                </Column>
              </Row>
            ) : null}
          </Row>
        ) : (
          <Column>
            <Text color={c.foreground} maxLines={1} style={{ fontSize: t.title, fontWeight: '700' }}>
              {props.title}
            </Text>
            <Spacer modifiers={[height(u.gapXs)]} />
            <Row>
              {props.stats.map((s, i) => stat(s, i, Math.floor(inner / props.stats.length)))}
            </Row>
          </Column>
        )}
      </Box>
    </Button>
  );
};

export default createWidget<MonthProps>('Month', MonthWidget, {
  title: 'This month',
  weekdayLetters: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  weeks: [],
  stats: [
    { value: '0', label: 'Workouts', delta: '', up: true },
    { value: '0m', label: 'Duration', delta: '', up: true },
    { value: '—', label: 'Volume', delta: '', up: true },
  ],
  ...PLACEHOLDER_THEME,
});
