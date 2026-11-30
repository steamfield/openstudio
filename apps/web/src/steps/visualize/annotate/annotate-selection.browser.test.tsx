/** Canvas/list selection and notes filtered out of the chart. */

import { chartOf } from '@openstudio/core/spec-kind';
import { expect, test } from 'vitest';
import { annotationRow } from '../../../test/annotate-step';
import { filterRows, goToTab } from '../../../test/data-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { renderStudio } from '../../../test/studio';
import { preview } from '../../../test/visualize-step';

test('clicking a chart note moves the row selection from the first to the second note', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
  await preview(studio).getByText('Later', { exact: true }).click();
  await expect.element(annotationRow(studio, 'Later')).toHaveAttribute('aria-selected', 'true');
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'false');
});
test('a filtered-out note remains selectable and editable and Undo clears its status', async () => {
  const project = annotatedProject([
    { id: 'old', type: 'text', x: '2019-01-01', y: 280, text: 'Old note' },
  ]);
  const chart = chartOf(project.spec);
  if (!chart?.encoding.x) throw new Error('Expected x axis');
  chart.encoding.x.type = 'ordinal';
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  await expect.element(annotationRow(studio, 'Old note')).toHaveAccessibleName('Old note, Text');
  await filterRows(studio, [{ column: 'year', op: 'notEquals', value: '2019-01-01' }]);
  await goToTab(studio, 'Annotate');
  await expect
    .element(annotationRow(studio, 'Old note'))
    .toHaveAccessibleName('Old note, Not on the chart');
  await annotationRow(studio, 'Old note').click();
  const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
  await anchor.fill('290');
  await studio.userEvent.tab();
  await expect.element(anchor).toHaveValue('290');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await undo.click();
  await expect.element(annotationRow(studio, 'Old note')).toHaveAccessibleName('Old note, Text');
});
