import { describe, expect, it } from 'vitest';

import { restPill } from '../format-rest';

describe('restPill', () => {
  it('a rest time not read yet is a dash, never "Off"', () => {
    expect(restPill(null)).toEqual({ text: '–', label: 'Rest timer, still loading. Activate to set.' });
  });
  it('0 is Off, because the person chose it', () => {
    expect(restPill(0)).toEqual({ text: 'Off', label: 'Rest timer off. Activate to set.' });
  });
  it('shows the time', () => {
    expect(restPill(90)).toEqual({ text: '1:30', label: 'Rest timer, 90 seconds. Activate to change.' });
  });
});
