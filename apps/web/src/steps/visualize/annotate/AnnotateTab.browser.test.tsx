import { generateAltText } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { run } from '@openstudio/core/test/fixtures/operation-assertions';
import { rates, ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { addTypedNote, annotationList } from '../../../test/annotate-step';
import { goToTab } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio, sectionHead } from '../../../test/visualize-step';

const annotate = '#/visualize/annotate';

function annotations(studio: Studio) {
  return annotationList(studio).getByRole('row');
}

function textField(studio: Studio, name: string) {
  return studio.getByRole('tabpanel').getByRole('textbox', { name, exact: true });
}

async function addCallout(studio: Studio) {
  await addTypedNote(studio, { kind: 'Text', anchors: ['2022-01-01', '300'], text: 'Peak year' });
}

const CHROME_EDITS = [
  { label: 'Title', key: 'title', text: 'A new title' },
  { label: 'Description', key: 'subtitle', text: 'A new description' },
  { label: 'Notes', key: 'footer', text: 'A new note' },
  { label: 'Source name', key: 'source', text: 'A new source' },
  { label: 'Byline', key: 'byline', text: 'A new byline' },
] as const;
type ChromeEdit = (typeof CHROME_EDITS)[number];

// Each case edits a field after the one above it, so every undo is checked against an earlier
// edit in its own undo step. Two edits per case rather than one chain of all five keeps each case
// inside the test timeout on a loaded CI runner, where every edit and undo redraws the chart and
// takes about two seconds on development React.
const FOLLOWING_EDITS = CHROME_EDITS.slice(1).map((later, index) => ({
  name: later.label,
  earlierName: CHROME_EDITS[index].label,
  earlier: CHROME_EDITS[index] as ChromeEdit,
  later,
}));

/** Fills a text field, checks the chart draws it live and still draws it once blur commits it. */
async function editLive(studio: Studio, { label, text }: ChromeEdit) {
  const rendered = preview(studio).getByText(text, { exact: true });
  await textField(studio, label).fill(text);
  await expect.element(rendered).toBeVisible();
  await studio.userEvent.tab();
  await expect.element(rendered).toBeVisible();
}

test.each(FOLLOWING_EDITS)(
  '$name updates live and commits one undoable edit on blur, preserving the $earlierName edit',
  async ({ earlier, later }) => {
    const studio = await renderStudio({ hash: annotate });
    const undo = studio.getByRole('button', { name: 'Undo', exact: true });
    const chart = preview(studio);
    const drawn = (edit: ChromeEdit) => chart.getByText(edit.text, { exact: true });

    await expect.element(undo).toBeDisabled();
    await editLive(studio, earlier);
    await editLive(studio, later);
    await expect.element(drawn(earlier)).toBeVisible();
    expect((await readDocument(studio)).chrome).toMatchObject({
      [earlier.key]: earlier.text,
      [later.key]: later.text,
    });

    await undo.click();
    await expect.element(drawn(later)).not.toBeInTheDocument();
    await expect.element(drawn(earlier)).toBeVisible();
    await undo.click();
    await expect.element(drawn(earlier)).not.toBeInTheDocument();
    await expect.element(undo).toBeDisabled();
  },
);

test('alt text commits one undoable edit on blur, preserving the Byline edit', async () => {
  const studio = await renderStudio({ hash: annotate });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  const chart = preview(studio);
  const byline = CHROME_EDITS[4];

  await expect.element(undo).toBeDisabled();
  await editLive(studio, byline);
  await textField(studio, 'Alt text').fill('Revenue for five companies');
  await studio.userEvent.tab();
  await expect
    .element(chart.getByRole('img', { name: 'Revenue for five companies', exact: true }))
    .toBeVisible();
  expect(await readDocument(studio)).toMatchObject({
    chrome: { byline: byline.text },
    a11y: { description: 'Revenue for five companies' },
  });

  await undo.click();
  await expect.element(textField(studio, 'Alt text')).toHaveValue('');
  await expect.element(chart.getByText(byline.text, { exact: true })).toBeVisible();
  await undo.click();
  await expect.element(chart.getByText(byline.text, { exact: true })).not.toBeInTheDocument();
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
  await studio.getByRole('button', { name: 'Remove Peak year', exact: true }).click();
  await expect.element(annotations(studio)).not.toBeInTheDocument();
  await expect.element(studio.getByText('No notes yet.', { exact: true })).toBeVisible();
  await expect
    .element(preview(studio).getByText('Peak year', { exact: true }))
    .not.toBeInTheDocument();
});

test('a text anchor on a numeric axis is refused', async () => {
  const studio = await renderStudio({ hash: annotate });
  await addTypedNote(studio, { kind: 'Line', anchors: ['lots'], text: 'Target' });
  await expect
    .element(studio.getByRole('tabpanel').getByRole('alert'))
    .toMatchTextContent(/^Use a numeric anchor on a numeric axis\.$/);
  await expect.element(annotations(studio)).not.toBeInTheDocument();
  await expect.element(studio.getByText('No notes yet.', { exact: true })).toBeVisible();
});

test('Text fields show their guidance under a summary of the filled fields', async () => {
  const studio = await renderStudio({ hash: annotate });
  await expect
    .element(sectionHead(studio, 'Text Title, description, notes and 1 more'))
    .toBeVisible();
  await expect.element(textField(studio, 'Byline')).toHaveAttribute('placeholder', 'Name or desk');
  await expect
    .element(studio.getByText('Shown in the footer when filled in.', { exact: true }))
    .toBeVisible();
  await expect
    .element(textField(studio, 'Notes'))
    .toHaveAttribute('placeholder', 'Method, caveats or definitions, shown under the chart');
  await expect
    .element(textField(studio, 'Alt text'))
    .toHaveAttribute('placeholder', generateAltText(revenueSpec, revenueSpec.data));
  await expect
    .element(
      studio.getByText('Left empty, the generated description shown here is used.', {
        exact: true,
      }),
    )
    .toBeVisible();
});

test('Clearing every field but Title shortens the Text summary to Title alone', async () => {
  const studio = await renderStudio({ hash: annotate });
  await expect
    .element(sectionHead(studio, 'Text Title, description, notes and 1 more'))
    .toBeVisible();
  for (const name of ['Description', 'Notes', 'Source name', 'Byline', 'Alt text']) {
    await textField(studio, name).fill('');
    await studio.userEvent.tab();
  }
  await expect.element(sectionHead(studio, 'Text Title')).toBeVisible();
});

test('authored alt text replaces the preview label and clearing it restores the generated label', async () => {
  const studio = await renderStudio({ hash: annotate });
  const generated = preview(studio).getByRole('img', {
    name: generateAltText(revenueSpec, revenueSpec.data),
    exact: true,
  });
  await expect.element(generated).toBeVisible();
  await textField(studio, 'Alt text').fill('Revenue for five companies');
  await studio.userEvent.tab();
  const authored = preview(studio).getByRole('img', {
    name: 'Revenue for five companies',
    exact: true,
  });
  await expect.element(authored).toBeVisible();
  await expect.element(generated).not.toBeInTheDocument();
  await textField(studio, 'Alt text').fill('');
  await studio.userEvent.tab();
  await expect.element(authored).not.toBeInTheDocument();
  await expect.element(generated).toBeVisible();
});
test('reads a legacy top-level description as alt text', async () => {
  const studio = await renderStudio({
    hash: annotate,
    project: newProject({ ...revenueSpec, description: 'Seeded alt' }),
  });
  await expect.element(textField(studio, 'Alt text')).toHaveValue('Seeded alt');
});
test('tables show the text fields and an Alt text field read before the table', async () => {
  const studio = await renderStudio({ hash: annotate, project: newProject(ratesTable) });
  for (const name of ['Title', 'Description', 'Notes', 'Source name', 'Byline', 'Alt text'])
    await expect.element(textField(studio, name)).toBeVisible();
  await expect
    .element(textField(studio, 'Alt text'))
    .toHaveAccessibleDescription('Screen readers read this before the table.');
});
test('alt text survives switching to Column and returning to Annotate', async () => {
  const project = newProject(rates);
  expect(run(project, 'chartType.choose', { type: 'column' }).ok).toBe(true);
  const studio = await renderStudio({ hash: annotate, project });
  await textField(studio, 'Alt text').fill('Revenue for five companies');
  await studio.userEvent.tab();
  await goToTab(studio, 'Chart type');
  const column = studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: 'Column', exact: true });
  await column.click();
  await expect.element(column).toHaveAttribute('aria-selected', 'true');
  await goToTab(studio, 'Annotate');
  await expect.element(textField(studio, 'Alt text')).toHaveValue('Revenue for five companies');
});
