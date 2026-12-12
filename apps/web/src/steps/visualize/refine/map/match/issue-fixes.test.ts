/**
 * Which of Sum and Average the Match section offers first for a value column. The wiring from a
 * table's cells through format inference to the buttons is `match-places-report.browser.test.tsx`.
 */

import { describe, expect, it } from 'vitest';
import { combineOrder } from './issue-fixes';

describe('combineOrder', () => {
  it.each([
    { measure: 'Unemployment rate', percent: false },
    { measure: 'Deaths per 100k', percent: false },
    { measure: 'Percent_insured', percent: false },
    { measure: 'Turnout (%)', percent: false },
    { measure: 'Unemployed', percent: true },
  ])('offers Average first for $measure (read as percents: $percent)', ({ measure, percent }) => {
    expect(combineOrder(measure, percent)).toEqual(['mean', 'sum']);
  });

  it.each([
    { measure: 'Generated', percent: false },
    { measure: 'Supervisors', percent: false },
    { measure: undefined, percent: false },
  ])('keeps Sum first for $measure, with no rate word as a whole word', ({ measure, percent }) => {
    expect(combineOrder(measure, percent)).toEqual(['sum', 'mean']);
  });
});
