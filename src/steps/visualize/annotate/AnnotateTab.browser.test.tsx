import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio, select } from '../../../test/visualize-step';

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

test('each text field commits one undoable edit on blur and preserves the other edits', async () => {
  const studio = await renderStudio({ hash: annotate });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  const chart = preview(studio);
  const chrome = {
    title: 'A new title',
    subtitle: 'A new description',
    footer: 'A new note',
    source: 'A new source',
  };
  const edits = [
    ['Title', chrome.title],
    ['Description', chrome.subtitle],
    ['Notes', chrome.footer],
    ['Source', chrome.source],
  ] as const;

  await expect.element(undo).toBeDisabled();
  for (const [label, text] of edits) {
    const rendered = chart.getByText(text, { exact: true });
    await textField(studio, label).fill(text);
    await expect.element(rendered).not.toBeInTheDocument();
    await studio.userEvent.tab();
    await expect.element(rendered).toBeVisible();
  }
  for (const [, text] of edits) {
    await expect.element(chart.getByText(text, { exact: true })).toBeVisible();
  }
  expect(await readDocument(studio)).toMatchObject({ chrome });

  for (const [index, [, text]] of [...edits.entries()].reverse()) {
    await undo.click();
    await expect.element(chart.getByText(text, { exact: true })).not.toBeInTheDocument();
    for (const [, retained] of edits.slice(0, index)) {
      await expect.element(chart.getByText(retained, { exact: true })).toBeVisible();
    }
  }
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
