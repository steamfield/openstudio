/** Renderer identity and table disclosures survive asynchronous layout work. */

import { revenueSpec } from '@openstudio/core/samples/patterns';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { createRef } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { renderStudio } from '../../test/studio';
import { chooseSample, preview } from '../../test/visualize-step';
import { Preview } from './Preview';
import type { PreviewHandle, PreviewProps } from './preview-contract';

test('a failed interaction change reports an error while the preview stays mounted', async () => {
  onTestFinished(cleanup);
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => logged.mockRestore());
  const ref = createRef<PreviewHandle>();
  const props = {
    spec: revenueSpec,
    replay: 0,
    onInspect: () => {},
    onPlacementToolChange: () => {
      throw new Error('Placement cancellation failed.');
    },
  };
  const view = await render(<Preview darkMode="off" {...props} ref={ref} interaction="edit" />);
  // Arm the tool on the drawn chart, before the change to read disarms it.
  await expect.element(view.getByRole('img').first()).toBeVisible();
  ref.current?.setPlacementTool({ type: 'text' });
  await view.rerender(<Preview darkMode="off" {...props} ref={ref} interaction="read" />);
  await expect.element(view.getByRole('alert')).toHaveTextContent('The chart could not be drawn');
  expect(logged.mock.calls).toEqual([
    ['The preview could not be drawn.', 'Placement cancellation failed.'],
  ]);
  await expect.element(view.getByRole('img').first()).toBeVisible();
});

test('a failed controlled selection reports an error while the preview stays mounted', async () => {
  onTestFinished(cleanup);
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => logged.mockRestore());
  const props = {
    spec: revenueSpec,
    replay: 0,
    interaction: 'edit',
    darkMode: 'off',
    onInspect: () => {},
    onSelect: () => {
      throw new Error('Selection failed.');
    },
  } satisfies PreviewProps;
  const view = await render(<Preview {...props} />);
  // The selection must arrive as a change to a drawn chart, not as part of its first draw.
  await expect.element(view.getByRole('img').first()).toBeVisible();
  await view.rerender(
    <Preview
      {...props}
      selectedElement={{ type: 'chrome', key: 'title', path: '/chrome/title' }}
    />,
  );
  await expect.element(view.getByRole('alert')).toHaveTextContent('The chart could not be drawn');
  expect(logged.mock.calls).toEqual([['The preview could not be drawn.', 'Selection failed.']]);
  await expect.element(view.getByRole('img').first()).toBeVisible();
});

test('a table never reports a chart layout when its authored source is a chart', async () => {
  onTestFinished(cleanup);
  const drawn = vi.fn();
  const view = await render(
    <Preview
      darkMode="off"
      spec={tableSpec([{ name: 'A' }], { columns: [{ key: 'name' }] })}
      editSource={revenueSpec}
      replay={0}
      onInspect={() => {}}
      onDrawn={drawn}
      onReview={() => {}}
    />,
  );
  await expect.element(view.getByRole('grid')).toBeVisible();
  await expect.element(view.getByRole('alert')).not.toBeInTheDocument();
  expect(drawn).not.toHaveBeenCalled();
});

test('table details stay open after pending resize work finishes', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'The details matter');
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Phone', { exact: true })
    .click();
  const chart = preview(studio);
  const more = chart.getByLabelText('More details for AAPL', { exact: true });
  await expect.element(more).toBeVisible();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await more.click();
  await expect
    .element(chart.getByRole('row', { name: /^AAPL\b/ }).getByText('Company', { exact: true }))
    .toBeVisible();
  await vi.advanceTimersByTimeAsync(1000);
  await expect
    .element(chart.getByRole('row', { name: /^AAPL\b/ }).getByText('Company', { exact: true }))
    .toBeVisible();
});
