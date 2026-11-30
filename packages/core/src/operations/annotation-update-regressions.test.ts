/** Annotation and tooltip settings survive edits and chart switches. */
import { expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { carryOver } from '../chart-types/carry-over';
import { newProject, updateSpec } from '../project';

it.each([
  ['revenue', 'lots', 'number', ',.1f'],
  ['revenue', '%b %Y', 'number', ',.1f'],
  ['year', ',.1f', 'date', '%b %Y'],
  ['year', 'March', 'date', '%b %Y'],
])('rejects %s tooltip format %s without changing the project', (field, format, kind, example) => {
  const project = newProject(revenueSpec);
  const before = structuredClone(project);
  expect(run(project, 'tooltip.set', { fields: [{ field, format }] })).toEqual({
    ok: false,
    reason: 'input',
    message: `“${format}” is not a ${kind} format, such as ${example}.`,
  });
  expect(project).toEqual(before);
});

it('sets number and date formats and trims tooltip titles', () => {
  const project = newProject(revenueSpec);
  const expected = structuredClone(revenueSpec);
  expected.encoding.tooltip = [
    { field: 'revenue', type: 'quantitative', title: 'Sales', format: ',.1f' },
    { field: 'year', type: 'temporal', title: 'Year', format: '%b %Y' },
  ];
  expectEdit(
    project,
    {
      name: 'tooltip.set',
      input: {
        fields: [
          { field: 'revenue', title: '  Sales  ', format: ',.1f' },
          { field: 'year', title: ' Year ', format: '%b %Y' },
        ],
      },
    },
    updateSpec(project, expected),
    'Show revenue and year in tooltips',
  );
});

it('drops a tooltip title containing only whitespace', () => {
  const project = newProject(revenueSpec);
  const expected = structuredClone(revenueSpec);
  expected.encoding.tooltip = [{ field: 'revenue', type: 'quantitative' }];
  expectEdit(
    project,
    { name: 'tooltip.set', input: { fields: [{ field: 'revenue', title: ' \n ' }] } },
    updateSpec(project, expected),
    'Show revenue in tooltips',
  );
});

it('omits description and tooltip keys when the previous chart has neither', () => {
  const previous = structuredClone(revenueSpec);
  delete previous.description;
  delete previous.encoding.tooltip;
  const destination = structuredClone(previous);
  destination.description = 'Destination default';
  destination.encoding.tooltip = { field: 'year', type: 'temporal' };
  const expected = { ...previous, a11y: previous.a11y, annotations: previous.annotations };
  expect(carryOver(previous, destination)).toStrictEqual(expected);
});
