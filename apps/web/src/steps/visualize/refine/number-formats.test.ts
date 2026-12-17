import { newChartFromText } from '@openstudio/core/new-chart';
import { describe, expect, it } from 'vitest';
import { AUTOMATIC, formatOption, numberFormatOptions, toFormat } from './number-formats';

const presets = [
  'Automatic',
  'Whole numbers',
  'Two decimals',
  'Percent (fraction times 100)',
  'Percentage values (0–100)',
  'US dollars',
  'Compact',
];

describe('number formats', () => {
  it('keeps the percent suffix separate from plain decimal formatting', () => {
    expect(
      numberFormatOptions().find((option) => option.label.startsWith('Percentage values'))?.value,
    ).toBe('.1f%');
    expect(numberFormatOptions('.1f')[0]).toEqual({ value: '.1f', label: 'Custom · .1f' });
  });

  it('keeps the prototype order with the renamed percent labels', () => {
    expect(numberFormatOptions().map((option) => option.label)).toEqual(presets);
  });

  it('adds an authored format first as a custom option', () => {
    const options = numberFormatOptions('.2s');
    expect(options[0]).toEqual({ value: '.2s', label: 'Custom · .2s' });
    expect(options.slice(1).map((option) => option.label)).toEqual(presets);
  });

  it('adds no custom option for a preset or no format', () => {
    expect(numberFormatOptions('$,.0f')).toHaveLength(presets.length);
    expect(numberFormatOptions(undefined)).toHaveLength(presets.length);
  });

  it('writes no format as Automatic and reads it back as undefined', () => {
    expect(toFormat(AUTOMATIC)).toBeUndefined();
    expect(toFormat(',.0f')).toBe(',.0f');
    expect(formatOption(undefined)).toBe(AUTOMATIC);
    expect(toFormat(formatOption('.1%'))).toBe('.1%');
  });
});

it('shows a real percentage on both scales alongside the authored decimal example', () => {
  const { spec } = newChartFromText('Branch,Rate\nEast,92%\nWest,88%');
  const options = numberFormatOptions('.1f', { spec, field: 'Rate' });
  expect(options.map((option) => [option.value, option.meta])).toEqual([
    ['.1f', '92.0'],
    [AUTOMATIC, '92'],
    [',.0f', '92'],
    [',.2f', '92.00'],
    ['.1%', '9200.0%'],
    ['.1f%', '92.0%'],
    ['$,.0f', '$92'],
    ['.3~s', '92'],
  ]);
});
