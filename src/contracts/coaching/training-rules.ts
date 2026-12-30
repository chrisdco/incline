/**
 * The training rules, in one place: what each rule says, its numbers, why we
 * believe it and how sure we are. Coaching code imports its numbers from
 * `TRAINING` below, so a rule can't say one thing here and do another there.
 *
 * docs/decisions/TRAINING-RULES.md is written from this file (never edit it
 * by hand): `UPDATE_RULES=1 pnpm vitest run training-rules`. A test fails when
 * the two differ. To change a rule: change it here, bump its `since`, bump the
 * rule version it belongs to (COACHING_RULE_VERSION / PROGRESSION_RULE_VERSION),
 * and add a case to set-targets.test.ts or progression-contract.test.ts.
 */

/** Every number the rules use. */
export const TRAINING = {
  /** Reps either side of your usual reps when no routine gives a range. */
  usualRangeSpread: 2,
  /** Recent sessions of a lift that say what "usual" is. */
  usualRangeSessions: 5,
  /** RPE of the last set that blocks a load increase. */
  hardSetRpe: 9,
  /** Fewer than this share of the planned sets done: too little to add weight on. */
  cutShortShare: 1 / 2,
  /** A weight this many times the heaviest of recent sessions is read as a typo... */
  typoFactor: 2,
  /** ...once the lift has this many earlier sessions to compare with. */
  typoMinSessions: 2,
  /** Reps lost at one weight before we say something. */
  repsLost: 3,
  /** ...and they must also be this share of the first set. */
  repsLostShare: 1 / 3,
  /** Sessions in a row without progress that make a plateau. */
  plateauSessions: 4,
  /** e1RM gain (fraction) that counts as progress. */
  plateauMinGain: 0.005,
  /** Days without any workout that count as a break. */
  breakDays: 10,
  /** How far back a break still explains a stall or rules out a deload. */
  breakWindowDays: 28,
  /** A week with this many workouts or fewer was a rest already. */
  easyWeekSessions: 1,
  /** Lifts stalled at once, after this many straight weeks, that read as fatigue. */
  fatigueLifts: 3,
  fatigueWeeks: 4,
} as const;

/** A: strong evidence. B: some trials. C: convention or observation. */
export type RuleGrade = 'A' | 'B' | 'C';

export interface RuleSource {
  label: string;
  url?: string;
  /**
   * How well we know it. `summary`: only an abstract or a search summary was
   * read. `convention`: standard coaching practice, no study claimed.
   * `log`: a pattern seen in a real training log (kept out of the repo).
   */
  basis: 'read' | 'summary' | 'convention' | 'log';
}

export interface TrainingRule {
  id: string;
  group: 'Next time' | 'During a workout' | 'Stalls' | 'Records';
  title: string;
  /** The rule in one or two plain sentences. */
  says: string;
  why: string;
  grade: RuleGrade;
  sources: readonly RuleSource[];
  /** Where it runs. */
  code: string;
  /** Date it last changed. */
  since: string;
  /** What would make us change it. */
  revisit?: string;
}

const CONVENTION: RuleSource = { label: 'Coaching convention', basis: 'convention' };
const LOG: RuleSource = { label: 'Pattern in one experienced lifter’s log', basis: 'log' };
const PLOTKIN: RuleSource = {
  label: 'Plotkin et al. 2022, PeerJ (8 weeks, trained lifters: adding reps or adding load both worked)',
  url: 'https://peerj.com/articles/14142',
  basis: 'summary',
};
const LOAD_CUT: RuleSource = {
  label: '16-week trial of constant load vs 5% and 10% lighter each set (arm exercises: similar growth)',
  url: 'https://pubmed.ncbi.nlm.nih.gov/29584518/',
  basis: 'summary',
};

export const TRAINING_RULES: readonly TrainingRule[] = [
  {
    id: 'same-set',
    group: 'Next time',
    title: 'Each set aims from the same set last time',
    says: 'A heavy first set and a lighter second set stay that way: each weight progresses on its own. Extra sets repeat your lightest one.',
    why: 'Lowering the weight to stay in the rep range is a normal way to train, so the target must not flatten it to the heaviest set.',
    grade: 'B',
    sources: [LOAD_CUT, LOG],
    code: 'coaching/set-targets.ts nextSetTargets',
    since: '2026-12-22',
  },
  {
    id: 'reps-then-load',
    group: 'Next time',
    title: 'Reps first, then weight',
    says: 'Add a rep until every set at that weight reaches the top of the range, then add the smallest step. A back-off weight never climbs to the heavier one.',
    why: 'Double progression. Adding reps and adding load both build muscle, so the smaller step comes first.',
    grade: 'B',
    sources: [PLOTKIN, CONVENTION],
    code: 'coaching/set-targets.ts nextSetTargets',
    since: '2026-12-22',
  },
  {
    id: 'step-size',
    group: 'Next time',
    title: 'Light dumbbells go up in smaller steps',
    says: 'Dumbbells up to 10 kg go up by 1 kg (2.5 lb up to 20 lb), everything else by 2.5 kg or 5 lb, or what the gym’s plates allow. If the light weights logged only fit a rack that goes by 2.5 kg, that is used. A step picked for an exercise always wins.',
    why: '2.5 kg is about 4% on a 60 kg squat and 50% on a 5 kg lateral raise, a jump few people can make while keeping their reps.',
    grade: 'C',
    sources: [{ label: 'Common dumbbell racks: 1 to 10 kg by 1 kg, then by 2 or 2.5 kg', basis: 'convention' }],
    code: 'coaching/load-step.ts loadSteps',
    since: '2026-12-30',
    revisit: 'Suggested vs used weight (suggestion_override) on light dumbbell lifts.',
  },
  {
    id: 'reps-after-jump',
    group: 'Next time',
    title: 'After adding weight, aim for the reps you can expect',
    says: 'The new rep target comes from your estimated 1RM at the new weight, kept inside the range. It is not always the bottom of the range.',
    why: 'Going from 8 reps to 4 for one small step is far easier than what was just lifted.',
    grade: 'C',
    sources: [{ label: 'Epley estimate', basis: 'convention' }],
    code: 'coaching/set-targets.ts nextSetTargets',
    since: '2026-12-22',
    revisit: 'Suggested vs used weight (suggestion_override) shows people regularly go lower.',
  },
  {
    id: 'dirty-repeat',
    group: 'Next time',
    title: 'Dirty reps: same again, but clean',
    says: 'A weight with a dirty set repeats the same weight and reps until the sets are clean.',
    why: 'The reps were not fully earned, so neither more weight nor fewer reps makes sense.',
    grade: 'C',
    sources: [CONVENTION, LOG],
    code: 'coaching/set-targets.ts nextSetTargets',
    since: '2026-12-22',
  },
  {
    id: 'hard-last-set',
    group: 'Next time',
    title: 'Very hard last set: hold the weight',
    says: `If the last set at that weight was RPE ${TRAINING.hardSetRpe} or more, repeat the weight and reps before adding load. Sets with no rating are ignored.`,
    why: 'No reps left in reserve means the next step up will probably miss the range.',
    grade: 'C',
    sources: [CONVENTION],
    code: 'coaching/set-targets.ts nextSetTargets',
    since: '2026-12-22',
    revisit: 'PROGRAMMING.md allows 0–3 reps in reserve, so RPE 9 may be too strict for someone who always trains that hard.',
  },
  {
    id: 'cut-short',
    group: 'Next time',
    title: 'Workout cut short: same weight again',
    says: 'With fewer than half of the planned sets done, the weight stays, even if those sets reached the top of the range.',
    why: 'One good set says little about three. The rest of the sets still have to be done at this weight.',
    grade: 'C',
    sources: [CONVENTION],
    code: 'coaching/set-targets.ts nextSetTargets',
    since: '2026-12-24',
  },
  {
    id: 'typo',
    group: 'Next time',
    title: 'A weight that looks like a typo',
    says: `A set at more than ${TRAINING.typoFactor} times the heaviest weight of your recent sessions is left out of the target, once there are ${TRAINING.typoMinSessions} earlier sessions. The reason names it, and the log keeps it until you change it.`,
    why: 'An extra zero (800 for 80) must never become the weight to load next time. Nobody doubles a lift between two sessions.',
    grade: 'C',
    sources: [CONVENTION],
    code: 'coaching/set-targets.ts nextSetTargets',
    since: '2026-12-24',
    revisit: 'Someone who moves from a very light start to real weights gets this message for a true lift.',
  },
  {
    id: 'comeback',
    group: 'Next time',
    title: 'Back after 4 weeks: start lighter',
    says: 'A lift not done for 28 days starts about 10% lighter, with the same reps.',
    why: 'Strength mostly holds for about 4 weeks off, then falls.',
    grade: 'A',
    sources: [{ label: 'Bosquet et al. 2013 (see PLANS.md)', basis: 'summary' }],
    code: 'plans/crowds.ts comebackLoad',
    since: '2026-12-22',
  },
  {
    id: 'usual-range',
    group: 'Next time',
    title: 'Your usual reps set the range',
    says: `With no routine range, take the middle rep count of the heaviest set in your last ${TRAINING.usualRangeSessions} sessions of the lift, plus and minus ${TRAINING.usualRangeSpread}. Saving a workout as a routine uses the middle rep count of that workout’s sets.`,
    why: 'An average lets one heavy single drag the range down. The middle value does not.',
    grade: 'C',
    sources: [LOG],
    code: 'coaching/set-targets.ts usualRepRange',
    since: '2026-12-22',
  },
  {
    id: 'planned-drop',
    group: 'During a workout',
    title: 'Dropping the weight is not a problem',
    says: 'Lowering the weight between sets never causes a warning by itself, whatever the reps were.',
    why: 'That drop keeps the next set in the range. It is good training, not junk volume.',
    grade: 'B',
    sources: [LOAD_CUT, LOG],
    code: 'coaching/fatigue.ts detectSetFatigue',
    since: '2026-12-22',
  },
  {
    id: 'reps-falling',
    group: 'During a workout',
    title: 'Reps falling off',
    says: `Say something only when a set loses ${TRAINING.repsLost} or more reps and at least a third of an earlier set at the same or a heavier weight. A set still inside the rep range is always fine.`,
    why: 'Losing a rep or two between hard sets is expected. A bigger fall is when going lighter or stopping helps.',
    grade: 'C',
    sources: [CONVENTION],
    code: 'coaching/fatigue.ts detectSetFatigue',
    since: '2026-12-22',
    revisit: 'A source for the usual loss per set to failure. A search summary gave about 30% by set 2; the paper is not confirmed.',
  },
  {
    id: 'progress',
    group: 'Stalls',
    title: 'What counts as progress',
    says: 'A better estimated 1RM, or more total reps at the same top weight, or the same reps with fewer dirty sets.',
    why: 'Looking only at the best set misses a second set that caught up and reps that became clean.',
    grade: 'C',
    sources: [CONVENTION, LOG],
    code: 'coaching/progression.ts sessionsWithoutImprovement',
    since: '2026-12-22',
  },
  {
    id: 'plateau',
    group: 'Stalls',
    title: 'When a lift has stalled',
    says: `${TRAINING.plateauSessions} sessions in a row with no progress.`,
    why: 'Reps vary from day to day, so fewer sessions would flag noise.',
    grade: 'C',
    sources: [CONVENTION],
    code: 'coaching/progression.ts detectPlateau',
    since: '2026-11-17',
  },
  {
    id: 'break-first',
    group: 'Stalls',
    title: 'A break explains a stall before fatigue does',
    says: `After ${TRAINING.breakDays} or more days without a workout in the last ${TRAINING.breakWindowDays}, a stall is put down to the break, and no deload is suggested for it.`,
    why: 'A deload is for weeks of straight training. Someone who just had time off has already rested.',
    grade: 'C',
    sources: [CONVENTION, LOG],
    code: 'coaching/progression.ts findPlateaus',
    since: '2026-12-22',
  },
  {
    id: 'program-fatigue',
    group: 'Stalls',
    title: 'Several lifts stalled: lighter week',
    says: `${TRAINING.fatigueLifts} or more stalled lifts after ${TRAINING.fatigueWeeks} straight weeks, with no break, suggests a deload. On its own, a run of ${TRAINING.fatigueWeeks} training weeks suggests one too, unless one of the last three had only ${TRAINING.easyWeekSessions} workout.`,
    why: 'One stalled lift is about that lift. Several at once usually is not.',
    grade: 'C',
    sources: [{ label: 'Bell et al. 2023 (see PROGRAMMING.md)', basis: 'summary' }],
    code: 'coaching/progression.ts findPlateaus, coaching/deload.ts',
    since: '2026-12-22',
  },
  {
    id: 'real-set',
    group: 'Records',
    title: 'A record is a set you did',
    says: 'The heaviest weight is shown with the most reps done at that weight. It is never paired with reps from another set.',
    why: 'The heaviest set and the best estimated 1RM are often two different sets.',
    grade: 'C',
    sources: [CONVENTION],
    code: 'coaching/pr.ts, mcp/shape.ts',
    since: '2026-12-22',
  },
];

export type TrainingRuleId = string;

export function trainingRule(id: TrainingRuleId): TrainingRule | null {
  return TRAINING_RULES.find((r) => r.id === id) ?? null;
}

const GRADE_TEXT: Record<RuleGrade, string> = {
  A: 'strong evidence',
  B: 'some evidence',
  C: 'coaching practice',
};

/** "Some evidence (B)", for "Why?" screens. */
export function gradeText(grade: RuleGrade): string {
  const t = GRADE_TEXT[grade];
  return `${t[0]!.toUpperCase()}${t.slice(1)} (${grade})`;
}

const BASIS_TEXT: Record<RuleSource['basis'], string> = {
  read: 'paper read',
  summary: 'summary only, paper not read',
  convention: 'no study claimed',
  log: 'one person, not proof',
};

/** The whole register as Markdown (docs/decisions/TRAINING-RULES.md). */
export function renderTrainingRules(): string {
  const out = [
    '# Training rules',
    '',
    '<!-- Written from src/contracts/coaching/training-rules.ts. Do not edit; run UPDATE_RULES=1 pnpm vitest run training-rules -->',
    '',
    'What the app tells people about weights, reps, stalls and records, and why. The code reads its',
    'numbers from the same file this page is written from.',
    '',
    'Grades: **A** strong evidence, **B** some trials, **C** convention or observation.',
    'Fixes for stalled lifts: [PROGRESSION.md](PROGRESSION.md). Plan volume and effort: [PROGRAMMING.md](PROGRAMMING.md).',
    '',
  ];
  for (const group of ['Next time', 'During a workout', 'Stalls', 'Records'] as const) {
    out.push(`## ${group}`, '');
    for (const r of TRAINING_RULES.filter((x) => x.group === group)) {
      out.push(`### ${r.title} (${r.grade})`, '', r.says, '', `- **Why:** ${r.why}`);
      for (const s of r.sources) out.push(`- **Source:** ${s.url ? `[${s.label}](${s.url})` : s.label} (${BASIS_TEXT[s.basis]})`);
      if (r.revisit) out.push(`- **Revisit if:** ${r.revisit}`);
      out.push(`- \`${r.id}\` · \`${r.code}\` · since ${r.since}`, '');
    }
  }
  return `${out.join('\n').trimEnd()}\n`;
}
