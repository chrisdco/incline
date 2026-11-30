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

/** Single-muscle highlight (exercise detail / picker). */
export function bodyPartsForMuscles(muscles: MuscleGroup[], intensity = 2): BodyHighlightPart[] {
  return bodyRegionsForMuscles(muscles, intensity);
}
