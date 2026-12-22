/**
 * Today (4x2, resizable; still registered as `NextUp` until the next native
 * build renames it) — "what do I do now?". Design: docs/design/WIDGETS.md.
 *
 * One hero, then the set strip: one mark per set, grouped by lift, filled as
 * sets are logged. States and copy come from build-today.ts.
 *
 * Adapts to size:
 * - tall (≥ 280 dp): the lifts as a list with their sets and loads;
 * - normal: hero, strip, first/next target and one button;
 * - short: hero and the button, no strip.
 *
 * Layout rules: see this-week.tsx header (explicit widths, overlay boxes,
 * `props.ui` scale; no weight/spaceBetween/border, max 10 children per row or
 * column). The card and its buttons are layered siblings, not nested, so each
 * tap has one target. The marks never carry the count alone: it is in words
 * beside them.
 *
 * Isolated runtime: props only. The placeholder shows until the app posts its
 * first snapshot; a stored snapshot of an older shape asks to open the app.
 */
import { Box, Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  height,
  padding,
  paddingAll,
  size,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { TodayProps } from '@/lib/widgets/build-today';

import { PLACEHOLDER_THEME } from '../lib/widgets/placeholder';

const TodayWidget = (
  props: TodayProps,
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
  const lifts = props.lifts;
  const tall = h >= 280 && lifts.length > 0;
  const short = innerH < 132;
  const buttonW = (label: string) => Math.max(84, label.length * 8 + 40);
  const footText = tall ? props.listFoot : props.footLabel || props.footValue;
  const paired = !footText && !!props.action && !!props.quiet;
  // The quiet button gives way when the words beside it would not fit.
  const showQuiet =
    !!props.quiet && !short && (paired || (!props.action && inner - buttonW(props.quiet) >= 150));
  const buttonsW =
    (props.action ? buttonW(props.action) : 0) +
    (showQuiet ? buttonW(props.quiet) + (props.action ? u.gap : 0) : 0);
  const tiltW = props.tilt ? 32 : 0;
  const headW = inner - (short ? (props.action ? buttonW(props.action) + u.gap : 0) : tiltW);
  // ~0.56em per bold character: a long title steps down before it is cut.
  const title = tall ? props.listTitle : props.title;
  const fit = headW / Math.max(1, title.length * 0.56);
  const titleSize = fit >= t.hero ? t.hero : fit >= t.value || !short ? t.value : t.title;
  // A gain on the left, the next session on the right (done today).
  const showNext = !tall && !short && !buttonsW && !!props.nextValue && props.footUp;
  const nextW = Math.floor(inner * 0.48);
  const footW = showNext ? inner - nextW : Math.max(60, inner - (buttonsW ? buttonsW + u.gapLg : 0));

  // Strip: marks per set, or one bar per lift when marks would get too thin.
  const total = lifts.reduce((n, l) => n + l.sets, 0);
  const made = lifts.reduce((n, l) => n + l.done, 0);
  const pip = total > 0 ? (inner - (lifts.length - 1) * u.gap - (total - lifts.length) * 3) / total : 0;
  const marks = lifts.length <= 10 && pip >= 4 && lifts.every((l) => l.sets <= 10);
  const bar = (barW: number, ratio: number) => (
    <Box contentAlignment="centerStart" modifiers={[size(barW, 8), cornerRadius(4), background(c.track)]}>
      {ratio > 0 ? (
        <Box modifiers={[size(Math.max(8, barW * ratio), 8), cornerRadius(4), background(c.primary)]} />
      ) : null}
    </Box>
  );
  const pips = (l: (typeof lifts)[number], i: number, pipW: number) =>
    Array.from({ length: l.sets }, (_, s) => (
      <Box key={s} contentAlignment="centerStart" modifiers={[width(s < l.sets - 1 ? pipW + 3 : pipW)]}>
        <Box
          modifiers={[
            size(pipW, 8),
            cornerRadius(4),
            background(s < l.done ? c.primary : i === props.current && s === l.done ? c.foreground : c.track),
          ]}
        />
      </Box>
    ));
  const perSet = lifts.length <= 10 ? (inner - (lifts.length - 1) * u.gap) / Math.max(1, total) : 0;
  const strip = marks ? (
    <Row>
      {lifts.map((l, i) => (
        <Row
          key={i}
          modifiers={[width(l.sets * pip + (l.sets - 1) * 3 + (i < lifts.length - 1 ? u.gap : 0))]}>
          {pips(l, i, pip)}
        </Row>
      ))}
    </Row>
  ) : perSet ? (
    <Row>
      {lifts.map((l, i) => (
        <Box
          key={i}
          contentAlignment="centerStart"
          modifiers={[width(l.sets * perSet + (i < lifts.length - 1 ? u.gap : 0))]}>
          {bar(l.sets * perSet, l.sets > 0 ? l.done / l.sets : 0)}
        </Box>
      ))}
    </Row>
  ) : (
    bar(inner, total > 0 ? made / total : 0)
  );

  // Tall list: as many rows as fit, keeping the current lift in view.
  const rowH = 28;
  const headH = Math.ceil(t.label * 1.35 + t.hero * 1.35) + u.gapLg;
  const nextLineH = props.quiet && props.nextValue ? 24 : 0;
  const fits = Math.max(1, Math.min(8, Math.floor((innerH - headH - nextLineH - u.action - u.gap) / rowH)));
  const shownCount = lifts.length > fits ? Math.max(1, fits - 1) : lifts.length;
  const from = Math.max(0, Math.min(props.current - 1, lifts.length - shownCount));
  const rows = lifts.slice(from, from + shownCount);
  const hidden = lifts.length - rows.length;
  const loadW = 104;
  const pipsW = props.strip && inner >= 300 ? 80 : 0;
  const nameW = inner - loadW - pipsW;

  return (
    <Box modifiers={[fillMaxSize()]}>
      <Button
        {...({ target: `open:${props.url}` } as object)}
        colors={{ containerColor: c.card }}
        modifiers={[fillMaxSize(), cornerRadius(u.cardRadius)]}>
        <Box modifiers={[fillMaxSize(), paddingAll(u.pad)]}>
          <Box contentAlignment={short ? 'centerStart' : 'topStart'} modifiers={[fillMaxSize()]}>
            <Column modifiers={[width(headW)]}>
              <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                {tall ? props.listEyebrow : props.eyebrow}
              </Text>
              <Text color={c.foreground} maxLines={1} style={{ fontSize: titleSize, fontWeight: '700' }}>
                {title}
              </Text>
              {!tall && props.detail ? (
                <Text
                  color={props.detailStrong ? c.foreground : c.muted}
                  maxLines={props.detailStrong || short ? 1 : 2}
                  style={{
                    fontSize: props.detailStrong ? t.value : t.body,
                    fontWeight: props.detailStrong ? '700' : '400',
                  }}>
                  {props.detail}
                </Text>
              ) : null}
              {short && !props.detail && props.nextValue ? (
                <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                  {`Next: ${props.nextValue}`}
                </Text>
              ) : null}
            </Column>
          </Box>
          {tall ? (
            <Box contentAlignment="topStart" modifiers={[fillMaxSize()]}>
              <Column>
                <Spacer modifiers={[height(headH)]} />
                {nextLineH ? (
                  <Box contentAlignment="centerStart" modifiers={[width(inner), height(nextLineH)]}>
                    <Text color={c.foreground} maxLines={1} style={{ fontSize: t.body, fontWeight: '700' }}>
                      {`Next: ${props.nextValue}`}
                    </Text>
                  </Box>
                ) : null}
                <Column>
                  {rows.map((l, r) => {
                    const i = from + r;
                    const now = i === props.current;
                    const finished = l.done >= l.sets;
                    return (
                      <Row key={r} verticalAlignment="center" modifiers={[height(rowH)]}>
                        <Box contentAlignment="centerStart" modifiers={[width(nameW), padding(0, 0, u.gap, 0)]}>
                          <Text
                            color={finished || !props.strip ? c.muted : c.foreground}
                            maxLines={1}
                            style={{ fontSize: t.body, fontWeight: now ? '700' : '400' }}>
                            {l.name}
                          </Text>
                        </Box>
                        {pipsW ? (
                          <Box contentAlignment="centerStart" modifiers={[width(pipsW)]}>
                            {l.sets <= 5 ? (
                              <Row>{pips(l, i, 12)}</Row>
                            ) : (
                              <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                                {`${l.done} of ${l.sets}`}
                              </Text>
                            )}
                          </Box>
                        ) : null}
                        <Box contentAlignment="centerEnd" modifiers={[width(loadW)]}>
                          <Text color={now ? c.foreground : c.muted} maxLines={1} style={{ fontSize: t.body }}>
                            {l.load}
                          </Text>
                        </Box>
                      </Row>
                    );
                  })}
                </Column>
                {hidden > 0 ? (
                  <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                    {`+${hidden} more`}
                  </Text>
                ) : null}
              </Column>
            </Box>
          ) : null}
          {short ? null : (
            <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
              <Column>
                {!tall && props.strip && lifts.length > 0 ? (
                  <Column>
                    {strip}
                    <Spacer modifiers={[height(u.gapLg)]} />
                  </Column>
                ) : null}
                {footText ? (
                  <Box contentAlignment="centerStart" modifiers={[height(u.action), width(footW)]}>
                    {tall ? (
                      <Text color={c.muted} maxLines={1} style={{ fontSize: t.body }}>
                        {props.listFoot}
                      </Text>
                    ) : (
                      <Column modifiers={[width(footW)]}>
                        <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                          {props.footLabel}
                        </Text>
                        {props.footValue ? (
                          <Text
                            color={props.footUp ? c.primaryText : c.foreground}
                            maxLines={1}
                            style={{ fontSize: t.title, fontWeight: '700' }}>
                            {props.footValue}
                          </Text>
                        ) : null}
                      </Column>
                    )}
                  </Box>
                ) : props.nextValue && !tall ? (
                  <Column modifiers={[width(inner)]}>
                    <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                      {props.nextLabel}
                    </Text>
                    <Text color={c.foreground} maxLines={1} style={{ fontSize: t.title, fontWeight: '700' }}>
                      {props.nextValue}
                    </Text>
                  </Column>
                ) : null}
              </Column>
            </Box>
          )}
          {showNext ? (
            <Box contentAlignment="bottomEnd" modifiers={[fillMaxSize()]}>
              <Box contentAlignment="centerEnd" modifiers={[height(u.action), width(nextW)]}>
                <Column horizontalAlignment="end">
                  <Text color={c.muted} maxLines={1} style={{ fontSize: t.label }}>
                    {props.nextLabel}
                  </Text>
                  <Text color={c.foreground} maxLines={1} style={{ fontSize: t.title, fontWeight: '700' }}>
                    {props.nextValue}
                  </Text>
                </Column>
              </Box>
            </Box>
          ) : null}
          {props.tilt && !short ? (
            <Box contentAlignment="topEnd" modifiers={[fillMaxSize()]}>
              {props.tilt === 'sleep' ? (
                <Column horizontalAlignment="end">
                  <Text color={c.muted} style={{ fontSize: t.micro }}>
                    z
                  </Text>
                  <Row>
                    <Box modifiers={[size(7, 2), cornerRadius(1), background(c.foreground)]} />
                    <Spacer modifiers={[width(3)]} />
                    <Box modifiers={[size(7, 2), cornerRadius(1), background(c.foreground)]} />
                    <Spacer modifiers={[width(u.gapXs)]} />
                  </Row>
                </Column>
              ) : (
                <Row>
                  <Box modifiers={[size(4, 8), cornerRadius(2), background(c.foreground)]} />
                  <Spacer modifiers={[width(u.gapXs)]} />
                  <Box modifiers={[size(4, 8), cornerRadius(2), background(c.foreground)]} />
                </Row>
              )}
            </Box>
          ) : null}
        </Box>
      </Button>
      {props.action || showQuiet ? (
        <Box
          contentAlignment={short ? 'centerEnd' : paired ? 'bottomStart' : 'bottomEnd'}
          modifiers={[fillMaxSize(), paddingAll(u.pad)]}>
          <Row>
            {props.action ? (
              <Button
                {...({ target: `open:${props.actionUrl}` } as object)}
                colors={{ containerColor: c.primary }}
                modifiers={[width(buttonW(props.action)), height(u.action), cornerRadius(20)]}>
                <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
                  <Text color={c.onPrimary} maxLines={1} style={{ fontSize: t.body, fontWeight: '700' }}>
                    {props.action}
                  </Text>
                </Box>
              </Button>
            ) : null}
            {props.action && showQuiet ? <Spacer modifiers={[width(u.gap)]} /> : null}
            {showQuiet ? (
              <Button
                {...({ target: `open:${props.quietUrl}` } as object)}
                colors={{ containerColor: c.tile }}
                modifiers={[width(buttonW(props.quiet)), height(u.action), cornerRadius(20)]}>
                <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
                  <Text color={c.foreground} maxLines={1} style={{ fontSize: t.body, fontWeight: '700' }}>
                    {props.quiet}
                  </Text>
                </Box>
              </Button>
            ) : null}
          </Row>
        </Box>
      ) : null}
    </Box>
  );
};

export default createWidget<TodayProps>('NextUp', TodayWidget, {
  v: 2,
  eyebrow: 'Incline',
  title: 'Today',
  detail: 'Open Incline once to sync',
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
  action: '',
  actionUrl: '',
  quiet: '',
  quietUrl: '',
  url: 'incline:///',
  tilt: '',
  small: { eyebrow: 'Incline', title: 'Today', caption: 'Open once to sync' },
  ...PLACEHOLDER_THEME,
});
