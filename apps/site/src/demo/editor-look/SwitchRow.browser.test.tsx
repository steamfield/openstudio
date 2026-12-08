import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import { SwitchRow } from './SwitchRow';

function Values({ inert = false }: { inert?: boolean }) {
  const [on, setOn] = useState(false);
  return (
    <>
      <SwitchRow label="Show values" on={on} onChange={setOn} inert={inert} />
      <output aria-label="Values shown">{on ? 'yes' : 'no'}</output>
    </>
  );
}

it('toggles from its visible label and from Space', async () => {
  const view = await render(<Values />);
  const toggle = view.getByRole('switch', { name: 'Show values' });
  await expect.element(toggle).not.toBeChecked();
  await view.getByText('Show values', { exact: true }).click();
  await expect.element(toggle).toBeChecked();
  await expect.element(view.getByRole('status', { name: 'Values shown' })).toHaveTextContent('yes');
  await userEvent.keyboard(' ');
  await expect.element(toggle).not.toBeChecked();
  await expect.element(view.getByRole('status', { name: 'Values shown' })).toHaveTextContent('no');
});

it('stays off while inert', async () => {
  const view = await render(<Values inert />);
  const toggle = view.getByRole('switch', { name: 'Show values' });
  await expect.element(toggle).toHaveAttribute('aria-disabled', 'true');
  await view.getByText('Show values', { exact: true }).click({ force: true });
  await expect.element(toggle).not.toBeChecked();
  await expect.element(view.getByRole('status', { name: 'Values shown' })).toHaveTextContent('no');
});
