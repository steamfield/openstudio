/** Date validation accepts complete d3 formats and rejects unknown directives. */
import { expect, test } from 'vitest';
import { isDateFormat } from '../date-format';

test.each(['%b %Y', '%-d %b', '%Y%%', '%Q%%', '%_d %0m'])('accepts the date format %s', (format) =>
  expect(isDateFormat(format)).toBe(true));

test.each([
  '%K%%',
  '%Y %K',
  '%',
  '%%',
  '%%Y',
  'just text',
])('rejects the incomplete or non-date format %s', (format) =>
  expect(isDateFormat(format)).toBe(false));
