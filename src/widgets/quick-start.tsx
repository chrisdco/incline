/**
 * Today, small (2x1, resizes wider; registered as `QuickStart`): the same
 * snapshot as the big Today widget, one tap into today's workout or back into
 * the running one. Design: docs/design/WIDGETS.md.
 *
 * Layout rules: see this-week.tsx header. The text column gets an explicit
 * width (the renderer drops `weight`).
 */
import { Box, Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  paddingAll,
  size,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { TodayProps } from '@/lib/widgets/build-today';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const QuickStartWidget = (
  props: TodayProps,
  environment: { colorScheme?: 'light' | 'dark'; width?: number; height?: number },
) => {
  'widget';
  const c = environment.colorScheme === 'dark' ? props.dark : props.light;
  const u = props.ui;
  const t = u.type;
  const old = props.v !== 2;
  const small = old ? { eyebrow: 'Incline', title: 'Today', caption: 'Open to update' } : props.small;
  const action = !old && !!props.action;
  const target = old ? 'incline:///' : props.actionUrl || props.url;
  const w = environment.width || 170;
  const h = environment.height || 100;
  const pad = h < 64 ? u.gap : h < 120 ? u.padCompact : u.pad;
  const button = Math.min(u.action, h - pad * 2);
  // ~0.56em per character, bold: a long name drops one size before it is cut,
  // and on a narrow widget it takes the button's room (the whole card is a tap).
  const beside = w - pad * 2 - button - u.gap;
  const showButton = action && (w >= 150 || small.title.length * t.body * 0.56 <= beside);
  const textW = Math.max(40, showButton ? beside : w - pad * 2);
  const titleSize = small.title.length * t.title * 0.56 <= textW ? t.title : t.body;
  return (
    <Button
      {...({ target: `open:${target}` } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box contentAlignment="centerStart" modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Row verticalAlignment="center">
          <Column modifiers={[width(textW)]}>
            {h >= 64 ? (
              <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                {small.eyebrow}
              </Text>
            ) : null}
            <Text color={c.foreground} maxLines={1} style={{ fontSize: titleSize, fontWeight: '700' }}>
              {small.title}
            </Text>
            {h >= 84 ? (
              <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                {small.caption}
              </Text>
            ) : null}
          </Column>
          {showButton ? (
            <Row>
              <Spacer modifiers={[width(u.gap)]} />
              <Box
                contentAlignment="center"
                modifiers={[size(button, button), cornerRadius(button), background(c.primary)]}>
                <Text color={c.onPrimary} style={{ fontSize: t.value, fontWeight: '700' }}>
                  ›
                </Text>
              </Box>
            </Row>
          ) : null}
        </Row>
      </Box>
    </Button>
  );
};

export default createWidget<TodayProps>('QuickStart', QuickStartWidget, {
  v: 2,
  eyebrow: '',
  title: '',
  detail: '',
  detailStrong: false,
  footLabel: '',
  footValue: '',
  footUp: false,
  nextLabel: '',
  nextValue: '',
  strip: false,
  lifts: [],
  current: -1,
  listEyebrow: '',
  listTitle: '',
  listFoot: '',
  action: 'Start',
  actionUrl: 'incline:///start',
  quiet: '',
  quietUrl: '',
  url: 'incline:///',
  tilt: '',
  small: { eyebrow: 'Incline', title: 'Start', caption: 'Workout' },
  ...PLACEHOLDER_THEME,
});
