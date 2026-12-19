import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { builtInThemes } from '../../lib/studio-themes';
import { ThemeList } from './ThemeList';

function Themes() {
  const [selected, setSelected] = useState<string | null>('clarity');
  return <ThemeList themes={builtInThemes} selected={selected} onSelect={setSelected} />;
}
it('selects a theme by pointer and keyboard with the editor’s grid and row names', async () => {
  const view = await render(<Themes />);
  const grid = view.getByRole('grid', { name: 'Theme', exact: true });
  const row = grid.getByRole('row', { name: 'Broadsheet', exact: true }).element();
  expect({
    font: getComputedStyle(row).fontSize,
    line: getComputedStyle(row).lineHeight,
    minHeight: getComputedStyle(row).minHeight,
  }).toEqual({ font: '13px', line: '18px', minHeight: '28px' });
  const publications = ['Record', 'Weekly', 'Atlas', 'Ledger', 'Bulletin'].map((name) => ({
    name,
    selected: 'false',
  }));
  const rows = () =>
    grid
      .getByRole('row')
      .elements()
      .map((row) => ({
        name: row.getAttribute('aria-label'),
        selected: row.getAttribute('aria-selected'),
      }));
  expect(rows()).toEqual([
    { name: 'Clarity In use', selected: 'true' },
    { name: 'Broadsheet', selected: 'false' },
    { name: 'Wire', selected: 'false' },
    { name: 'High contrast', selected: 'false' },
    ...publications,
  ]);
  await grid.getByRole('row', { name: 'Broadsheet', exact: true }).click();
  await expect
    .element(grid.getByRole('row', { name: 'Broadsheet In use', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  (grid.getByRole('row', { name: 'Broadsheet In use' }).element() as HTMLElement).focus();
  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(rows()).toEqual([
    { name: 'Clarity', selected: 'false' },
    { name: 'Broadsheet', selected: 'false' },
    { name: 'Wire In use', selected: 'true' },
    { name: 'High contrast', selected: 'false' },
    ...publications,
  ]);
  const more = grid.getByRole('button', { name: 'More for Clarity', exact: true });
  await expect.element(more).toHaveAttribute('aria-disabled', 'true');
  await more.click({ force: true });
  expect(rows()).toEqual([
    { name: 'Clarity', selected: 'false' },
    { name: 'Broadsheet', selected: 'false' },
    { name: 'Wire In use', selected: 'true' },
    { name: 'High contrast', selected: 'false' },
    ...publications,
  ]);
});
