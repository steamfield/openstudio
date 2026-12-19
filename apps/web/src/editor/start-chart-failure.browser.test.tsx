/** A chart that cannot be created shows its reason on one surface: the notice row for samples and copies. */

import { expect, test } from 'vitest';
import { documentTrigger } from '../test/document-menu';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { pressSample } from '../test/visualize-step';

const FULL_MESSAGE =
  'The chart was not created. This browser is out of space; download a project or delete charts.';

test('a sample that cannot be created shows one notice with the next step', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const original = location.hash;
  failChartWrites();

  await pressSample(studio, 'A clear comparison');

  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(notice.getByRole('alert')).toHaveTextContent(FULL_MESSAGE);
  await expect.element(studio.getByRole('alert')).toHaveLength(1);
  expect(location.hash).toBe(original);
});

test('a copy that cannot be created shows one notice with the next step', async () => {
  const studio = await renderStudio();
  const original = location.hash;
  failChartWrites();

  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Duplicate', exact: true }).click();

  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(notice.getByRole('alert')).toHaveTextContent(FULL_MESSAGE);
  await expect.element(studio.getByRole('alert')).toHaveLength(1);
  expect(location.hash).toBe(original);
});
