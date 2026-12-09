/**
 * Next workout (4x2, resizable) — "what should I train next?".
 *
 * Reference (Hevy "Routine of the day" + "Weekly stats", Lyfta "Weekly
 * progress"): plain card; left = what to train, right = this week's volume
 * with the change vs last week to date. Small muted label above a bold value,
 * no brand chrome. Precedence mirrors Home's hero (build-next-up.ts).
 *
 * Adapts to size: below ~280 dp wide the volume column goes; the title takes
 * one line when short, three when tall; the streak joins the footer only
 * when there is room for it.
 *
 * Layout rules: see this-week.tsx header (explicit widths, overlay boxes,
 * `props.ui` scale; the renderer drops weight/spaceBetween/border).
 *
 * Isolated runtime: props only. The placeholder below shows until the app
 * posts its first snapshot (`refreshWidgets()` on app start/foreground).
 * Tapping opens the running session, else Home (`open:` targets come from
 * patches/expo-widgets@58.0.22.patch).
 */
import { Box, Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  height,
  paddingAll,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { NextUpProps } from '@/lib/widgets/build-next-up';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const NextUpWidget = (
  props: NextUpProps,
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
  const wide = inner >= 248;
  const rightW = wide ? Math.max(96, Math.min(140, Math.floor(inner * 0.34))) : 0;
  const leftW = wide ? inner - rightW - u.gapLg * 2 - 1 : inner;
  const titleLines = innerH >= 170 ? 3 : innerH >= 110 ? 2 : 1;
  const footer =
    props.streakLabel && leftW >= 260 ? `${props.streakLabel} · ${props.footer}` : props.footer;
  return (
    <Button
      {...({ target: `open:${props.url}` } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Row>
          <Box modifiers={[width(leftW), height(innerH)]}>
            <Box contentAlignment="topStart" modifiers={[fillMaxSize()]}>
              <Column>
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.label, fontWeight: '500' }}>
                  {props.eyebrow}
                </Text>
                <Text
                  color={c.foreground}
                  maxLines={titleLines}
                  style={{ fontSize: t.value, fontWeight: '700' }}>
                  {props.title}
                </Text>
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                  {props.detail}
                </Text>
              </Column>
            </Box>
            <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
              <Text color={c.muted} maxLines={1} style={{ fontSize: t.micro }}>
                {footer}
              </Text>
            </Box>
          </Box>
          {wide ? (
            <Row>
              <Spacer modifiers={[width(u.gapLg)]} />
              <Box modifiers={[width(1), height(innerH), background(c.hairline)]} />
              <Spacer modifiers={[width(u.gapLg)]} />
              <Column modifiers={[width(rightW)]}>
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.label, fontWeight: '500' }}>
                  Volume
                </Text>
                <Text
                  color={c.foreground}
                  maxLines={1}
                  style={{ fontSize: t.value, fontWeight: '700' }}>
                  {props.volume}
                </Text>
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.micro }}>
                  This week
                </Text>
                {props.volumeDelta ? (
                  <Column>
                    <Spacer modifiers={[height(u.gap)]} />
                    <Text
                      color={props.volumeUp ? c.primaryText : c.muted}
                      maxLines={1}
                      style={{ fontSize: t.label, fontWeight: '600' }}>
                      {props.volumeDelta}
                    </Text>
                    <Text color={c.muted} maxLines={1} style={{ fontSize: t.micro }}>
                      vs last week
                    </Text>
                  </Column>
                ) : null}
              </Column>
            </Row>
          ) : null}
        </Row>
      </Box>
    </Button>
  );
};

export default createWidget<NextUpProps>('NextUp', NextUpWidget, {
  eyebrow: 'Ready',
  title: 'Incline',
  detail: 'Open Incline once to sync',
  streakLabel: null,
  footer: 'Next workout and weekly volume',
  volume: '—',
  volumeDelta: null,
  volumeUp: true,
  url: 'incline:///',
  ...PLACEHOLDER_THEME,
});
