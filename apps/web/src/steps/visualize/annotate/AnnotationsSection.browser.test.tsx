/** Typed annotation creation, selection and settings. */

import { chartOf } from '@openstudio/core/spec-kind';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { addTypedNote, annotationRow, openAddWithValues } from '../../../test/annotate-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, sectionHead, select } from '../../../test/visualize-step';

const hash = '#/visualize/annotate';
const phoneHelp =
  'A narrow chart can move the note to the numbered list below; below 400px one note stays on the chart.';
test('empty notes show the hint, None summary and empty list copy', async () => {
  const studio = await renderStudio({ hash });
  await expect.element(sectionHead(studio, 'Annotations None')).toBeVisible();
  await expect
    .element(studio.getByText('Double-click the chart where the note goes.', { exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText('No notes yet.', { exact: true })).toBeVisible();
});
test.each([
  ['Text', ['2022-01-01', '300'], 'Peak', 'Add the note “Peak”'],
  ['Range', ['2020-01-01', '2021-01-01'], 'Recession', 'Add the range “Recession”'],
  ['Line', ['300'], 'Target', 'Add a line at 300'],
] as const)('adds %s with keyboard alone', async (kind, anchors, text, label) => {
  const studio = await renderStudio({ hash });
  await openAddWithValues(studio);
  const radio = studio
    .getByRole('radiogroup', { name: 'Note type', exact: true })
    .getByRole('radio', { name: kind, exact: true });
  (await radio.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  if (kind === 'Line')
    await expect
      .element(studio.getByRole('tabpanel'))
      .toMatchTextContent(/Draw a horizontal line at this point on the revenue axis\./);
  for (const anchor of anchors) {
    await studio.userEvent.tab();
    await studio.userEvent.keyboard(anchor);
    if (anchor.includes('-')) {
      const field = document.activeElement as HTMLInputElement;
      expect(field.value).toBe(anchor);
      expect(field.scrollWidth).toBeLessThanOrEqual(field.clientWidth);
    }
  }
  await studio.userEvent.tab();
  await studio.userEvent.keyboard(text);
  if (kind !== 'Line') await studio.userEvent.tab();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(annotationRow(studio, text)).toHaveAccessibleName(`${text}, ${kind}`);
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription(label);
  const notes = chartOf(await readDocument(studio))?.annotations;
  const expected =
    kind === 'Text'
      ? { id: expect.any(String), type: 'text', x: anchors[0], y: 300, text }
      : kind === 'Range'
        ? { id: expect.any(String), type: 'range', x1: anchors[0], x2: anchors[1], label: text }
        : { id: expect.any(String), type: 'refline', y: 300, label: text };
  expect(notes).toEqual([expected]);
});
test('a corrected value adds the note after the first one was refused', async () => {
  const studio = await renderStudio({ hash });
  await addTypedNote(studio, { kind: 'Text', anchors: ['2022-01-01', '30o'], text: 'Peak' });
  const alert = studio.getByRole('alert');
  await expect.element(alert).toHaveTextContent('Use a numeric anchor on a numeric axis.');
  const form = studio.getByRole('group', { name: 'Add with values', exact: true });
  await form.getByRole('textbox', { name: 'Anchor revenue', exact: true }).fill('300');
  await expect.element(alert).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(annotationRow(studio, 'Peak')).toBeVisible();
  expect(chartOf(await readDocument(studio))?.annotations).toEqual([
    { id: expect.any(String), type: 'text', x: '2022-01-01', y: 300, text: 'Peak' },
  ]);
});
test('a pie offers a description instead of adding an invisible note', async () => {
  const studio = await renderStudio({ hash, project: chartProject('pie', { refine: 0 }) });
  const before = await readDocument(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Add with values' }))
    .not.toBeInTheDocument();
  await expect
    .element(
      studio.getByText('A pie has no axes for notes. Use Description instead.', { exact: true }),
    )
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Description', exact: true }).fill('Budget for 2026');
  await studio.userEvent.tab();
  await expect.element(preview(studio).getByText('Budget for 2026', { exact: true })).toBeVisible();
  expect(await readDocument(studio)).toEqual({
    ...before,
    chrome: { ...before.chrome, subtitle: 'Budget for 2026' },
  });
});
test.each(['press', 'Enter'] as const)(
  'selecting a row by %s changes the settings and selection',
  async (action) => {
    const studio = await renderStudio({ hash, project: annotatedProject() });
    await expect.element(sectionHead(studio, 'Annotations 2')).toBeVisible();
    await annotationRow(studio, 'Peak').click();
    await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
    const later = annotationRow(studio, 'Later');
    if (action === 'press') await later.click();
    else {
      (await later.findElement()).focus();
      await studio.userEvent.keyboard('{Enter}');
    }
    await expect.element(later).toHaveAttribute('aria-selected', 'true');
    await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'false');
    await expect
      .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
      .toHaveValue('Later');
  },
);
test('editing Anchored at moves the full note and bad input keeps its anchor', async () => {
  const project = annotatedProject();
  const studio = await renderStudio({ hash, project });
  await annotationRow(studio, 'Peak').click();
  const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
  const date = studio.getByRole('textbox', { name: 'Anchor year', exact: true });
  await expect.element(date).toHaveValue('2022-01-01');
  expect(date.element().scrollWidth).toBeLessThanOrEqual(date.element().clientWidth);
  await anchor.fill('350');
  await studio.userEvent.tab();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Move the note “Peak”');
  const expected = [
    { id: 'peak', type: 'text', x: '2022-01-01', y: 350, text: 'Peak' },
    { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later' },
  ];
  expect(chartOf(await readDocument(studio))?.annotations).toEqual(expected);
  await anchor.fill('lots');
  await studio.userEvent.tab();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Use a numeric anchor on a numeric axis.');
  await expect
    .element(anchor)
    .toHaveAccessibleDescription('Use a numeric anchor on a numeric axis.');
  expect(chartOf(await readDocument(studio))?.annotations).toEqual(expected);
});
// annotatedProject's two notes; each settings case edits Peak and leaves Later as it was.
const PEAK = { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak' };
const LATER = { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later' };

test('editing a note’s text commits one edit named for the note', async () => {
  const studio = await renderStudio({ hash, project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  await studio.getByRole('textbox', { name: 'Text', exact: true }).fill('Edited Peak');
  await studio.userEvent.tab();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit the note “Peak”');
  expect(chartOf(await readDocument(studio))?.annotations).toEqual([
    { ...PEAK, text: 'Edited Peak' },
    LATER,
  ]);
});

test('turning off a note’s connector commits a named edit', async () => {
  const studio = await renderStudio({ hash, project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  const connector = studio.getByRole('checkbox', {
    name: 'Draw a connector to the anchor',
    exact: true,
  });
  (await connector.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Remove the connector from the note “Peak”');
  expect(chartOf(await readDocument(studio))?.annotations).toEqual([
    { ...PEAK, connector: false },
    LATER,
  ]);
});

test('On phones commits a named edit and shows its help only while the note can move', async () => {
  const studio = await renderStudio({ hash, project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  await expect.element(studio.getByText(phoneHelp, { exact: true })).toBeVisible();
  await select(studio, /On phones/, 'Keep on the chart');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Show the note “Peak” on phones');
  expect(chartOf(await readDocument(studio))?.annotations).toEqual([
    { ...PEAK, responsive: false },
    LATER,
  ]);
  await expect.element(studio.getByText(phoneHelp, { exact: true })).not.toBeInTheDocument();
  await select(studio, /On phones/, 'Move to the numbered list');
  await expect.element(studio.getByText(phoneHelp, { exact: true })).toBeVisible();
});

test('unlabelled ranges list their start and range and line settings use their own anchors', async () => {
  const project = annotatedProject([
    { id: 'range', type: 'range', x1: '2020', x2: '2021', label: '' },
    { id: 'line', type: 'refline', y: 300, label: 'Target' },
  ]);
  const studio = await renderStudio({ hash, project });
  await expect.element(annotationRow(studio, '2020')).toHaveAccessibleName('2020, Range');
  await annotationRow(studio, '2020').click();
  for (const name of ['Label', 'Range start year', 'Range end year'])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: /On phones/ })).toBeVisible();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Draw a connector to the anchor', exact: true }))
    .not.toBeInTheDocument();
  await annotationRow(studio, 'Target').click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Label', exact: true }))
    .toHaveValue('Target');
  await expect
    .element(studio.getByRole('textbox', { name: 'Line value', exact: true }))
    .toHaveValue('300');
});
test('phone preset moves one responsive note below the chart until Keep on the chart is chosen', async () => {
  const studio = await renderStudio({
    hash,
    project: annotatedProject([
      { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak', priority: 1 },
      { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later', priority: 0 },
    ]),
  });
  await studio
    .getByRole('radiogroup', { name: 'Preview width', exact: true })
    .getByText('Phone', { exact: true })
    .click();
  const chart = preview(studio);
  const footnote = chart
    .getByRole('list', { name: 'Annotation notes, in source order' })
    .getByRole('listitem', { name: '1. Peak', exact: true });
  await expect.element(footnote.getByText('Peak', { exact: true })).toBeVisible();
  await expect.element(footnote.getByText('1', { exact: true })).toBeVisible();
  const markers = chart.getByText('1', { exact: true });
  await expect
    .poll(() => markers.elements().map((marker) => marker.textContent))
    .toEqual(['1', '1']);
  await expect.element(chart.getByText('Later', { exact: true })).toBeVisible();
  await annotationRow(studio, 'Later').click();
  await select(studio, /On phones/, 'Keep on the chart');
  for (const text of ['Peak', 'Later'])
    await expect.element(chart.getByText(text, { exact: true })).toBeVisible();
  await expect.element(footnote).not.toBeInTheDocument();
  await expect.element(markers).not.toBeInTheDocument();
});

test('Line names the Value axis once and adds the target there', async () => {
  const studio = await renderStudio({
    hash,
    project: chartProject('line', {
      refine: 0,
      table: dataTable(
        [
          { Month: '2024-01-01', Value: 30 },
          { Month: '2024-02-01', Value: 60 },
        ],
        { roles: { labels: ['Month'], values: ['Value'] } },
      ),
    }),
  });
  await openAddWithValues(studio);
  await studio
    .getByRole('radiogroup', { name: 'Note type' })
    .getByText('Line', { exact: true })
    .click();
  await expect
    .element(
      studio.getByText('Draw a horizontal line at this point on the Value axis.', { exact: true }),
    )
    .toBeVisible();
  const input = studio.getByRole('textbox', { name: 'Line value' });
  await input.fill('40');
  await studio.userEvent.keyboard('{Tab}Target{Tab}{Enter}');
  await expect.element(preview(studio).getByText('Target', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Add a line at 40');
});
