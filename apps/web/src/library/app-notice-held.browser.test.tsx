/** A lost-edit notice posted away from the library survives until a library shows it, and Back. */

import { afterEach, expect, test } from 'vitest';
import { dismissAppNotice, showAppNotice } from '../app/notices';
import { renderStudio } from '../test/studio';

afterEach(dismissAppNotice);

const MESSAGE = 'Your latest edits to Revenue were not saved.';

test('a notice with no file waits for a fresh library entry opened from the top bar', async () => {
  const studio = await renderStudio();

  showAppNotice({ message: MESSAGE });
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();

  await expect.element(studio.getByText(MESSAGE, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Download project' }))
    .not.toBeInTheDocument();
});

test('Back to the library entry that showed a notice returns it with its download', async () => {
  const studio = await renderStudio();
  showAppNotice({ message: MESSAGE, download: { name: 'openchart.studio.json', contents: '{}' } });
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Download project', exact: true }))
    .toBeVisible();

  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/new');
  history.back();

  await expect.element(studio.getByText(MESSAGE, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Download project', exact: true }))
    .toBeVisible();
});

test('a notice posted after an older entry showed another one replaces it on Back', async () => {
  const studio = await renderStudio({ hash: '#/' });
  showAppNotice({ message: 'An old notice.' });
  await expect.element(studio.getByText('An old notice.', { exact: true })).toBeVisible();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/new');

  showAppNotice({ message: MESSAGE, download: { name: 'a.json', contents: '{}' } });
  history.back();

  await expect.element(studio.getByText(MESSAGE, { exact: true })).toBeVisible();
  await expect.element(studio.getByText('An old notice.')).not.toBeInTheDocument();
});

test('a new failure without a file stays visible alongside the earlier recovery download', async () => {
  const studio = await renderStudio({ hash: '#/' });
  showAppNotice({ message: MESSAGE, download: { name: 'revenue.json', contents: '{}' } });
  await expect.element(studio.getByText(MESSAGE, { exact: true })).toBeVisible();
  const other = 'Your latest edits to Expenses were not saved.';
  showAppNotice({ message: other });
  await expect.element(studio.getByText(`${other} ${MESSAGE}`, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Download project', exact: true }))
    .toBeVisible();
});
