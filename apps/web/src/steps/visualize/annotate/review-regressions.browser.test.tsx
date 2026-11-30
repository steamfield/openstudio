/** Regressions for refused anchors and chart-specific placement help. */

import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { annotationRow, openAddWithValues } from '../../../test/annotate-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';

const hash = '#/visualize/annotate';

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
