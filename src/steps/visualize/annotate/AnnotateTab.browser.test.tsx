import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { preview, type Studio, select } from '../visualize.browser';

const annotate = '#/visualize/annotate';

function annotations(studio: Studio) {
  return studio.getByRole('list', { name: 'Annotations', exact: true }).getByRole('listitem');
}

function textField(studio: Studio, name: string) {
  return studio.getByRole('tabpanel').getByRole('textbox', { name, exact: true });
}

async function addCallout(studio: Studio) {
  const type = studio.getByRole('radio', { name: 'Text callout', exact: true });
  (await type.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await textField(studio, 'X anchor').fill('2022-01-01');
  await textField(studio, 'Y anchor').fill('300');
  await textField(studio, 'Annotation text').fill('Peak year');
  await studio.getByRole('button', { name: 'Add annotation', exact: true }).click();
}

test.each([
  ['Title', 'A new title'],
  ['Description', 'A new description'],
  ['Notes', 'A new note'],
  ['Source', 'A new source'],
])('%s commits one undoable edit on blur', async (label, text) => {
  const studio = await renderStudio({ hash: annotate });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  const field = textField(studio, label);
  const rendered = preview(studio).getByText(text, { exact: true });
  await field.fill(text);
  await expect.element(rendered).not.toBeInTheDocument();
  await expect.element(undo).toBeDisabled();
  await studio.userEvent.tab();
  await expect.element(rendered).toBeVisible();
  await undo.click();
  await expect.element(rendered).not.toBeInTheDocument();
  await expect.element(undo).toBeDisabled();
});

test('adding a text callout lists and draws it', async () => {
  const studio = await renderStudio({ hash: annotate });
  await addCallout(studio);
  await expect.element(annotations(studio)).toHaveLength(1);
  await expect.element(annotations(studio).getByText('Peak year', { exact: true })).toBeVisible();
  await expect.element(preview(studio).getByText('Peak year', { exact: true })).toBeVisible();
});

test('removing a text callout takes it off the list and chart', async () => {
  const studio = await renderStudio({ hash: annotate });
  await addCallout(studio);
  await studio.getByRole('button', { name: 'Remove annotation 1', exact: true }).click();
  await expect.element(annotations(studio)).not.toBeInTheDocument();
  await expect
    .element(preview(studio).getByText('Peak year', { exact: true }))
    .not.toBeInTheDocument();
});

test('a text anchor on a numeric axis is refused', async () => {
  const studio = await renderStudio({ hash: annotate });
  await select(studio, /Reference axis$/, 'Y · horizontal line');
  await textField(studio, 'Y anchor').fill('lots');
  await textField(studio, 'Annotation text').fill('Target');
  await studio.getByRole('button', { name: 'Add annotation', exact: true }).click();
  await expect
    .element(studio.getByRole('tabpanel').getByRole('alert'))
    .toMatchTextContent(/^Use a numeric anchor on a numeric axis\.$/);
  await expect.element(annotations(studio)).not.toBeInTheDocument();
});
