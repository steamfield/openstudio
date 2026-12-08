import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { TypeGrid } from './TypeGrid';

function Gallery() {
  const [selected, setSelected] = useState('line');
  return (
    <>
      <TypeGrid
        label="Suggested for your data"
        selected={selected}
        onSelect={setSelected}
        hints
        tiles={[
          { id: 'line', name: 'Line' },
          { id: 'area', name: 'Area' },
          { id: 'range', name: 'Range plot', disabledReason: 'Add a second number column.' },
        ]}
      />
      <output aria-label="Chosen type">{selected}</output>
    </>
  );
}
it('selects tiles by click and keyboard, with the editor’s row names and current hint', async () => {
  const view = await render(<Gallery />);
  const grid = view.getByRole('grid', { name: 'Suggested for your data' });
  await expect
    .element(grid.getByRole('row', { name: 'Line', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await grid.getByRole('row', { name: 'Area', exact: true }).click();
  await expect.element(view.getByRole('status', { name: 'Chosen type' })).toHaveTextContent('area');
  await expect
    .element(grid.getByRole('row', { name: 'Area', exact: true }))
    .toHaveTextContent('AreaIn use');
  (grid.getByRole('row', { name: 'Line', exact: true }).element() as HTMLElement).focus();
  await userEvent.keyboard('{ArrowRight}{Enter}');
  await expect.element(view.getByRole('status', { name: 'Chosen type' })).toHaveTextContent('area');
});
it('keeps unavailable rows focusable with their reason and refuses selection', async () => {
  const view = await render(<Gallery />);
  const row = view.getByRole('row', { name: 'Range plot', exact: true });
  await expect.element(row).toHaveAttribute('aria-disabled', 'true');
  await expect.element(row).toHaveAccessibleDescription('Add a second number column.');
  (row.element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await row.click({ force: true });
  await expect.element(view.getByRole('status', { name: 'Chosen type' })).toHaveTextContent('line');
});
