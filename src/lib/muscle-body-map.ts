import type { Slug } from 'react-native-body-highlighter';

import type { MuscleGroup } from '@/db/types';
import {
  MUSCLE_TO_BODY_REGIONS,
  bodyRegionsForMuscles,
  bodyRegionsFromCounts,
} from '@/contracts/body/body-map';

/** Slugs accepted by `react-native-body-highlighter`. */
export type BodyHighlighterSlug = Slug;

/** Map Incline muscle groups → body-highlighter region(s). Shared with web via src/contracts/body. */
export const MUSCLE_TO_BODY_SLUGS = MUSCLE_TO_BODY_REGIONS as Record<MuscleGroup, BodyHighlighterSlug[]>;

export interface BodyHighlightPart {
  slug: BodyHighlighterSlug;
  intensity: number;
}

/**
 * Build highlighter data from set counts (or any intensity map).
 * Intensity is scaled 1–3 for the library's discrete levels.
 * Callers must pass at least 3 entries in `colors`, or set `color` per part —
 * otherwise intensity 3 resolves to undefined and looks unhighlighted.
 */
export function bodyPartsFromMuscleCounts(counts: Partial<Record<MuscleGroup, number>>): BodyHighlightPart[] {
  return bodyRegionsFromCounts(counts);
}

/** Every body part that is skin or muscle; head and hair keep the library's own shades. */
const FILLED_SLUGS: BodyHighlighterSlug[] = [
  'abs', 'adductors', 'ankles', 'biceps', 'calves', 'chest', 'deltoids', 'feet', 'forearm', 'gluteal',
  'hamstring', 'hands', 'knees', 'lower-back', 'neck', 'obliques', 'quadriceps', 'tibialis', 'trapezius',
  'triceps', 'upper-back',
];

/**
 * Adds the resting colour for every part that isn't highlighted. The library's
 * `defaultFill` never applies (its own parts carry a dark colour that wins),
 * which drew near-black muscles on light backgrounds.
 */
export function withRestingFill<T extends { slug: BodyHighlighterSlug; color: string }>(
  parts: readonly T[],
  resting: string,
): { slug: BodyHighlighterSlug; color: string }[] {
  const lit = new Set(parts.map((p) => p.slug));
  return [...FILLED_SLUGS.filter((s) => !lit.has(s)).map((slug) => ({ slug, color: resting })), ...parts];
}

/** Single-muscle highlight (exercise detail / picker). */
export function bodyPartsForMuscles(muscles: MuscleGroup[], intensity = 2): BodyHighlightPart[] {
  return bodyRegionsForMuscles(muscles, intensity);
}
