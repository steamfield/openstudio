/** Verifies the weekly limit meter's percentage in Node. */
import { describe, expect, it } from 'vitest';
import { limitPercent } from './usage-report';

describe('limitPercent', () => {
  it.each([
    ['nothing spent', 0, 0.5, 0],
    ['part of the limit spent', 0.25, 0.5, 50],
    ['a fraction that rounds up', 0.2, 0.3, 67],
    ['a fraction that rounds down', 0.1, 0.3, 33],
    ['exactly the limit spent', 0.5, 0.5, 100],
    ['more than the limit spent', 0.9, 0.5, 100],
  ])('is %s: %s of %s gives %s', (_name, spent, limit, percent) => {
    expect(limitPercent(spent, limit)).toBe(percent);
  });

  it.each([
    ['nothing spent', 0],
    ['some spent', 0.45],
  ])('treats a limit of 0 with %s as exhausted', (_name, spent) => {
    expect(limitPercent(spent, 0)).toBe(100);
  });
});
