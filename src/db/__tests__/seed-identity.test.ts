/**
 * Built-in exercise ids are their sync identity (#196): synced sets, routines
 * and the server store `seed:<id>`. This ledger freezes id -> exercise.
 *
 * - Adding an exercise: give it a new id and add it here.
 * - Renaming one (same movement): update its name here; identity is unchanged.
 * - Never renumber, reuse or remove an id: every synced set using it would
 *   silently become a different exercise on every device.
 */
import { describe, expect, it } from 'vitest';

import { SEED_EXERCISES } from '@/contracts/catalog/seed-exercises';

const FROZEN: Record<number, string> = {
  1: "Barbell Bench Press",
  2: "Barbell Back Squat",
  3: "Conventional Deadlift",
  4: "Standing Overhead Press",
  5: "Barbell Bent-Over Row",
  6: "Pull-Up",
  7: "Romanian Deadlift",
  8: "Lat Pulldown",
  9: "Seated Cable Row",
  10: "Dumbbell Lateral Raise",
  11: "Dumbbell Bicep Curl",
  12: "Triceps Cable Pushdown",
  13: "Leg Press",
  14: "Cable Face Pull",
  15: "Incline Dumbbell Press",
  16: "Dumbbell Fly",
  17: "Cable Crossover",
  18: "Dumbbell Shoulder Press",
  19: "Face Pull (Rope)",
  20: "Barbell Curl",
  21: "Hammer Curl",
  22: "Skull Crushers",
  23: "Tricep Dips",
  24: "Front Squat",
  25: "Walking Lunges",
  26: "Leg Extension",
  27: "Lying Leg Curl",
  28: "Hip Thrust",
  29: "Calf Raise (Standing)",
  30: "Hanging Leg Raise",
  31: "Cable Woodchop",
  32: "Plank",
  33: "Dumbbell Row (Single Arm)",
  34: "T-Bar Row",
  35: "Chest-Supported Row",
  36: "Shrug",
  37: "Preacher Curl",
  38: "Close-Grip Bench Press",
  39: "Sumo Deadlift",
  40: "Bulgarian Split Squat",
  41: "Glute Kickback (Cable)",
  42: "Goblet Squat",
  43: "Reverse Fly",
  44: "Wrist Curl",
  45: "Chin-Up",
};

describe('built-in exercise ids (#196)', () => {
  it('every frozen id still names the same exercise', () => {
    const now = new Map(SEED_EXERCISES.map(([id, name]) => [id, name]));
    for (const [id, name] of Object.entries(FROZEN)) expect([Number(id), now.get(Number(id))]).toEqual([Number(id), name]);
  });

  it('ids are unique, and new ones are added to the ledger', () => {
    const ids = SEED_EXERCISES.map(([id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => !(id in FROZEN))).toEqual([]);
  });
});
