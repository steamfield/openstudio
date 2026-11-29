/** Library backup controls and multi-file project import notices. */

import { expect, test, vi } from 'vitest';
import { serializeProject } from '../core/project';
import { SAMPLE_TITLE } from '../editor/document-menu.browser';
import { titledChart } from '../test/chart-fixtures';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function jsonFile(name: string, contents: string): File {
  return new File([contents], name, { type: 'application/json' });
}

async function uploadProjects(studio: Studio, files: File[]) {
  const button = studio.getByRole('button', { name: 'Import projects', exact: true });
  await expect.element(button).toBeEnabled();
  const main = await studio.getByRole('main').findElement();
  const input = main.querySelector('input[type=file]');
  if (!input) throw new Error('Import projects is missing its file input.');
  const activate = vi.fn((event: Event) => event.preventDefault());
  input.addEventListener('click', activate, { once: true });
  await button.click();
  expect(activate).toHaveBeenCalledOnce();
  await studio.userEvent.upload(input, files);
}

test('Back up all and Import projects are enabled on the library', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await expect
    .element(studio.getByRole('button', { name: 'Back up all', exact: true }))
    .toBeEnabled();
  await expect
    .element(studio.getByRole('button', { name: 'Import projects', exact: true }))
    .toBeEnabled();
});

test('importing three project files adds them to the library and shows the imported count', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await uploadProjects(studio, [
    jsonFile('first.studio.json', serializeProject(titledChart('Imported one'))),
    jsonFile('second.studio.json', serializeProject(titledChart('Imported two'))),
    jsonFile('third.studio.json', serializeProject(titledChart('Imported three'))),
  ]);

  await expect.element(studio.getByText('Imported 3 charts.', { exact: true })).toBeVisible();
  for (const title of [SAMPLE_TITLE, 'Imported one', 'Imported two', 'Imported three']) {
    await expect.element(studio.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expect.element(studio.getByText('4 charts', { exact: true })).toBeVisible();
});

test('importing valid and malformed files reports the unreadable file by name and reason', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await uploadProjects(studio, [
    jsonFile('first.studio.json', serializeProject(titledChart('Valid first'))),
    jsonFile('broken.studio.json', '{ unreadable'),
    jsonFile('second.studio.json', serializeProject(titledChart('Valid second'))),
  ]);

  await expect
    .element(
      studio.getByText(/^Imported 2 charts\. 1 could not be read: broken\.studio\.json \(.+\)$/),
    )
    .toBeVisible();
  for (const title of [SAMPLE_TITLE, 'Valid first', 'Valid second']) {
    await expect.element(studio.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expect.element(studio.getByText('3 charts', { exact: true })).toBeVisible();
});
