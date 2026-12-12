import { describe, expect, it } from 'vitest';
import { counter } from '../../test/fixtures/broken-recipe';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { parseProject, serializeProject } from '../project';

/** Opening a saved file checks its header-row and swap state. */

/** A saved table whose `sourceReading` is `reading`, as text. */
function savedWith(reading: unknown): string {
  const project = tableProject(importDelimited('year,value\n2019,1\n2020,2', counter('r')));
  return serializeProject({ ...project, sourceReading: reading as never });
}

describe('opening a file with a source reading', () => {
  it('keeps a valid reading', () => {
    const reading = { headerRow: false, transposed: true };
    expect(parseProject(savedWith(reading)).sourceReading).toEqual(reading);
  });

  it.each([
    ['a missing flag', { headerRow: false }],
    ['a flag that is not true or false', { headerRow: 'no', transposed: false }],
    ['a value that is not an object', true],
  ])('refuses %s with the source reading sentence', (_case, reading) => {
    expect(() => parseProject(savedWith(reading))).toThrow(
      'The source reading settings are invalid.',
    );
  });
});
