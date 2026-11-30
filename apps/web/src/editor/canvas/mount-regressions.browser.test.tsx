/** Switching kinds cleans up the old mount before returning to it. */
import '../../styles/app.css';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { Preview } from './Preview';

test('switching from chart to table and back leaves only the requested visualization drawn', async () => {
  onTestFinished(cleanup);
  const view = await render(<Preview spec={revenueSpec} replay={0} onInspect={() => {}} />);
  const chart = view.getByRole('img', { name: /Line chart showing/ });
  await expect.element(chart).toBeVisible();
  await view.rerender(
    <Preview
      spec={{
        type: 'table',
        chrome: { title: 'Replacement' },
        columns: [{ key: 'name' }, { key: 'value' }],
        data: [
          { name: 'A', value: 10 },
          { name: 'B', value: 20 },
        ],
      }}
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
  await view.rerender(<Preview spec={revenueSpec} replay={0} onInspect={() => {}} />);
  await expect.element(chart).toBeVisible();
  expect(chart.elements()).toHaveLength(1);
  await expect.element(view.getByRole('grid')).not.toBeInTheDocument();
});
