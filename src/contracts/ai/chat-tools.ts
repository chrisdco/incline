/**
 * The chat tool registry contract (AI-CHAT §3.4, §3A.3): one definition per
 * tool, shared by Ask, the in-session sheet, builders and incline-mcp. The
 * read tools are the MCP tools verbatim (same names and schemas) so an answer
 * in Claude and an answer in Ask come from the same capability.
 */
import type { AiDataCategory } from './data-use';
import type { ChatSurface, ToolSpec } from './chat';
import { TOOLS, type ToolDef } from '../mcp/tools';

const ALL_SURFACES: readonly ChatSurface[] = ['chat', 'session', 'builder', 'mcp'];

/** What each MCP read tool returns, for "AI data use" (G9). */
const CATEGORIES: Record<string, readonly AiDataCategory[]> = {
  get_profile: ['profile'],
  list_routines: ['routines'],
  list_programs: ['routines'],
  get_plan_report: ['routines', 'workouts', 'records', 'summaries'],
  get_routine: ['routines', 'exercises'],
  list_workouts: ['workouts'],
  get_workout: ['workouts', 'exercises'],
  get_exercise_history: ['workouts', 'records', 'exercises'],
  get_personal_records: ['records', 'exercises'],
  get_training_summary: ['summaries'],
  get_progression_review: ['workouts', 'records', 'summaries'],
  propose_progression_change: ['workouts', 'exercises'],
  search_exercises: ['exercises'],
  get_memory: ['memory'],
  get_changelog: ['app_info'],
  get_help: ['app_info'],
};

function fromMcp(def: ToolDef): ToolSpec {
  return {
    name: def.name,
    title: def.title,
    description: def.description,
    inputSchema: def.inputSchema,
    kind: def.annotations.readOnlyHint ? 'read' : 'propose',
    surfaces: ALL_SURFACES,
    dataCategories: CATEGORIES[def.name] ?? [],
    version: 1,
  };
}

/**
 * Meals are health data: Ask sends what it reads to its own model providers,
 * which has its own consent ("Use in Ask", HEALTH.md). Until meals are part of
 * that switch, only the app the user connected themselves reads them.
 */
const NOT_IN_ASK: ReadonlySet<string> = new Set(['list_meals']);

/**
 * Read tools available to in-app chat. `create_routine` is MCP-only: in the
 * app, writes are proposals the user applies (propose_* tools, Phase 2).
 */
export const CHAT_READ_TOOLS: readonly ToolSpec[] = TOOLS.filter((t) => t.annotations.readOnlyHint && !NOT_IN_ASK.has(t.name)).map(fromMcp);

/** Max length of a proposed change, in characters: one or two sentences. */
export const MAX_PROPOSAL_CHANGE = 300;

/**
 * Propose tools (AI-CHAT Phase 2): they never write. The device checks the
 * target and returns a proposal; the app shows it as a card the user reviews
 * and applies through the action registry (validated diff, undo).
 */
export const CHAT_PROPOSE_TOOLS: readonly ToolSpec[] = [
  {
    name: 'propose_routine_change',
    title: 'Suggest a routine change',
    description:
      "Suggest a change to one of the user's own routines (from list_routines). Nothing changes: the user sees a card, reviews the exact edit and applies it. Read the routine first. Describe the change in plain words, e.g. \"Add a back-off set of bench at 80% after the top set\".",
    inputSchema: {
      type: 'object',
      properties: {
        routine_id: { type: 'string', description: 'id from list_routines' },
        change: { type: 'string', description: `What to change, one or two sentences (max ${MAX_PROPOSAL_CHANGE} characters)` },
      },
      required: ['routine_id', 'change'],
      additionalProperties: false,
    },
    kind: 'propose',
    surfaces: ['chat'],
    dataCategories: ['routines'],
    version: 1,
    requires: ['get_routine'],
  },
  {
    name: 'propose_program_change',
    title: 'Suggest a plan change',
    description:
      "Suggest a change to one of the user's own plans (programs, from list_programs): which routine on which day, rest days, length. Nothing changes: the user sees a card, reviews the exact edit and applies it. Describe the change in plain words, e.g. \"Move Legs from Wednesday to Saturday in every week\".",
    inputSchema: {
      type: 'object',
      properties: {
        program_id: { type: 'string', description: 'id from list_programs' },
        change: { type: 'string', description: `What to change, one or two sentences (max ${MAX_PROPOSAL_CHANGE} characters)` },
      },
      required: ['program_id', 'change'],
      additionalProperties: false,
    },
    kind: 'propose',
    surfaces: ['chat'],
    dataCategories: ['routines'],
    version: 1,
    requires: ['list_programs'],
  },
  // Same definition as MCP's; in Ask the card applies on device.
  ...TOOLS.filter((t) => t.name === 'propose_progression_change').map((t) => ({ ...fromMcp(t), surfaces: ['chat'] as const, requires: ['get_progression_review'] })),
];

/**
 * Health reads (HEALTH.md): daily aggregates from the phone's health store,
 * offered only when the user turned on "Use in Ask" (G9 health consent).
 * Chat-only: never exposed over MCP.
 */
export const CHAT_HEALTH_TOOLS: readonly ToolSpec[] = [
  {
    name: 'get_readiness',
    title: 'Sleep and recovery today',
    description:
      "Today's recovery from the user's health app: last night's sleep, 7-day average sleep, HRV and resting heart rate against their own 4-week usual, steps today, latest weigh-in, and the readiness rule's suggestion (fresh / ok / tired). Daily totals only. Use for questions about how hard to train today, recovery or sleep.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    kind: 'read',
    surfaces: ['chat'],
    dataCategories: ['health'],
    version: 1,
  },
];

/**
 * Memory writes (AI-CHAT §5). `remember` saves only what the user asked to
 * be remembered, in their words; the reply shows "Saved to memory · Undo".
 * Chat-only: MCP clients read memory (get_memory), never write it.
 * Kind 'propose' keeps it out of answer sources.
 */
export const CHAT_MEMORY_TOOLS: readonly ToolSpec[] = [
  {
    name: 'remember',
    title: 'Remember a fact',
    description:
      'Save one short fact the user explicitly asked you to remember (e.g. "remember my left knee hurts on deep squats"). Only when they ask; never infer. One fact per call, in their words, under 200 characters. Kinds: goal, constraint (injuries, limits), preference, equipment, schedule, other.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['goal', 'constraint', 'preference', 'equipment', 'schedule', 'other'] },
        text: { type: 'string', description: 'The fact, max 200 characters' },
      },
      required: ['kind', 'text'],
      additionalProperties: false,
    },
    kind: 'propose',
    surfaces: ['chat'],
    dataCategories: ['memory'],
    version: 1,
  },
];

/** Everything in-app chat may call: reads, health reads, memory, then proposals. */
export const CHAT_TOOLS: readonly ToolSpec[] = [...CHAT_READ_TOOLS, ...CHAT_HEALTH_TOOLS, ...CHAT_MEMORY_TOOLS, ...CHAT_PROPOSE_TOOLS];

export function chatToolsFor(surface: ChatSurface, tools: readonly ToolSpec[] = CHAT_READ_TOOLS): ToolSpec[] {
  return tools.filter((t) => t.surfaces.includes(surface));
}

export function findTool(name: string, tools: readonly ToolSpec[] = CHAT_TOOLS): ToolSpec | undefined {
  return tools.find((t) => t.name === name);
}
