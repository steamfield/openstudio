import { useState } from 'react';
import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { ToolButtons } from './ToolButtons';

function Tools() {
  const [value, setValue] = useState<string | null>(null);
  return (
    <ToolButtons
      label="Add a note"
      options={[
        { value: 'text', label: 'Text' },
        { value: 'range', label: 'Range' },
        { value: 'line', label: 'Line', isDisabled: true },
      ]}
      value={value}
      onChange={setValue}
    />
  );
}
it('names the note tools, permits an empty choice, and leaves disabled tools unavailable', async () => {
  const view = await render(<Tools />);
  const group = view.getByRole('group', { name: 'Add a note', exact: true });
  expect(group.element().getBoundingClientRect().height).toBe(28);
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.getBoundingClientRect().height),
  ).toEqual([26, 26, 26]);
  const states = () =>
    group
      .getByRole('button')
      .elements()
      .map((e) => ({
        name: e.textContent,
        pressed: e.getAttribute('aria-pressed'),
        disabled: (e as HTMLButtonElement).disabled,
      }));
  expect(states()).toEqual([
    { name: 'Text', pressed: 'false', disabled: false },
    { name: 'Range', pressed: 'false', disabled: false },
    { name: 'Line', pressed: 'false', disabled: true },
  ]);
  await group.getByRole('button', { name: 'Text', exact: true }).click();
  await group.getByRole('button', { name: 'Range', exact: true }).click();
  expect(states()).toEqual([
    { name: 'Text', pressed: 'false', disabled: false },
    { name: 'Range', pressed: 'true', disabled: false },
    { name: 'Line', pressed: 'false', disabled: true },
  ]);
  await userEvent.keyboard('{Enter}');
  expect(states()).toEqual([
    { name: 'Text', pressed: 'false', disabled: false },
    { name: 'Range', pressed: 'false', disabled: false },
    { name: 'Line', pressed: 'false', disabled: true },
  ]);
});
