/**
 * What AI apps did to the user's data over MCP, and how to undo it. One
 * contract for the server (incline-mcp records and undoes), the web and the
 * app (Settings → Connected AI render it), so every surface says the same.
 *
 * Every write tool that changes data records an activity row with a snapshot
 * of what it replaced. Undo restores that snapshot through the same synced
 * rows, unless something changed the routine or program after the AI did:
 * then undo refuses and says why, so a later edit (yours, on any device) is
 * never silently overwritten.
 */
import { TOOLS, type ToolDef } from './tools';

/** Tools that change stored data and are recorded with a snapshot. */
export const RECORDED_TOOLS = ['create_routine', 'edit_routine', 'edit_program', 'log_meal', 'edit_meal'] as const;
export type RecordedTool = (typeof RECORDED_TOOLS)[number];

export const isRecordedTool = (name: string): name is RecordedTool => (RECORDED_TOOLS as readonly string[]).includes(name);

export type ActivityTarget = 'routine' | 'program' | 'meal';

/** A row as the server lists it (GET /activity). */
export interface ActivityItem {
  id: string;
  client: string;
  tool: string;
  target_kind: ActivityTarget;
  target_id: string;
  target_name: string;
  changes: string[];
  created_at: string;
  undone_at: string | null;
}

const VERB: Record<RecordedTool, string> = {
  create_routine: 'created the routine',
  edit_routine: 'changed the routine',
  edit_program: 'changed the program',
  log_meal: 'logged',
  edit_meal: 'changed the meal',
};

/** "Claude Code changed the routine Leg + shoulder". */
export function activityTitle(a: Pick<ActivityItem, 'client' | 'tool' | 'target_name'>): string {
  const verb = isRecordedTool(a.tool) ? VERB[a.tool] : 'changed';
  return `${a.client} ${verb} ${a.target_name}`;
}

export function canUndo(a: Pick<ActivityItem, 'tool' | 'undone_at'>): boolean {
  return isRecordedTool(a.tool) && !a.undone_at;
}

/** Why an undo was refused, in the user's words. */
export const UNDO_ERRORS = {
  changed_since: 'It was changed again after that, so undoing would lose the newer edit. Change it by hand instead.',
  gone: 'It was deleted since.',
  already: 'Already undone.',
  failed: "Couldn't undo. Try again.",
} as const;
export type UndoError = keyof typeof UNDO_ERRORS;

/**
 * True when anything in the target was written after the AI's write. The AI's
 * own write stamps exactly `appliedAt`, so only later writes count.
 */
export function changedSince(appliedAt: string, stamps: readonly (string | null | undefined)[]): boolean {
  const at = Date.parse(appliedAt);
  if (!Number.isFinite(at)) return true;
  return stamps.some((s) => typeof s === 'string' && Date.parse(s) > at);
}

/**
 * Rows to put back and rows to remove so the target matches its snapshot:
 * every snapshot row comes back (undeleted), every live row that wasn't in
 * the snapshot (added by the AI) goes.
 */
export function planRestore<T extends { id: string }>(snapshot: readonly T[], liveIds: readonly string[]): { restore: T[]; removeIds: string[] } {
  const keep = new Set(snapshot.map((r) => r.id));
  return { restore: [...snapshot], removeIds: liveIds.filter((id) => !keep.has(id)) };
}

/** What AI apps can do, grouped for Settings: reads, additions, changes. */
export interface CapabilityGroup {
  key: 'read' | 'add' | 'change';
  title: string;
  note: string;
  tools: { name: string; title: string }[];
}

export function capabilityGroups(tools: readonly ToolDef[] = TOOLS): CapabilityGroup[] {
  const pick = (f: (t: ToolDef) => boolean) => tools.filter(f).map((t) => ({ name: t.name, title: t.title }));
  return [
    {
      key: 'read',
      title: 'Read',
      note: 'Your workouts, records, routines, programs, weekly volume and the meals you logged from Claude.',
      tools: pick((t) => t.annotations.readOnlyHint),
    },
    {
      key: 'add',
      title: 'Add or suggest',
      note: 'New routines, meals you ate, and fixes sent to your phone for you to apply.',
      tools: pick((t) => !t.annotations.readOnlyHint && !t.annotations.destructiveHint),
    },
    {
      key: 'change',
      title: 'Change (after showing you a preview)',
      note: 'Edit your routines, programs and meals. Every change is listed below and can be undone.',
      tools: pick((t) => !t.annotations.readOnlyHint && t.annotations.destructiveHint === true),
    },
  ];
}

/** Token scopes a user can pick when connecting an app. */
export const TOKEN_SCOPES = {
  read: ['read'],
  write: ['read', 'write'],
} as const;
export type TokenAccess = keyof typeof TOKEN_SCOPES;

export const TOKEN_ACCESS_COPY: Record<TokenAccess, { label: string; detail: string }> = {
  write: { label: 'Read and change', detail: 'Reads your training, adds routines and meals, and edits them after you agree to a preview.' },
  read: { label: 'Read only', detail: 'Reads your training. Can’t add or change anything.' },
};

export function tokenAccessOf(scopes: readonly string[] | null | undefined): TokenAccess {
  return scopes?.includes('write') ? 'write' : 'read';
}

/** Apps the connect screens offer as a label (any name works server-side). */
export const MCP_CLIENTS = ['Claude Code', 'Claude Desktop', 'Cursor', 'Other'] as const;

/** The one-line setup for Claude Code; other clients take the URL + header. */
export function claudeCodeCommand(serverUrl: string, token: string): string {
  return `claude mcp add --transport http incline ${serverUrl} --header "Authorization: Bearer ${token}"`;
}

export function setupText(serverUrl: string, token: string): string {
  return `${claudeCodeCommand(serverUrl, token)}\n\nServer: ${serverUrl}\nHeader: Authorization: Bearer ${token}`;
}
