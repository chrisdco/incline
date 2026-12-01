/**
 * The MCP tool-choice eval (evals/mcp-tools) must cover every tool, so a new
 * tool can't ship without a question that should reach it.
 */
import { describe, expect, it } from 'vitest';

import { TOOLS } from '@/contracts/mcp/tools';
import { ruleBreak, TOOL_FIXTURES } from '../../../evals/mcp-tools/fixtures';

describe('mcp tool-choice fixtures', () => {
  it('cover every tool and name only real ones', () => {
    const names = new Set(TOOLS.map((t) => t.name));
    const expected = new Set(TOOL_FIXTURES.flatMap((f) => f.expect));
    for (const n of names) expect(expected.has(n), `no eval fixture reaches ${n}`).toBe(true);
    for (const n of expected) expect(n === 'none' || names.has(n), `unknown tool ${n}`).toBe(true);
    expect(new Set(TOOL_FIXTURES.map((f) => f.id)).size).toBe(TOOL_FIXTURES.length);
  });

  it('flags an edit applied without a preview', () => {
    expect(ruleBreak('edit_routine', { apply: true })).not.toBeNull();
    expect(ruleBreak('edit_routine', {})).toBeNull();
  });
});
