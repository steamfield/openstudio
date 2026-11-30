/** Canvas lifetime across route-driven editing changes. */
import { expect, test } from 'vitest';
import { details, pinObservation } from '../test/canvas-step';
import { goToStep, goToTab } from '../test/data-step';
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

test('the same SVG node stays connected from Refine to Annotate', async () => {
  const studio = await renderStudio();
  const title = preview(studio).getByText(SAMPLE_TITLE, { exact: true });
  await expect.element(title).toBeVisible();
  const svg = (await title.findElement()).closest('svg');
  await goToTab(studio, 'Annotate');
  expect((await title.findElement()).closest('svg')).toBe(svg);
  expect(svg?.isConnected).toBe(true);
});

test('returning to Publish after Refine clears pins from the replaced reader', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pinObservation(studio);
  await expect.element(details(studio).getByText('Amazon', { exact: true })).toBeVisible();
  await goToTab(studio, 'Refine');
  await goToStep(studio, 'Publish');
  await expect
    .element(details(studio).getByRole('heading', { name: 'Inspect the evidence', exact: true }))
    .toBeVisible();
  await expect
    .element(details(studio).getByText('Amazon', { exact: true }))
    .not.toBeInTheDocument();
  await pinObservation(studio);
  await expect.element(details(studio).getByText('Amazon', { exact: true })).toBeVisible();
});
