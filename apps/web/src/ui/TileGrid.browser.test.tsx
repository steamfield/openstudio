import '../styles/app.css';
import { useState } from 'react';
import { describe, expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { TileGrid } from './TileGrid';

const bars = [
  { id: 'bar', name: 'Bar', thumbnail: <svg aria-hidden="true" /> },
  { id: 'stacked', name: 'Stacked bar', thumbnail: <svg aria-hidden="true" />, hint: 'Suggested' },
  { id: 'grouped', name: 'Grouped bar', thumbnail: <svg aria-hidden="true" /> },
  { id: 'split', name: 'Split bars', thumbnail: <svg aria-hidden="true" /> },
] as const;
const columns = [
  { id: 'column', name: 'Column', thumbnail: <svg aria-hidden="true" /> },
  { id: 'stacked-column', name: 'Stacked column', thumbnail: <svg aria-hidden="true" /> },
] as const;
const points = [
  {
    id: 'scatter',
    name: 'Scatter',
    thumbnail: <svg aria-hidden="true" />,
    disabledReason: 'Needs two numeric columns',
    hint: 'Suggested',
  },
  { id: 'dot', name: 'Dot plot', thumbnail: <svg aria-hidden="true" /> },
] as const;

async function mount() {
  const calls: string[] = [];
  function Gallery() {
    const [selected, setSelected] = useState<string | null>('stacked');
    return (
      <div className="w-inspector">
        <TileGrid
          label="Bars"
          tiles={bars}
          selected={selected}
          onSelect={(id) => {
            calls.push(id);
            setSelected(id);
          }}
        />
        <TileGrid
          label="Columns"
          tiles={columns}
          selected="stacked-column"
          onSelect={(id) => calls.push(id)}
        />
        <TileGrid
          label="Correlation"
          tiles={points}
          selected={null}
          onSelect={(id) => calls.push(id)}
        />
        <button type="button" onClick={() => setSelected('grouped')}>
          Choose grouped externally
        </button>
        <button type="button" onClick={() => setSelected(null)}>
          Clear selection externally
        </button>
      </div>
    );
  }
  onTestFinished(async () => {
    await cleanup();
    await page.viewport(1280, 900);
  });
  const view = await render(<Gallery />);
  const grid = (name: string) => view.getByRole('grid', { name, exact: true });
  const row = (group: string, name: string) => grid(group).getByRole('row', { name, exact: true });
  return { view, grid, row, calls };
}

describe('Bars', () => {
  test('renders one grid per group, with each tile a named row and gridcell', async () => {
    const { view, grid, row } = await mount();
    await expect.element(view.getByRole('grid')).toHaveLength(3);
    for (const [group, tiles] of [
      ['Bars', bars],
      ['Columns', columns],
      ['Correlation', points],
    ] as const) {
      await expect.element(grid(group).getByRole('row')).toHaveLength(tiles.length);
      for (const tile of tiles) {
        await expect.element(row(group, tile.name)).toBeVisible();
        await expect
          .element(row(group, tile.name).getByRole('gridcell', { name: tile.name, exact: true }))
          .toBeVisible();
      }
    }
  });

  test('Right and Left move focus within a group and stop at the ends', async () => {
    const { row, calls } = await mount();
    const first = row('Bars', 'Bar');
    (await first.findElement()).focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(first).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(row('Bars', 'Stacked bar')).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(first).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    await expect.element(row('Bars', 'Split bars')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(row('Bars', 'Split bars')).toHaveFocus();
    expect(calls).toEqual([]);
  });

  test('the selected tile has aria-selected true and its hint', async () => {
    const { row } = await mount();
    await expect.element(row('Bars', 'Stacked bar')).toHaveAttribute('aria-selected', 'true');
    await expect
      .element(row('Bars', 'Stacked bar').getByText('Suggested', { exact: true }))
      .toBeVisible();
    await expect.element(row('Bars', 'Bar')).toHaveAttribute('aria-selected', 'false');
  });

  test('selection follows external changes and clearing without calling onSelect', async () => {
    const { view, row, calls } = await mount();
    async function expectSelection(selected: string | null) {
      for (const tile of bars)
        await expect
          .element(row('Bars', tile.name))
          .toHaveAttribute('aria-selected', String(tile.id === selected));
    }
    await expectSelection('stacked');
    await view.getByRole('button', { name: 'Choose grouped externally' }).click();
    await expectSelection('grouped');
    await view.getByRole('button', { name: 'Clear selection externally' }).click();
    await expectSelection(null);
    expect(calls).toEqual([]);
  });

  for (const action of ['Enter', 'Space', 'click'] as const) {
    test(`${action} calls onSelect once with the chosen id`, async () => {
      const { row, calls } = await mount();
      const target = row('Bars', 'Bar');
      if (action === 'click') await target.click();
      else {
        (await target.findElement()).focus();
        await userEvent.keyboard(action === 'Space' ? ' ' : '{Enter}');
      }
      expect(calls).toEqual(['bar']);
      await expect.element(target).toHaveAttribute('aria-selected', 'true');
      await expect.element(row('Bars', 'Stacked bar')).toHaveAttribute('aria-selected', 'false');
    });
  }

  test('at 320 px wide the grid shows three tiles per row', async () => {
    const { row } = await mount();
    const boxes = await Promise.all(
      ['Bar', 'Stacked bar', 'Grouped bar', 'Split bars'].map(async (name) =>
        (await row('Bars', name).findElement()).getBoundingClientRect(),
      ),
    );
    expect(boxes[0].top).toBe(boxes[1].top);
    expect(boxes[1].top).toBe(boxes[2].top);
    expect(boxes[0].left).toBeLessThan(boxes[1].left);
    expect(boxes[1].left).toBeLessThan(boxes[2].left);
    expect(boxes[3].top).toBeGreaterThan(boxes[0].top);
    expect(boxes[3].left).toBe(boxes[0].left);
  });
});

describe('Columns', () => {
  test('Tab moves to the next group’s selected or first tile', async () => {
    const { row } = await mount();
    (await row('Bars', 'Stacked bar').findElement()).focus();
    await userEvent.tab();
    await expect.element(row('Columns', 'Stacked column')).toHaveFocus();
    await userEvent.tab();
    await expect.element(row('Correlation', 'Scatter')).toHaveFocus();
  });
});

describe('Correlation', () => {
  test('a disabled tile takes focus, describes its reason, and Enter, Space and click do not select it', async () => {
    const { row, calls } = await mount();
    const scatter = row('Correlation', 'Scatter');
    (await row('Correlation', 'Dot plot').findElement()).focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(scatter).toHaveFocus();
    await expect.element(scatter).toHaveAccessibleDescription('Needs two numeric columns');
    const reasonId = (await scatter.findElement()).getAttribute('aria-describedby');
    expect(reasonId).toBeTruthy();
    expect(reasonId?.split(/\s+/).map((id) => document.getElementById(id)?.textContent)).toContain(
      'Needs two numeric columns',
    );
    await expect
      .element(scatter.getByText('Needs two numeric columns', { exact: true }))
      .toBeVisible();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    // Playwright otherwise refuses to send a pointer event to an aria-disabled row.
    await scatter.click({ force: true });
    expect(calls).toEqual([]);
    await expect.element(scatter).not.toHaveAttribute('aria-selected', 'true');
    await expect.element(row('Correlation', 'Dot plot')).toHaveAttribute('aria-selected', 'false');
    await row('Correlation', 'Dot plot').click();
    expect(calls).toEqual(['dot']);
  });
});

async function mountChoiceGrid() {
  const choices: string[] = [];
  const tiles = ['Bar', 'Column', 'Line', 'Scatter', 'Table'].map((name) => ({
    id: name,
    name,
    thumbnail: <svg aria-hidden="true" />,
    hint: 'Suggested',
    disabledReason: name === 'Scatter' ? 'Needs two numeric columns' : undefined,
  }));
  function Gallery() {
    const [selected, setSelected] = useState<string | null>('Bar');
    return (
      <div className="w-inspector">
        <TileGrid
          label="Charts"
          tiles={tiles}
          selected={selected}
          onSelect={(id) => {
            choices.push(id);
            setSelected(id);
          }}
        />
      </div>
    );
  }
  onTestFinished(cleanup);
  const view = await render(<Gallery />);
  return { view, choices, row: (name: string) => view.getByRole('row', { name, exact: true }) };
}

test('an already selected tile fires once for each click, Enter and Space activation', async () => {
  const { row, choices } = await mountChoiceGrid();
  const bar = row('Bar');
  await bar.click();
  expect(choices).toEqual(['Bar']);
  await userEvent.keyboard('{Enter}');
  expect(choices).toEqual(['Bar', 'Bar']);
  await userEvent.keyboard(' ');
  expect(choices).toEqual(['Bar', 'Bar', 'Bar']);
  await expect.element(bar).toHaveAttribute('aria-selected', 'true');
});

test('Up and Down move by visual row, including a disabled tile without selecting it', async () => {
  const { row, choices } = await mountChoiceGrid();
  (await row('Bar').findElement()).focus();
  await userEvent.keyboard('{ArrowDown}');
  const scatter = row('Scatter');
  await expect.element(scatter).toHaveFocus();
  await expect.element(scatter).toHaveAttribute('aria-disabled', 'true');
  await expect.element(scatter).toHaveAccessibleDescription('Needs two numeric columns');
  await expect.element(scatter.getByText('Suggested', { exact: true })).not.toBeInTheDocument();
  await userEvent.keyboard('{ArrowDown}');
  await expect.element(scatter).toHaveFocus();
  await userEvent.keyboard('{ArrowUp}');
  await expect.element(row('Bar')).toHaveFocus();
  expect(choices).toEqual([]);
  await expect.element(row('Bar')).toHaveAttribute('aria-selected', 'true');
});
