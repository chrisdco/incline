import { describe, expect, it } from 'vitest';

import { cleanDecimalInput } from '../decimal-input';

describe('cleanDecimalInput', () => {
  it('drops a space a keyboard adds after the point', () => {
    expect(cleanDecimalInput('70. ')).toBe('70.');
    expect(cleanDecimalInput('70. 5')).toBe('70.5');
  });
  it('treats a comma as the point and keeps only the first one', () => {
    expect(cleanDecimalInput('70,5')).toBe('70.5');
    expect(cleanDecimalInput('70.5.2')).toBe('70.52');
  });
  it('keeps plain numbers and empty input as they are', () => {
    expect(cleanDecimalInput('')).toBe('');
    expect(cleanDecimalInput('85')).toBe('85');
    expect(cleanDecimalInput('.5')).toBe('.5');
  });
  it('drops other characters', () => {
    expect(cleanDecimalInput('-7 0kg')).toBe('70');
  });
});
