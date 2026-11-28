import { expect, type Page, test } from '@playwright/test';
import { renameDocument } from './support/documentMenu';
import { choose, chosen, throttle } from './support/fixtures';
import { historyTooltip, redoButton, undoButton, undoWithKeys } from './support/history';
import { inspector } from './support/sheet';
import { goToStep, openEditor } from './support/shell';
import { goToTab } from './support/steps';

/** Undo and Redo say what they will do: the operation's label as description and tooltip. */

const FLUID = 'Fluid · continuous, bounded';

/** Sets Layout's Motion to Off, the change these tests undo. */
async function setMotionOff(page: Page): Promise<void> {
  await goToTab(page, 'Layout');
  await choose(inspector(page), 'Motion', 'Off');
}

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
});

test('history: with nothing to undo, Undo and Redo are disabled and say so', async ({ page }) => {
  await expect(undoButton(page)).toBeDisabled();
  await expect(undoButton(page)).toHaveAccessibleDescription('Nothing to undo');
  await expect(redoButton(page)).toBeDisabled();
  await expect(redoButton(page)).toHaveAccessibleDescription('Nothing to redo');
});

test('history: Undo names the change and Redo names it after undoing', async ({ page }) => {
  await setMotionOff(page);
  const undo = undoButton(page);
  await expect(undo).toHaveAccessibleName('Undo');
  await expect(undo).toHaveAccessibleDescription('Set motion to off');
  expect(await historyTooltip(page, undo)).toBe('Undo: set motion to off');
  await undo.click();
  await expect(redoButton(page)).toHaveAccessibleName('Redo');
  await expect(redoButton(page)).toHaveAccessibleDescription('Set motion to off');
  expect(await historyTooltip(page, redoButton(page))).toBe('Redo: set motion to off');
  await expect(undoButton(page)).toHaveAccessibleDescription('Nothing to undo');
});

test('history: renaming the document is a named step', async ({ page }) => {
  await renameDocument(page, 'Jobs');
  await expect(undoButton(page)).toHaveAccessibleDescription('Rename to “Jobs”');
  expect(await historyTooltip(page, undoButton(page))).toBe('Undo: rename to “Jobs”');
});

test('history: Cmd/Ctrl+Z undoes the named step', async ({ page }) => {
  await setMotionOff(page);
  await undoWithKeys(page);
  expect(await chosen(inspector(page), 'Motion')).toBe(FLUID);
  await expect(redoButton(page)).toHaveAccessibleDescription('Set motion to off');
});

test('history: the Data toolbar’s Undo shows the same label', async ({ page }) => {
  await setMotionOff(page);
  await goToStep(page, 'Data');
  const undo = undoButton(page);
  await expect(undo).toHaveAccessibleDescription('Set motion to off');
  expect(await historyTooltip(page, undo)).toBe('Undo: set motion to off');
});
