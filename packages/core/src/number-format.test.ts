/** Number format builder inputs and authored custom formats. */
import { expect, test } from 'vitest';
import {
  decimalsIn,
  isNumberFormat,
  type NumberFormatFields,
  numberFormatOf,
  parseNumberFormat,
} from './number-format';

const builderRows: [string, NumberFormatFields][] = [
  [',.1f', { decimals: 1, thousands: true, percent: false }],
  ['.0%', { decimals: 0, thousands: false, percent: true }],
  [',.2%', { decimals: 2, thousands: true, percent: true }],
  ['.3f', { decimals: 3, thousands: false, percent: false }],
];
test.each(builderRows)('reads builder format %s', (format, fields) => {
  expect(parseNumberFormat(format)).toEqual(fields);
});
test.each([
  '',
  '~s',
  '.3~s',
  '$,.0f',
  ',d',
  'e',
  '0.0%',
  '.1%%',
])('keeps %s as custom', (format) => {
  expect(parseNumberFormat(format)).toEqual({ custom: format });
});
test.each<[NumberFormatFields, string]>([
  [{ decimals: 1, thousands: true, percent: false }, ',.1f'],
  [{ decimals: 0, thousands: false, percent: true }, '.0%'],
  [{ custom: '~s' }, '~s'],
])('writes builder fields %j', (fields, format) => {
  expect(numberFormatOf(fields)).toBe(format);
});
test.each(builderRows)('round trips builder format %s', (_, fields) => {
  expect(parseNumberFormat(numberFormatOf(fields))).toEqual(fields);
});
test.each([
  ',.1f',
  '~s',
  '$,.0f',
  '0.0%',
  'percent',
  'currency',
])('accepts number format %s', (format) => {
  expect(isNumberFormat(format)).toBe(true);
});
test.each(['abc', '.1%%', ',.1f bn', ''])('rejects number format %s', (format) => {
  expect(isNumberFormat(format)).toBe(false);
});
test.each([
  [[280, 386.5, 5.25], 2],
  [[], 0],
  [[0.1234567], 6],
  [[1e21], 0],
] as const)('reads data precision for %j', (values, places) => {
  expect(decimalsIn(values)).toBe(places);
});
