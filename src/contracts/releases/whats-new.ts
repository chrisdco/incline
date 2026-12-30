/**
 * What's new (docs/decisions/RELEASES.md, ASK-UI.md "What's new sheet").
 *
 * One pack every surface reads: the app's What's new carousel, the web
 * dashboard and the release feed (app-release fills each build's notes with
 * the items added since the previous build). An item ships in the same
 * change as its feature, so the app never announces something it lacks.
 */

import type { FeatureKey } from '../access/features';

/** Icon keys each surface maps to its own icon set (lucide on app and web). */
export type WhatsNewIcon = 'trending' | 'heart' | 'mic' | 'share' | 'widget' | 'sparkles' | 'sign_in' | 'shield' | 'settings' | 'wrench';

/**
 * How loud an item is (issue #410). Fixes-only updates add nothing.
 * - `note`: a line in the changelog only, never a card or a dot;
 * - `announce` (default): a card in the What's new sheet plus a changelog line;
 * - `must-read`: a behaviour change or data migration; its card comes first.
 */
export type WhatsNewLevel = 'note' | 'announce' | 'must-read';

/**
 * What kind of change an item is, for the changelog's tags. Default `new`.
 * `improved`: something that existed works better; `fixed`: a bug is gone.
 */
export type WhatsNewKind = 'new' | 'improved' | 'fixed';

/** Tag text per kind; every surface (app, web, MCP, Ask) says the same words. */
export const KIND_LABELS: Record<WhatsNewKind, string> = { new: 'New', improved: 'Improved', fixed: 'Fixed' };

export interface WhatsNewItem {
  /** Stable; doubles as the seen flag. Never reuse an id. */
  id: string;
  /** ISO date the feature merged; orders the pack and splits it per build. */
  addedAt: string;
  icon: WhatsNewIcon;
  title: string;
  /** One sentence, plain words, what changes for the user. */
  body: string;
  /** Up to 3 short lines under the body. */
  bullets?: readonly string[];
  /** Expo Router path for "Try it" (app). */
  href?: string;
  /** Button label for href; default "Try it". */
  cta?: string;
  /** Needs a native build newer than the runtime it shipped in (shown on web as "in the latest build"). */
  native?: boolean;
  /**
   * A native module that first ships in the build this item needs. The app
   * says "Needs the latest app build" only when it is missing, so people on
   * that build (or newer) never see the nag. Unset: no nag in the app.
   */
  nativeModule?: string;
  /** Told only to accounts that have this (ACCESS.md). Unset: everyone. */
  feature?: FeatureKey;
  /** Default `announce`. */
  level?: WhatsNewLevel;
  /** Default `new`. */
  kind?: WhatsNewKind;
}

export function levelOf(item: WhatsNewItem): WhatsNewLevel {
  return item.level ?? 'announce';
}

export function kindOf(item: WhatsNewItem): WhatsNewKind {
  return item.kind ?? 'new';
}

/** Newest first. Keep titles short (they head a card). */
export const WHATS_NEW: readonly WhatsNewItem[] = [
  {
    id: 'build-4',
    addedAt: '2026-12-30',
    icon: 'sparkles',
    title: 'Build 4: music, rest and friends',
    body: 'Control your music from a workout, see your rest on the lock screen, and try Friends in beta.',
    bullets: ['Old update files no longer pile up on your phone', 'The first start is quicker to respond', 'The keyboard no longer covers the set you type in'],
    href: '/(app)/changelog',
    cta: 'See everything',
    native: true,
    nativeModule: 'InclineMediaSession',
  },
  {
    id: 'friends-follow-v1',
    addedAt: '2026-12-30',
    icon: 'share',
    title: 'Friends, in beta',
    body: 'Follow people and see the workouts they share. It stays off until you turn it on, and more is coming.',
    bullets: ['Private by default: people ask, you answer', 'Notes, photos and body data are never shown', 'Block and report from any profile'],
    href: '/people',
    cta: 'Find people',
    feature: 'social.follow',
  },
  {
    id: 'left-open-v1',
    kind: 'improved',
    addedAt: '2026-12-30',
    icon: 'wrench',
    title: 'Forgot to tap Finish?',
    body: 'After three quiet hours Incline asks if you are still training, and can finish the workout at your last set. Starting another workout offers to save the open one first.',
  },
  {
    id: 'weight-step-v1',
    kind: 'improved',
    addedAt: '2026-12-30',
    icon: 'trending',
    level: 'note',
    title: 'Pick your own weight step',
    body: 'Weights go up by 2.5 kg or 5 lb. For any exercise you can pick a smaller or bigger step under its ⋮ menu during a workout.',
  },
  {
    id: 'widgets-today',
    kind: 'improved',
    addedAt: '2026-12-21',
    icon: 'widget',
    title: 'Widgets that know your day',
    body: 'Next workout and Quick start now show today’s session, your next set or a rest day, and start the right workout.',
    bullets: ['One mark per set, filled as you log', 'Make This week wider to see your plan', 'Hide weights in Settings → Basics'],
  },
  {
    id: 'coach-link',
    addedAt: '2026-12-17',
    icon: 'shield',
    title: 'Train with a coach',
    body: 'Someone you trust can ask to coach you, and you decide what they see.',
    bullets: ['The invite arrives in your inbox', 'Change it or stop any time in Settings', 'Body weight, photos, notes and chats are never shared'],
  },
  {
    id: 'messages',
    addedAt: '2026-12-16',
    icon: 'heart',
    title: 'Message Incline',
    body: 'Report a problem, share an idea or ask a question, and get a reply in the app.',
    bullets: ['Start from Settings, or from the workout, exercise or plan it is about', 'Works offline: it goes when you are back online'],
    href: '/messages',
  },
  {
    id: 'fix-builtin-routine-delete',
    kind: 'fixed',
    addedAt: '2026-12-08',
    icon: 'wrench',
    level: 'note',
    title: 'Deleted built-in routines keep history',
    body: 'Past workouts stay linked, program days aren’t removed with it, and your other devices hide it too.',
  },
  {
    id: 'web-changelog-v1',
    addedAt: '2026-12-07',
    icon: 'sparkles',
    level: 'note',
    title: 'Every update, on the web',
    body: 'The full changelog now has its own page on the web, with each change marked New, Improved or Fixed.',
  },
  {
    id: 'privacy-link-v1',
    addedAt: '2026-12-07',
    icon: 'shield',
    level: 'note',
    title: 'Privacy, one tap away',
    body: 'Settings → About → Privacy opens what Incline collects and how to delete your account.',
  },
  // Build cover (#410 c): one card per native build, naming what needed the
  // install. Feature cards for the same build follow it.
  {
    id: 'music-controls-v1',
    addedAt: '2026-11-30',
    icon: 'settings',
    title: 'Music controls in your workout',
    body: 'Turn on Music controls and whatever is playing shows at the bottom of a workout, with play, pause and skip.',
    bullets: ['Works with Spotify, YouTube Music and other players', 'Off until you turn it on', 'Android only for now'],
    href: '/(app)/settings',
    cta: 'Open Settings',
    native: true,
    nativeModule: 'InclineMediaSession',
  },
  {
    id: 'build-3',
    addedAt: '2026-11-27',
    icon: 'sparkles',
    title: 'Build 3: lighter and connected',
    body: 'A smaller install that opens straight to your data, with Health Connect working both ways.',
    bullets: ['Smaller download: only the code your phone runs', 'Splash matches light and dark mode', 'Copy buttons for setup codes and build details'],
    href: '/(app)/changelog',
    cta: 'See everything',
    native: true,
    nativeModule: 'ExpoClipboard',
  },
  {
    id: 'health-write-v1',
    addedAt: '2026-11-27',
    icon: 'heart',
    title: 'Workouts in Health Connect',
    body: 'Turn on Save workouts and each finished session lands in Health Connect as strength training, so Samsung Health and Fit see it too.',
    bullets: ['Edits and deletes follow', 'Calories and protein you log elsewhere show on the Health screen'],
    href: '/(app)/health',
    cta: 'Open Health',
    native: true,
    nativeModule: 'ExpoClipboard',
  },
  {
    id: 'abandoned-ping-v2',
    kind: 'improved',
    addedAt: '2026-11-27',
    icon: 'wrench',
    level: 'note',
    title: 'A nudge if you leave a workout open',
    body: 'With the Abandoned session nudge on, Incline pings you 25 minutes after your last set even if you closed the app.',
  },
  {
    id: 'health-status-v1',
    kind: 'improved',
    addedAt: '2026-11-27',
    icon: 'heart',
    level: 'note',
    title: 'Health says what it’s waiting for',
    body: 'Home and the Health screen now show which types arrive from Health Connect and how many days until readiness compares to your usual.',
  },
  {
    id: 'settings-search-v1',
    addedAt: '2026-11-27',
    icon: 'settings',
    title: 'Search your settings',
    body: 'Type in Settings to find any option, even by another word: “kg” finds Units, “dark” finds Light or dark.',
    bullets: ['Settings is now the gear on Profile', 'Sign out and Delete account live under Account'],
    href: '/(app)/settings',
    cta: 'Open Settings',
  },
  {
    id: 'version-share-v1',
    addedAt: '2026-11-27',
    icon: 'wrench',
    level: 'note',
    title: 'Copy your version details',
    body: 'Tap Version in Settings → About to copy exactly which build and update you run.',
  },
  {
    id: 'fix-workout-not-found',
    kind: 'fixed',
    addedAt: '2026-11-27',
    icon: 'wrench',
    level: 'note',
    title: 'Suggested workouts open first time',
    body: 'Starting a workout from the Home suggestion no longer flashes “Workout not found”.',
  },
  {
    id: 'plateau-v1',
    addedAt: '2026-11-18',
    icon: 'trending',
    title: 'Stuck lifts get a plan',
    body: 'When a lift stops moving for 4 sessions, Incline says why and offers a fix: reset the load, add a set, change reps or swap.',
    bullets: [
      'Every fix shows its evidence and can be undone',
      'Choose Ask first, Auto small fixes or Off in Settings',
    ],
    href: '/(app)/(tabs)/progress',
    cta: 'See Progress',
  },
  {
    id: 'health-v1',
    addedAt: '2026-11-16',
    icon: 'heart',
    title: 'Sleep and recovery',
    body: 'Connect Health Connect (and Samsung Health through it) to see sleep, resting heart rate and HRV next to your training.',
    bullets: ['Each type is your choice, and you can stop sharing any time', 'Readiness on Home'],
    href: '/(app)/health',
    cta: 'Connect',
    native: true,
  },
  {
    id: 'voice-v1',
    addedAt: '2026-11-16',
    icon: 'mic',
    feature: 'ai.ask',
    title: 'Talk to Ask',
    body: 'Hold the mic in Ask and speak your question. Recognition runs on the phone where it can.',
    href: '/(app)/ai',
    cta: 'Try Ask',
    native: true,
  },
  {
    id: 'share-v2',
    kind: 'improved',
    addedAt: '2026-11-16',
    icon: 'share',
    title: 'Better workout cards',
    body: 'Share a square card with a caption, or save it straight to Photos.',
    native: true,
  },
  {
    id: 'widgets-v2',
    kind: 'improved',
    addedAt: '2026-11-16',
    icon: 'widget',
    title: 'Widgets that resize',
    body: 'Home-screen widgets adapt to their size, and long-press the app icon to start a workout.',
    native: true,
  },
  {
    id: 'ask-v1',
    addedAt: '2026-11-12',
    icon: 'sparkles',
    feature: 'ai.ask',
    title: 'Ask about your training',
    body: 'Ask how a lift is trending, which muscles you undertrain, or what to do next. Every answer shows what it read.',
    bullets: ['Chats stay on this device', 'Ask reads your workouts; it never changes them'],
    href: '/(app)/ai',
    cta: 'Try Ask',
  },
];

/** The pack without news about what this account doesn't have. */
export function newsFor(shows: (key: FeatureKey) => boolean): WhatsNewItem[] {
  return WHATS_NEW.filter((i) => !i.feature || shows(i.feature));
}

const newestFirst = (a: WhatsNewItem, b: WhatsNewItem) => b.addedAt.localeCompare(a.addedAt);

/**
 * Cards the user has not seen: must-read first, then newest. Notes never
 * become cards. Capped so the carousel stays short.
 */
export function unseenWhatsNew(seenIds: readonly string[], pack: readonly WhatsNewItem[] = WHATS_NEW, max = 5): WhatsNewItem[] {
  const seen = new Set(seenIds);
  const rank = (i: WhatsNewItem) => (levelOf(i) === 'must-read' ? 0 : 1);
  return [...pack]
    .filter((i) => !seen.has(i.id) && levelOf(i) !== 'note')
    .sort((a, b) => rank(a) - rank(b) || newestFirst(a, b))
    .slice(0, max);
}

/** How long an unseen card keeps its New dot, and how many dots at once. */
export const NEW_DOT_DAYS = 7;
export const NEW_DOT_MAX = 2;

/**
 * Items that get a New dot (RELEASES.md, "without noise"): cards (not notes)
 * from the newest day in the pack, unseen, added within NEW_DOT_DAYS, at most
 * NEW_DOT_MAX. Opening the changelog marks them seen.
 */
export function newDotIds(seenIds: readonly string[], now: number, pack: readonly WhatsNewItem[] = WHATS_NEW): string[] {
  const sorted = [...pack].sort(newestFirst);
  const newest = sorted[0]?.addedAt;
  if (!newest) return [];
  const seen = new Set(seenIds);
  const cutoff = now - NEW_DOT_DAYS * 86_400_000;
  return sorted
    .filter((i) => i.addedAt === newest && levelOf(i) !== 'note' && !seen.has(i.id) && Date.parse(`${i.addedAt}T00:00:00Z`) >= cutoff)
    .slice(0, NEW_DOT_MAX)
    .map((i) => i.id);
}

export interface ChangelogDay {
  /** ISO date. */
  date: string;
  /** Cards (must-read first), then notes. */
  items: WhatsNewItem[];
}

/** The browsable history: one group per day, newest first. Same on app and web. */
export function changelog(pack: readonly WhatsNewItem[] = WHATS_NEW): ChangelogDay[] {
  const order = { 'must-read': 0, announce: 1, note: 2 } as const;
  const days = new Map<string, WhatsNewItem[]>();
  for (const i of [...pack].sort(newestFirst)) {
    const list = days.get(i.addedAt) ?? [];
    list.push(i);
    days.set(i.addedAt, list);
  }
  return [...days].map(([date, items]) => ({
    date,
    items: items.sort((a, b) => order[levelOf(a)] - order[levelOf(b)]),
  }));
}

/** A build's notes: items added after the previous build, newest first. */
export function notesForBuild(
  previousBuildAt: number | null,
  buildAt: number,
  pack: readonly WhatsNewItem[] = WHATS_NEW,
): { id: string; title: string; body: string; icon: WhatsNewIcon }[] {
  return pack
    .filter((i) => {
      const t = Date.parse(`${i.addedAt}T00:00:00Z`);
      return (previousBuildAt == null || t > previousBuildAt) && t <= buildAt;
    })
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
    .map(({ id, title, body, icon }) => ({ id, title, body, icon }));
}
