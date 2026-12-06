import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import '../styles/demo-desk.css';
import { RadioRow } from './RadioRow';

function Choice({ inert = false, initial = 'Amazon' }: { inert?: boolean; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <RadioRow
      legend="Highlight"
      options={[
        { value: 'Apple', label: 'Apple' },
        { value: 'Amazon', label: 'Amazon' },
      ]}
      value={value}
      onChange={setValue}
      inert={inert}
    />
  );
}

it('chooses one series through labels and arrow keys, retaining a checked choice on Space', async () => {
  const view = await render(<Choice />);
  const group = view.getByRole('radiogroup', { name: 'Highlight' });
  expect(group.elements()).toHaveLength(1);
  expect(view.getByRole('group', { name: 'Highlight', exact: true }).elements()).toEqual([]);
  await userEvent.tab();
  await expect.element(group.getByRole('radio', { name: 'Amazon', exact: true })).toHaveFocus();
  const selected = () =>
    group
      .getByRole('radio', { checked: true })
      .elements()
      .map((radio) => (radio instanceof HTMLInputElement ? radio.value : null));
  expect(selected()).toEqual(['Amazon']);
  await group.getByText('Apple', { exact: true }).click();
  expect(selected()).toEqual(['Apple']);
  await userEvent.keyboard(' ');
  expect(selected()).toEqual(['Apple']);
  await userEvent.keyboard('{ArrowRight}');
  expect(selected()).toEqual(['Amazon']);
});

it('keeps an inert choice disabled and unchanged through labels and keyboard', async () => {
  const view = await render(<Choice inert />);
  const group = view.getByRole('radiogroup', { name: 'Highlight' });
  await expect.element(group).toHaveAttribute('aria-disabled', 'true');
  await expect.element(group).toHaveAttribute('title', 'Try this in the editor.');
  for (const name of ['Apple', 'Amazon']) {
    const radio = group.getByRole('radio', { name });
    await expect.element(radio).toBeDisabled();
    await expect.element(radio).toHaveAttribute('aria-disabled', 'true');
    await expect.element(radio).toHaveAttribute('title', 'Try this in the editor.');
  }
  await group.getByText('Apple', { exact: true }).click({ force: true });
  await userEvent.keyboard(' {ArrowLeft}{Enter}');
  await expect.element(group.getByRole('radio', { name: 'Amazon' })).toBeChecked();
  await expect.element(group.getByRole('radio', { name: 'Apple' })).not.toBeChecked();
});

it('leaves every option unchecked for an unknown choice', async () => {
  const view = await render(<Choice initial="Unknown" />);
  const group = view.getByRole('radiogroup', { name: 'Highlight' });
  expect(
    group
      .getByRole('radio')
      .elements()
      .map((radio) => {
        if (!(radio instanceof HTMLInputElement)) throw new Error('Missing radio');
        return { value: radio.value, checked: radio.checked };
      }),
  ).toEqual([
    { value: 'Apple', checked: false },
    { value: 'Amazon', checked: false },
  ]);
});
