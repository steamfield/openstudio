import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { ColumnHeader } from './ColumnHeader';

it('names the reading and shows the whole summary and first values on hover and focus', async () => {
  const view = await render(
    <ColumnHeader
      column="Visitors"
      type="text"
      label="Text, 2 of 3 look like numbers"
      summary={['3 values, 3 distinct, none missing']}
      samples={['120', '150', 'unknown']}
      onRead={() => {}}
    />,
  );
  const header = view.getByRole('button', {
    name: 'Visitors column, Text, 2 of 3 look like numbers. Open column menu',
    exact: true,
  });
  await header.hover();
  const card = view.getByRole('tooltip');
  await expect
    .element(card)
    .toHaveTextContent(
      'Text, 2 of 3 look like numbers3 values, 3 distinct, none missingFirst values120150unknown',
    );
  await userEvent.unhover(header);
  await expect.element(card).not.toBeInTheDocument();
  header.element().focus();
  await expect.element(card).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.element(card).not.toBeInTheDocument();
});

it('opens Read as with the editor’s menu item names and passes the selected type', async () => {
  let selected = '';
  const view = await render(
    <ColumnHeader
      column="Year"
      type="number"
      label="Number"
      summary={['From 2023 to 2024', '2 values, 1 missing']}
      samples={['2023', '2024']}
      onRead={(type) => {
        selected = type;
      }}
    />,
  );
  await view
    .getByRole('button', { name: 'Year column, Number. Open column menu', exact: true })
    .click();
  const menu = view.getByRole('menu', { name: 'Year column' });
  expect(
    menu
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Text', 'Number', 'Date']);
  await menu.getByRole('menuitem', { name: 'Date', exact: true }).click();
  expect(selected).toBe('date');
  await expect.element(menu).not.toBeInTheDocument();
});

it('keeps unsupported reading choices inert while the header remains available to inspect', async () => {
  let selected = '';
  const view = await render(
    <ColumnHeader
      column="Year"
      type="date"
      label="Date, as YYYY"
      summary={['3 values, none missing']}
      samples={['2023', '2024', '2025']}
      readTypes={['number']}
      onRead={(type) => {
        selected = type;
      }}
    />,
  );
  await view.getByRole('button', { name: /^Year column/ }).click();
  const text = view.getByRole('menuitem', { name: 'Text', exact: true });
  await expect.element(text).toHaveAttribute('aria-disabled', 'true');
  await text.click({ force: true });
  expect(selected).toBe('');
  await expect.element(view.getByRole('menu', { name: 'Year column' })).toBeVisible();
  await view.rerender(
    <ColumnHeader
      key="visitors"
      column="Visitors"
      type="number"
      label="Number"
      summary={['2 values, 1 missing']}
      samples={['120', '150']}
    />,
  );
  const header = view.getByRole('button', {
    name: 'Visitors column, Number. Open column menu',
    exact: true,
  });
  await expect.element(header).toHaveAttribute('aria-disabled', 'true');
});
