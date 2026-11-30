import { revenueSpec } from '@openstudio/core/samples/patterns';
import { describe, expect, it } from 'vitest';
import { fieldOptions, fromOption, NONE, toOption, withNone } from './field-options';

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

  it('keeps fields named like the no-field value apart from it', () => {
    const names = ['__none__', '___none__', 'revenue'];
    const options = withNone(
      names.map((name) => ({ value: name, label: name })),
      'One color',
    );
    expect(options.map((option) => option.label)).toEqual(['One color', ...names]);
    expect(new Set(options.map((option) => option.value)).size).toBe(options.length);
    expect(options.map((option) => fromOption(option.value))).toEqual([undefined, ...names]);
    expect(
      names.map((name) => options.find((option) => option.value === toOption(name))?.label),
    ).toEqual(names);
  });
});
