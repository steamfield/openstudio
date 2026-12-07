import { useState } from 'react';
import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { FilterDialog, type FilterDraft } from './FilterDialog';

it('uses the editor’s condition labels and returns the chosen draft on Apply filter', async () => {
  function Example() {
    const [draft, setDraft] = useState<FilterDraft>({ column: '', op: 'equals', value: '' });
    const [applied, setApplied] = useState<FilterDraft | null>(null);
    const [open, setOpen] = useState(true);
    return (
      <>
        {open ? (
          <FilterDialog
            draft={draft}
            columns={['Date', 'Trips']}
            error={null}
            onChange={setDraft}
            onApply={() => {
              setApplied(draft);
              setOpen(false);
            }}
            onClose={() => setOpen(false)}
          />
        ) : null}
        <output aria-label="Applied filter">{JSON.stringify(applied)}</output>
      </>
    );
  }
  await render(<Example />);
  const dialog = page.getByRole('dialog', { name: 'Filter rows' });
  await expect.element(dialog.getByRole('group', { name: 'Condition 1' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Choose a column Column', exact: true }).click();
  expect(
    dialog
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual(['Date', 'Trips']);
  await dialog.getByRole('option', { name: 'Trips', exact: true }).click();
  await dialog.getByRole('button', { name: 'is Comparison', exact: true }).click();
  expect(
    dialog
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual([
    'is',
    'is not',
    'is greater than',
    'is at least',
    'is less than',
    'is at most',
    'is one of',
    'is empty',
    'is not empty',
  ]);
  await dialog.getByRole('option', { name: 'is at least', exact: true }).click();
  await userEvent.fill(dialog.getByRole('textbox', { name: 'Value', exact: true }), '60');
  await dialog.getByRole('button', { name: 'Apply filter', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(page.getByRole('status', { name: 'Applied filter' }))
    .toHaveTextContent('{"column":"Trips","op":"gte","value":"60"}');
});
