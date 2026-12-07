import { describe, expect, it } from 'vitest';
import { HELP, SCREENS, helpMissesIn, helpMissWords, helpScreenOf, isScreenId, screenForPath, searchHelp, shapeHelp } from '@/contracts/help/help';

describe('app help (get_help)', () => {
  it('every entry points at a real, openable screen', () => {
    for (const h of HELP) {
      if (!h.screen) continue;
      expect(isScreenId(h.screen), h.id).toBe(true);
      expect(SCREENS[h.screen].href, h.id).not.toBe('');
    }
  });

  it('answers stay short (they go into the model context)', () => {
    for (const h of HELP) expect(h.a.length, h.id).toBeLessThanOrEqual(220);
  });

  it.each([
    ['how do I import my hevy workouts', 'import'],
    ['where can I change kg to lbs', 'units'],
    ['turn on dark mode', 'dark'],
    ['how to connect claude', 'connect-claude'],
    ['can I export my data as csv', 'export'],
    ['swap an exercise mid workout', 'replace'],
    ['change rest timer length', 'rest'],
  ])('%s → %s', (q, id) => {
    expect(searchHelp(q)[0]?.id).toBe(id);
  });

  it('returns at most 3, and nothing for off-topic questions', () => {
    expect(searchHelp('workout data settings account').length).toBeLessThanOrEqual(3);
    expect(searchHelp('what is the capital of france')).toEqual([]);
    expect(shapeHelp('what is the capital of france').note).toMatch(/don't know/);
  });

  it('carries the web path only when the web app has the screen', () => {
    const imp = shapeHelp('import from strong').answers[0]!;
    expect(imp).toMatchObject({ screen: 'import', web: '/import' });
    const units = shapeHelp('kg or lb').answers[0]!;
    expect(units.screen).toBe('settings');
  });

  it('maps pathnames to screens', () => {
    expect(screenForPath('/')).toBe('home');
    expect(screenForPath('/settings')).toBe('settings');
    expect(screenForPath('/template/42')).toBe('routine');
    expect(screenForPath('/chat/abc')).toBe('chat');
    expect(screenForPath('/nowhere')).toBeNull();
  });
});

describe('Open button from a get_help result', () => {
  it('is the best answer’s openable screen, or nothing', () => {
    expect(helpScreenOf('get_help', shapeHelp('import from hevy'))).toBe('import');
    expect(helpScreenOf('get_help', shapeHelp('capital of france'))).toBeNull();
    expect(helpScreenOf('get_help', { answers: [{ screen: 'routine' }] })).toBeNull();
    expect(helpScreenOf('get_help', { answers: [{ screen: '/(app)/evil' }] })).toBeNull();
    expect(helpScreenOf('get_routine', shapeHelp('import from hevy'))).toBeNull();
    expect(helpScreenOf('get_help', null)).toBeNull();
  });
});

describe('help precision (from live checks)', () => {
  it('drops weak extras next to a strong match', () => {
    expect(searchHelp('how do I move my workouts over from Hevy?').map((h) => h.id)).toEqual(['import']);
    expect(searchHelp('turn off the sound when rest ends').map((h) => h.id)).toEqual(['rest']);
  });

  it('links web only where the web screen has the setting', () => {
    expect(shapeHelp('change the rest timer').answers[0]).not.toHaveProperty('web');
    expect(shapeHelp('switch kg to lb').answers[0]).toMatchObject({ screen: 'settings', web: '/settings' });
  });
});

describe('help misses (owner list)', () => {
  const miss = '<tool_data>' + JSON.stringify(shapeHelp('how do I add a superset?')) + '</tool_data>';
  const hit = '<tool_data>' + JSON.stringify(shapeHelp('import from hevy')) + '</tool_data>';
  const call = (id: string, name = 'get_help') => ({ id, type: 'function', function: { name, arguments: '{}' } });

  it('keeps words only', () => {
    expect(helpMissWords('How do I add a superset, John?')).toBe('add superset john');
    expect(helpMissWords('how do I')).toBeNull();
  });

  it('finds misses in the newest step only, once', () => {
    const step = [
      { role: 'user', content: 'how do I add a superset?' },
      { role: 'assistant', content: '', tool_calls: [call('a'), call('b', 'get_profile')] },
      { role: 'tool', tool_call_id: 'a', content: miss },
      { role: 'tool', tool_call_id: 'b', content: '<tool_data>{"answers":[],"query":"x y"}</tool_data>' },
    ];
    expect(helpMissesIn(step)).toEqual(['add superset']);
    // The final answer's request: the miss is no longer the newest step.
    expect(helpMissesIn([...step, { role: 'assistant', content: 'Not sure.' }, { role: 'user', content: 'ok' }])).toEqual([]);
  });

  it('ignores hits and junk', () => {
    expect(helpMissesIn([{ role: 'assistant', content: '', tool_calls: [call('a')] }, { role: 'tool', tool_call_id: 'a', content: hit }])).toEqual([]);
    expect(helpMissesIn([{ role: 'assistant', content: '', tool_calls: [call('a')] }, { role: 'tool', tool_call_id: 'a', content: '<tool_data>{"answ' }])).toEqual([]);
    expect(helpMissesIn([{ role: 'user', content: 'hi' }])).toEqual([]);
  });
});
