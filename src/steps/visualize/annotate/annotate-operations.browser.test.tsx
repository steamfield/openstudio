/** Named undo for edits from the Annotate tab and the chart canvas. */
import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import { chartOf } from '../../../core/spec-kind';
import { revenueSpec } from '../../../samples/patterns';
import { documentAction, goToTab, importData } from '../../../test/data-step';
import { SAMPLE_TITLE } from '../../../test/document-menu';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';

async function enableCanvasEditing(studio: Studio): Promise<void> {
  const editing = studio.getByRole('switch', { name: 'Edit chart elements', exact: true });
  (await editing.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(editing).toBeChecked();
}

test('adding Peak leaves a named undo step', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const callout = studio.getByRole('radio', { name: 'Text callout', exact: true });
  (await callout.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  for (const [name, value] of [
    ['X anchor', '2022-01-01'],
    ['Y anchor', '300'],
    ['Annotation text', 'Peak'],
  ]) {
    await studio.getByRole('textbox', { name, exact: true }).fill(value);
  }
  await studio.getByRole('button', { name: 'Add annotation', exact: true }).click();
  const note = preview(studio).getByText('Peak', { exact: true });
  await expect.element(note).toBeVisible();

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Add the note “Peak”');
  await undo.click();
  await expect.element(note).not.toBeInTheDocument();
});

test('changing the description names the subtitle edit and undo restores its previous text', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const description = studio.getByRole('textbox', { name: 'Description', exact: true });
  const previous = 'Annual revenue, 2019–2024 · $ billions';
  await expect.element(description).toHaveValue(previous);
  await description.fill('The latest estimates');
  await studio.userEvent.tab();

  const subtitle = preview(studio).getByText('The latest estimates', { exact: true });
  await expect.element(subtitle).toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Set the description to “The latest estimates”');
  await undo.click();
  await expect.element(description).toHaveValue(previous);
  await expect.element(subtitle).not.toBeInTheDocument();
  await expect.element(preview(studio).getByText(previous, { exact: true })).toBeVisible();
});

test('editing the title on the canvas names its undo step and restores the title', async () => {
  const studio = await renderStudio();
  await enableCanvasEditing(studio);

  const chart = preview(studio);
  const title = chart.getByText(SAMPLE_TITLE, { exact: true });
  await title.dblClick();
  const editor = chart.getByRole('textbox');
  await expect.element(editor).toHaveFocus();
  await editor.fill('Revenue in focus');
  await studio.userEvent.keyboard('{Enter}');
  const edited = chart.getByText('Revenue in focus', { exact: true });
  await expect.element(edited).toBeVisible();

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Edit the title');
  await undo.click();
  await expect.element(title).toBeVisible();
  await expect.element(edited).not.toBeInTheDocument();
});

test('a note added on the canvas can be removed from the inspector and restored by undo', async () => {
  const title = 'Weight and height';
  const project = newProject({
    mark: 'point',
    data: [
      { Weight: 50, Height: 160 },
      { Weight: 80, Height: 180 },
    ],
    encoding: {
      x: { field: 'Weight', type: 'quantitative' },
      y: { field: 'Height', type: 'quantitative' },
    },
    chrome: { title },
  });
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  await enableCanvasEditing(studio);
  const chart = preview(studio);
  await expect.element(chart.getByText(title, { exact: true })).toBeVisible();
  const { width, height } = (await chart.findElement()).getBoundingClientRect();
  await chart.dblClick({ position: { x: width / 2, y: height / 2 } });
  const editor = chart.getByRole('textbox');
  await expect.element(editor).toHaveFocus();
  await editor.fill('Midpoint');
  await studio.userEvent.keyboard('{Enter}');

  const note = chart.getByText('Midpoint', { exact: true });
  const list = studio.getByRole('list', { name: 'Annotations', exact: true });
  const listed = list.getByText('Midpoint', { exact: true });
  await expect.element(note).toBeVisible();
  await expect.element(listed).toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Add the note “Midpoint”');

  await list.getByRole('button', { name: 'Remove annotation 1', exact: true }).click();
  await expect.element(note).not.toBeInTheDocument();
  await expect.element(listed).not.toBeInTheDocument();
  await expect.element(undo).toHaveAccessibleDescription('Remove the note “Midpoint”');
  await undo.click();
  await expect.element(note).toBeVisible();
  await expect.element(listed).toBeVisible();
});

test('a canvas note on a temporal chart renders and saves its x anchor as an ISO date', async () => {
  const studio = await renderStudio();
  await enableCanvasEditing(studio);
  const chart = preview(studio);
  await expect.element(chart.getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  const { width, height } = (await chart.findElement()).getBoundingClientRect();
  await chart.dblClick({ position: { x: width / 2, y: height / 2 } });
  const editor = chart.getByRole('textbox');
  await expect.element(editor).toHaveFocus();
  await editor.fill('Revenue midpoint');
  await studio.userEvent.keyboard('{Enter}');

  const notes = chartOf(await readDocument(studio))?.annotations;
  expect(notes).toEqual([
    {
      id: expect.any(String),
      type: 'text',
      text: 'Revenue midpoint',
      x: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      y: expect.any(Number),
    },
  ]);
  await expect.element(chart.getByText('Revenue midpoint', { exact: true })).toBeVisible();
});

test.each([
  'Import data',
  'View JSON',
])('%s assigns note ids before the inspector can remove a note', async (entry) => {
  const studio = await renderStudio({
    hash: entry === 'Import data' ? '#/data' : '#/visualize/annotate',
  });
  const first = {
    type: 'text',
    x: '2021-01-01',
    y: 300,
    text: 'First imported note',
    responsive: false,
  };
  const second = { ...first, id: '', x: '2023-01-01', y: 450, text: 'Second imported note' };
  const json = JSON.stringify({ ...revenueSpec, annotations: [first, second] });
  if (entry === 'Import data') {
    await importData(studio, json);
    await goToTab(studio, 'Annotate');
  } else {
    await documentAction(studio, 'View JSON');
    const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
    await dialog.getByRole('textbox', { name: 'JSON spec', exact: true }).fill(json);
    await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();
    await expect.element(dialog).not.toBeInTheDocument();
  }
  const chart = preview(studio);
  const firstNote = chart.getByText(first.text, { exact: true });
  const secondNote = chart.getByText(second.text, { exact: true });
  await expect.element(firstNote).toBeVisible();
  await expect.element(secondNote).toBeVisible();
  expect(chartOf(await readDocument(studio))?.annotations).toEqual([
    { ...first, id: 'annotation-1' },
    { ...second, id: 'annotation-2' },
  ]);

  await studio.getByRole('button', { name: 'Remove annotation 1', exact: true }).click();
  await expect.element(firstNote).not.toBeInTheDocument();
  await expect.element(secondNote).toBeVisible();
  expect(chartOf(await readDocument(studio))?.annotations).toEqual([
    { ...second, id: 'annotation-2' },
  ]);
});

test.each([
  undefined,
  '',
  'repeated',
])('a saved note can be removed and edited even when its original id is %j', async (id) => {
  const spec = {
    ...revenueSpec,
    annotations: [
      { id, type: 'text' as const, x: '2021-01-01', y: 300, text: 'First note', responsive: false },
      {
        id,
        type: 'text' as const,
        x: '2023-01-01',
        y: 450,
        text: 'Second note',
        responsive: false,
      },
    ],
  };
  const project = { ...newProject(revenueSpec), spec };
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  const chart = preview(studio);
  const first = chart.getByText('First note', { exact: true });
  const second = chart.getByText('Second note', { exact: true });
  const list = studio.getByRole('list', { name: 'Annotations', exact: true });
  await expect.element(first).toBeVisible();
  await expect.element(second).toBeVisible();
  expect(chartOf(await readDocument(studio))?.annotations).toEqual([
    { ...spec.annotations[0], id: 'annotation-1' },
    { ...spec.annotations[1], id: 'annotation-2' },
  ]);

  await list.getByRole('button', { name: 'Remove annotation 1', exact: true }).click();
  await expect.element(first).not.toBeInTheDocument();
  await expect.element(second).toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Remove the note “First note”');
  await undo.click();
  await expect.element(first).toBeVisible();

  await enableCanvasEditing(studio);
  await first.dblClick();
  const editor = chart.getByRole('textbox');
  await expect.element(editor).toHaveFocus();
  await editor.fill('Revised note');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(chart.getByText('Revised note', { exact: true })).toBeVisible();
  await expect.element(first).not.toBeInTheDocument();
  await expect.element(second).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('Edit the note “First note”');
});
