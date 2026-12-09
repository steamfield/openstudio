import { useState } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { echo, renderSpecimen } from '../test/specimen';
import { GridList } from './GridList';

test('rows select by keyboard and click, and their action cell opens a menu', async () => {
  const { studio, block } = await renderSpecimen('GridList');
  const list = block.getByRole('grid', { name: 'Themes' });
  const clarity = list.getByRole('row', { name: 'Clarity' });
  const wire = list.getByRole('row', { name: 'Wire' });
  await expect.element(clarity).toHaveAttribute('aria-selected', 'true');
  // Resolved once: tabbing passes the specimen's Combobox, which opens on focus and hides the
  // rest of the page from role queries until focus moves on.
  const clarityRow = await clarity.findElement();
  for (let index = 0; index < 100 && document.activeElement !== clarityRow; index++)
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

test('disabled rows cannot be selected by click or keyboard or open their actions', async () => {
  onTestFinished(cleanup);
  function Example() {
    const [selected, setSelected] = useState<string | null>('a');
    const [action, setAction] = useState('none');
    return (
      <>
        <GridList
          label="Themes"
          items={[
            { id: 'a', name: 'Alpha' },
            { id: 'b', name: 'Beta' },
            { id: 'c', name: 'Gamma' },
          ]}
          selectedKey={selected}
          onSelectionChange={setSelected}
          disabledKeys={['b']}
          renderRow={(item) => (
            <>
              {item.name}
              <span>Theme note</span>
            </>
          )}
          rowMenu={(item) => [{ label: 'Use theme', onAction: () => setAction(item.id) }]}
        />
        <output aria-label="Selection">{selected}</output>
        <output aria-label="Action">{action}</output>
      </>
    );
  }
  const view = await render(<Example />);
  const beta = view.getByRole('row', { name: /Beta/ });
  await expect.element(beta).toHaveAttribute('aria-disabled', 'true');
  await beta.click({ force: true });
  await expect.element(view.getByRole('status', { name: 'Selection' })).toHaveTextContent('a');
  await view.getByRole('button', { name: 'More for Beta' }).click({ force: true });
  await expect.element(view.getByRole('menu')).not.toBeInTheDocument();
  await expect.element(view.getByRole('status', { name: 'Action' })).toHaveTextContent('none');
  await view.getByRole('row', { name: /Alpha/ }).click();
  await userEvent.keyboard('{ArrowDown}{Enter}');
  await expect.element(view.getByRole('status', { name: 'Selection' })).toHaveTextContent('c');
  await expect
    .element(view.getByRole('row', { name: /Gamma/ }))
    .toHaveAttribute('aria-selected', 'true');
});

test('a row’s accessible name includes its rendered note', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <GridList
      label="Themes"
      items={items}
      selectedKey="a"
      onSelectionChange={() => {}}
      renderRow={(item) => (
        <>
          {item.name} <span>Default for new charts</span>
        </>
      )}
    />,
  );
  await expect
    .element(view.getByRole('row', { name: 'Alpha Default for new charts', exact: true }))
    .toBeVisible();
});

test('removing the focused row menu returns focus to its row and keeps the selection', async () => {
  onTestFinished(cleanup);
  const completed = Promise.withResolvers<void>();
  function Example() {
    const [defaultId, setDefaultId] = useState('clarity');
    const [selected, setSelected] = useState('clarity');
    return (
      <GridList
        label="Themes"
        items={[
          { id: 'clarity', name: 'Clarity' },
          { id: 'wire', name: 'Wire' },
        ]}
        selectedKey={selected}
        onSelectionChange={setSelected}
        renderRow={(item) => item.name}
        rowMenu={(item) =>
          item.id === defaultId
            ? []
            : [
                {
                  label: 'Use for new charts',
                  onAction: () => {
                    void completed.promise.then(() => setDefaultId(item.id));
                  },
                },
              ]
        }
      />
    );
  }
  const view = await render(<Example />);
  await view.getByRole('row', { name: 'Clarity', exact: true }).click();
  await userEvent.keyboard('{ArrowDown}{ArrowRight}');
  await expect.element(view.getByRole('button', { name: 'More for Wire' })).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await view.getByRole('menuitem', { name: 'Use for new charts' }).click();
  await expect.element(view.getByRole('row', { name: 'Wire', exact: true })).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}');
  await expect.element(view.getByRole('button', { name: 'More for Wire' })).toHaveFocus();
  completed.resolve();
  await expect.element(view.getByRole('button', { name: 'More for Wire' })).not.toBeInTheDocument();
  await expect.element(view.getByRole('row', { name: 'Wire', exact: true })).toHaveFocus();
  await expect
    .element(view.getByRole('row', { name: 'Clarity', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await userEvent.keyboard('{ArrowUp}');
  await expect.element(view.getByRole('row', { name: 'Clarity', exact: true })).toHaveFocus();
});
