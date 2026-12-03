/**
 * Every MCP tool declares an outputSchema, and the shared shape functions
 * produce structuredContent that matches it (clients may validate it).
 */
import { shapeHelp } from '@/contracts/help/help';
import { describe, expect, it } from 'vitest';

import { OUTPUT_SCHEMAS } from '@/contracts/mcp/output-schemas';
import { shapeChangelog, shapeExerciseHistory, shapePersonalRecords, shapeTrainingSummary, shapeWorkoutList, type NormSet } from '@/contracts/mcp/shape';
import { TOOLS } from '@/contracts/mcp/tools';
import { shapeProgramList } from '@/contracts/plans/program-list';
import { shapeMemory } from '@/contracts/ai/memory';

type S = Record<string, unknown>;

/** The JSON Schema subset output-schemas.ts uses: type, properties, required, items, enum, additionalProperties. */
function check(schema: S, value: unknown, path = '$'): string[] {
  const errs: string[] = [];
  const types = schema.type === undefined ? null : ([] as string[]).concat(schema.type as string | string[]);
  const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (types) {
    const ok = types.some((t) => t === actual || (t === 'integer' && typeof value === 'number' && Number.isInteger(value)));
    if (!ok) return [`${path}: expected ${types.join('|')}, got ${actual}`];
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) errs.push(`${path}: not in enum`);
  if (actual === 'object') {
    const v = value as S;
    for (const k of (schema.required as string[] | undefined) ?? []) if (!(k in v)) errs.push(`${path}.${k}: missing`);
    const props = (schema.properties as Record<string, S> | undefined) ?? {};
    for (const [k, sub] of Object.entries(v)) {
      if (sub === undefined) continue;
      if (props[k]) errs.push(...check(props[k], sub, `${path}.${k}`));
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') errs.push(...check(schema.additionalProperties as S, sub, `${path}.${k}`));
    }
  }
  if (actual === 'array' && schema.items) (value as unknown[]).forEach((x, i) => errs.push(...check(schema.items as S, x, `${path}[${i}]`)));
  return errs;
}

/** What JSON.stringify sends: undefined keys dropped. */
const wire = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;

const DAY = 86_400_000;
const now = Date.parse('2026-12-01T12:00:00Z');
const set = (daysAgo: number, weightKg: number, reps: number): NormSet => ({
  logId: `log${daysAgo}`,
  startedAt: new Date(now - daysAgo * DAY).toISOString(),
  exerciseKey: 'catalog:seed:1',
  exercise: 'Bench Press',
  weightKg,
  reps,
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps'],
});
const sets = [set(1, 80, 5), set(4, 77.5, 5), set(8, 75, 6)];

describe('outputSchema', () => {
  it('every tool has one, an object schema', () => {
    for (const t of TOOLS) {
      expect(t.outputSchema, t.name).toBeDefined();
      expect(t.outputSchema?.type, t.name).toBe('object');
    }
    expect(Object.keys(OUTPUT_SCHEMAS).sort()).toEqual(TOOLS.map((t) => t.name).sort());
  });

  it('shape functions match their schemas', () => {
    const cases: [string, unknown][] = [
      ['get_personal_records', shapePersonalRecords(sets, 'kg', 10)],
      ['get_exercise_history', shapeExerciseHistory('Bench Press', sets, 'lb', 10)],
      ['get_training_summary', shapeTrainingSummary(sets, 4, now)],
      ['list_workouts', shapeWorkoutList([{ id: 'w', name: 'Push', startedAt: new Date(now).toISOString(), durationSeconds: 3600, volumeKg: 5000, completedSets: 15 }], 'kg')],
      ['get_changelog', shapeChangelog(14, now)],
      ['get_changelog', shapeChangelog(1, 0)],
      ['list_programs', shapeProgramList([{ id: 'p', name: 'Block', description: '', weeks: 4, activeSinceDay: 100, slots: [{ week: 1, day: 1, sortOrder: 0, name: 'Upper' }] }], 109)],
      ['get_memory', shapeMemory([], now)],
      ['get_help', shapeHelp('how do I import from strong')],
      ['get_help', shapeHelp('zzz')],
    ];
    for (const [tool, out] of cases) expect(check(OUTPUT_SCHEMAS[tool]!, wire(out)), tool).toEqual([]);
  });

  it('the checker catches a wrong type', () => {
    expect(check(OUTPUT_SCHEMAS.list_workouts!, { unit: 'kg', workouts: 'nope' })).not.toEqual([]);
  });
});
