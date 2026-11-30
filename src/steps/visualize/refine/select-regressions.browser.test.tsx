/** Canvas selection opens and marks only its corresponding inspector section. */
import { expect, test } from 'vitest';
import { annotationRow } from '../../../test/annotate-step';
import { goToTab } from '../../../test/data-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { renderStudio } from '../../../test/studio';
import {
  chooseSample,
  goToStep,
  preview,
  type Studio,
  sectionHead,
} from '../../../test/visualize-step';

async function axisClick(studio: Studio, axis: 'x' | 'y') {
  await preview(studio)
    .getByText(axis === 'x' ? '2020' : 'Revenue · $ billions', { exact: true })
    .first()
    .click();
}

async function lineClick(studio: Studio) {
  const canvas = await preview(studio).findElement();
  await expect
    .poll(() =>
      canvas
        .getAnimations({ subtree: true })
        .every((animation) => animation.playState === 'finished'),
    )
    .toBe(true);
  const series = preview(studio).getByLabelText('Amazon: line with 6 data points', { exact: true });
  const element = await series.findElement();
  const path = element.querySelector('path');
  if (!(path instanceof SVGPathElement)) throw new Error('Expected the Amazon line.');
  const matrix = path.getScreenCTM();
  if (!matrix) throw new Error('Expected the line on the canvas.');
  const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(matrix);
  const bounds = canvas.getBoundingClientRect();
  await preview(studio).click({ position: { x: point.x - bounds.x, y: point.y - bounds.y } });
}
test('clicking an axis marks only its section and Clear removes the engine outline', async () => {
  const studio = await renderStudio();
  await axisClick(studio, 'x');
  const horizontal = studio.getByRole('heading', { name: /^Horizontal axis/ });
  await expect
    .element(horizontal.getByRole('button', { name: 'Clear the selection', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the selection', exact: true }))
    .toHaveLength(1);
  await expect
    .poll(
      () =>
        studio
          .getByText('Click any part of the chart to change it.', { exact: true })
          .elements()
          .filter((element) => element.checkVisibility()).length,
    )
    .toBe(1);
  const chart = await preview(studio).findElement();
  expect(chart.querySelector('.oc-selection-overlay')).not.toBeNull();
  await horizontal.getByRole('button', { name: 'Clear the selection', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the selection', exact: true }))
    .not.toBeInTheDocument();
  expect(chart.querySelector('.oc-selection-overlay')).toBeNull();
});
test('a selected series marks its color row and only a new part reveals a collapsed section', async () => {
  const studio = await renderStudio();
  await lineClick(studio);
  const colors = studio.getByRole('heading', { name: /^Colors/ });
  await expect
    .element(colors.getByRole('button', { name: 'Clear the selection', exact: true }))
    .toBeVisible();
  expect(
    (await studio.getByRole('textbox', { name: 'Amazon color', exact: true }).findElement())
      .closest('[aria-current]')
      ?.getAttribute('aria-current'),
  ).toBe('true');
  expect(
    (
      await studio.getByRole('textbox', { name: 'Alphabet color', exact: true }).findElement()
    ).closest('[aria-current]'),
  ).toBeNull();
  await expect
    .element(studio.getByText('Series, custom colors', { exact: true }))
    .not.toBeInTheDocument();
  await sectionHead(studio, 'Colors').click();
  await axisClick(studio, 'x');
  await lineClick(studio);
  await expect.element(sectionHead(studio, 'Colors')).toHaveAttribute('aria-expanded', 'true');
  await sectionHead(studio, 'Colors').click();
  await lineClick(studio);
  await expect.element(sectionHead(studio, 'Colors')).toHaveAttribute('aria-expanded', 'false');
});
test('an axis click from Layout opens Refine and a note click opens Annotate', async () => {
  const studio = await renderStudio({ project: annotatedProject() });
  await goToTab(studio, 'Layout');
  await axisClick(studio, 'y');
  expect(location.hash).toMatch(/\/visualize\/refine$/);
  await expect
    .element(
      studio
        .getByRole('heading', { name: /^Vertical axis/ })
        .getByRole('button', { name: 'Clear the selection', exact: true }),
    )
    .toBeVisible();
  await preview(studio).getByText('Peak', { exact: true }).click();
  expect(location.hash).toMatch(/\/visualize\/annotate$/);
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
  await axisClick(studio, 'x');
  expect(location.hash).toMatch(/\/visualize\/annotate$/);
});
test('Publish pins a bar while Refine title clicks mark nothing', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await preview(studio)
    .getByText('Two countries, more than a billion people each', { exact: true })
    .click();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the selection', exact: true }))
    .not.toBeInTheDocument();
  await goToStep(studio, 'Publish');
  const hash = location.hash;
  await preview(studio).getByLabelText('India: 1.5B', { exact: true }).click();
  expect(location.hash).toBe(hash);
  await expect
    .element(studio.getByRole('heading', { name: 'Pinned evidence', exact: true }))
    .toBeVisible();
});
