/**
 * Month (4x2, resizable): how many workouts this month, and on which days.
 * Time and volume are two quiet lines, without labels or up/down marks (owner,
 * 2026-12-21: keep the extra info, but subtle). Design: docs/design/WIDGETS.md.
 *
 * Adapts to size:
 * - tall (≥ 260 dp): title row, a big calendar, the quiet facts under it;
 * - normal: count and facts left, calendar right;
 * - short (a 4x1-ish height): no calendar, the count and facts stacked.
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
  if (props.v !== 2) {
    return (
      <Button
        {...({ target: 'open:incline:///calendar' } as object)}
        colors={{ containerColor: c.card }}
        modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
        <Box contentAlignment="center" modifiers={[fillMaxSize(), paddingAll(u.pad)]}>
          <Text color={c.muted} style={{ fontSize: t.body }}>
            Open Incline to update
          </Text>
        </Box>
      </Button>
    );
  }
  const w = environment.width || 340;
  const h = environment.height || 190;
  const inner = w - u.pad * 2;
  const innerH = h - u.pad * 2;
  const rows = Math.max(1, props.weeks.length) + 1; // weekday letters included
  const tall = h >= 260;
  const titleH = Math.ceil(t.value * 1.35);
  const factsH = tall && props.facts.length ? Math.ceil(t.body * 1.35) + u.gap : 0;
  const sideW = Math.max(84, Math.min(112, Math.floor(inner * 0.32)));
  const calW = tall ? inner : inner - sideW - u.gapLg;
  const calH = tall ? innerH - titleH - u.gap - factsH : innerH;
  const cellW = Math.floor(calW / 7);
  const cellH = Math.min(40, Math.floor(calH / rows));
  const grid = props.weeks.length > 0 && cellH >= 15 && cellW >= 18;
  const dot = Math.min(cellW, cellH) - 2;
  const dayFont = dot >= 28 ? t.body : dot >= 20 ? t.label : t.micro;
  const count = `${props.count} ${props.countLabel}`;

  const calendar = (
    <Column>
      <Row>
        {props.weekdayLetters.map((l, i) => (
          <Box key={i} contentAlignment="center" modifiers={[size(cellW, cellH)]}>
            <Text color={c.muted} style={{ fontSize: t.micro }}>
              {l}
            </Text>
          </Box>
        ))}
      </Row>
      {props.weeks.map((week, r) => (
        <Row key={r}>
          {week.map((d, i) => (
            <Box key={i} contentAlignment="center" modifiers={[size(cellW, cellH)]}>
              <Box
                contentAlignment="center"
                modifiers={[
                  size(dot, dot),
                  cornerRadius(dot),
                  ...(d.trained ? [background(c.primary)] : d.isToday ? [background(c.track)] : []),
                ]}>
                <Text
                  color={d.trained ? c.onPrimary : d.future ? c.muted : c.foreground}
                  maxLines={1}
                  style={{ fontSize: dayFont, fontWeight: d.trained || d.isToday ? '700' : '400' }}>
                  {d.label}
                </Text>
              </Box>
            </Box>
          ))}
        </Row>
      ))}
    </Column>
  );

  return (
    <Button
      {...({ target: 'open:incline:///calendar' } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box modifiers={[fillMaxSize(), paddingAll(u.pad)]}>
        {!grid ? (
          <Box contentAlignment="centerStart" modifiers={[fillMaxSize()]}>
            <Column>
              <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                {props.title}
              </Text>
              <Text color={c.foreground} maxLines={1} style={{ fontSize: t.value, fontWeight: '700' }}>
                {count}
              </Text>
              {props.facts.length ? (
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                  {props.facts.join(', ')}
                </Text>
              ) : null}
            </Column>
          </Box>
        ) : tall ? (
          <Box modifiers={[fillMaxSize()]}>
            <Column>
              <Row verticalAlignment="center" modifiers={[height(titleH)]}>
                <Box contentAlignment="centerStart" modifiers={[width(Math.floor(inner / 2))]}>
                  <Text color={c.foreground} maxLines={1} style={{ fontSize: t.value, fontWeight: '700' }}>
                    {props.title}
                  </Text>
                </Box>
                <Box contentAlignment="centerEnd" modifiers={[width(inner - Math.floor(inner / 2))]}>
                  <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                    {count}
                  </Text>
                </Box>
              </Row>
              <Spacer modifiers={[height(u.gap)]} />
              {calendar}
            </Column>
            {props.facts.map((f, i) => (
              <Box
                key={i}
                contentAlignment={i === 0 ? 'bottomStart' : 'bottomEnd'}
                modifiers={[fillMaxSize()]}>
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                  {f}
                </Text>
              </Box>
            ))}
          </Box>
        ) : (
          <Row>
            <Box modifiers={[width(sideW), height(innerH)]}>
              <Box contentAlignment="topStart" modifiers={[fillMaxSize()]}>
                <Column>
                  <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                    {props.title}
                  </Text>
                  <Text color={c.foreground} maxLines={1} style={{ fontSize: t.heroLg, fontWeight: '700' }}>
                    {props.count}
                  </Text>
                  <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                    {props.countLabel}
                  </Text>
                </Column>
              </Box>
              {innerH >= 116 ? (
                <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
                  <Column>
                    {props.facts.map((f, i) => (
                      <Text key={i} color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                        {f}
                      </Text>
                    ))}
                  </Column>
                </Box>
              ) : null}
            </Box>
            <Spacer modifiers={[width(u.gapLg)]} />
            {calendar}
          </Row>
        )}
      </Box>
    </Button>
  );
};

export default createWidget<MonthProps>('Month', MonthWidget, {
  v: 2,
  title: 'This month',
  count: '0',
  countLabel: 'workouts',
  facts: ['Open Incline to sync'],
  weekdayLetters: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  weeks: [],
  ...PLACEHOLDER_THEME,
});
