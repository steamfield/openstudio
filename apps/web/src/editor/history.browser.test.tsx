import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';
import { expectTooltip } from '../test/tooltip';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function historyButton(studio: Studio, name: 'Undo' | 'Redo') {
  return studio.getByRole('button', { name, exact: true });
}

function motion(studio: Studio) {
  return studio.getByRole('button', { name: /\bMotion$/ });
}

async function setMotionOff(studio: Studio) {
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await motion(studio).click();
  const listbox = studio.getByRole('listbox');
  await listbox.getByRole('option', { name: 'Off', exact: true }).click();
  await expect.element(listbox).not.toBeInTheDocument();
}

test('with nothing to undo, Undo and Redo are disabled and say so', async () => {
  const studio = await renderStudio();
  const undo = historyButton(studio, 'Undo');
  const redo = historyButton(studio, 'Redo');
  await expect.element(undo).toBeDisabled();
  await expect.element(undo).toHaveAccessibleDescription('Nothing to undo');
  await expect.element(redo).toBeDisabled();
  await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
});

test('Undo names the change and Redo names it after undoing', async () => {
  const studio = await renderStudio();
  await setMotionOff(studio);
  const undo = historyButton(studio, 'Undo');
  const redo = historyButton(studio, 'Redo');
  await expect.element(undo).toHaveAccessibleName('Undo');
  await expect.element(undo).toHaveAccessibleDescription('Set motion to off');
  await expectTooltip(studio, undo, /^Undo: set motion to off$/);
  await undo.click();
  await expect.element(redo).toHaveAccessibleName('Redo');
  await expect.element(redo).toHaveAccessibleDescription('Set motion to off');
  await expectTooltip(studio, redo, /^Redo: set motion to off$/);
  await expect.element(undo).toHaveAccessibleDescription('Nothing to undo');
});

test('renaming the document is a named step', async () => {
  const studio = await renderStudio();
  const trigger = studio.getByRole('banner').getByRole('button', { name: /, document menu$/ });
  await trigger.click();
  await studio.getByRole('dialog').getByRole('textbox', { name: 'Name', exact: true }).fill('Jobs');
  await trigger.click({ force: true });
  await expect.element(studio.getByRole('dialog')).not.toBeInTheDocument();

  const undo = historyButton(studio, 'Undo');
  await expect.element(undo).toHaveAccessibleDescription('Rename to “Jobs”');
  await expectTooltip(studio, undo, /^Undo: rename to “Jobs”$/);
});

test('Cmd/Ctrl+Z outside a text field undoes the named step', async () => {
  const studio = await renderStudio();
  await setMotionOff(studio);
  await expect.element(motion(studio)).toHaveFocus();
  await studio.userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}');
  await expect.element(motion(studio)).toMatchTextContent(/^Fluid · continuous, bounded$/);
  await expect
    .element(historyButton(studio, 'Redo'))
    .toHaveAccessibleDescription('Set motion to off');
});
