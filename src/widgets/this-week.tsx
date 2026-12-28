/**
 * Week (2x2, resizable; registered as `ThisWeek`): sessions against the weekly
 * goal, Mon–Sun marks (tick = trained, ring = planned, small dot = nothing
 * due) and the streak in one line. From ~250 dp wide it adds the plan: week
 * n of N, one bar per week by phase. Same words as Home ("1 of 4 sessions").
 * Reference: Hevy "Last workouts", Lyfta streak calendar; docs/design/WIDGETS.md.
 *
 * Layout rules for every widget (docs/design/SYSTEM.md → Home-screen widgets):
 * the expo-widgets Android renderer drops `weight`, `border` and
 * `spaceBetween` silently, and font weights below 700 draw as regular, so
 * distribution is explicit: column widths come from `environment.width`
 * (dp, expo-widgets patch), top and bottom blocks are two full-size Boxes
 * aligned top and bottom, and rings are a fill Box inside a fill Box. A Row,
 * Column or Box shows at most 10 children (Glance cuts the rest): nest them.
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
  if (props.v !== 2) {
    return (
      <Button
        {...({ target: 'open:incline:///' } as object)}
        colors={{ containerColor: c.card }}
        modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
        <Box contentAlignment="center" modifiers={[fillMaxSize(), paddingAll(u.padCompact)]}>
          <Text color={c.muted} style={{ fontSize: t.body }}>
            Open Incline to update
          </Text>
        </Box>
      </Button>
    );
  }
  const w = environment.width || 170;
  const h = environment.height || 170;
  const pad = h < 120 ? u.padCompact : u.pad;
  const inner = w - pad * 2;
  const innerH = h - pad * 2;
  const plan = inner >= 240 && innerH >= 120 ? props.plan : null;
  const planW = plan ? Math.floor((inner - u.gapLg * 2 - 1) * 0.46) : 0;
  const weekW = plan ? inner - planW - u.gapLg * 2 - 1 : inner;
  const cell = Math.floor(weekW / 7);
  const dot = Math.max(10, Math.min(20, cell - 4));
  const roomy = h >= 180 && weekW >= 118;
  const showFooter = h >= 150;
  // "1 of 4 sessions" on one line needs ~125 dp beside a 30 sp number.
  const stacked = weekW < 125;

  const head = (label: string, value: string, unit: string, blockW: number, narrow: boolean) => (
    <Column modifiers={[width(blockW)]}>
      {h >= 120 ? (
        <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
          {label}
        </Text>
      ) : null}
      {narrow ? (
        <Column>
          <Text color={c.foreground} maxLines={1} style={{ fontSize: t.hero, fontWeight: '700' }}>
            {value}
          </Text>
          <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
            {unit}
          </Text>
        </Column>
      ) : (
        <Row verticalAlignment="bottom">
          <Text
            color={c.foreground}
            maxLines={1}
            style={{ fontSize: roomy ? t.heroLg : t.hero, fontWeight: '700' }}>
            {value}
          </Text>
          <Spacer modifiers={[width(u.gapXs)]} />
          <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
            {unit}
          </Text>
        </Row>
      )}
    </Column>
  );
  const foot = (text: string, blockW: number) =>
    showFooter ? (
      <Column modifiers={[width(blockW)]}>
        <Spacer modifiers={[height(u.gapLg)]} />
        <Text color={c.muted} maxLines={1} style={{ fontSize: blockW < 125 ? t.micro : t.label }}>
          {text}
        </Text>
      </Column>
    ) : null;

  // Plan bars in groups of 8, so a long plan never passes the 10-children
  // limit; once a bar would be under 4 dp it becomes one progress bar.
  const bars = plan ? plan.bars : [];
  const step = bars.length ? planW / bars.length : 0;
  const barH = 34;
  const reached = bars.filter((b) => b.state !== 'next').length;
  const groups: (typeof bars)[] = [];
  for (let i = 0; i < bars.length; i += 8) groups.push(bars.slice(i, i + 8));

  return (
    <Button
      {...({ target: 'open:incline:///calendar' } as object)}
      colors={{ containerColor: c.card }}
      modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
      <Box modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Row>
          <Box modifiers={[width(weekW), height(innerH)]}>
            <Box contentAlignment="topStart" modifiers={[fillMaxSize()]}>
              {head(props.eyebrow, props.count, props.countLabel, weekW, stacked)}
            </Box>
            <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
              <Column>
                <Row>
                  {props.days.map((d, i) => (
                    <Column key={i} horizontalAlignment="center" modifiers={[width(cell)]}>
                      <Box contentAlignment="center" modifiers={[size(dot, dot)]}>
                        {d.trained ? (
                          <Box
                            contentAlignment="center"
                            modifiers={[size(dot, dot), cornerRadius(dot), background(c.primary)]}>
                            {dot >= 16 ? (
                              <Text color={c.onPrimary} style={{ fontSize: t.micro, fontWeight: '700' }}>
                                ✓
                              </Text>
                            ) : null}
                          </Box>
                        ) : d.planned ? (
                          <Box
                            contentAlignment="center"
                            modifiers={[size(dot, dot), cornerRadius(dot), background(c.muted)]}>
                            <Box
                              modifiers={[size(dot - 4, dot - 4), cornerRadius(dot), background(c.card)]}
                            />
                          </Box>
                        ) : (
                          <Box modifiers={[size(6, 6), cornerRadius(3), background(c.track)]} />
                        )}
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
                {foot(weekW < 125 ? props.footerShort : props.footer, weekW)}
              </Column>
            </Box>
          </Box>
          {plan ? (
            <Row>
              <Spacer modifiers={[width(u.gapLg)]} />
              <Box modifiers={[width(1), height(innerH), background(c.hairline)]} />
              <Spacer modifiers={[width(u.gapLg)]} />
              <Box modifiers={[width(planW), height(innerH)]}>
                <Box contentAlignment="topStart" modifiers={[fillMaxSize()]}>
                  {head(plan.name, plan.week, plan.weekLabel, planW, planW < 110)}
                </Box>
                <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
                  <Column>
                    {step >= 6 ? (
                      <Row>
                        {groups.map((g, k) => (
                          <Row key={k}>
                            {g.map((b, i) => (
                              <Box key={i} contentAlignment="bottomStart" modifiers={[size(step, barH)]}>
                                <Box
                                  modifiers={[
                                    size(step - (step >= 10 ? 4 : 2), Math.round(barH * b.height)),
                                    cornerRadius(2),
                                    background(
                                      b.state === 'done' ? c.primary : b.state === 'now' ? c.foreground : c.track,
                                    ),
                                  ]}
                                />
                              </Box>
                            ))}
                          </Row>
                        ))}
                      </Row>
                    ) : (
                      <Box
                        contentAlignment="centerStart"
                        modifiers={[size(planW, 8), cornerRadius(4), background(c.track)]}>
                        <Box
                          modifiers={[
                            size(Math.max(8, (planW * reached) / Math.max(1, bars.length)), 8),
                            cornerRadius(4),
                            background(c.primary),
                          ]}
                        />
                      </Box>
                    )}
                    {foot(planW < 125 ? plan.captionShort : plan.caption, planW)}
                  </Column>
                </Box>
              </Box>
            </Row>
          ) : null}
        </Row>
      </Box>
    </Button>
  );
};

export default createWidget<ThisWeekProps>('ThisWeek', ThisWeekWidget, {
  v: 2,
  eyebrow: 'This week',
  count: '0',
  countLabel: 'of 4 sessions',
  days: ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter) => ({
    letter,
    trained: false,
    planned: false,
    isToday: false,
  })),
  footer: 'Open Incline to sync',
  footerShort: 'Open Incline',
  plan: null,
  ...PLACEHOLDER_THEME,
});
