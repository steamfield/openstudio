/** Regression coverage for tile activation and spatial keyboard navigation. */

import '../styles/app.css';
import { useState } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { TileGrid } from './TileGrid';

async function mount() {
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
  const { row, choices } = await mount();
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
  const { row, choices } = await mount();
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
