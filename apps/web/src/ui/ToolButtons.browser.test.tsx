/** A placement toolbar can have one tool or none armed. */
import '../styles/app.css';
import { useState } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { ToolButtons } from './ToolButtons';

function Tools() {
  const [value, setValue] = useState<'text' | 'range' | 'refline' | null>(null);
  return (
    <ToolButtons<'text' | 'range' | 'refline'>
      label="Add a note"
      options={[
        { value: 'text', label: 'Text' },
        { value: 'range', label: 'Range' },
        { value: 'refline', label: 'Line', isDisabled: true },
      ]}
      value={value}
      onChange={setValue}
    />
  );
}
test('pressing a second tool releases the first and pressing it again clears the group', async () => {
  onTestFinished(cleanup);
  const view = await render(<Tools />);
  const group = view.getByRole('group', { name: 'Add a note', exact: true });
  await expect.element(group).toBeVisible();
  const text = group.getByRole('button', { name: 'Text', exact: true });
  const range = group.getByRole('button', { name: 'Range', exact: true });
  await expect.element(text).toHaveAttribute('aria-pressed', 'false');
  await text.click();
  await expect.element(text).toHaveAttribute('aria-pressed', 'true');
  await range.click();
  await expect.element(text).toHaveAttribute('aria-pressed', 'false');
  await expect.element(range).toHaveAttribute('aria-pressed', 'true');
  await range.click();
  await expect.element(range).toHaveAttribute('aria-pressed', 'false');
  await expect.element(group.getByRole('button', { name: 'Line', exact: true })).toBeDisabled();
});
