/**
 * The Ask tools for the eval: the real specs (CHAT_TOOLS, so descriptions and
 * schemas are what production sends), answered from world.ts. Help and
 * changelog run the real contract functions. Changes and memory never write:
 * they return what the device would and become a card, as in the app.
 */
import type { Json } from '@/contracts/ai/chat';
import { CHAT_TOOLS } from '@/contracts/ai/chat-tools';
import type { ToolImpl } from '@/contracts/ai/runtime/loop';
import { asksToRemember } from '@/contracts/ai/memory';
import { shapeHelp } from '@/contracts/help/help';
import { shapeChangelog } from '@/contracts/mcp/shape';

import * as W from './world';

const NOW = Date.parse(`${W.TODAY}T12:00:00Z`);

function arg(args: Json, key: string): string | undefined {
  const v = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, Json>)[key] : undefined;
  return typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined;
}

function need(args: Json, key: string): string {
  const v = arg(args, key);
  if (!v) throw new Error(`${key} is required`);
  return v;
}

const READS: Record<string, (args: Json) => Json> = {
  get_profile: () => W.PROFILE,
  list_routines: () => W.ROUTINES,
  get_routine: (a) => {
    const r = W.ROUTINE_DETAIL[need(a, 'routine_id')];
    if (!r) throw new Error('routine not found; use an id from list_routines');
    return r;
  },
  list_programs: () => W.PROGRAMS,
  get_plan_report: () => W.PLAN_REPORT,
  list_workouts: () => W.WORKOUTS,
  get_workout: (a) => {
    const id = need(a, 'workout_id');
    const w = W.WORKOUT_DETAIL[id];
    if (w) return w;
    const row = W.WORKOUTS.workouts.find((x) => x.id === id);
    if (!row) throw new Error('workout not found; use an id from list_workouts');
    return { ...row, unit: 'kg', exercises: [] };
  },
  get_exercise_history: (a) => W.exerciseHistory(need(a, 'exercise')),
  get_personal_records: () => W.RECORDS,
  get_training_summary: () => W.SUMMARY,
  get_progression_review: () => W.REVIEW,
  get_memory: () => W.MEMORY,
  get_readiness: () => W.READINESS,
  search_exercises: (a) => W.searchExercises(need(a, 'query'), arg(a, 'equipment')),
  get_help: (a) => shapeHelp(need(a, 'question')) as unknown as Json,
  get_changelog: (a) => shapeChangelog(Number(arg(a, 'days') ?? 14), NOW) as unknown as Json,
};

const PROPOSALS: Record<string, (args: Json) => Json> = {
  propose_routine_change: (a) => {
    const id = need(a, 'routine_id');
    if (!W.ROUTINE_DETAIL[id]) throw new Error('routine not found; use an id from list_routines');
    return { proposed: true, routine_id: id, change: need(a, 'change'), note: 'Shown to the user as a card; nothing changed yet.' };
  },
  propose_program_change: (a) => {
    const id = need(a, 'program_id');
    if (!W.PROGRAMS.programs.some((p) => p.id === id)) throw new Error('program not found; use an id from list_programs');
    return { proposed: true, program_id: id, change: need(a, 'change'), note: 'Shown to the user as a card; nothing changed yet.' };
  },
  propose_progression_change: (a) => ({ queued: true, exercise: need(a, 'exercise'), verdict: 'shown', note: 'The user chooses on the card.' }),
  remember: (a) => ({ saved: true, kind: need(a, 'kind'), text: need(a, 'text') }),
};

let userText: string | undefined;
/** The question being asked: `remember` refuses unless it asked, as in the app (memory-tools.ts). */
export function setEvalUserText(text: string | undefined): void {
  userText = text;
}

/** Every chat tool, as the app registers it. A spec with no answer here fails the test in ask-loop-eval.test.ts. */
export function evalTools(): ToolImpl[] {
  return CHAT_TOOLS.map((spec) => {
    const read = READS[spec.name];
    const propose = PROPOSALS[spec.name];
    const run = read ?? propose;
    return {
      spec,
      async run(args: Json) {
        if (!run) throw new Error(`${spec.name} has no eval answer`);
        if (spec.name === 'remember' && userText !== undefined && !asksToRemember(userText)) {
          return { saved: false, reason: 'Only save what the user asked you to remember in their message.' };
        }
        return run(args);
      },
      ...(spec.kind === 'propose'
        ? {
            toPart: (result: Json) => ({
              type: 'proposal' as const,
              action: spec.name,
              proposalId: `eval-${spec.name}`,
              summary: arg(result, 'change') ?? arg(result, 'text') ?? spec.name,
              payload: result,
            }),
          }
        : {}),
    };
  });
}

export const ANSWERED_TOOLS = [...Object.keys(READS), ...Object.keys(PROPOSALS)];
