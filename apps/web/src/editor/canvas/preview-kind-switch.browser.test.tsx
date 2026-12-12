/** Switching kinds cleans up the old mount before returning to it. */
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import '../../styles/app.css';
import type { ReaderSelection, TableSpec } from '@opendata-ai/openchart-core';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { useState } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import type { TableColumnSelection } from '../state/state';
import { Preview } from './Preview';

test('switching from chart to table and back leaves only the requested visualization drawn', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <Preview darkMode="off" spec={revenueSpec} replay={0} onInspect={() => {}} />,
  );
  const chart = view.getByRole('img', { name: /Line chart showing/ });
  await expect.element(chart).toBeVisible();
  await view.rerender(
    <Preview
      darkMode="off"
      spec={tableSpec(
        [
          { name: 'A', value: 10 },
          { name: 'B', value: 20 },
        ],
        { chrome: { title: 'Replacement' }, columns: [{ key: 'name' }, { key: 'value' }] },
      )}
      replay={0}
      onInspect={() => {}}
    />,
  );
  await expect.element(view.getByRole('grid')).toBeVisible();
  await expect.element(chart).not.toBeInTheDocument();
  expect(
    view
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['namevalue', 'A10', 'B20']);
  await view.rerender(
    <Preview darkMode="off" spec={revenueSpec} replay={0} onInspect={() => {}} />,
  );
  await expect.element(chart).toBeVisible();
  expect(chart.elements()).toHaveLength(1);
  await expect.element(view.getByRole('grid')).not.toBeInTheDocument();
});

const pinTable: TableSpec = tableSpec(
  [
    { name: 'A', value: 10 },
    { name: 'B', value: 20 },
  ],
  { columns: [{ key: 'name' }, { key: 'value' }] },
);

function SelectableTable() {
  const [selectedColumn, setSelectedColumn] = useState<TableColumnSelection | null>(null);
  const [inspection, setInspection] = useState<ReaderSelection>({
    preview: null,
    pinned: [],
    announcement: '',
  });
  return (
    <>
      <Preview
        darkMode="off"
        spec={pinTable}
        replay={0}
        selectColumns
        selectedColumn={selectedColumn}
        onColumnSelect={setSelectedColumn}
        onInspect={setInspection}
      />
      <output aria-label="Reader selection">{JSON.stringify(inspection)}</output>
    </>
  );
}

test('selecting a table header preserves the pinned row and its announcement', async () => {
  onTestFinished(cleanup);
  const view = await render(<SelectableTable />);
  const inspection = view.getByRole('status', { name: 'Reader selection' });
  await view.getByText('A', { exact: true }).click();
  const pinned = JSON.stringify({
    preview: null,
    pinned: [
      {
        observation: '{"name":"A","value":10}',
        persistent: false,
        datum: { name: 'A', value: 10 },
        state: 'visible',
      },
    ],
    announcement: 'Observation pinned.',
  });
  await expect.element(inspection).toHaveTextContent(pinned);
  const header = view.getByRole('button', { name: 'value', exact: true });
  await header.click();
  await expect.element(header).toHaveAttribute('aria-pressed', 'true');
  await expect.element(inspection).toHaveTextContent(pinned);
});
