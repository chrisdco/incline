import { describe, expect, it } from 'vitest';

import { checkFlows, parseFlows, routeOf } from '../../../scripts/flows.mjs';

describe('docs/flows', () => {
  it('names only tests, walks and screens that exist, and misses no screen', () => {
    expect(checkFlows().problems).toEqual([]);
  });

  it('a case without its proof is refused', () => {
    const { problems } = parseFlows('x.md', '# Part\n\n## Flow\n\n- [test] No name\n- [walk] No walk\n- [phone] No date\n- [done] Not a mark\n- [gap] Fine\n');
    expect(problems.map((p) => p.split(': ')[0])).toEqual(['x.md:5', 'x.md:6', 'x.md:7', 'x.md:8']);
  });

  it('knows a screen by the route people read in the code', () => {
    expect(routeOf('(app)/program/edit/[id].tsx')).toBe('/program/edit/[id]');
    expect(routeOf('(app)\\(tabs)\\index.tsx')).toBe('/(tabs)/index');
    expect(routeOf('session/[id].tsx')).toBe('/session/[id]');
    expect(routeOf('index.tsx')).toBe('/');
  });
});
