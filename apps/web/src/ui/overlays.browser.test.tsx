import { useState } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { holdOverlayExit, settleOverlays } from '../test/overlay-motion';
import { emulateReducedMotion } from '../test/reduced-motion';
import { echo, renderSpecimen } from '../test/specimen';
import { Button, Combobox, Field, Popover, Select } from './index';

test('Select chooses by keyboard type-ahead and returns focus', async () => {
  const { studio, block } = await renderSpecimen('Select');
  const trigger = block.getByRole('button', { name: /Measure/ });
  const listbox = studio.getByRole('listbox');

  await expect.element(trigger).toHaveTextContent('Choose a field');
  (await trigger.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(listbox).toBeVisible();
  await studio.userEvent.keyboard('no');
  await expect.element(listbox.getByRole('option', { name: /^Note/ })).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(listbox).not.toBeInTheDocument();
  await expect.element(trigger).toHaveTextContent('Note');
  await expect.element(trigger).toHaveFocus();
  await expect.element(echo(block, 'Measure')).toMatchTextContent(/^note$/);
});

test.each([
  { control: 'Select', Picker: Select, role: 'button' },
  { control: 'Combobox', Picker: Combobox, role: 'combobox' },
] as const)(
  '$control retains a disabled selection until another option is chosen',
  async ({ Picker, role }) => {
    onTestFinished(cleanup);
    function SortOrder() {
      const [value, setValue] = useState('custom');
      return (
        <Field label="Sort order">
          <Picker
            label="Sort order"
            value={value}
            options={[
              { value: 'custom', label: 'Custom order', meta: 'Saved', isDisabled: true },
              { value: 'ascending', label: 'Ascending', meta: 'A–Z' },
            ]}
            onChange={setValue}
          />
        </Field>
      );
    }
    const view = await render(<SortOrder />);
    const trigger = view.getByRole(role, { name: /Sort order/ });
    await trigger.click();
    const listbox = page.getByRole('listbox');
    const retained = listbox.getByRole('option', { name: 'Custom order', selected: true });
    await expect.element(retained).toBeVisible();
    await expect.element(retained).toBeDisabled();
    // The decorative check takes space after the note only on an enabled selection.
    const rightEdge = (note: string) =>
      listbox.getByText(note).element().getBoundingClientRect().right;
    expect(rightEdge('Saved')).toBe(rightEdge('A–Z'));

    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect.element(listbox).not.toBeInTheDocument();
    if (role === 'combobox') await expect.element(trigger).toHaveValue('Ascending');
    else await expect.element(trigger).toHaveTextContent('Ascending');
    await expect.element(trigger).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect
      .element(listbox.getByRole('option', { name: 'Ascending', selected: true }))
      .toBeVisible();
    expect(rightEdge('Saved')).toBeGreaterThan(rightEdge('A–Z'));
  },
);

async function renderCombobox() {
  const { studio, block } = await renderSpecimen('Combobox');
  const input = block.getByRole('combobox', { name: 'Find a column', exact: true });
  const listbox = studio.getByRole('listbox');

  // A scroll closes the list. Let the browser dispatch the scroll event before typing.
  (await input.findElement()).scrollIntoView({ block: 'center' });
  await new Promise(requestAnimationFrame);
  return { block, input, listbox, studio };
}

test('Combobox filters the options as the user types', async () => {
  const { input, listbox } = await renderCombobox();
  await input.fill('re');

  await expect.element(listbox).toBeVisible();
  await expect
    .poll(() =>
      listbox
        .getByRole('option')
        .elements()
        .map((option) => option.textContent),
    )
    .toEqual(['Region', 'Custom order (retained)']);
});

test('Combobox opens its whole list on a click, not on focus, then ranks options that start with the text first', async () => {
  const { input, listbox, studio } = await renderCombobox();
  const shown = () =>
    listbox
      .getByRole('option')
      .elements()
      .map((option) => option.textContent);
  (await input.findElement()).focus();
  await new Promise(requestAnimationFrame);
  await expect.element(input).toHaveAttribute('aria-expanded', 'false');
  await expect.element(listbox).not.toBeInTheDocument();

  await studio.userEvent.click(input);
  await expect.element(listbox).toBeVisible();
  await expect
    .poll(shown)
    .toEqual(['Year', 'Rate3.6 to 8.1', 'Note', 'Region', 'Custom order (retained)']);
  await input.fill('r');
  await expect.poll(shown).toEqual(['Rate3.6 to 8.1', 'Region', 'Custom order (retained)', 'Year']);
});

test('Combobox opens its whole list on ArrowDown from the keyboard', async () => {
  const { input, listbox, studio } = await renderCombobox();
  (await input.findElement()).focus();
  await studio.userEvent.keyboard('{ArrowDown}');

  await expect.element(listbox).toBeVisible();
  await expect
    .poll(() =>
      listbox
        .getByRole('option')
        .elements()
        .map((option) => option.textContent),
    )
    .toEqual(['Year', 'Rate3.6 to 8.1', 'Note', 'Region', 'Custom order (retained)']);
});

test('Combobox shows No matches when the query has no results', async () => {
  const { input, studio } = await renderCombobox();
  await input.fill('zzz');

  await expect.element(studio.getByText('No matches', { exact: true })).toBeVisible();
});

test('Combobox displays and reports the chosen option', async () => {
  const { block, input, listbox } = await renderCombobox();
  await input.fill('No');
  await expect.element(listbox).toBeVisible();
  // A click while the option moves can scroll the specimen page and dismiss the list.
  await settleOverlays();
  await listbox.getByRole('option', { name: /^Note/ }).click();

  await expect.element(input).toHaveValue('Note');
  await expect.element(echo(block, 'Found column')).toMatchTextContent(/^note$/);
});

async function renderMenu() {
  const { studio, block } = await renderSpecimen('Menu');
  const trigger = block.getByRole('button', {
    name: 'Unemployment rate, document menu',
    exact: true,
  });
  const menu = studio.getByRole('menu', { name: 'Unemployment rate', exact: true });
  return { block, menu, studio, trigger };
}

test('Menu moves focus with ArrowDown and runs the selected action on Enter', async () => {
  const { block, menu, studio, trigger } = await renderMenu();

  (await trigger.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(menu).toBeVisible();
  await expect
    .element(menu.getByRole('menuitem', { name: 'Duplicate', exact: true }))
    .toHaveFocus();
  await studio.userEvent.keyboard('{ArrowDown}');
  await expect.element(menu.getByRole('menuitem', { name: /^Download project/ })).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(menu).not.toBeInTheDocument();
  await expect.element(echo(block, 'Menu action')).toMatchTextContent(/^Download project$/);
});

test('Menu opens on click and exposes the danger action', async () => {
  const { menu, trigger } = await renderMenu();
  await trigger.click();

  await expect.element(menu).toBeVisible();
  await expect
    .element(menu.getByRole('menuitem', { name: 'Delete chart', exact: true }))
    .toBeVisible();
});

test('Menu closes and restores trigger focus on Escape', async () => {
  const { menu, studio, trigger } = await renderMenu();
  await trigger.click();
  await expect.element(menu).toBeVisible();

  await studio.userEvent.keyboard('{Escape}');
  await expect.element(menu).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
});

async function renderPopover(name: string) {
  const { studio, block } = await renderSpecimen('Popover');
  const trigger = block.getByRole('button', { name, exact: true });
  const panel = studio.getByRole('dialog', { name, exact: true });
  return { block, panel, studio, trigger };
}

function watchOverlay() {
  const motion: string[] = [];
  const record = (event: AnimationEvent) => {
    if (event.animationName.startsWith('overlay-')) motion.push(event.animationName);
  };
  document.addEventListener('animationstart', record);
  onTestFinished(() => document.removeEventListener('animationstart', record));
  return motion;
}

test('Popover settles on open and fades away before unmounting', async () => {
  const { panel, studio, trigger } = await renderPopover('About this chart');
  const motion = watchOverlay();
  await trigger.click();
  await expect.element(panel).toBeVisible();
  await expect.poll(() => motion).toEqual(['overlay-enter']);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(panel).not.toBeInTheDocument();
  await expect.poll(() => motion).toEqual(['overlay-enter', 'overlay-exit']);
});

test('Popover skips both animations with reduced motion', async () => {
  await emulateReducedMotion();
  const { panel, studio, trigger } = await renderPopover('About this chart');
  const motion = watchOverlay();
  await trigger.click();
  await expect.element(panel).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(panel).not.toBeInTheDocument();
  expect(motion).toEqual([]);
});

test('Popover shows its content and restores trigger focus on Escape', async () => {
  const { panel, studio, trigger } = await renderPopover('About this chart');

  await trigger.click();
  await expect.element(panel).toBeVisible();
  await expect.element(panel).toMatchTextContent(/Bureau of Labor Statistics/);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
});

test('Popover closes on an outside press', async () => {
  const { panel, studio, trigger } = await renderPopover('About this chart');
  await trigger.click();
  await expect.element(panel).toBeVisible();

  // Click the viewport corner outside the floating panel.
  const frame = window.frameElement?.getBoundingClientRect();
  await studio.userEvent.pointer({
    keys: '[MouseLeft]',
    coords: { x: (frame?.left ?? 0) + 2, y: (frame?.top ?? 0) + 2 },
  });
  await expect.element(panel).not.toBeInTheDocument();
});

test('Popover closes from an inside action and restores trigger focus', async () => {
  const { block, panel, trigger } = await renderPopover('Chart actions');
  const readout = echo(block, 'Chart actions');

  await trigger.click();
  await expect.element(panel).toBeVisible();
  await expect.element(readout).toMatchTextContent(/^open$/);
  await panel.getByRole('button', { name: 'Download project', exact: true }).click();
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(readout).toMatchTextContent(/^closed$/);
  await expect.element(trigger).toHaveFocus();
});

test('Popover reports Escape to its owner', async () => {
  const { block, panel, studio, trigger } = await renderPopover('Chart actions');
  const readout = echo(block, 'Chart actions');

  await trigger.click();
  await expect.element(panel).toBeVisible();
  await expect.element(readout).toMatchTextContent(/^open$/);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(readout).toMatchTextContent(/^closed$/);
});

async function openDialog() {
  const { studio, block } = await renderSpecimen('Dialog');
  const opener = block.getByRole('button', { name: 'Import data', exact: true });
  const dialog = studio.getByRole('dialog', { name: 'Start with your data', exact: true });
  await opener.click();
  await expect.element(dialog).toBeVisible();
  return { block, dialog, opener, studio };
}

test('Dialog names the modal and keeps keyboard focus inside it', async () => {
  const { dialog, studio } = await openDialog();
  await expect
    .element(dialog.getByRole('heading', { name: 'Start with your data', exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Close Start with your data', exact: true }))
    .toBeVisible();

  const focusInside = () => dialog.element().contains(document.activeElement);
  await expect.poll(focusInside).toBe(true);
  for (let i = 0; i < 6; i++) {
    await studio.userEvent.tab();
    expect(focusInside(), `Focus stays in the dialog after Tab ${i + 1}`).toBe(true);
  }
});

test('Dialog closes and restores opener focus on Escape', async () => {
  const { block, dialog, opener, studio } = await openDialog();
  const readout = echo(block, 'Dialog');

  await expect.element(readout).toMatchTextContent(/^open$/);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(opener).toHaveFocus();
  await expect.element(readout).toMatchTextContent(/^closed$/);
});

test('A long Select at the foot of the window stays open on click and scrolls to a far option', async () => {
  onTestFinished(cleanup);
  const options = Array.from({ length: 300 }, (_, i) => ({
    value: `model-${i}`,
    label: `Model ${i}`,
  }));
  const chosen: string[] = [];
  function LongSelect() {
    const [value, setValue] = useState('model-0');
    return (
      <div className="fixed inset-x-0 bottom-0 p-2">
        <Select
          label="Model"
          value={value}
          options={options}
          onChange={(next) => {
            chosen.push(next);
            setValue(next);
          }}
        />
      </div>
    );
  }
  const view = await render(<LongSelect />);
  const trigger = view.getByRole('button', { name: /Model/ });

  // A real click: pointer down opens the list, pointer up lands on the same spot.
  await userEvent.click(trigger);
  const listbox = page.getByRole('listbox');
  await expect.element(listbox).toBeVisible();
  expect(chosen).toEqual([]);

  const far = listbox.getByRole('option', { name: 'Model 250', exact: true });
  (await far.findElement()).scrollIntoView({ block: 'center' });
  await userEvent.click(far);
  await expect.element(listbox).not.toBeInTheDocument();
  await expect.element(trigger).toHaveTextContent('Model 250');
  expect(chosen).toEqual(['model-250']);
});

test('reopening a fading popover starts a fresh form and focus scope', async () => {
  onTestFinished(cleanup);
  const view = await render(
    <Popover label="Notes" trigger={<Button>Notes</Button>}>
      <input aria-label="Notes" />
    </Popover>,
  );
  const trigger = view.getByRole('button', { name: 'Notes' });
  const notes = page.getByRole('textbox', { name: 'Notes' });
  const paused = holdOverlayExit();
  await trigger.click();
  await notes.fill('Unfinished');
  await userEvent.keyboard('{Escape}');
  await paused();
  await trigger.click();
  await expect.element(notes).toHaveValue('');
  await expect.element(page.getByRole('dialog', { name: 'Notes' })).toHaveFocus();
});
