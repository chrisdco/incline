import { addDays } from '@/contracts/plans/plan-progress';
import { startOfDay, weekdayMon1 } from '@/db/calc';
import { COACHING_RULE_VERSION, type CoachingInsight } from './types';

export const PLAN_SNOOZE_KEY = 'coaching.programPlan.snoozeUntil';
export const PLAN_APPLIED_KEY = 'coaching.programPlan.lastAppliedAt';

const SNOOZE_MS = 3 * 86_400_000;
const LOOKBACK_DAYS = 3;

export type ProgramPlanKind = 'deload_insert';

export interface ProgramPlanDiff {
  kind: ProgramPlanKind;
  title: string;
  body: string;
  programId: number;
  programName: string;
  /** Week/day to write on confirm (custom programs only). */
  targetWeek: number;
  targetDay: number;
  templateId: number;
  templateName: string;
}

export interface ProgramDaySlot {
  week: number;
  day: number;
  templateId: number;
  templateName: string;
}

export interface ProgramPlanInput {
  programId: number;
  programName: string;
  isCustom: boolean;
  weeks: number;
  /** Activation anchor (local midnight). */
  startedAt: number;
  slots: ProgramDaySlot[];
  /** Calendar day starts (local midnight) that already have a finished workout. */
  trainedDayStarts: number[];
  /** Template to use for a lighter day when inserting a deload. */
  deloadSourceTemplateId?: number | null;
  deloadSourceTemplateName?: string | null;
  suggestDeload?: boolean;
  snoozeUntil?: number | null;
  lastAppliedAt?: number | null;
  now?: number;
}

/** Calendar day → program week (1-based) and weekday (Mon=1 … Sun=7). */
export function programWeekDay(startedAt: number, dayStart: number, weeks: number): { week: number; day: number } {
  const anchor = startOfDay(startedAt);
  const elapsedDays = Math.max(0, Math.round((dayStart - anchor) / 86_400_000));
  const week = (Math.floor(elapsedDays / 7) % Math.max(1, weeks)) + 1;
  const day = weekdayMon1(dayStart);
  return { week, day };
}

function hasTraining(trained: Set<number>, dayStart: number): boolean {
  return trained.has(dayStart);
}

/**
 * Propose one user-confirmed plan change: a lighter (deload) day on the
 * next open day. Missed sessions are no longer a card; they shift.
 */
export function detectProgramPlanDiff(input: ProgramPlanInput): ProgramPlanDiff | null {
  const now = input.now ?? Date.now();
  if (input.snoozeUntil != null && input.snoozeUntil > now) return null;
  if (input.lastAppliedAt != null && now - input.lastAppliedAt < SNOOZE_MS) return null;
  if (!input.isCustom || input.slots.length === 0) return null;

  const trained = new Set(input.trainedDayStarts.map((d) => startOfDay(d)));
  const today = startOfDay(now);

  // Missed sessions shift on their own now (contracts/plans/plan-shift);
  // this card only offers a lighter day.
  // --- Deload insert: lighter day on next open slot ---
  if (
    input.suggestDeload &&
    input.deloadSourceTemplateId != null &&
    input.deloadSourceTemplateId > 0
  ) {
    for (let i = 0; i < 7; i++) {
      const dayStart = addDays(today, i);
      const pos = programWeekDay(input.startedAt, dayStart, input.weeks);
      const occupied = input.slots.some((s) => s.week === pos.week && s.day === pos.day);
      if (occupied || hasTraining(trained, dayStart)) continue;
      return {
        kind: 'deload_insert',
        title: 'Add a lighter day?',
        body: `Insert a ~60% deload of ${input.deloadSourceTemplateName ?? 'your routine'} on the next open day. Original slots stay until you confirm.`,
        programId: input.programId,
        programName: input.programName,
        targetWeek: pos.week,
        targetDay: pos.day,
        templateId: input.deloadSourceTemplateId,
        templateName: input.deloadSourceTemplateName ?? 'Deload',
      };
    }
  }

  return null;
}

export function programPlanInsight(diff: ProgramPlanDiff): CoachingInsight {
  return {
    id: `program-plan-${diff.kind}`,
    kind: 'program_plan',
    severity: 'warning',
    title: diff.title,
    body: diff.body,
    href: `/(app)/program-adjust?kind=${diff.kind}`,
    ruleVersion: COACHING_RULE_VERSION,
  };
}

export function planSnoozeUntil(now = Date.now()): number {
  return now + SNOOZE_MS;
}
