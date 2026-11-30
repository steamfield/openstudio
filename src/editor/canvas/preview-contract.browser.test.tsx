/** Imperative preview selection and draw notifications. */
import type { ChartLayout, ElementRef } from '@opendata-ai/openchart-core';
import { createRef } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { revenueSpec } from '../../samples/patterns';
import { Preview, type PreviewHandle } from './Preview';

const spec = {
  ...revenueSpec,
  annotations: [
    { id: 'peak', type: 'text' as const, x: '2022-01-01', y: 300, text: 'Peak', responsive: false },
  ],
};
test('reports the new layout after mount and an update', async () => {
  onTestFinished(cleanup);
  const layouts: ChartLayout[] = [];
  const props = {
    editing: true,
    replay: 0,
    onInspect: () => {},
    onDrawn: (layout: ChartLayout) => layouts.push(layout),
  };
  const view = await render(<Preview {...props} spec={spec} />);
  await expect.poll(() => layouts.length).toBeGreaterThan(0);
  const mounted = layouts.at(-1);
  await view.rerender(
    <Preview {...props} spec={{ ...spec, chrome: { ...spec.chrome, title: 'Updated preview' } }} />,
  );
  await expect.element(view.getByText('Updated preview', { exact: true })).toBeVisible();
  await expect.poll(() => layouts.at(-1)).not.toBe(mounted);
  expect(layouts.at(-1)?.chrome.title?.text).toBe('Updated preview');
});
test('selects and deselects a drawn annotation through the imperative handle', async () => {
  onTestFinished(cleanup);
  const ref = createRef<PreviewHandle>();
  const onSelect = vi.fn<(element: ElementRef) => void>();
  const onDeselect = vi.fn<(element: ElementRef) => void>();
  const view = await render(
    <Preview
      ref={ref}
      spec={spec}
      replay={0}
      editing
      onInspect={() => {}}
      onSelect={onSelect}
      onDeselect={onDeselect}
    />,
  );
  await expect.element(view.getByText('Peak', { exact: true })).toBeVisible();
  const element: ElementRef = { type: 'annotation', index: 0, id: 'peak', path: '/annotations/0' };
  ref.current?.select(element);
  expect(onSelect).toHaveBeenLastCalledWith(element);
  ref.current?.select(null);
  expect(onDeselect).toHaveBeenLastCalledWith(element);
});
test('selection is a no-op on a read mount', async () => {
  onTestFinished(cleanup);
  const ref = createRef<PreviewHandle>();
  const onSelect = vi.fn();
  await render(
    <Preview ref={ref} spec={spec} replay={0} onInspect={() => {}} onSelect={onSelect} />,
  );
  ref.current?.select({ type: 'annotation', index: 0, id: 'peak', path: '/annotations/0' });
  expect(onSelect).not.toHaveBeenCalled();
});
