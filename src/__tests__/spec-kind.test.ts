import { describe, expect, it } from 'vitest';
import { newProject } from '../core/project';
import { chartOf, mapOf, tableOf } from '../core/spec-kind';
import type { SupportedSpec } from '../editor/canvas/Preview';
import { referencePatterns, revenueSpec } from '../samples/patterns';
import { fieldOptions, fromOption, NONE, toOption, withNone } from '../steps/field-options';

function pattern(id: string): SupportedSpec {
  const found = referencePatterns.find((item) => item.id === id);
  if (!found) throw new Error(`No sample ${id}`);
  return newProject(found.spec).spec;
}

const kinds: [string, 'chart' | 'table' | 'map'][] = [
  ['line', 'chart'],
  ['ranking', 'chart'],
  ['composition', 'chart'],
  ['distribution', 'chart'],
  ['change', 'chart'],
  ['map', 'map'],
  ['table', 'table'],
  ['narrative', 'chart'],
];

describe('step specs', () => {
  it('covers every sample', () => {
    expect(kinds.map(([id]) => id).sort()).toEqual(referencePatterns.map((item) => item.id).sort());
  });

  it.each(kinds)('reads the %s sample as a %s', (id, kind) => {
    const spec = pattern(id);
    expect(chartOf(spec)).toBe(kind === 'chart' ? spec : null);
    expect(tableOf(spec)).toBe(kind === 'table' ? spec : null);
    expect(mapOf(spec)).toBe(kind === 'map' ? spec : null);
  });
});

describe('field options', () => {
  it('labels each field by name with the icon of its type', () => {
    expect(
      fieldOptions(revenueSpec.data, revenueSpec.fields, ['revenue', 'year', 'company']),
    ).toEqual([
      { value: 'revenue', label: 'revenue', icon: 'hash' },
      { value: 'year', label: 'year', icon: 'calendar-blank' },
      { value: 'company', label: 'company', icon: 'text-t' },
    ]);
  });

  it('puts the no-field option first', () => {
    const options = withNone([{ value: 'revenue', label: 'revenue' }], 'One color');
    expect(options).toEqual([
      { value: NONE, label: 'One color' },
      { value: 'revenue', label: 'revenue' },
    ]);
  });

  it('never uses an empty option value', () => {
    expect(toOption(undefined)).toBe(NONE);
    expect(toOption('')).toBe(NONE);
    expect(NONE).not.toBe('');
  });

  it('round-trips a missing field through NONE', () => {
    expect(fromOption(toOption(undefined))).toBeUndefined();
    expect(fromOption(toOption(''))).toBeUndefined();
    expect(fromOption(toOption('revenue'))).toBe('revenue');
  });
});
