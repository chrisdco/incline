/**
 * MCP `outputSchema` per tool (spec 2025-06-18+): the shape of each tool's
 * `structuredContent`, so clients can rely on it. Only stable top-level keys
 * are listed and few are required; additional keys stay allowed so adding a
 * field never breaks a client. A key that changes type or goes away is a
 * shape change: bump MCP_SERVER_VERSION (tools.ts) and update this file.
 * Tested against the shape functions in mcp-output-schema.test.ts.
 */
type Schema = Record<string, unknown>;

const str: Schema = { type: 'string' };
const num: Schema = { type: 'number' };
const int: Schema = { type: 'integer' };
const bool: Schema = { type: 'boolean' };
const nullable = (t: string): Schema => ({ type: [t, 'null'] });
const arr = (items: Schema = { type: 'object' }): Schema => ({ type: 'array', items });
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: 'object',
  properties,
  ...(required.length ? { required } : {}),
});

const unit: Schema = { type: 'string', description: 'kg or lb; every load in this result is in it' };

const write = (idKey: string): Schema =>
  obj({ [idKey]: str, applied: bool, changes: arr(str), note: str }, [idKey, 'applied', 'changes']);

const macros = { kcal: num, protein_g: num, carbs_g: num, fat_g: num };
const meal: Record<string, Schema> = {
  meal_type: str,
  eaten_at: str,
  items: arr(obj({ name: str, amount: str, ...macros }, ['name', 'kcal'])),
  totals: obj(macros, ['kcal', 'protein_g']),
};

export const OUTPUT_SCHEMAS: Record<string, Schema> = {
  get_profile: obj({
    name: nullable('string'),
    goal: nullable('string'),
    experience_level: nullable('string'),
    unit,
    bodyweight: nullable('number'),
    bodyweight_recorded_at: nullable('string'),
    username: nullable('string'),
    bio: nullable('string'),
    visibility: obj({ account: str, sections: { type: 'object', additionalProperties: str }, summary: str }, ['account', 'summary']),
  }, ['unit']),
  list_routines: obj({ routines: arr(obj({ id: str, name: str, exercises: int }, ['id', 'name'])) }, ['routines']),
  get_routine: obj({ id: str, name: str, estimated_minutes: nullable('number'), exercises: arr(obj({ exercise: str }, ['exercise'])) }, ['id', 'name', 'exercises']),
  list_workouts: obj({ unit, workouts: arr(obj({ id: str, name: str, date: str, minutes: num, completed_sets: num, volume: num }, ['id', 'date'])) }, ['unit', 'workouts']),
  get_workout: obj({ id: str, name: str, date: str, minutes: num, volume: num, unit }, ['id', 'date', 'unit']),
  get_exercise_history: obj(
    {
      exercise: str,
      unit,
      sessions: arr(obj({ date: str, best_set: str, estimated_1rm: nullable('number') }, ['date'])),
      progress: obj({
        range: str,
        sessions: { type: 'number' },
        best_estimated_1rm: nullable('number'),
        change_vs_previous_3_months: nullable('number'),
        best_weight_by_reps: arr(obj({ reps: str, weight: { type: 'number' }, date: str })),
        records: arr(obj({ date: str, set: str, estimated_1rm: { type: 'number' } })),
      }),
    },
    ['exercise', 'unit', 'sessions'],
  ),
  get_personal_records: obj({ unit, records: arr(obj({ exercise: str, estimated_1rm: nullable('number'), heaviest_set: str }, ['exercise'])), note: str }, ['unit', 'records']),
  get_training_summary: obj({
    weeks: int,
    week_order: str,
    sessions_per_week: arr(num),
    sets_per_muscle_per_week: { type: 'object', additionalProperties: obj({ weekly: arr(num), average: num }) },
    next_workout: { type: 'object' },
  }, ['weeks', 'sessions_per_week', 'sets_per_muscle_per_week']),
  get_progression_review: obj({ unit, rule_version: { type: ['integer', 'string'] }, stalled: arr(obj({ exercise: str, exercise_ref: str, status: str }, ['exercise'])) }, ['unit', 'stalled']),
  get_memory: obj({ facts: arr(obj({ id: str, kind: str, text: str }, ['id', 'kind', 'text'])), awaiting_review: int }, ['facts']),
  get_help: obj({ query: str, answers: arr(obj({ q: str, a: str, screen: str, web: str }, ['q', 'a'])), note: str }, ['query', 'answers']),
  get_changelog: obj({ days: int, since: str, updates: arr(obj({ date: str, items: arr(obj({ title: str, summary: str, kind: { type: 'string', enum: ['new', 'improved', 'fixed'] }, level: str }, ['title'])) }, ['date', 'items'])), note: str }, ['days', 'updates']),
  search_exercises: obj({ exercises: arr(obj({ name: str, primary_muscle: nullable('string'), equipment: nullable('string'), source: { type: 'string', enum: ['custom', 'bundled', 'catalog'] } }, ['name'])) }, ['exercises']),
  create_routine: obj({ routine_id: str, name: str, estimated_minutes: num, exercises: arr(obj({ requested: str, saved_as: str, sets: int, reps: str })), note: str }, ['routine_id', 'name']),
  propose_progression_change: obj({ queued: bool, exercise: str, verdict: str, change: str, note: str }, ['queued', 'exercise', 'verdict']),
  get_plan_report: obj({
    active: bool,
    report: {
      anyOf: [
        { type: 'null' },
        obj({
          final: bool,
          ready: bool,
          weeks_covered: int,
          weeks_total: int,
          summary: str,
          adherence: obj({ done: int, due: int, skipped: int, moved: int, missed: int, by_phase: arr(obj({ phase: str, weeks: str, done: int, due: int, skipped: int })) }),
          key_lifts: arr(obj({ name: str, start_e1rm_kg: nullable('number'), best_e1rm_kg: nullable('number'), change_kg: nullable('number'), change_pct: nullable('number') }, ['name'])),
          sets_per_muscle_by_phase: { anyOf: [{ type: 'null' }, arr(obj({ phase: str, weeks: str, band: arr(num), muscles: arr(obj({ muscle: str, avg_sets: num, status: nullable('string') })) }))] },
          records: obj({ count: int, latest: arr(obj({ name: str, date: str })) }),
          bodyweight: { anyOf: [{ type: 'null' }, obj({ start_kg: num, end_kg: num, change_kg: num })] },
          rules_version: int,
        }, ['final', 'ready', 'summary']),
      ],
    },
    next_plan: { ...obj({ suggested_preset: nullable('string'), text: str }, ['text']), type: ['object', 'null'] },
    suggestions: arr(obj({ id: str, kind: str, title: str, body: str, light_sessions: int }, ['kind', 'title', 'body'])),
    stall_context: nullable('string'),
    note: str,
  }, ['active']),
  list_programs: obj({
    programs: arr(obj({
      id: str,
      name: str,
      weeks: int,
      active: bool,
      current_week: int,
      finished: bool,
      schedule: arr(str),
      plan: obj({
        headline: str,
        phase: str,
        phase_hint: str,
        week: int,
        total_weeks: int,
        finished: bool,
        ends_on: str,
        started: bool,
        starts_on: str,
        today: obj({ status: str, planned: str, done: str, moved_from: str }, ['status']),
        next: obj({ date: str, weekday: str, routine: str, moved_from: str }, ['date']),
        this_week: arr(obj({ date: str, weekday: str, routine: str, status: str, done: str, moved_from: str }, ['date', 'status'])),
        wont_fit: arr(str),
        paused_weeks: arr(str),
        weeks_away: int,
        away_offer: str,
        adherence: obj({ week_done: int, week_due: int, plan_done: int, plan_due: int, plan_scheduled: int, skipped: int, moved: int, streak: int, best_streak: int }),
        muscle_sets: arr(obj({ muscle: str, done: num, planned: num, target: str, status: str }, ['muscle', 'done', 'target', 'status'])),
        phases: arr(str),
        note: str,
      }, ['headline', 'phase', 'week', 'total_weeks']),
      goal: obj({
        goal: str,
        body_goal: str,
        steps_goal: int,
        body_trend: obj({ status: str, summary: str, target_rate: str, start_kg: num, current_kg: num, weekly_change_kg: num, weigh_ins: int }, ['status', 'summary']),
        key_lifts: arr(obj({ name: str, target: str, status: str, est_1rm_kg: num, target_e1rm_kg: num }, ['name'])),
      }),
    }, ['id', 'name', 'weeks', 'schedule'])),
    note: str,
  }, ['programs']),
  edit_routine: write('routine_id'),
  edit_program: write('program_id'),
  log_meal: obj({ meal_id: str, already_logged: bool, ...meal, note: str }, ['meal_id', 'items', 'totals']),
  list_meals: obj({ meals: arr(obj({ id: str, ...meal }, ['id', 'eaten_at', 'items', 'totals'])), totals: obj(macros, ['kcal', 'protein_g']), more: bool, note: str }, ['meals', 'totals']),
  edit_meal: write('meal_id'),
};
