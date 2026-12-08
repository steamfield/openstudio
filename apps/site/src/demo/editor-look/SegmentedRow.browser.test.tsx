import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import './editor-look.css';
import { SegmentedRow } from './SegmentedRow';

const options = [
  { value: 'phone', label: 'Phone' },
  { value: 'desktop', label: 'Desktop' },
];
function Width({ inert = false, initial = 'desktop' }: { inert?: boolean; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <SegmentedRow
        legend="Preview width"
        options={options}
        value={value}
        onChange={setValue}
        inert={inert}
      />
      <output aria-label="Chosen width">{value}</output>
      <button type="button">Continue</button>
    </>
  );
}

it('selects labelled radios through the visible labels and arrow keys', async () => {
  const view = await render(<Width />);
  const group = view.getByRole('radiogroup', { name: 'Preview width' });
  expect(group.elements()).toHaveLength(1);
  expect(view.getByRole('group', { name: 'Preview width' }).elements()).toEqual([]);
  const phone = group.getByRole('radio', { name: 'Phone', exact: true });
  const desktop = group.getByRole('radio', { name: 'Desktop', exact: true });
  await expect.element(desktop).toBeChecked();
  await expect.element(phone).not.toBeChecked();
  await group.getByText('Phone', { exact: true }).click();
  await expect.element(phone).toBeChecked();
  await expect.element(desktop).not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Chosen width' }))
    .toHaveTextContent('phone');
  await userEvent.keyboard('{ArrowRight}');
  await expect.element(desktop).toBeChecked();
  await expect.element(phone).not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Chosen width' }))
    .toHaveTextContent('desktop');
});

it('keeps inert radios focusable without changing the choice', async () => {
  const view = await render(<Width inert />);
  const group = view.getByRole('radiogroup', { name: 'Preview width' });
  const phone = group.getByRole('radio', { name: 'Phone', exact: true });
  const desktop = group.getByRole('radio', { name: 'Desktop', exact: true });
  for (const control of [group, phone, desktop]) {
    await expect.element(control).toHaveAttribute('aria-disabled', 'true');
    await expect.element(control).toHaveAttribute('title', 'Try this in the editor.');
  }
  await userEvent.tab();
  await expect.element(desktop).toHaveFocus();
  await userEvent.tab();
  await expect.element(view.getByRole('button', { name: 'Continue' })).toHaveFocus();
  await userEvent.tab({ shift: true });
  await expect.element(desktop).toHaveFocus();
  await userEvent.keyboard('{ArrowLeft}');
  await expect.element(phone).not.toBeChecked();
  await expect.element(desktop).toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Chosen width' }))
    .toHaveTextContent('desktop');
  await userEvent.keyboard(' {Enter}');
  await expect.element(phone).not.toBeChecked();
  await expect.element(desktop).toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Chosen width' }))
    .toHaveTextContent('desktop');
  await group.getByText('Phone', { exact: true }).click({ force: true });
  await expect.element(phone).not.toBeChecked();
  await expect.element(desktop).toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Chosen width' }))
    .toHaveTextContent('desktop');
});

it('leaves every radio unchecked for an unknown value', async () => {
  const view = await render(<Width initial="custom" />);
  const group = view.getByRole('radiogroup', { name: 'Preview width' });
  await expect.element(group.getByRole('radio', { name: 'Phone', exact: true })).not.toBeChecked();
  await expect
    .element(group.getByRole('radio', { name: 'Desktop', exact: true }))
    .not.toBeChecked();
  await expect
    .element(view.getByRole('status', { name: 'Chosen width' }))
    .toHaveTextContent('custom');
});
