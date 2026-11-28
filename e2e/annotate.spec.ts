import { expect, test } from '@playwright/test';
import { annotations, removeAnnotation } from './support/annotate';
import { choose, press } from './support/fixtures';
import { downloadProject } from './support/documentMenu';
import { inspector } from './support/sheet';
import { openEditor, paper } from './support/shell';
import { goToTab, openSection } from './support/steps';

test.beforeEach(async ({ page }) => {
  await openEditor(page);
});

test('annotate: Title, Description, Notes and Source each commit one edit on blur', async ({
  page,
}) => {
  await goToTab(page, 'Annotate');
  const panel = inspector(page);
  const edits: [string, string][] = [
    ['Title', 'A new title'],
    ['Description', 'A new description'],
    ['Notes', 'A new note'],
    ['Source', 'A new source'],
  ];
  for (const [label, text] of edits) {
    const field = panel.getByRole('textbox', { name: label, exact: true });
    await field.fill(text);
    await expect(paper(page)).not.toContainText(text);
    await field.press('Tab');
    await expect(paper(page)).toContainText(text);
  }
  const chrome = JSON.stringify((await downloadProject(page)).spec.chrome);
  for (const [, text] of edits) expect(chrome).toContain(text);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(paper(page)).not.toContainText('A new source');
  await expect(paper(page)).toContainText('A new note');
});

test('annotate: a text callout is listed, drawn and removed', async ({ page }) => {
  await goToTab(page, 'Annotate');
  const panel = inspector(page);
  await openSection(panel, 'Annotations');
  await choose(panel, 'Annotation type', 'Text callout');
  await panel.getByRole('textbox', { name: 'X anchor', exact: true }).fill('2022-01-01');
  await panel.getByRole('textbox', { name: 'Y anchor', exact: true }).fill('300');
  await panel.getByRole('textbox', { name: 'Annotation text', exact: true }).fill('Peak year');
  await panel.getByRole('button', { name: 'Add annotation', exact: true }).click();
  await expect(annotations(page)).toHaveCount(1);
  await expect(annotations(page).first()).toContainText('Peak year');
  await expect(paper(page)).toContainText('Peak year');
  await removeAnnotation(page, 1);
  await expect(annotations(page)).toHaveCount(0);
  await expect(paper(page)).not.toContainText('Peak year');
});

test('annotate: a text anchor on a numeric axis is refused', async ({ page }) => {
  await goToTab(page, 'Annotate');
  const panel = inspector(page);
  await openSection(panel, 'Annotations');
  await choose(panel, 'Reference axis', 'Y · horizontal line');
  await panel.getByRole('textbox', { name: 'Y anchor', exact: true }).fill('lots');
  await panel.getByRole('textbox', { name: 'Annotation text', exact: true }).fill('Target');
  await panel.getByRole('button', { name: 'Add annotation', exact: true }).click();
  await expect(panel.getByRole('alert')).toHaveText('Use a numeric anchor on a numeric axis.');
  await expect(annotations(page)).toHaveCount(0);
});

test('layout: motion and attribution change the document', async ({ page }) => {
  await goToTab(page, 'Layout');
  const panel = inspector(page);
  await choose(panel, 'Motion', 'Off');
  expect((await downloadProject(page)).spec.animation).toBe(false);
  const attribution = panel.getByRole('switch', { name: 'Include OpenChart attribution' });
  const before = (await downloadProject(page)).spec.watermark === true;
  await press(attribution);
  expect((await downloadProject(page)).spec.watermark).toBe(!before);
});
