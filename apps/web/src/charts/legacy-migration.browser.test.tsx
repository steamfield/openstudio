/** The library opens readable recovery copies without touching either original. */
import { serializeProject } from '@openstudio/core/project';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, test } from 'vitest';
import { captureProjectDownload } from '../test/document-menu';
import { LEGACY_DRAFT_KEY } from '../test/legacy-storage';
import { renderStudio } from '../test/studio';

test('Recovered draft opens the saved chart while a broken copy stays downloadable', async () => {
  const good = `${LEGACY_DRAFT_KEY}.recovery.123.a`;
  const bad = `${LEGACY_DRAFT_KEY}.recovery.456.b`;
  const original = serializeProject(titledChart('Attendance'));
  const studio = await renderStudio({
    empty: true,
    beforeMount() {
      localStorage.setItem(good, original);
      localStorage.setItem(bad, ' {broken');
    },
  });
  await expect.element(studio.getByRole('link', { name: /^Recovered draft/ })).toBeVisible();
  const downloads = captureProjectDownload();
  await studio.getByRole('button', { name: 'Download raw file', exact: true }).click();
  await expect.poll(() => downloads.length).toBe(1);
  expect(await downloads[0].text).toBe(' {broken');
  await studio.getByRole('link', { name: /^Recovered draft/ }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Attendance, document menu' }))
    .toBeVisible();
  expect([localStorage.getItem(good), localStorage.getItem(bad)]).toEqual([original, ' {broken']);
});
