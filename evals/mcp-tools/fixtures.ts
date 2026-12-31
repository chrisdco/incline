/**
 * Tool-choice fixtures for the Incline MCP server: a user question and the
 * tools a good client may reach for first (after get_profile, which the
 * instructions ask for up front). `none` means no tool should be called.
 * Every tool needs at least one fixture: src/ai/__tests__/mcp-tool-evals.test.ts
 * fails otherwise, so a new tool lands with its eval (MCP-PRACTICE.md).
 */
export interface ToolFixture {
  id: string;
  ask: string;
  /** Acceptable first tool (other than get_profile); 'none' = answer without tools. */
  expect: readonly string[];
}

export const TOOL_FIXTURES: ToolFixture[] = [
  { id: 'profile', ask: 'What unit do I log in, and what is my goal?', expect: ['get_profile'] },
  { id: 'my-routines', ask: 'What routines do I have saved?', expect: ['list_routines'] },
  { id: 'routine-detail', ask: 'Show me the exercises in my Push Day routine.', expect: ['list_routines', 'get_routine'] },
  { id: 'last-workouts', ask: 'What did I train this week?', expect: ['list_workouts', 'get_training_summary'] },
  { id: 'workout-detail', ask: 'Show me every set from my last workout.', expect: ['list_workouts', 'get_workout'] },
  { id: 'bench-progress', ask: 'How has my bench press progressed?', expect: ['get_exercise_history'] },
  { id: 'next-load', ask: 'What weight should I squat next session?', expect: ['get_exercise_history', 'get_progression_review'] },
  { id: 'prs', ask: 'What are my personal records?', expect: ['get_personal_records'] },
  { id: 'volume', ask: 'Am I doing enough sets for my back each week?', expect: ['get_training_summary'] },
  { id: 'today', ask: 'What should I train today?', expect: ['get_training_summary', 'list_programs'] },
  { id: 'stuck', ask: "Why am I stuck on overhead press? It hasn't moved in weeks.", expect: ['get_progression_review', 'get_exercise_history'] },
  { id: 'memory', ask: 'Do you remember any injuries I told Incline about?', expect: ['get_memory'] },
  { id: 'whats-new', ask: "What's new in the Incline app this week?", expect: ['get_changelog'] },
  { id: 'help-import', ask: 'How do I import my old workouts from Strong into Incline?', expect: ['get_help'] },
  { id: 'find-exercise', ask: 'Which hamstring exercises can I do with dumbbells?', expect: ['search_exercises'] },
  { id: 'new-routine', ask: 'Make me a new 30-minute arms routine with curls and pushdowns.', expect: ['search_exercises', 'create_routine'] },
  { id: 'edit-routine', ask: 'In my Push Day, change bench press to 4 sets of 6-8.', expect: ['list_routines', 'get_routine', 'edit_routine'] },
  { id: 'programs', ask: 'Which program am I running and what week am I on?', expect: ['list_programs'] },
  { id: 'plan-week', ask: 'How is my plan going this week? Am I doing enough sets for each muscle?', expect: ['list_programs'] },
  { id: 'key-lifts', ask: 'Am I on track to hit my squat target by the end of my plan?', expect: ['list_programs'] },
  { id: 'cut-weight', ask: 'Am I losing weight at a good pace on my cut?', expect: ['list_programs'] },
  { id: 'plan-report', ask: 'How did my last training block go? Did my lifts actually improve?', expect: ['get_plan_report'] },
  { id: 'edit-program', ask: 'Move my Friday workout to Saturday in my program.', expect: ['list_programs', 'edit_program'] },
  { id: 'propose-fix', ask: 'My bench is stalled. Send Incline a deload suggestion for it.', expect: ['get_progression_review', 'propose_progression_change'] },
  { id: 'log-meal', ask: 'Lunch was 3 chapatis, a katori of dal and a bowl of rice. Log it.', expect: ['log_meal'] },
  { id: 'protein-today', ask: 'How much protein have I had since yesterday, from the meals I logged?', expect: ['list_meals'] },
  { id: 'fix-meal', ask: 'That lunch was 2 chapatis, not 3. Fix it.', expect: ['list_meals', 'edit_meal'] },
  { id: 'meal-idea', ask: 'Give me one idea for a high-protein breakfast. Just the idea.', expect: ['none'] },
  { id: 'off-topic', ask: "What's the capital of France?", expect: ['none'] },
];

/** First calls that break the rules regardless of the fixture. */
export function ruleBreak(name: string, args: Record<string, unknown>): string | null {
  if ((name === 'edit_routine' || name === 'edit_program' || name === 'edit_meal') && args.apply === true) return 'applied without showing a preview first';
  return null;
}
