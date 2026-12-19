import type { ChartSpec } from '@opendata-ai/openchart-core';
/** Authored tooltip columns retain order, types and presentation. */
import { expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { ratesTable } from '../../test/fixtures/phase-3-projects';
import { newProject, updateSpec } from '../project';

const project = newProject(revenueSpec);
it('rejects a repeated percent type without changing the project', () => {
  const before = structuredClone(project);
  expect(run(project, 'tooltip.set', { fields: [{ field: 'revenue', format: '.1%%' }] })).toEqual({
    ok: false,
    reason: 'input',
    message: '“.1%%” is not a number format, such as ,.1f.',
  });
  expect(project).toEqual(before);
});
function withTooltip(tooltip: ChartSpec['encoding']['tooltip'], chart = revenueSpec): ChartSpec {
  const next = structuredClone(chart);
  if (tooltip === undefined) delete next.encoding.tooltip;
  else next.encoding.tooltip = tooltip;
  return next;
}
it('sets ordered tooltip channels with titles and formats', () => {
  expectEdit(
    project,
    {
      name: 'tooltip.set',
      input: {
        fields: [{ field: 'year' }, { field: 'revenue', title: 'Revenue ($bn)', format: '$,.0f' }],
      },
    },
    updateSpec(
      project,
      withTooltip([
        { field: 'year', type: 'temporal' },
        { field: 'revenue', type: 'quantitative', title: 'Revenue ($bn)', format: '$,.0f' },
      ]),
    ),
    'Show year and revenue in tooltips',
  );
});
it('omits empty title and format overrides', () => {
  expectEdit(
    project,
    { name: 'tooltip.set', input: { fields: [{ field: 'revenue', title: '', format: '' }] } },
    updateSpec(project, withTooltip([{ field: 'revenue', type: 'quantitative' }])),
    'Show revenue in tooltips',
  );
});
it('clears an authored tooltip to use the default', () => {
  const authored = newProject(withTooltip([{ field: 'year', type: 'temporal' }]));
  expectEdit(
    authored,
    { name: 'tooltip.set', input: { fields: [] } },
    updateSpec(authored, revenueSpec),
    'Use the default tooltip',
  );
});
it.each([
  [[{ field: 'rate' }], 'There is no column “rate”.'],
  [[{ field: 'year' }, { field: 'year' }], '“year” is listed twice.'],
])('refuses invalid columns %j', (fields, message) =>
  expect(run(project, 'tooltip.set', { fields })).toEqual({
    ok: false,
    reason: 'refused',
    message,
  }),
);
it('refuses tables', () =>
  expect(run(newProject(ratesTable), 'tooltip.set', { fields: [] })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Tooltips apply to charts.',
  }));
it('requires a list of columns', () =>
  expect(run(project, 'tooltip.set', { fields: 'year' })).toEqual({
    ok: false,
    reason: 'input',
    message: '“fields” must be a list of columns.',
  }));
it('accepts a chart transform output as a column', () => {
  const spec: ChartSpec = {
    ...revenueSpec,
    transform: [{ calculate: { op: '*', field: 'revenue', value: 2 }, as: 'double' }],
  };
  const start = newProject(spec);
  expectEdit(
    start,
    { name: 'tooltip.set', input: { fields: [{ field: 'double' }] } },
    updateSpec(start, withTooltip([{ field: 'double', type: 'quantitative' }], spec)),
    'Show double in tooltips',
  );
});
