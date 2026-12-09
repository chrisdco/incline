import { describe, expect, it } from 'vitest';

import { wavePath } from '@/lib/wave-path';

describe('wavePath', () => {
  it('starts at the midline and ends exactly at the width', () => {
    const d = wavePath(30);
    expect(d.startsWith('M0 3 Q2 1 4 3')).toBe(true);
    expect(d.endsWith('T30 3')).toBe(true);
  });
  it('draws one curve for a tiny width', () => {
    expect(wavePath(4)).toBe('M0 3 Q2 1 4 3');
  });
});
