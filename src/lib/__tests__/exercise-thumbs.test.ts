import { describe, expect, it } from 'vitest';

import { exerciseThumbUrl } from '../exercise-thumbs';

describe('exerciseThumbUrl', () => {
  it('maps a catalog GIF to its static WebP', () => {
    expect(exerciseThumbUrl('https://cdn.jsdelivr.net/gh/JahelCuadrado/ExerciseGymGifsDB@v1.1.0/abs/air-bike.gif')).toBe(
      'https://cdn.jsdelivr.net/gh/chrisdco/incline@exercise-thumbs-v1/cdn/exercise-thumbs/abs/air-bike.webp',
    );
  });

  it('leaves other images alone', () => {
    expect(exerciseThumbUrl('https://example.com/x.gif')).toBeNull();
    expect(exerciseThumbUrl(null)).toBeNull();
  });
});
