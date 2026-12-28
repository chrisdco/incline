/**
 * Who can see which part of a profile (docs/decisions/PROFILE.md §3).
 * One truth table for app ("View as"), web, MCP and Ask, and later the
 * server read path for `social-profiles` (RLS mirrors `canSee`).
 *
 * Two layers, the stricter wins: the account (private caps everything at
 * followers) and the section setting, with an optional per-item override
 * (a workout, photo or routine).
 *
 * Who this does NOT govern: the owner (always sees all of their own data, on
 * every surface, AI included) and coaches (accepted coach scopes only,
 * PEOPLE.md §2).
 */

export const AUDIENCES = ['everyone', 'followers', 'only_me'] as const;
export type Audience = (typeof AUDIENCES)[number];

export const ACCOUNT_VISIBILITIES = ['private', 'public'] as const;
export type AccountVisibility = (typeof ACCOUNT_VISIBILITIES)[number];

/** How the reader relates to the profile owner. */
export type Viewer = 'self' | 'follower' | 'signed_in';

export const SECTION_KEYS = [
  'goal',
  'workouts',
  'stats',
  'records',
  'routines',
  'photos',
  'bodyweight',
  'measurements',
  'connections',
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

/** The header (photo, banner, name, @handle, bio) is always visible: it's how people find you. */
export const HEADER_AUDIENCE: Audience = 'everyone';

export const DEFAULT_ACCOUNT_VISIBILITY: AccountVisibility = 'private';

export const DEFAULT_VISIBILITY: Readonly<Record<SectionKey, Audience>> = {
  goal: 'followers',
  workouts: 'followers',
  stats: 'followers',
  records: 'followers',
  routines: 'followers',
  photos: 'only_me',
  bodyweight: 'only_me',
  measurements: 'only_me',
  connections: 'followers',
};

/** Sections that can be overridden per item (workout, photo, routine). */
export const ITEM_SECTIONS: readonly SectionKey[] = ['workouts', 'photos', 'routines'];

export const SECTION_COPY: Readonly<Record<SectionKey, { title: string; hint?: string }>> = {
  goal: { title: 'Goal' },
  workouts: { title: 'Workouts', hint: 'Default for new workouts' },
  stats: { title: 'Stats and streak' },
  records: { title: 'Records and pinned lifts' },
  routines: { title: 'Routines' },
  photos: { title: 'Photos', hint: 'Workout and progress photos' },
  bodyweight: { title: 'Body weight' },
  measurements: { title: 'Measurements' },
  connections: { title: 'Followers and following lists' },
};

export const AUDIENCE_COPY: Readonly<Record<Audience, string>> = {
  everyone: 'Everyone',
  followers: 'Followers',
  only_me: 'Only me',
};

export type VisibilityMap = Readonly<Record<SectionKey, Audience>>;

const RANK: Record<Audience, number> = { everyone: 0, followers: 1, only_me: 2 };

export function isAudience(v: unknown): v is Audience {
  return typeof v === 'string' && (AUDIENCES as readonly string[]).includes(v);
}

export function isAccountVisibility(v: unknown): v is AccountVisibility {
  return typeof v === 'string' && (ACCOUNT_VISIBILITIES as readonly string[]).includes(v);
}

/** The stricter of two audiences. */
export function stricter(a: Audience, b: Audience): Audience {
  return RANK[a] >= RANK[b] ? a : b;
}

/**
 * Stored settings (JSON from SQLite or Postgres, possibly partial, possibly
 * from a newer app) → a full map. Unknown keys and bad values fall back to
 * the default for that section.
 */
export function resolveVisibility(stored: unknown): VisibilityMap {
  let obj: Record<string, unknown> = {};
  if (typeof stored === 'string') {
    try {
      const parsed: unknown = JSON.parse(stored);
      if (parsed && typeof parsed === 'object') obj = parsed as Record<string, unknown>;
    } catch {
      obj = {};
    }
  } else if (stored && typeof stored === 'object') {
    obj = stored as Record<string, unknown>;
  }
  const out = { ...DEFAULT_VISIBILITY } as Record<SectionKey, Audience>;
  for (const key of SECTION_KEYS) {
    const v = obj[key];
    if (isAudience(v)) out[key] = v;
  }
  return out;
}

/** Only the sections that differ from the default, for storage. */
export function compactVisibility(map: Partial<Record<SectionKey, Audience>>): Partial<Record<SectionKey, Audience>> {
  const out: Partial<Record<SectionKey, Audience>> = {};
  for (const key of SECTION_KEYS) {
    const v = map[key];
    if (v && v !== DEFAULT_VISIBILITY[key]) out[key] = v;
  }
  return out;
}

/**
 * What a section (or one item in it) is actually shown to, after the
 * account cap. A per-item override replaces the section default for that
 * item; a private account turns `everyone` into `followers`.
 */
export function effectiveAudience(
  account: AccountVisibility,
  sectionAudience: Audience,
  itemOverride?: Audience | null,
): Audience {
  const base = itemOverride ?? sectionAudience;
  return account === 'private' ? stricter(base, 'followers') : base;
}

export function audienceAllows(audience: Audience, viewer: Viewer): boolean {
  if (viewer === 'self') return true;
  if (audience === 'only_me') return false;
  if (audience === 'followers') return viewer === 'follower';
  return true;
}

export function canSee(
  viewer: Viewer,
  account: AccountVisibility,
  sectionAudience: Audience,
  itemOverride?: Audience | null,
): boolean {
  return audienceAllows(effectiveAudience(account, sectionAudience, itemOverride), viewer);
}

/** A private account shows non-followers the header only. */
export function isLockedFor(viewer: Viewer, account: AccountVisibility): boolean {
  return account === 'private' && viewer === 'signed_in';
}

/** Section → can this viewer see it (item overrides aside). */
export function visibleSections(viewer: Viewer, account: AccountVisibility, map: VisibilityMap): Record<SectionKey, boolean> {
  const out = {} as Record<SectionKey, boolean>;
  for (const key of SECTION_KEYS) out[key] = canSee(viewer, account, map[key]);
  return out;
}

/** Sections hidden from a viewer, in display order (for "hidden from followers: …"). */
export function hiddenSections(viewer: Viewer, account: AccountVisibility, map: VisibilityMap): SectionKey[] {
  return SECTION_KEYS.filter((k) => !canSee(viewer, account, map[k]));
}

/** Plain-language summary, one line per section ("Workouts: Followers"). For MCP/Ask. */
export function describeVisibility(account: AccountVisibility, map: VisibilityMap): {
  account: AccountVisibility;
  sections: Record<SectionKey, Audience>;
  summary: string;
} {
  const sections = {} as Record<SectionKey, Audience>;
  for (const key of SECTION_KEYS) sections[key] = effectiveAudience(account, map[key]);
  const lines = SECTION_KEYS.map((k) => `${SECTION_COPY[k].title}: ${AUDIENCE_COPY[sections[k]]}`);
  const head =
    account === 'private'
      ? 'Private account: people request to follow; non-followers see only the profile header.'
      : 'Public account: anyone signed in can follow and see what is set to Everyone.';
  return { account, sections, summary: [head, ...lines].join('\n') };
}

/**
 * The profile as one viewer sees it: hidden sections are removed (not
 * blanked), so every surface shows the same thing to the same viewer.
 */
export function projectProfile<T extends Partial<Record<SectionKey, unknown>>>(
  sections: T,
  viewer: Viewer,
  account: AccountVisibility,
  map: VisibilityMap,
): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(sections) as (keyof T & string)[]) {
    if (!(SECTION_KEYS as readonly string[]).includes(key)) continue;
    if (canSee(viewer, account, map[key as SectionKey])) out[key] = sections[key];
  }
  return out;
}
