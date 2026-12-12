/** Each phone display choice is one undoable note operation. */

import { chartOf } from '@openstudio/core/spec-kind';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { describe, expect, test } from 'vitest';
import { annotationRow, openAddWithValues } from '../../../test/annotate-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';

const hash = '#/visualize/annotate';

test('Enter on an unchanged date anchor preserves its authored time without history', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: annotatedProject([
      { id: 'peak', type: 'text', x: '2022-01-01T12:00:00Z', y: 300, text: 'Peak' },
    ]),
  });
  await annotationRow(studio, 'Peak').click();
  const before = await readChartDocument(studio);
  const anchor = studio.getByRole('textbox', { name: 'Anchor year', exact: true });
  await expect.element(anchor).toHaveValue('2022-01-01');
  await anchor.click();
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Nothing to undo');
  expect(await readChartDocument(studio)).toEqual(before);
});

test('phone choices explain their effects and Hide undoes as one step', async () => {
  const project = annotatedProject();
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  await annotationRow(studio, 'Peak').click();
  const select = studio.getByRole('button', { name: /On phones/ });
  await expect.element(select).toBeVisible();
  await select.click();
  expect(
    studio
      .getByRole('listbox')
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual(['Keep on the chart', 'Move to the numbered list', 'Hide on phones']);
  await studio.getByRole('option', { name: 'Hide on phones', exact: true }).click();
  await expectUndo(studio, 'Hide the note “Peak” on phones');
  await expect
    .element(
      studio.getByText('Phones and other narrow screens leave this note out.', { exact: true }),
    )
    .toBeVisible();
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak', responsive: 'hide' },
    { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later' },
  ]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(
      studio.getByText(
        'A narrow chart can move the note to the numbered list below; below 400px one note stays on the chart.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect((await readChartDocument(studio)).annotations).toEqual(chartOf(project.spec)?.annotations);
  await expect.element(select).toBeVisible();
  await select.click();
  await studio.getByRole('option', { name: 'Keep on the chart', exact: true }).click();
  await expect
    .element(studio.getByText('The note stays on the chart at every width.', { exact: true }))
    .toBeVisible();
});

/** Regressions for refused anchors and chart-specific placement help. */
describe('refused anchors and chart-specific placement help', () => {
  test('restoring the saved numeric anchor clears its refusal on Enter', async () => {
    const project = annotatedProject();
    const studio = await renderStudio({ hash, project });
    await annotationRow(studio, 'Peak').click();
    const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
    await expect.element(anchor).toHaveValue('300');
    const before = await readChartDocument(studio);
    await anchor.fill('lots');
    await studio.userEvent.keyboard('{Enter}');
    const alert = studio.getByRole('alert');
    await expect.element(alert).toHaveTextContent('Use a numeric anchor on a numeric axis.');
    await anchor.fill('300');
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(alert).not.toBeInTheDocument();
    await expect.element(anchor).toHaveValue('300');
    expect(await readChartDocument(studio)).toEqual(before);
    await expectUndo(studio, 'Nothing to undo');
  });

  test.each([
    ['pie', 'a pie'],
    ['election-donut', 'an election donut'],
  ] as const)('%s names itself in canvas and typed placement help', async (type, name) => {
    const studio = await renderStudio({ hash, project: refineProject(type) });
    await expect
      .element(
        studio.getByText(`Notes need an axis to anchor to, and ${name} has none.`, { exact: true }),
      )
      .toBeVisible();
    const tools = studio.getByRole('group', { name: 'Add a note', exact: true });
    for (const tool of ['Text', 'Range', 'Line'])
      await expect.element(tools.getByRole('button', { name: tool, exact: true })).toBeDisabled();
    await openAddWithValues(studio);
    await pressChoice(studio, 'Note type', 'Range');
    await expect
      .element(
        studio.getByText(
          `Range and Line need an axis of numbers or dates, and ${name} has none. Text notes still work.`,
          { exact: true },
        ),
      )
      .toBeVisible();
  });
});
