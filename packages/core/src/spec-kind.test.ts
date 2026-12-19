import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../samples/patterns';
import { newProject } from './project';
import { chartOf, mapOf, type SupportedSpec, tableOf } from './spec-kind';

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
  ['relationship', 'chart'],
  ['small-multiples', 'chart'],
  ['record', 'chart'],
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
