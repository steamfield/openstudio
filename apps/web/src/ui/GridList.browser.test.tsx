import { useState } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { echo, renderSpecimen } from '../test/specimen';
import { GridList } from './GridList';

test('rows select by keyboard and click, and their action cell opens a menu', async () => {
  const { studio, block } = await renderSpecimen('GridList');
  const list = block.getByRole('grid', { name: 'Themes' });
  const clarity = list.getByRole('row', { name: 'Clarity' });
  const wire = list.getByRole('row', { name: 'Wire' });
  await expect.element(clarity).toHaveAttribute('aria-selected', 'true');
  for (
    let index = 0;
    index < 100 && document.activeElement !== (await clarity.findElement());
    index++
  )
    await studio.userEvent.keyboard('{Tab}');
  await expect.element(clarity).toHaveFocus();
  await studio.userEvent.keyboard('{ArrowDown}');
  await expect.element(wire).toHaveFocus();
  await expect.element(clarity).toHaveAttribute('aria-selected', 'true');
  await expect.element(echo(block, 'Theme')).toHaveTextContent('clarity');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(wire).toHaveAttribute('aria-selected', 'true');
  await expect.element(echo(block, 'Theme')).toHaveTextContent('wire');
  await clarity.click();
  await expect.element(clarity).toHaveAttribute('aria-selected', 'true');
  await expect.element(echo(block, 'Theme')).toHaveTextContent('clarity');
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(block.getByRole('button', { name: 'More for Clarity' })).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await studio.getByRole('menuitem', { name: 'Edit theme' }).click();
  await expect.element(echo(block, 'Edit theme')).toHaveTextContent('Clarity');
});

const items = [{ id: 'a', name: 'Alpha' }];

test('stable rows refresh their content and menu when callbacks change', async () => {
  onTestFinished(cleanup);
  function Example() {
    const [updated, setUpdated] = useState(false);
    const [message, setMessage] = useState('none');
    return (
      <>
        <button type="button" onClick={() => setUpdated(true)}>
          Update
        </button>
        <GridList
          label="Themes"
          items={items}
          selectedKey="a"
          onSelectionChange={() => {}}
          renderRow={() => (updated ? 'Updated row' : 'Original row')}
          rowMenu={() => [
            {
              label: updated ? 'Updated action' : 'Original action',
              onAction: () => setMessage(updated ? 'updated' : 'original'),
            },
          ]}
        />
        <output aria-label="Result">{message}</output>
      </>
    );
  }
  const view = await render(<Example />);
  await expect.element(view.getByText('Original row')).toBeVisible();
  await view.getByRole('button', { name: 'Update' }).click();
  await expect.element(view.getByText('Updated row')).toBeVisible();
  await view.getByRole('button', { name: 'More for Alpha' }).click();
  await view.getByRole('menuitem', { name: 'Updated action' }).click();
  await expect.element(view.getByRole('status', { name: 'Result' })).toHaveTextContent('updated');
});
