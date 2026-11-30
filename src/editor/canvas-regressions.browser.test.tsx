/** Canvas lifetime across route-driven editing changes. */
import { expect, test } from 'vitest';
import { goToStep } from '../test/data-step';
import { SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { preview } from '../test/visualize-step';

test('a hidden canvas does not remount when the route changes from Annotate to Data', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const title = preview(studio).getByText(SAMPLE_TITLE, { exact: true });
  await expect.element(title).toBeVisible();
  const chart = (await title.findElement()).closest('svg');
  expect(chart).toBeInstanceOf(SVGSVGElement);

  await goToStep(studio, 'Data');
  await expect.element(preview(studio)).not.toBeInTheDocument();
  expect(chart?.isConnected).toBe(true);

  await goToStep(studio, 'Visualize');
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(title).toBeVisible();
  expect((await title.findElement()).closest('svg')).toBe(chart);
});
