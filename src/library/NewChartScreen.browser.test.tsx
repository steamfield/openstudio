/** Exercises the new-chart route and data intake against the real browser store. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { paste } from '../test/clipboard';
import { downloadProject } from '../test/data-step';
import { expectCell } from '../test/grid';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

async function dropImport(studio: Studio, file: File) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  const chooser = await studio
    .getByRole('button', { name: 'Choose a file', exact: true })
    .findElement();
  chooser.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
  );
}

test('New chart opens the new-chart screen', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/new');
  await expect
    .element(studio.getByRole('heading', { name: 'Paste a table or drop a file', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Or paste data', exact: true }))
    .toBeVisible();
});

test('a dropped CSV with braces in its heading opens as a table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await dropImport(
    studio,
    new File(['{group},value\nJapan,84.7'], 'data.csv', { type: 'text/csv' }),
  );
  await expectCell(studio, '{group}', 1, 'Japan');
  await expectCell(studio, 'value', 1, '84.7');
});

test('a dropped JSON file containing CSV is refused as invalid JSON', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await dropImport(
    studio,
    new File(['place,value\nJapan,84.7'], 'data.json', { type: 'application/json' }),
  );
  await expect
    .element(
      studio
        .getByRole('alert')
        .getByText('This file is not valid JSON. Check the file and try again.', { exact: true }),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('textbox', { name: 'Or paste data' })).toBeVisible();
});

test('a held file read cannot take over a new form after leaving and returning', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const read = Promise.withResolvers<string>();
  const text = vi.spyOn(File.prototype, 'text').mockImplementationOnce(() => read.promise);
  onTestFinished(() => text.mockRestore());
  await dropImport(studio, new File([''], 'earlier.csv', { type: 'text/csv' }));
  await expect.poll(() => text.mock.calls.length).toBe(1);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  const fresh = studio.getByRole('textbox', { name: 'Or paste data', exact: true });
  await fresh.fill('country,value\nJapan,84.7');
  read.resolve('country,value\nDiscarded,12.5');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expectCell(studio, 'country', 1, 'Japan');
  location.hash = '#/';
  await expect.element(studio.getByText('2 charts', { exact: true })).toBeVisible();
  expect(
    studio.getByRole('link', { name: 'What does your data show?', exact: true }).elements(),
  ).toHaveLength(1);
});

test('the file chooser is disabled while a file import is pending', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const read = Promise.withResolvers<string>();
  const text = vi.spyOn(File.prototype, 'text').mockImplementationOnce(() => read.promise);
  onTestFinished(() => {
    text.mockRestore();
    read.resolve('');
  });
  await dropImport(studio, new File([''], 'pending.csv', { type: 'text/csv' }));
  await expect.poll(() => text.mock.calls.length).toBe(1);
  await expect
    .element(studio.getByRole('button', { name: 'Choose a file', exact: true }))
    .toBeDisabled();
});

test('pasted CSV with a brace in its first heading opens as a table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio
    .getByRole('textbox', { name: 'Or paste data', exact: true })
    .fill('{group},value\nJapan,84.7');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expectCell(studio, '{group}', 1, 'Japan');
  await expectCell(studio, 'value', 1, '84.7');
  await expect
    .element(
      studio.getByRole('button', { name: 'What does your data show?, document menu', exact: true }),
    )
    .toBeVisible();
});

test('pasted JSON with a syntax error is refused, not read as a table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const paste = studio.getByRole('textbox', { name: 'Or paste data', exact: true });
  await paste.fill('{\n  "mark": "bar",\n}');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Could not create the chartThis is not valid JSON. Check it and try again.');
  expect(location.hash).toBe('#/new');
  await expect.element(paste).toHaveValue('{\n  "mark": "bar",\n}');
});

test('a refused paste is not logged, but a store that cannot save is, once, with its own sentence', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const paste = studio.getByRole('textbox', { name: 'Or paste data', exact: true });
  const create = studio.getByRole('button', { name: 'Create chart', exact: true });

  await paste.fill('{\n  "mark": "bar",\n}');
  await create.click();
  await expect.element(studio.getByRole('alert')).toBeVisible();
  expect(log).not.toHaveBeenCalled();

  failChartWrites();
  await paste.fill('country,value\nJapan,84.7');
  await create.click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Could not create the chartThis browser is out of space; download a project or delete charts.',
    );
  expect(log.mock.calls.map(([message]) => message)).toEqual(['Could not create the chart.']);
});

test('a paste anywhere on the page creates the chart and opens Data', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await expect
    .element(studio.getByRole('heading', { name: 'Paste a table or drop a file', exact: true }))
    .toBeVisible();
  await paste(document.body, 'country,value\nJapan,84.7\nBrazil,75.8');
  await expectCell(studio, 'country', 1, 'Japan');
  await expectCell(studio, 'value', 2, '75.8');
  expect(location.hash).toMatch(/\/data$/);
});

test('pasted JSON on the page goes through the JSON import, refusals included', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await paste(document.body, '{\n  "mark": "bar",\n}');
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Could not create the chartThis is not valid JSON. Check it and try again.');
  expect(location.hash).toBe('#/new');
});

test('a paste while typing in the paste field goes into the field only', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const field = studio.getByRole('textbox', { name: 'Or paste data', exact: true });
  await field.click();
  await paste(await field.findElement(), 'country,value\nJapan,84.7');
  await expect.element(field).toHaveValue('country,value\nJapan,84.7');
  expect(location.hash).toBe('#/new');
  await expect
    .element(studio.getByRole('button', { name: 'Create chart', exact: true }))
    .toBeEnabled();
});

test('the drop zone says a paste works anywhere, above the accepted formats', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const anywhere = studio.getByText(
    'Copy cells from a spreadsheet and paste them anywhere on this page.',
    { exact: true },
  );
  const formats = studio.getByText('CSV, TSV, XLSX or JSON data, up to 5 MB and 20,000 rows.', {
    exact: true,
  });
  await expect.element(anywhere).toBeVisible();
  await expect.element(formats).toBeVisible();
  const order = (await anywhere.findElement()).compareDocumentPosition(await formats.findElement());
  expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('a new table has no subtitle', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio.getByRole('textbox', { name: 'Or paste data' }).fill('name\nAlice\nBob');
  await studio.getByRole('button', { name: 'Create chart' }).click();
  await expectCell(studio, 'name', 1, 'Alice');
  const project = await downloadProject(studio);
  expect(project.spec.chrome).toEqual({ title: 'What does your data show?' });
});
