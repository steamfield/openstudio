/** Typed annotation creation, selection and settings. */
import { expect, test } from 'vitest';
import { chartOf } from '../../../core/spec-kind';
import { annotationRow, openAddWithValues } from '../../../test/annotate-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { refineProject } from '../../../test/fixtures/refine-projects';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, sectionHead } from '../../../test/visualize-step';

const hash = '#/visualize/annotate';
const phoneHelp =
  'On, the note stays on the chart at every width. Off, a narrow chart can move it to the numbered list below; below 400px one note stays on the chart.';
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
  for (const anchor of anchors) {
    await studio.userEvent.tab();
    await studio.userEvent.keyboard(anchor);
  }
  await studio.userEvent.tab();
  await studio.userEvent.keyboard(text);
  await studio.userEvent.tab();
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
        : { id: expect.any(String), type: 'refline', y: 300, label: text, style: 'dashed' };
  expect(notes).toEqual([expected]);
});
test('pie Range replaces anchors and Add with the reason and adds nothing', async () => {
  const studio = await renderStudio({ hash, project: refineProject('pie') });
  await openAddWithValues(studio);
  await studio
    .getByRole('radiogroup', { name: 'Note type', exact: true })
    .getByRole('radio', { name: 'Range', exact: true })
    .click();
  await expect
    .element(
      studio.getByText(
        'Range and Line need an axis of numbers or dates, and a pie has none. Text notes still work.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: /^Range (start|end) / }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Add range', exact: true }))
    .not.toBeInTheDocument();
  expect(chartOf(await readDocument(studio))?.annotations ?? []).toEqual([]);
});
test.each([
  'press',
  'Enter',
] as const)('selecting a row by %s changes the settings and selection', async (action) => {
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
});
test('editing Anchored at moves the full note and bad input keeps its anchor', async () => {
  const project = annotatedProject();
  const studio = await renderStudio({ hash, project });
  await annotationRow(studio, 'Peak').click();
  const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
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
test('text, connector and phone settings each commit a named note edit', async () => {
  const studio = await renderStudio({ hash, project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await studio.getByRole('textbox', { name: 'Text', exact: true }).fill('Edited Peak');
  await studio.userEvent.tab();
  await expect.element(undo).toHaveAccessibleDescription('Edit the note “Peak”');
  await undo.click();
  const connector = studio.getByRole('checkbox', {
    name: 'Draw a connector to the anchor',
    exact: true,
  });
  (await connector.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Remove the connector from the note “Peak”');
  expect(chartOf(await readDocument(studio))?.annotations?.[0]).toEqual({
    id: 'peak',
    type: 'text',
    x: '2022-01-01',
    y: 300,
    text: 'Peak',
    connector: false,
  });
  const phones = studio.getByRole('checkbox', { name: 'Show on phones', exact: true });
  await expect.element(studio.getByText(phoneHelp, { exact: true })).toBeVisible();
  (await phones.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(undo).toHaveAccessibleDescription('Show the note “Peak” on phones');
  expect(chartOf(await readDocument(studio))?.annotations?.[0]).toEqual({
    id: 'peak',
    type: 'text',
    x: '2022-01-01',
    y: 300,
    text: 'Peak',
    connector: false,
    responsive: false,
  });
  await expect.element(studio.getByText(phoneHelp, { exact: true })).not.toBeInTheDocument();
  (await phones.findElement()).focus();
  await studio.userEvent.keyboard(' ');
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
  await expect
    .element(studio.getByRole('checkbox', { name: 'Show on phones', exact: true }))
    .toBeVisible();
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
test('phone preset moves one responsive note below the chart until Show on phones is checked', async () => {
  const studio = await renderStudio({
    hash,
    project: annotatedProject([
      { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak', priority: 1 },
      { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later', priority: 0 },
    ]),
  });
  await studio
    .getByRole('radiogroup', { name: 'Preview width', exact: true })
    .getByRole('radio', { name: 'Phone', exact: true })
    .click();
  const chart = preview(studio);
  await expect.element(chart.getByText('1', { exact: true })).toBeVisible();
  await expect.element(chart.getByText('Peak', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(
      chart
        .getByRole('list', { name: 'Annotation notes, in source order' })
        .getByRole('listitem', { name: '1. Peak', exact: true }),
    )
    .toBeVisible();
  await annotationRow(studio, 'Later').click();
  const phones = studio.getByRole('checkbox', { name: 'Show on phones', exact: true });
  (await phones.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  for (const text of ['Peak', 'Later'])
    await expect.element(chart.getByText(text, { exact: true })).toBeVisible();
  await expect.element(chart.getByText('1', { exact: true })).not.toBeInTheDocument();
});
