/** Rate-like headings and percent formats call for an explanation of pooling. */
import { describe, expect, it } from 'vitest';
import { needsPoolingAdvice } from './issue-fixes';

describe('needsPoolingAdvice', () => {
  it.each([
    { measure: 'Unemployment rate', percent: false },
    { measure: 'Deaths per 100k', percent: false },
    { measure: 'Percent_insured', percent: false },
    { measure: 'Turnout (%)', percent: false },
    { measure: 'Unemployed', percent: true },
  ])('explains pooling for $measure (read as percents: $percent)', ({ measure, percent }) => {
    expect(needsPoolingAdvice(measure, percent)).toBe(true);
  });

  it.each([
    { measure: 'Generated', percent: false },
    { measure: 'Supervisors', percent: false },
    { measure: undefined, percent: false },
  ])(
    'omits pooling advice for $measure, with no rate word as a whole word',
    ({ measure, percent }) => {
      expect(needsPoolingAdvice(measure, percent)).toBe(false);
    },
  );
});
