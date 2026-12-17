/** The editor explains why a line without a series cannot play timed steps. */
import { monthlyRates } from '@openstudio/core/test/generate/sequence';
import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';

test('a temporal line without a color series explains the missing field from the keyboard', async () => {
  const project = monthlyRates();
  if ('type' in project.spec) throw new Error('Expected a chart');
  delete project.spec.encoding.color;
  const studio = await renderStudio({ project, hash: '#/visualize/refine' });
  const info = studio.getByRole('button', { name: 'Sequence info', exact: true });
  await expect.element(info).toBeVisible();
  info.element().focus();
  await studio.userEvent.keyboard('{Enter}');
  const explanation = studio.getByRole('dialog', { name: 'Sequence requirements' });
  await expect
    .element(explanation)
    .toHaveTextContent(
      'Sequences need dates on the horizontal axis, numbers on the vertical axis and a color for each series. For an entrance effect, choose Motion in Layout.',
    );
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(info).toHaveFocus();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});
