/**
 * Volume (2x2, resizable): this week's working volume, Monday→Sunday, one
 * bar per day, today's letter bold, days still to come without a bar. Same window
 * and total as Next workout's "Volume" and the app's weekly volume.
 * Reference: Hevy "Volume" chart widget; chart language from SYSTEM.md §4
 * (bars in accent, zero days as a short track stub).
 *
 * Layout rules: see this-week.tsx header (no weight/spaceBetween/border in
 * the Android renderer, explicit widths, overlay boxes, `props.ui` scale).
 */
import { Box, Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  height,
  paddingAll,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { VolumeChartProps } from '@/lib/widgets/build-extra';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const VolumeChartWidget = (
  props: VolumeChartProps,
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
  const bar = Math.max(6, Math.min(20, Math.floor(cell * 0.25) * 2));
  // Room under the header: label + value (+ delta line) and the letter row,
  // estimated at 1.2x line height so larger system fonts don't collide.
  const showDelta = h >= 170 && props.delta !== '';
  const header = (t.label + t.value + (showDelta ? t.label : 0)) * 1.2 * 1.15;
  const letters = t.micro * 1.2 * 1.15 + u.gapXs;
  const barMax = Math.max(16, Math.floor(h - pad * 2 - header - letters - u.gap));
  return (
    <Button
      {...({ target: 'open:incline:///progress' } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Box contentAlignment="topStart" modifiers={[fillMaxSize()]}>
          <Column>
            <Text color={c.muted} maxLines={1} style={{ fontSize: t.label, fontWeight: '500' }}>
              {`Volume · ${props.caption}`}
            </Text>
            <Text color={c.foreground} maxLines={1} style={{ fontSize: t.value, fontWeight: '700' }}>
              {props.total}
            </Text>
            {showDelta ? (
              <Row>
                <Text
                  color={props.up ? c.primaryText : c.muted}
                  maxLines={1}
                  style={{ fontSize: t.label, fontWeight: '600' }}>
                  {props.delta}
                </Text>
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                  {' vs last week'}
                </Text>
              </Row>
            ) : null}
          </Column>
        </Box>
        <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
          <Row verticalAlignment="bottom" modifiers={[fillMaxWidth()]}>
            {props.bars.map((b, i) => (
              <Column key={i} horizontalAlignment="center" modifiers={[width(cell)]}>
                {b.future ? null : (
                  <Box
                    modifiers={[
                      width(bar),
                      height(b.ratio > 0 ? Math.max(4, Math.round(b.ratio * barMax)) : 2),
                      cornerRadius(b.ratio > 0 ? 4 : 1),
                      background(b.ratio > 0 ? c.primary : c.track),
                    ]}
                  />
                )}
                <Spacer modifiers={[height(u.gapXs)]} />
                <Text
                  color={b.isToday ? c.foreground : c.muted}
                  style={{ fontSize: t.micro, fontWeight: b.isToday ? '700' : '400' }}>
                  {b.letter}
                </Text>
              </Column>
            ))}
          </Row>
        </Box>
      </Box>
    </Button>
  );
};

export default createWidget<VolumeChartProps>('VolumeChart', VolumeChartWidget, {
  total: '—',
  caption: 'This week',
  delta: '',
  up: true,
  bars: ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter) => ({
    ratio: 0,
    letter,
    isToday: false,
    future: false,
  })),
  ...PLACEHOLDER_THEME,
});
