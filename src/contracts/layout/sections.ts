/**
 * Reorder and hide a screen's sections (Progress tab first; any screen can
 * opt in). Saved per screen in the synced account prefs (`sectionLayouts`),
 * so a layout follows the person to every device and to the web.
 *
 * Only what the person changed is stored. A section added in a later
 * release appears at its default position and visibility until they move it.
 */

export interface SectionDef {
  id: string;
  label: string;
  /** Off until the person turns it on (keeps a screen from opening overloaded). */
  defaultHidden?: boolean;
}

export interface SectionLayout {
  /** Section ids in the order the person chose. */
  order: string[];
  /** Section ids they turned off. */
  hidden: string[];
  /** Section ids they turned on that are hidden by default. */
  shown: string[];
}

export interface ResolvedSection {
  id: string;
  label: string;
  hidden: boolean;
}

/** Screen keys: one per screen that offers Customize. */
export const SECTION_SCREENS = {
  exerciseProgress: 'exercise.progress',
} as const;

const MAX_IDS = 32;
const ID_RE = /^[a-z][a-zA-Z0-9.-]{0,39}$/;

function cleanIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((v): v is string => typeof v === 'string' && ID_RE.test(v));
  return [...new Set(ids)].slice(0, MAX_IDS);
}

export function sanitizeSectionLayout(value: unknown): SectionLayout | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const layout = { order: cleanIds(v.order), hidden: cleanIds(v.hidden), shown: cleanIds(v.shown) };
  return layout.order.length || layout.hidden.length || layout.shown.length ? layout : null;
}

/** Keep only well-formed `screenKey → layout` entries. */
export function sanitizeSectionLayouts(value: unknown): Record<string, SectionLayout> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, SectionLayout> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>).slice(0, MAX_IDS)) {
    if (!ID_RE.test(key)) continue;
    const layout = sanitizeSectionLayout(raw);
    if (layout) out[key] = layout;
  }
  return out;
}

/**
 * The sections in display order with their visibility. Saved order comes
 * first (unknown ids dropped); a section the saved order doesn't mention goes
 * after every section that precedes it by default.
 */
export function resolveSections(defs: readonly SectionDef[], saved?: SectionLayout | null): ResolvedSection[] {
  const known = new Map(defs.map((d) => [d.id, d]));
  const ordered: string[] = saved ? saved.order.filter((id) => known.has(id)) : [];
  defs.forEach((d, i) => {
    if (ordered.includes(d.id)) return;
    // Insert after every section that comes before it by default.
    let at = 0;
    for (let j = 0; j < i; j++) at = Math.max(at, ordered.indexOf(defs[j]!.id) + 1);
    ordered.splice(at, 0, d.id);
  });
  return ordered.map((id) => {
    const d = known.get(id)!;
    const hidden = saved?.hidden.includes(id)
      ? true
      : saved?.shown.includes(id)
        ? false
        : d.defaultHidden === true;
    return { id, label: d.label, hidden };
  });
}

/** The layout to save after the person changed order or visibility. */
export function layoutFrom(defs: readonly SectionDef[], sections: readonly ResolvedSection[]): SectionLayout | null {
  const byId = new Map(defs.map((d) => [d.id, d]));
  const order = sections.map((s) => s.id);
  const hidden = sections.filter((s) => s.hidden && !byId.get(s.id)?.defaultHidden).map((s) => s.id);
  const shown = sections.filter((s) => !s.hidden && byId.get(s.id)?.defaultHidden).map((s) => s.id);
  const isDefaultOrder = order.every((id, i) => defs[i]?.id === id);
  if (isDefaultOrder && !hidden.length && !shown.length) return null;
  return { order: isDefaultOrder ? [] : order, hidden, shown };
}

/** Move one section up (-1) or down (+1); no-op at the ends. */
export function moveSection(sections: readonly ResolvedSection[], id: string, dir: -1 | 1): ResolvedSection[] {
  const i = sections.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= sections.length) return [...sections];
  const next = [...sections];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

export function toggleSection(sections: readonly ResolvedSection[], id: string): ResolvedSection[] {
  return sections.map((s) => (s.id === id ? { ...s, hidden: !s.hidden } : s));
}
