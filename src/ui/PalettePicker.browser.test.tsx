import '../test/studio';
/** Palette picker names and keyboard selection. */
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { PalettePicker } from './PalettePicker';

test('names palette options and commits one keyboard choice', async () => {
  onTestFinished(cleanup);
  const changed = vi.fn();
  function Picker() {
    const [value, setValue] = useState('theme');
    return (
      <PalettePicker
        label="Palette"
        options={[
          { id: 'theme', name: 'Theme', colors: [`#${'112233'}`] },
          { id: 'blue', name: 'Blues', colors: [`#${'112244'}`, `#${'223355'}`] },
        ]}
        value={value}
        onChange={(id) => {
          setValue(id);
          changed(id);
        }}
      />
    );
  }
  const view = await render(<Picker />);
  const trigger = view.getByRole('button', { name: /Palette$/ });
  await expect.element(trigger).toHaveTextContent('Theme');
  (await trigger.findElement()).focus();
  await userEvent.keyboard(' ');
  await expect.element(view.getByRole('option', { name: 'Theme', exact: true })).toBeVisible();
  await expect.element(view.getByRole('option', { name: 'Blues', exact: true })).toBeVisible();
  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(changed.mock.calls).toEqual([['blue']]);
  await expect.element(trigger).toHaveTextContent('Blues');
});
