/**
 * What kinds of personal data an AI request carries (FOUNDATION-REVIEW G9).
 * Tasks and chat tools declare these; the app records them per call so the
 * user can see what was sent, to whom and when — categories only, never the
 * payload. Shared with the edge functions and incline-mcp.
 */
export const AI_DATA_CATEGORIES = [
  /** Goal, experience, units, equipment — the training profile. */
  'profile',
  /** Logged workouts and sets. */
  'workouts',
  /** Routines, plans and their schedule. */
  'routines',
  /** Personal records and estimated maxes. */
  'records',
  /** Exercise names from the user's library. */
  'exercises',
  /** Derived summaries: volume, trends, coaching insights. */
  'summaries',
  /** Facts the coach remembers (injuries, dislikes, preferences). */
  'memory',
  /** What the user typed to the AI. */
  'message',
  /** A photo the user attached to a question in Ask (sent once, never stored on a server). */
  'photo',
  /** Health platform data (sleep, heart rate, body weight). Never sent without its own consent. */
  'health',
  /** Incline's own release notes (What's new). Not the user's data. */
  'app_info',
] as const;

export type AiDataCategory = (typeof AI_DATA_CATEGORIES)[number];

export const AI_DATA_CATEGORY_LABEL: Record<AiDataCategory, string> = {
  profile: 'Training profile',
  workouts: 'Workouts',
  routines: 'Routines and plans',
  records: 'Personal records',
  exercises: 'Exercise names',
  summaries: 'Training summaries',
  memory: 'Coach memory',
  message: 'Your message',
  photo: 'Your photo',
  health: 'Health data',
  app_info: 'App notes and help',
};

/**
 * Model + token metadata a provider reports for one call. The gateway returns
 * it as `meta` beside `output`; OpenAI-compatible hosts return `usage`.
 */
export interface AiUsage {
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
}

/** Reads `{ model, usage: { prompt_tokens, completion_tokens } }` (OpenAI shape). Never throws. */
export function usageFromCompletion(data: unknown, fallbackModel?: string): AiUsage {
  const d = (data && typeof data === 'object' ? data : {}) as {
    model?: unknown;
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  };
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);
  return {
    model: typeof d.model === 'string' && d.model ? d.model.slice(0, 120) : fallbackModel,
    inputTokens: num(d.usage?.prompt_tokens),
    outputTokens: num(d.usage?.completion_tokens),
  };
}

/** Sums usage across retries; the last model that answered wins. */
export function addUsage(a: AiUsage | undefined, b: AiUsage): AiUsage {
  const plus = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0));
  return {
    model: b.model ?? a?.model,
    inputTokens: plus(a?.inputTokens, b.inputTokens),
    outputTokens: plus(a?.outputTokens, b.outputTokens),
  };
}
