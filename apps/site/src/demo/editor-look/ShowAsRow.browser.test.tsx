import { useState } from 'react';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { ShowAsRow } from './ShowAsRow';

function Field({ invalid = false }: { invalid?: boolean }) {
  const [value, setValue] = useState(invalid ? 'sparkline' : 'plain');
  return (
    <ShowAsRow
      value={value}
      onChange={setValue}
      options={[
        { value: 'plain', label: 'Text' },
        { value: 'bar', label: 'Bar' },
        {
          value: 'sparkline',
          label: 'Sparkline',
          isDisabled: true,
          meta: 'Needs number lists',
          reason: 'Sparkline needs a column of number lists.',
        },
      ]}
    />
  );
}
it('keeps unsupported options visible with their hints and prevents choosing them', async () => {
  const view = await render(<Field />);
  await view.getByRole('button', { name: 'Text Show as', exact: true }).click();
  const list = view.getByRole('listbox', { name: 'Show as' });
  expect(
    list
      .getByRole('option')
      .elements()
      .map((option) => [option.textContent, option.getAttribute('aria-disabled')]),
  ).toEqual([
    ['Text', null],
    ['Bar', null],
    ['SparklineNeeds number lists', 'true'],
  ]);
  await expect
    .element(list.getByRole('option', { name: 'Sparkline', exact: true }))
    .toHaveAccessibleDescription('Needs number lists');
  await list.getByRole('option', { name: 'Sparkline', exact: true }).click({ force: true });
  await expect.element(list).toBeVisible();
  await expect
    .element(view.getByRole('button', { name: 'Text Show as', exact: true }))
    .toBeVisible();
  await list.getByRole('option', { name: 'Bar', exact: true }).click();
  await expect
    .element(view.getByRole('button', { name: 'Bar Show as', exact: true }))
    .toBeVisible();
  await expect.element(list).not.toBeInTheDocument();
});
it('retains a chosen option that no longer fits and shows its reason until a valid choice replaces it', async () => {
  const view = await render(<Field invalid />);
  await expect
    .element(view.getByRole('alert'))
    .toHaveTextContent('Sparkline needs a column of number lists.');
  await view.getByRole('button', { name: 'Sparkline Show as', exact: true }).click();
  await expect
    .element(view.getByRole('option', { name: 'Sparkline', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await view.getByRole('option', { name: 'Text', exact: true }).click();
  await expect
    .element(view.getByRole('button', { name: 'Text Show as', exact: true }))
    .toBeVisible();
  await expect.element(view.getByRole('alert')).not.toBeInTheDocument();
});
