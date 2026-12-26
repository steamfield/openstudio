/** The details warning follows the columns visible at each report width. */
import { expect, it } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { newProject } from '../project';
import { renderReport } from './report';
import { sizes } from './report.test-support';
import { tableReport } from './table-map';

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
  const spec = tableSpec([{ City: 'A', ID: 'a', Private: 4, Sales: 1 }], { rowKey: 'ID' });
  spec.columns[2].label = 'Secret';
  const project = { ...newProject(spec), columns: { Private: { hidden: true } } };
  const [view] = renderReport(project, [phone]).sizes;
  expect(view.checks).toEqual([hidden('"Sales"')]);
  expect(view.table?.columns).toEqual([{ name: 'City' }, { name: 'Sales' }]);
});

it('keeps static column positions aligned when an earlier heading is withheld', () => {
  const spec = tableSpec([{ ID: 'a', City: 'A', Sales: 1 }], { rowKey: 'ID' });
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
  const spec = tableSpec([{ City: 'A' }], { columns: [] });
  expect(tableReport(spec, phone).report.checks).toEqual([]);
});

it('reports no detail columns for a scrolling table', () => {
  const spec = tableSpec([{ City: 'A', Sales: 1 }], { mobileLayout: 'scroll' });
  expect(tableReport(spec, phone).report.checks).toEqual([]);
});

it('withholds the row key when checking a table without a project', () => {
  const spec = tableSpec([{ City: 'A', ID: 'a' }], { rowKey: 'ID' });
  const { report } = tableReport(spec, phone);
  expect(report.checks).toEqual([]);
  expect(report.table?.columns).toEqual([{ name: 'City' }]);
});
