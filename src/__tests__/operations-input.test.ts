import { describe, expect, it } from 'vitest';
import type { OperationName } from '../core/operations/types';
import { newProject } from '../core/project';
import { revenueSpec } from '../samples/patterns';
import { run } from '../test/fixtures/operation-assertions';

/**
 * Every area reads input the same way: an object is a plain object, an
 * optional field may be absent or undefined, and a refusal names the field by
 * its full path.
 */

const project = newProject(revenueSpec);
const imported = { rows: [], key: 'id', fields: { Year: 'currency' } };

class Roles {
  x = 'year';
  y = 'revenue';
  series = '';
  end = '';
}

describe('operation input', () => {
  it.each<[string, OperationName, unknown, string]>([
    ['a non-object input', 'data.clearFilter', [], '“input” must be an object.'],
    [
      'a summary without a field',
      'data.setPreparation',
      { summary: { groupby: ['company'], op: 'sum' } },
      '“summary.field” must be text.',
    ],
    [
      'a summary grouping that is not a list',
      'data.setPreparation',
      { summary: { groupby: 'company', field: 'revenue', op: 'sum' } },
      '“summary.groupby” must be a list of column names.',
    ],
    [
      'a top-level summary grouping that is not a list',
      'data.setSummary',
      { groupby: 'company', field: 'revenue', op: 'sum' },
      '“groupby” must be a list of column names.',
    ],
    [
      'a filter without a value',
      'data.setPreparation',
      { filter: { field: 'company' } },
      '“filter.value” must be text.',
    ],
    [
      'an imported field of an unknown type',
      'data.replaceData',
      { imported, mapping: {} },
      '“imported.fields.Year” must be one of text, number, date.',
    ],
    [
      'a mapping to a number',
      'data.replaceData',
      { imported: { ...imported, fields: {} }, mapping: { year: 4 } },
      '“mapping.year” must be text.',
    ],
    ['a draft that is a list', 'annotation.add', { draft: [] }, '“draft” must be an object.'],
    [
      'a draft with a numeric anchor',
      'annotation.add',
      { draft: { kind: 'text', axis: 'x', x: '2021-01-01', y: 300, text: 'Peak' } },
      '“draft.y” must be text.',
    ],
    [
      'composition roles without a vertical field',
      'chartType.compose',
      { type: 'bar', roles: { x: 'year', series: '', end: '' } },
      '“roles.y” must be text.',
    ],
    [
      'composition roles from a class',
      'chartType.choose',
      { type: 'bar', roles: new Roles() },
      '“roles” must be an object.',
    ],
    [
      'suggestion roles without a question',
      'chartType.applySuggestion',
      { id: 'line', roles: { time: 'year' } },
      '“question” must be one of comparison, change, distribution, composition, geography, relationships.',
    ],
    [
      'a suggestion role that is not text',
      'chartType.applySuggestion',
      { id: 'line', question: 'change', roles: { time: 2021 } },
      '“roles.time” must be text.',
    ],
    [
      'a column index that is text',
      'tableColumn.setHeading',
      { ref: 'column:Rate', columnIndex: '1', heading: 'Change' },
      '“columnIndex” must be a finite number.',
    ],
    ['a map format that is a number', 'map.setFormat', { format: 3 }, '“format” must be text.'],
    [
      'a canvas edit without a transaction object',
      'canvas.edit',
      { target: 'chrome:title', transaction: [] },
      '“transaction” must be an object.',
    ],
  ])('refuses %s, naming the field', (_name, name, input, message) => {
    expect(run(project, name, input)).toMatchObject({ ok: false, reason: 'input', message });
  });

  it.each<[string, OperationName, unknown]>([
    ['an absent column index', 'tableColumn.setHeading', { ref: 'column:Rate', heading: 'Change' }],
    [
      'an undefined column format',
      'tableColumn.setFormat',
      { ref: 'column:Rate', format: undefined },
    ],
    ['an absent map palette', 'map.setPalette', {}],
  ])('reads %s as not given', (_name, name, input) => {
    // The revenue chart is neither a table nor a map, so a parsed input reaches the area's own refusal.
    expect(run(project, name, input)).toMatchObject({ ok: false, reason: 'refused' });
  });
});
