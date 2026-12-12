/** Imperative preview selection and draw notifications. */
import '../../styles/app.css';
import type {
  AnnotationPlacementTool,
  ChartLayout,
  ChartSpec,
  ElementRef,
  ReaderSelection,
} from '@opendata-ai/openchart-core';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { createRef, type ReactNode, useState } from 'react';
import { flushSync } from 'react-dom';
import { expect, onTestFinished, test, vi } from 'vitest';
import { cleanup, type RenderResult, render } from 'vitest-browser-react/pure';
import { Preview, type PreviewHandle } from './Preview';

const bars: ChartSpec = {
  width: 680,
  height: 400,
  mark: 'bar',
  animation: false,
  data: [
    { name: 'A', value: 10 },
    { name: 'B', value: 20 },
  ],
  encoding: { x: { field: 'value', type: 'quantitative' }, y: { field: 'name', type: 'nominal' } },
};

/**
 * Rerenders `view` as its own commit. Production React batches back-to-back rerenders into one
 * update, and this case needs the callback swap committed before the interaction changes.
 */
async function rerenderCommitted(view: RenderResult, ui: ReactNode) {
  let rerendered: Promise<void> = Promise.resolve();
  flushSync(() => {
    rerendered = view.rerender(ui);
  });
  await rerendered;
}

function ReaderPreview({ interaction }: { interaction: 'read' | 'select' | 'edit' }) {
  const [selection, setSelection] = useState<ReaderSelection>({
    preview: null,
    pinned: [],
    announcement: '',
  });
  return (
    <>
      <Preview
        darkMode="off"
        spec={bars}
        replay={0}
        interaction={interaction}
        onInspect={setSelection}
      />
      <output aria-label="Pinned evidence">
        {JSON.stringify(selection.pinned.map(({ datum }) => datum))}
      </output>
    </>
  );
}

test('Switching from edit to read keeps the same SVG node and observation pins work again', async () => {
  onTestFinished(cleanup);
  const view = await render(<ReaderPreview interaction="edit" />);
  const bar = view.getByLabelText('A: 10', { exact: true });
  const svg = (await bar.findElement()).closest('svg');
  await view.rerender(<ReaderPreview interaction="read" />);
  expect((await bar.findElement()).closest('svg')).toBe(svg);
  await bar.click();
  await expect
    .element(view.getByRole('status', { name: 'Pinned evidence', exact: true }))
    .toHaveTextContent('[{"name":"A","value":10}]');
});

test.each([
  'select',
  'read',
] as const)('%s mode reports only selectable axis clicks', async (interaction) => {
  onTestFinished(cleanup);
  const onSelect = vi.fn();
  const view = await render(
    <Preview
      darkMode="off"
      spec={bars}
      replay={0}
      interaction={interaction}
      onSelect={onSelect}
      onInspect={() => {}}
    />,
  );
  await view.getByText('10', { exact: true }).first().click();
  if (interaction === 'select')
    expect(onSelect).toHaveBeenLastCalledWith(
      {
        type: 'axis',
        axis: 'x',
        path: '/encoding/x/axis',
      },
      true,
    );
  else expect(onSelect).not.toHaveBeenCalled();
});

test('canvas selection uses the chrome accent instead of the chart palette', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <Preview darkMode="off" spec={bars} replay={0} interaction="select" onInspect={() => {}} />,
  );
  const tick = view.getByText('10', { exact: true }).first();
  await tick.click();
  const svg = (await tick.findElement()).closest('svg');
  if (!svg) throw new Error('Expected chart SVG');
  const outline = svg.querySelector('.oc-selection-overlay rect');
  expect(outline?.getAttribute('stroke')).toBe(
    getComputedStyle(svg).getPropertyValue('--accent').trim(),
  );
});

const spec = {
  ...revenueSpec,
  annotations: [
    { id: 'peak', type: 'text' as const, x: '2022-01-01', y: 300, text: 'Peak', responsive: false },
  ],
};
test('placement tools use the latest callback and the engine disarms once on leaving edit', async () => {
  onTestFinished(cleanup);
  const ref = createRef<PreviewHandle>();
  const before = vi.fn<(tool: AnnotationPlacementTool | null) => void>();
  const after = vi.fn<(tool: AnnotationPlacementTool | null) => void>();
  const view = await render(
    <Preview
      darkMode="off"
      ref={ref}
      spec={bars}
      replay={0}
      interaction="edit"
      onInspect={() => {}}
      onPlacementToolChange={before}
    />,
  );
  await expect.element(view.getByRole('img').first()).toBeVisible();
  ref.current?.setPlacementTool({ type: 'range', axis: 'x' });
  expect(before).not.toHaveBeenCalled();
  await rerenderCommitted(
    view,
    <Preview
      darkMode="off"
      ref={ref}
      spec={bars}
      replay={0}
      interaction="edit"
      onInspect={() => {}}
      onPlacementToolChange={after}
    />,
  );
  await rerenderCommitted(
    view,
    <Preview
      darkMode="off"
      ref={ref}
      spec={bars}
      replay={0}
      interaction="read"
      onInspect={() => {}}
      onPlacementToolChange={after}
    />,
  );
  expect(before).not.toHaveBeenCalled();
  expect(after).toHaveBeenCalledExactlyOnceWith(null);
  ref.current?.setPlacementTool({ type: 'text' });
  expect(after).toHaveBeenCalledOnce();
});
test('reports the new layout after mount and an update', async () => {
  onTestFinished(cleanup);
  const layouts: ChartLayout[] = [];
  const props = {
    interaction: 'edit' as const,
    replay: 0,
    onInspect: () => {},
    onDrawn: (layout: ChartLayout) => layouts.push(layout),
  };
  const view = await render(<Preview darkMode="off" {...props} spec={spec} />);
  await expect.poll(() => layouts.length).toBeGreaterThan(0);
  const mounted = layouts.at(-1);
  await view.rerender(
    <Preview
      darkMode="off"
      {...props}
      spec={{ ...spec, chrome: { ...spec.chrome, title: 'Updated preview' } }}
    />,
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
      darkMode="off"
      ref={ref}
      spec={spec}
      replay={0}
      interaction="edit"
      onInspect={() => {}}
      onSelect={onSelect}
      onDeselect={onDeselect}
    />,
  );
  await expect.element(view.getByText('Peak', { exact: true })).toBeVisible();
  const element: ElementRef = { type: 'annotation', index: 0, id: 'peak', path: '/annotations/0' };
  ref.current?.select(element);
  expect(onSelect).toHaveBeenLastCalledWith(element, false);
  ref.current?.select(null);
  expect(onDeselect).toHaveBeenLastCalledWith(element);
});
test('selection is a no-op on a read mount', async () => {
  onTestFinished(cleanup);
  const ref = createRef<PreviewHandle>();
  const onSelect = vi.fn();
  await render(
    <Preview
      darkMode="off"
      ref={ref}
      spec={spec}
      replay={0}
      onInspect={() => {}}
      onSelect={onSelect}
    />,
  );
  ref.current?.select({ type: 'annotation', index: 0, id: 'peak', path: '/annotations/0' });
  expect(onSelect).not.toHaveBeenCalled();
});
