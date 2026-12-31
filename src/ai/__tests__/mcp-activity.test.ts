/**
 * MCP activity + undo contract: what Settings → Connected AI shows, and the
 * rules that keep undo from overwriting a later edit.
 */
import { describe, expect, it } from 'vitest';

import { activityTitle, canUndo, capabilityGroups, changedSince, planRestore, RECORDED_TOOLS } from '@/contracts/mcp/activity';
import { TOOLS } from '@/contracts/mcp/tools';

describe('changedSince', () => {
  const at = '2026-12-01T10:00:00.000Z';
  it("ignores the AI's own stamp and older ones", () => {
    expect(changedSince(at, [at, '2026-11-30T09:00:00.000Z', null, undefined])).toBe(false);
  });
  it('catches any later write', () => {
    expect(changedSince(at, [at, '2026-12-01T10:00:00.001Z'])).toBe(true);
  });
  it('refuses on an unreadable stamp rather than guess', () => {
    expect(changedSince('nope', [])).toBe(true);
  });
});

describe('planRestore', () => {
  it('brings back every snapshot row and removes rows the AI added', () => {
    const plan = planRestore([{ id: 'a' }, { id: 'b' }], ['a', 'c']);
    expect(plan.restore.map((r) => r.id)).toEqual(['a', 'b']);
    expect(plan.removeIds).toEqual(['c']);
  });
});

describe('activity copy', () => {
  it('titles and undo state', () => {
    expect(activityTitle({ client: 'Claude Code', tool: 'edit_routine', target_name: 'Legs' })).toBe('Claude Code changed the routine Legs');
    expect(canUndo({ tool: 'create_routine', undone_at: null })).toBe(true);
    expect(canUndo({ tool: 'create_routine', undone_at: '2026-12-01' })).toBe(false);
    expect(canUndo({ tool: 'propose_progression_change', undone_at: null })).toBe(false);
  });
});

describe('capabilityGroups', () => {
  it('covers every tool exactly once and puts recorded edits under Change', () => {
    const groups = capabilityGroups();
    const names = groups.flatMap((g) => g.tools.map((t) => t.name));
    expect(names.sort()).toEqual(TOOLS.map((t) => t.name).sort());
    const change = groups.find((g) => g.key === 'change')!.tools.map((t) => t.name);
    for (const t of RECORDED_TOOLS.filter((n) => n !== 'create_routine' && n !== 'log_meal')) expect(change).toContain(t);
  });
});
