/** Each phone display choice is one undoable note operation. */

import { expect, test } from 'vitest';
import { chartOf } from '../../../core/spec-kind';
import { annotationRow } from '../../../test/annotate-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { expectUndo, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';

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
