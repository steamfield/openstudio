import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';

function hex(studio: Studio) {
  return studio.getByRole('textbox', { name: 'Color for Amazon', exact: true });
}

async function hexValue(studio: Studio) {
  const input = await hex(studio).findElement();
  if (!(input instanceof HTMLInputElement)) throw new Error('Expected a series color input');
  return input.value;
}

function history(studio: Studio, name: 'Undo' | 'Redo') {
  return studio.getByRole('button', { name, exact: true, includeHidden: true });
}

async function openPicker(studio: Studio) {
  await studio.getByRole('button', { name: /^Color for Amazon, #/ }).click();
  return studio.getByRole('dialog', { name: 'Color for Amazon', exact: true });
}

async function closePicker(studio: Studio) {
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('dialog', { name: 'Color for Amazon', exact: true }))
    .not.toBeInTheDocument();
}

async function adjustColor(studio: Studio) {
  const picker = await openPicker(studio);
  const area = picker.getByRole('slider', { name: /^Saturation and brightness\b/ }).first();
  const slider = await area.findElement();
  if (!(slider instanceof HTMLInputElement)) throw new Error('Expected a color slider input');
  slider.focus();
  return slider;
}

test('a typed series hex commits one undoable edit', async () => {
  const studio = await renderStudio();
  const undo = history(studio, 'Undo');
  const original = await hexValue(studio);
  const lastDigit = original.endsWith('0') ? 'f' : '0';
  const edited = original.slice(0, -1) + lastDigit;
  await hex(studio).fill(edited);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(hex(studio)).toHaveValue(edited);
  await expect.element(undo).toBeEnabled();
  await undo.click();
  await expect.element(undo).toBeDisabled();
  await expect.element(hex(studio)).toHaveValue(original);
});

test('the color picker previews changes without adding history while open', async () => {
  const studio = await renderStudio();
  const undo = history(studio, 'Undo');
  const slider = await adjustColor(studio);
  const original = slider.value;
  for (let step = 0; step < 3; step++) {
    await studio.userEvent.keyboard('{ArrowRight}');
    await expect.element(undo).toBeDisabled();
  }
  expect(slider.value).not.toBe(original);
});

test('closing the color picker commits one edit that Undo and Redo restore', async () => {
  const studio = await renderStudio();
  const undo = history(studio, 'Undo');
  const redo = history(studio, 'Redo');
  const original = await hexValue(studio);
  await adjustColor(studio);
  await studio.userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
  await closePicker(studio);
  await expect.element(undo).toBeEnabled();
  await expect.element(hex(studio)).not.toHaveValue(original);
  const changed = await hexValue(studio);

  await undo.click();
  await expect.element(undo).toBeDisabled();
  await expect.element(redo).toBeEnabled();
  await expect.element(hex(studio)).toHaveValue(original);
  await redo.click();
  await expect.element(redo).toBeDisabled();
  await expect.element(hex(studio)).toHaveValue(changed);
});

test('reopening and closing the unchanged picker adds no undo step', async () => {
  const studio = await renderStudio();
  const undo = history(studio, 'Undo');
  const original = await hexValue(studio);
  await adjustColor(studio);
  await studio.userEvent.keyboard('{ArrowRight}');
  await closePicker(studio);
  await expect.element(undo).toBeEnabled();
  await openPicker(studio);
  await closePicker(studio);
  await undo.click();
  await expect.element(undo).toBeDisabled();
  await expect.element(hex(studio)).toHaveValue(original);
});
