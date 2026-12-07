import { describe, expect, it } from 'vitest';
import { HELP, SCREENS, helpScreenOf, isScreenId, screenForPath, searchHelp, shapeHelp } from '@/contracts/help/help';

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
