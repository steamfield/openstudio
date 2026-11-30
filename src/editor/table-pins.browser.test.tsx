/** A pinned table row never shows stale evidence after a data correction or an import. */

import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { importData } from '../test/data-step';
import { editCell } from '../test/grid';
import { renderStudio } from '../test/studio';
import { chooseSample, goToStep, preview, type Studio } from '../test/visualize-step';

const TABLE_SAMPLE = 'The details matter';

function details(studio: Studio) {
  return studio.getByRole('region', { name: 'Observation details', exact: true });
}

/** Waits for the renderer's entrance animation to end, after which rows take a press. */
async function settled(studio: Studio) {
  await expect
    .poll(() => preview(studio).element().querySelector('.oc-animate'), { timeout: 10_000 })
    .toBeNull();
}

function pinned(studio: Studio) {
  return details(studio).getByRole('heading', { name: 'Pinned evidence', exact: true });
}

function unpinned(studio: Studio) {
  return details(studio).getByRole('heading', { name: 'Inspect the evidence', exact: true });
}

function msft(studio: Studio) {
  return preview(studio).getByRole('row', { name: /^MSFT\b/ });
}

test('a pinned table row is cleared by a data correction and by an import', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, TABLE_SAMPLE);
  await expect.element(preview(studio).getByRole('grid')).toBeVisible();
  await settled(studio);

  await msft(studio).click();
  await expect.element(pinned(studio)).toBeVisible();
  await expect.element(details(studio).getByText('378.91', { exact: true })).toBeVisible();

  await goToStep(studio, 'Data');
  await editCell(studio, 'price', 2, '1');
  await goToStep(studio, 'Visualize');
  await expect.element(unpinned(studio)).toBeVisible();
  await expect
    .element(details(studio).getByText('378.91', { exact: true }))
    .not.toBeInTheDocument();

  await settled(studio);
  await msft(studio).click();
  await expect.element(pinned(studio)).toBeVisible();
  await expect.element(details(studio).getByText('MSFT', { exact: true })).toBeVisible();

  await importData(studio, 'name,value\nNew row,7');
  await goToStep(studio, 'Publish');
  await expect.element(unpinned(studio)).toBeVisible();
  await expect.element(details(studio).getByText('MSFT', { exact: true })).not.toBeInTheDocument();
});

test('at the Phone preview the table keeps its extra columns in a More details control that opens in view', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, TABLE_SAMPLE);
  const chart = preview(studio);
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Phone', { exact: true })
    .click();
  await expect.poll(() => chart.element().clientWidth).toBe(320);
  const more = chart.getByLabelText('More details for AAPL', { exact: true });
  await expect.element(more).toBeVisible();
  const bounds = (await chart.findElement()).getBoundingClientRect();
  expect((await more.findElement()).getBoundingClientRect().right).toBeLessThanOrEqual(
    bounds.right,
  );
  await more.click();
  const opened = page.elementLocator((await more.findElement()).closest('details') as HTMLElement);
  await expect.element(opened.getByText('Company', { exact: true })).toBeVisible();
});
