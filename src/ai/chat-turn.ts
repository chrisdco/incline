import { PHOTO_EARLIER } from '@/contracts/ai/images';
import type { ChatErrorCode, ChatMessageRecord, ChatPart, ContextPart, Json, ModelMessage, RunFinish, SourcePart } from '@/contracts/ai/chat';
import { findTool } from '@/contracts/ai/chat-tools';
import { textOf } from '@/contracts/ai/chat';
import type { AiDataCategory } from '@/contracts/ai/data-use';

import type { AiFailure } from './types';
import { limitReachedText, parseQuota } from '@/contracts/ai/usage';

/**
 * Pure pieces of one Ask turn: the system prompt, the history the model sees,
 * the sources shown under an answer and what goes in "AI data use". Kept out
 * of the hook so they're unit-tested and shared by future surfaces.
 */
export { CHAT_PROMPT_VERSION, HISTORY_MESSAGES, buildChatSystem, sourceLabel, type ChatPromptContext } from '@/contracts/ai/prompt';
import { HISTORY_MESSAGES, sourceLabel } from '@/contracts/ai/prompt';
import type { AnswerCard, TrendCard } from '@/contracts/ai/answer-card';

export type { AnswerCard, TrendCard } from '@/contracts/ai/answer-card';

function str(v: Json | undefined): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

const ABOUT_NOUN: Record<ContextPart['kind'], string> = {
  exercise: 'exercise',
  workout: 'logged workout',
  routine: 'routine',
  insight: 'insight from the Ask screen',
  screen: 'app screen',
};

/** The attached thing, if any, on a user turn. */
export function aboutOf(parts: readonly ChatPart[]): ContextPart | null {
  return parts.find((p): p is ContextPart => p.type === 'context') ?? null;
}

/**
 * What the model sees for a user turn: an "Ask about this" attachment
 * becomes one bracketed line naming the thing (a pointer, not data; the
 * model reads the numbers with its tools), then the question. The label is
 * user data, quoted and trimmed so it can't pose as an instruction.
 */
export function userContentFor(parts: readonly ChatPart[]): string {
  const text = textOf(parts).trim();
  const about = aboutOf(parts);
  if (!about) return text;
  const label = about.label.replace(/["[\]\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  const ref = about.ref && /^[\w-]{1,40}$/.test(about.ref) ? ` (id ${about.ref})` : '';
  // One short line, no data: lets get_help answer "here" questions.
  if (about.kind === 'screen') return `[Asked from the ${label} screen]\n${text}`;
  return `[About this ${ABOUT_NOUN[about.kind]}: "${label}"${ref}]\n${text}`;
}

/** Stored messages → what the model sees: user and assistant text only, last N. */
export function historyFor(messages: readonly ChatMessageRecord[], limit = HISTORY_MESSAGES): ModelMessage[] {
  const out: ModelMessage[] = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    const hadPhoto = m.role === 'user' && m.parts.some((p) => p.type === 'image');
    const text = [m.role === 'user' ? userContentFor(m.parts) : textOf(m.parts), hadPhoto ? PHOTO_EARLIER : ''].filter(Boolean).join('\n').trim();
    if (!text) continue;
    out.push(m.role === 'user' ? { role: 'user', content: text } : { role: 'assistant', content: text });
  }
  return out.slice(-limit);
}

/** Proposals are cards, not reads: no source chip, no "Looked at" line. */
const isProposeTool = (name: string) => findTool(name)?.kind === 'propose';

export function sourcesFor(parts: readonly ChatPart[]): SourcePart[] {
  const seen = new Set<string>();
  const out: SourcePart[] = [];
  for (const p of parts) {
    if (p.type !== 'tool_result' || p.isError || isProposeTool(p.name)) continue;
    const label = sourceLabel(p.name, p.result);
    if (seen.has(label)) continue;
    seen.add(label);
    out.push({ type: 'source', kind: 'tool', label, ref: p.name });
  }
  return out;
}

/** What left the device: the question, the prompt's profile bits and whatever the tools read. */
export function categoriesFor(parts: readonly ChatPart[], extra: readonly AiDataCategory[] = []): AiDataCategory[] {
  const cats = new Set<AiDataCategory>(['message', 'profile', ...extra]);
  for (const p of parts) {
    if (p.type !== 'tool_call') continue;
    for (const c of findTool(p.name)?.dataCategories ?? []) cats.add(c);
  }
  return [...cats];
}

const CODE_TO_FAILURE: Partial<Record<ChatErrorCode, AiFailure>> = {
  disabled: 'disabled',
  consent: 'consent',
  offline: 'offline',
  rate_limited: 'rate_limited',
  quota: 'rate_limited',
  timeout: 'timeout',
  bad_response: 'invalid_output',
  unavailable: 'unavailable',
  cancelled: 'cancelled',
};

export function outcomeOf(finish: RunFinish, code?: ChatErrorCode): 'ok' | AiFailure {
  if (finish === 'stop' || finish === 'step_cap') return 'ok';
  if (finish === 'cancelled') return 'cancelled';
  return (code && CODE_TO_FAILURE[code]) ?? 'error';
}

/** User-facing line for a turn that failed before any answer. */
export function chatErrorText(code: ChatErrorCode | 'consent' | 'unavailable' | 'disabled' | 'off', message = ''): string {
  switch (code) {
    case 'quota': {
      const q = parseQuota(message);
      return q ? limitReachedText(q) : "You've used today's Ask allowance.";
    }
    case 'offline':
      return "You're offline. Your question is saved; try again when you're connected.";
    case 'rate_limited':
      return 'Incline AI is busy right now. Try again in a few minutes, or use your own AI key in AI settings.';
    case 'timeout':
      return 'That took too long. Try again.';
    case 'consent':
      return 'Allow an AI provider in AI settings to use Ask.';
    case 'off':
      return 'Turn on AI features in AI settings to use Ask.';
    case 'disabled':
      return 'Ask is turned off right now. Try again later.';
    case 'unavailable':
      return 'Sign in, or add your own AI key in AI settings, to use Ask.';
    case 'no_vision':
      return "Couldn't read the photo: no model that can see images is free right now, or your chosen model can't read photos. Try again later, or ask in words.";
    default:
      return "Couldn't get an answer. Try again.";
  }
}

const obj = (v: Json): Record<string, Json> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Json>) : {});
const arr = (v: Json): Json[] => (Array.isArray(v) ? v : []);
const num = (v: Json | undefined): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** "Looked at 6 Bench Press sessions": what the answer read, said once, after the fact. */
export function readLines(parts: readonly ChatPart[]): string[] {
  const seen = new Set<string>();
  for (const p of parts) {
    if (p.type !== 'tool_result' || p.isError || isProposeTool(p.name)) continue;
    const r = obj(p.result);
    let line: string;
    switch (p.name) {
      case 'get_exercise_history':
        line = `Looked at ${arr(r.sessions).length} ${str(r.exercise) ?? 'exercise'} sessions`;
        break;
      case 'get_personal_records':
        line = `Looked at your records`;
        break;
      case 'get_training_summary':
        line = `Looked at ${typeof r.weeks === 'number' ? r.weeks : 'recent'} weeks of sets`;
        break;
      case 'list_workouts':
        line = `Looked at ${arr(r.workouts).length} workouts`;
        break;
      case 'get_readiness':
        line = 'Looked at your sleep and recovery';
        break;
      case 'get_memory':
        line = 'Checked what you asked me to remember';
        break;
      case 'get_changelog':
        line = "Checked what's new in Incline";
        break;
      case 'get_help':
        line = 'Checked the Incline help';
        break;
      case 'get_progression_review':
        line = `Checked ${arr(r.stalled).length} stalled ${arr(r.stalled).length === 1 ? 'lift' : 'lifts'}`;
        break;
      default:
        line = `Looked at ${sourceLabel(p.name, p.result).toLowerCase()}`;
    }
    seen.add(line);
  }
  return [...seen];
}

/**
 * The e1RM trend from an exercise-history read, oldest first: the numbers
 * come from our tool result, never from the model's text (ASK-UI.md T1).
 */
/** Facts saved this turn by `remember`, for the "Saved to memory · Undo" chip. */
export function savedFactsFor(parts: readonly ChatPart[]): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  for (const p of parts) {
    if (p.type !== 'tool_result' || p.isError || p.name !== 'remember') continue;
    const r = obj(p.result);
    const id = str(r.id);
    const text = str(r.text);
    if (r.saved === true && r.already_known !== true && id && text) out.push({ id, text });
  }
  return out;
}

export function trendCardsFor(parts: readonly ChatPart[]): TrendCard[] {
  const out = new Map<string, TrendCard>();
  for (const p of parts) {
    if (p.type !== 'tool_result' || p.isError || p.name !== 'get_exercise_history') continue;
    const r = obj(p.result);
    const exercise = str(r.exercise);
    const points = arr(r.sessions)
      .map((s) => obj(s).estimated_1rm)
      .filter((v): v is number => typeof v === 'number')
      .reverse();
    if (exercise && points.length >= 2) out.set(exercise, { exercise, unit: str(r.unit) ?? '', points });
  }
  return [...out.values()];
}

/** Rows a card shows at most: a glance, not a table (the answer has the rest). */
const CARD_ROWS = { records: 3, muscles: 6, workouts: 3 } as const;

export function answerCardsFor(parts: readonly ChatPart[]): AnswerCard[] {
  const cards: AnswerCard[] = [];
  const kinds = new Set<AnswerCard['kind']>();
  const add = (c: AnswerCard) => {
    if (c.kind !== 'trend' && kinds.has(c.kind)) return;
    kinds.add(c.kind);
    cards.push(c);
  };
  for (const p of parts) {
    if (p.type !== 'tool_result' || p.isError) continue;
    const r = obj(p.result);
    if (p.name === 'get_exercise_history') {
      for (const t of trendCardsFor([p])) add({ kind: 'trend', ...t });
    } else if (p.name === 'get_personal_records') {
      const rows = arr(r.records)
        .map(obj)
        .flatMap((x) => (str(x.exercise) && typeof x.estimated_1rm === 'number' && x.estimated_1rm > 0 ? [{ exercise: str(x.exercise)!, value: x.estimated_1rm }] : []))
        .slice(0, CARD_ROWS.records);
      if (rows.length) add({ kind: 'records', unit: str(r.unit) ?? '', rows });
    } else if (p.name === 'get_training_summary') {
      const rows = Object.entries(obj(r.sets_per_muscle_per_week))
        .flatMap(([muscle, v]) => {
          const average = obj(v).average;
          return typeof average === 'number' && average > 0 ? [{ muscle, average }] : [];
        })
        .sort((a, b) => b.average - a.average)
        .slice(0, CARD_ROWS.muscles);
      if (rows.length) add({ kind: 'muscles', weeks: typeof r.weeks === 'number' ? r.weeks : 4, rows });
    } else if (p.name === 'list_workouts') {
      const rows = arr(r.workouts)
        .map(obj)
        .flatMap((w) =>
          str(w.id) && str(w.date)
            ? [{ id: str(w.id)!, name: str(w.name) || 'Workout', date: str(w.date)!, minutes: num(w.minutes), sets: num(w.completed_sets) }]
            : [],
        )
        .slice(0, CARD_ROWS.workouts);
      if (rows.length) add({ kind: 'workouts', unit: str(r.unit) ?? '', rows });
    }
  }
  return cards;
}

/** Two follow-ups from what the answer read: tappable next questions, by rules. */
export function followUpsFor(parts: readonly ChatPart[]): string[] {
  const out: string[] = [];
  for (const p of parts) {
    if (p.type !== 'tool_result' || p.isError) continue;
    const r = obj(p.result);
    if (p.name === 'get_exercise_history' && str(r.exercise)) {
      out.push(`What should I aim for next on ${str(r.exercise)}?`, 'When should I deload?');
    } else if (p.name === 'get_personal_records') {
      out.push('Which lift is improving fastest?');
    } else if (p.name === 'get_training_summary') {
      out.push('Which muscles am I undertraining?', 'How should I split my week?');
    } else if (p.name === 'list_workouts') {
      out.push('How consistent have I been?');
    }
  }
  return [...new Set(out)].slice(0, 2);
}
