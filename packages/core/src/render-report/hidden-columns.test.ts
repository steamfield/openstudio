/** The details warning follows the columns visible at each report width. */
import { expect, it } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { newProject } from '../project';
import { renderReport } from './report';
import { sizes } from './report.test-support';

const phone = sizes[1];

function hidden(headings: string) {
  return {
    code: 'table.hidden-columns',
    severity: 'warning',
    path: '/mobileLayout',
    message: `At 320 px wide, readers must open row details to see ${headings}. Use table.setPhoneLayout with scroll or tableColumn.setPriority with priority 1.`,
  };
}

it('names five detail headings and counts the rest only at widths that hide them', () => {
  const spec = tableSpec(
    [{ City: 'A', Sales: 1, Tax: 2, Cost: 3, Net: 4, Rank: 5, Rate: 6, Size: 7, Year: 2026 }],
    { mobileLayout: 'priority' },
  );
  spec.columns[1].label = 'Gross sales';
  spec.columns[2].priority = 1;
  expect(renderReport(newProject(spec), sizes).sizes.map(({ checks }) => checks)).toEqual([
    [],
    [hidden('"Gross sales", "Cost", "Net", "Rank", "Rate" and 2 more')],
  ]);
});

it('keeps identity and withheld headings out of both the warning and column list', () => {
  const spec = tableSpec([{ City: 'A', ID: 'a', Private: 4, Sales: 1 }], {
    rowKey: 'ID',
    mobileLayout: 'priority',
  });
  spec.columns[2].label = 'Secret';
  const project = { ...newProject(spec), columns: { Private: { hidden: true } } };
  const [view] = renderReport(project, [phone]).sizes;
  expect(view.checks).toEqual([hidden('"Sales"')]);
  expect(view.table?.columns).toEqual([{ name: 'City' }, { name: 'Sales' }]);
});

it('keeps static column positions aligned when an earlier heading is withheld', () => {
  const spec = tableSpec([{ ID: 'a', City: 'A', Sales: 1 }], {
    rowKey: 'ID',
    mobileLayout: 'priority',
  });
  spec.columns[1].priority = 1;
  const [view] = renderReport(newProject(spec), [phone], undefined, () => ({
    spec,
    dimensions: phone,
    caption: 'Phone',
    tableColumns: [0, 1],
  })).sizes;
  expect(view.table?.columns).toEqual([{ name: 'City' }]);
  expect(view.checks).toEqual([hidden('"Sales"')]);
});

it('reports no detail columns for an empty column list', () => {
  const spec = tableSpec([{ City: 'A' }], { columns: [], mobileLayout: 'priority' });
  expect(renderReport(newProject(spec), [phone]).sizes[0].checks).toEqual([]);
});

it.each(['scroll', 'cards', undefined] as const)(
  'reports no detail columns for a %s layout',
  (mobileLayout) => {
    const spec = tableSpec([{ City: 'A', Sales: 1 }], { mobileLayout });
    expect(renderReport(newProject(spec), [phone]).sizes[0].checks).toEqual([]);
  },
);

it('gives no warning when only the row key is hidden', () => {
  const spec = tableSpec([{ City: 'A', ID: 'a' }], { rowKey: 'ID', mobileLayout: 'priority' });
  const [view] = renderReport(newProject(spec), [phone]).sizes;
  expect(view.checks).toEqual([]);
  expect(view.table?.columns).toEqual([{ name: 'City' }]);
});
