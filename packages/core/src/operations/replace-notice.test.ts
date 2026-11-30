import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import type { StudioProject } from '../project';

/**
 * The success notice an operation gives, carried on its result: a replace that drops a column
 * nothing uses succeeds and says so, and a replace that drops nothing says nothing.
 */

/** Row identities 1, 2 and on, so whole projects can be compared. */
function counter(): () => string {
  let id = 0;
  return () => String(++id);
}

/** A pasted table charted as Lines of value by year, so Note is read by nothing. */
function lineOfValues(): StudioProject {
  const table = tableProject(importDelimited('year,value,Note\n2019,1,a\n2020,2,b', counter()));
  const assignment = { labels: ['year'], values: ['value'] };
  const charted = run(table, 'chartType.choose', { type: 'line', assignment });
  if (!charted.ok) throw new Error(charted.message);
  return charted.project;
}

describe('the notice on a successful operation', () => {
  it('names a column a replace dropped because nothing used it', () => {
    const imported = importDelimited('year,value\n2021,3\n2022,4', counter());
    const replaced = run(lineOfValues(), 'data.replaceData', { imported, mapping: {} });
    if (!replaced.ok) throw new Error(replaced.message);
    expect(replaced.label).toBe('Replace data');
    expect(replaced.notice).toBe('Note was not in the new data and was removed.');
    expect(replaced.project.source.map(({ _rowId: _id, ...row }) => row)).toEqual([
      { year: '2021', value: 3 },
      { year: '2022', value: 4 },
    ]);
  });

  it('keeps the dropped column’s settings but removes it from the source fields and columns', () => {
    const imported = importDelimited('year,value\n2021,3\n2022,4', counter());
    const before = lineOfValues();
    const replaced = run(before, 'data.replaceData', { imported, mapping: {} });
    if (!replaced.ok) throw new Error(replaced.message);
    expect(replaced.project.columns?.Note).toEqual(before.columns?.Note);
    expect(replaced.project.columns?.Note).toBeDefined();
    expect(Object.keys(replaced.project.sourceFields ?? {}).sort()).toEqual([
      '_rowId',
      'value',
      'year',
    ]);
    expect(replaced.project.sourceColumns?.map(({ key }) => key)).toEqual(['year', 'value']);
  });

  it('gives no notice for a replace whose headers all match', () => {
    const imported = importDelimited('year,value,Note\n2021,3,c', counter());
    const replaced = run(lineOfValues(), 'data.replaceData', { imported, mapping: {} });
    expect(replaced).toMatchObject({ ok: true, label: 'Replace data' });
    expect(replaced.ok && replaced.notice).toBeUndefined();
  });
});
