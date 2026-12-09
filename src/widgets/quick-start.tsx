/**
 * Quick start (2x1, resizes wider): one tap into a workout, or back into the
 * one running. Label, bold action, one accent button (SYSTEM.md: the one
 * filled action, label in `onPrimary`). Reference: Hevy "Quick access".
 *
 * Layout rules: see this-week.tsx header. The text column gets an explicit
 * width (the renderer drops `weight`), and the title falls back to its short
 * form when "Start workout" would run into the button.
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

import type { QuickStartProps } from '@/lib/widgets/build-extra';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const QuickStartWidget = (
  props: QuickStartProps,
  environment: { colorScheme?: 'light' | 'dark'; width?: number; height?: number },
) => {
  'widget';
  const c = environment.colorScheme === 'dark' ? props.dark : props.light;
  const u = props.ui;
  const t = u.type;
  const w = environment.width || 170;
  const h = environment.height || 100;
  const pad = h < 120 ? u.padCompact : u.pad;
  const textW = Math.max(40, w - pad * 2 - u.action - u.gapLg);
  // ~0.6em per character at 16 sp, bold.
  const fits = props.title.length * t.title * 0.6 <= textW;
  return (
    <Button
      {...({ target: `open:${props.url}` } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box contentAlignment="centerStart" modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Row verticalAlignment="center">
          <Column modifiers={[width(textW)]}>
            <Text color={c.muted} maxLines={1} style={{ fontSize: t.label, fontWeight: '500' }}>
              {props.eyebrow}
            </Text>
            <Text color={c.foreground} maxLines={1} style={{ fontSize: t.title, fontWeight: '700' }}>
              {fits ? props.title : props.shortTitle}
            </Text>
          </Column>
          <Spacer modifiers={[width(u.gapLg)]} />
          <Box
            contentAlignment="center"
            modifiers={[size(u.action, u.action), cornerRadius(u.action), background(c.primary)]}>
            <Text color={c.onPrimary} style={{ fontSize: t.value, fontWeight: '700' }}>
              {props.resume ? '›' : '+'}
            </Text>
          </Box>
        </Row>
      </Box>
    </Button>
  );
};

export default createWidget<QuickStartProps>('QuickStart', QuickStartWidget, {
  eyebrow: 'Quick start',
  title: 'Start workout',
  shortTitle: 'Start',
  url: 'incline:///start',
  resume: false,
  ...PLACEHOLDER_THEME,
});
