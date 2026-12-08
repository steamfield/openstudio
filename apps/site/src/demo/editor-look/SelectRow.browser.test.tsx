import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import { SelectRow } from './SelectRow';

const SIZES = [
  { value: 'standard', label: 'Standard' },
  { value: 'social', label: 'Social card', meta: '1200 by 630 px' },
] as const;

function Size({ inert = false }: { inert?: boolean }) {
  const [value, setValue] = useState<'standard' | 'social' | null>(null);
  return (
    <>
      <SelectRow label="Size" options={SIZES} value={value} onChange={setValue} inert={inert} />
      <output aria-label="Chosen size">{value ?? 'None'}</output>
    </>
  );
}

it('names its trigger by the chosen text then the label, as React Aria does', async () => {
  const view = await render(<Size />);
  const trigger = view.getByRole('button', { name: 'Choose Size', exact: true });
  await trigger.click();
  const list = view.getByRole('listbox', { name: 'Size' });
  await expect
    .element(list.getByRole('option', { name: 'Social card 1200 by 630 px' }))
    .toHaveAttribute('aria-selected', 'false');
  await list.getByRole('option', { name: /^Social card/ }).click();
  await expect.element(view.getByRole('listbox')).not.toBeInTheDocument();
  await expect
    .element(view.getByRole('button', { name: 'Social card Size', exact: true }))
    .toHaveAttribute('aria-expanded', 'false');
  await expect
    .element(view.getByRole('status', { name: 'Chosen size' }))
    .toHaveTextContent('social');
});

it('closes its list on Escape without choosing', async () => {
  const view = await render(<Size />);
  await view.getByRole('button', { name: 'Choose Size' }).click();
  await expect.element(view.getByRole('listbox', { name: 'Size' })).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.element(view.getByRole('listbox')).not.toBeInTheDocument();
  await expect.element(view.getByRole('status', { name: 'Chosen size' })).toHaveTextContent('None');
});

it('opens no list while inert', async () => {
  const view = await render(<Size inert />);
  const trigger = view.getByRole('button', { name: 'Choose Size' });
  await expect.element(trigger).toHaveAttribute('aria-disabled', 'true');
  await trigger.click({ force: true });
  await expect.element(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect.element(view.getByRole('listbox')).not.toBeInTheDocument();
});
