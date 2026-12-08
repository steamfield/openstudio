import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { SearchPanel } from './SearchPanel';

function Search() {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [selected, setSelected] = useState('one');
  const results = [
    {
      ref: 'one',
      name: 'Energy',
      provider: 'eia',
      rows: 23_232,
      period: '1900–2025',
      periodYears: [1900, 2025] as const,
    },
    { ref: 'two', name: 'Income', provider: 'census' },
  ];
  return (
    <>
      <SearchPanel
        query={query}
        onQuery={setQuery}
        onSearch={() => setSearched(query)}
        results={searched ? results : []}
        selected={selected}
        onSelect={setSelected}
      />
      <output aria-label="Searched">{searched || 'None'}</output>
    </>
  );
}
it('submits the entered search, preserves its editor label and selects results with the keyboard', async () => {
  const view = await render(<Search />);
  const input = view.getByRole('textbox', { name: 'Search public data', exact: true });
  const button = view.getByRole('button', { name: 'Search', exact: true });
  await expect.element(button).toBeDisabled();
  await input.fill('   ');
  await expect.element(button).toBeDisabled();
  await input.fill('energy');
  await button.click();
  await expect.element(view.getByRole('status', { name: 'Searched' })).toHaveTextContent('energy');
  const list = view.getByRole('listbox', { name: 'Search results', exact: true });
  expect(
    list
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual([
    'Energy1900–2025EIA · 23,232 rows, too large to chart directly',
    'IncomeNo periodCENSUS',
  ]);
  const energy = list.getByRole('option', { name: 'Energy', exact: true });
  await energy.click();
  await expect.element(energy).toHaveAttribute('aria-selected', 'true');
  await userEvent.keyboard('{ArrowDown}');
  await expect
    .element(list.getByRole('option', { name: 'Income', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(energy).toHaveAttribute('aria-selected', 'false');
  await expect.element(list.getByRole('option', { name: 'Income', exact: true })).toHaveFocus();
});
