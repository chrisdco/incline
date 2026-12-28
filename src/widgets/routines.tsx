/**
 * Routines (4x3, resizable): up to six routines, today's first (accent tile),
 * then the plan's next ones, then most recently trained; a tap opens that
 * routine ready to start. Reference: Hevy "Last routines".
 *
 * Adapts to size: two columns from ~200 dp wide, one below; as many rows as
 * the height fits (title + 48-72 dp tiles, 8 dp apart). Tiles are `tile`
 * (surface-2) fills, no outline (SYSTEM.md: borders are for inputs).
 *
 * Layout rules: see this-week.tsx header (explicit tile widths, `props.ui`).
 * Each tile is its own Button with an `open:` target; the card is not.
 */
import { Box, Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  height,
  padding,
  paddingAll,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { RoutinesProps } from '@/lib/widgets/build-extra';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const RoutinesWidget = (
  props: RoutinesProps,
  environment: { colorScheme?: 'light' | 'dark'; width?: number; height?: number },
) => {
  'widget';
  const c = environment.colorScheme === 'dark' ? props.dark : props.light;
  const u = props.ui;
  const t = u.type;
  const w = environment.width || 340;
  const h = environment.height || 250;
  const pad = u.pad;
  const inner = w - pad * 2;
  const innerH = h - pad * 2;
  const cols = inner >= 200 ? 2 : 1;
  const tileW = Math.floor((inner - u.gap * (cols - 1)) / cols);
  const title = t.title * 1.2 + u.gap;
  const fitRows = Math.max(1, Math.floor((innerH - title + u.gap) / (u.tileHeight + u.gap)));
  const items = props.items.slice(0, fitRows * cols);
  // Fill the height with the rows there are, up to a comfortable 72 dp.
  const rowCount = Math.max(1, Math.ceil(items.length / cols));
  const tileH = Math.min(72, Math.max(u.tileHeight, Math.floor((innerH - title + u.gap) / rowCount) - u.gap));
  const rows: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return (
    <Box
      modifiers={[fillMaxSize(), background(c.card), cornerRadius(u.cardRadius), paddingAll(pad)]}>
      <Column>
        <Text color={c.foreground} maxLines={1} style={{ fontSize: t.title, fontWeight: '700' }}>
          {props.title}
        </Text>
        <Spacer modifiers={[height(u.gap)]} />
        {props.empty ? (
          <Text color={c.muted} style={{ fontSize: t.body }}>
            {props.empty}
          </Text>
        ) : null}
        {rows.map((row, r) => (
          <Column key={r}>
            {r > 0 ? <Spacer modifiers={[height(u.gap)]} /> : null}
            <Row>
              {row.map((item, i) => (
                <Row key={i}>
                  {i > 0 ? <Spacer modifiers={[width(u.gap)]} /> : null}
                  <Button
                    {...({ target: `open:${item.url}` } as object)}
                    colors={{ containerColor: item.isToday ? c.primary : c.tile }}
                    modifiers={[width(tileW), height(tileH), cornerRadius(u.tileRadius)]}>
                    <Box
                      contentAlignment="centerStart"
                      modifiers={[fillMaxSize(), padding(u.gapLg, 0, u.gapLg, 0)]}>
                      <Column modifiers={[width(tileW - u.gapLg * 2)]}>
                        <Text
                          color={item.isToday ? c.onPrimary : c.foreground}
                          maxLines={1}
                          style={{ fontSize: t.body, fontWeight: '700' }}>
                          {item.name}
                        </Text>
                        {item.caption ? (
                          <Text
                            color={item.isToday ? c.onPrimary : c.muted}
                            maxLines={1}
                            style={{ fontSize: t.micro }}>
                            {item.caption}
                          </Text>
                        ) : null}
                      </Column>
                    </Box>
                  </Button>
                </Row>
              ))}
            </Row>
          </Column>
        ))}
      </Column>
    </Box>
  );
};

export default createWidget<RoutinesProps>('Routines', RoutinesWidget, {
  title: 'Routines',
  items: [],
  empty: 'Open Incline once to sync',
  ...PLACEHOLDER_THEME,
});
