import { newProject, serializeProject } from '@openstudio/core/project';
import { recordFor } from '@openstudio/library/chart-record';
import { ThemeNotAllowedError } from '@openstudio/library/theme-errors';
import { expect, onTestFinished, test, vi } from 'vitest';
import { announceLibraryChange } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { select } from '../test/data-step';
import { renderStudio } from '../test/studio';
import {
  chart,
  editor,
  expectLeaveDialog,
  expectNotices,
  expectStoredTheme,
  herald,
  holdThemeWrites,
  store,
} from '../test/theme-editor';
import { themeFileInput } from '../test/theme-import';

async function upload(studio: Awaited<ReturnType<typeof renderStudio>>, value: unknown) {
  const dialog = studio.getByRole('dialog', { name: 'Import theme', exact: true });
  const input = await themeFileInput(dialog, 'Choose a file');
  await studio.userEvent.upload(
    input,
    new File([JSON.stringify(value)], 'herald.theme.json', { type: 'application/json' }),
  );
  return dialog;
}

test('replacing the open dirty theme reloads the imported body and revision after discard', async () => {
  const studio = await editor();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Unfinished');
  await studio.getByRole('button', { name: 'Import', exact: true }).click();
  const imported = { ...herald, name: 'Imported Herald' };
  const dialog = await upload(studio, imported);
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
  const leave = await expectLeaveDialog(studio, 'Herald');
  await leave.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Imported Herald');
  await expectNotices(studio, []);
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Saved after import');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), { ...imported, name: 'Saved after import' }, 3);
});

test('import cannot be dismissed while its store write is held', async () => {
  const studio = await editor();
  await studio.getByRole('button', { name: 'Import', exact: true }).click();
  const imported = { ...herald, id: 'incoming', name: 'Incoming' };
  const dialog = await upload(studio, imported);
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeEnabled();
  const release = await holdThemeWrites();
  await dialog.getByRole('button', { name: 'Import theme', exact: true }).click();
  try {
    await expect
      .element(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      .toBeDisabled();
    await expect
      .element(dialog.getByRole('button', { name: 'Choose another file', exact: true }))
      .toBeDisabled();
    await studio.userEvent.keyboard('{Escape}');
    await expect.element(dialog).toBeVisible();
  } finally {
    await release();
  }
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Incoming');
  await expectStoredTheme(await store(), imported, 1);
  await expectNotices(studio, []);
});

test('oversized theme files are refused before their bytes are read', async () => {
  const studio = await editor();
  await studio.getByRole('button', { name: 'Import', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Import theme', exact: true });
  const input = await themeFileInput(dialog, 'Choose a file');
  const original = Blob.prototype.arrayBuffer;
  const read = vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
    if (this instanceof File && this.name === 'large.theme.json')
      throw new Error('Oversized file was buffered');
    return original.call(this);
  });
  onTestFinished(() => read.mockRestore());
  await studio.userEvent.upload(
    input,
    new File([new Uint8Array(12 * 1024 * 1024 + 1)], 'large.theme.json', {
      type: 'application/json',
    }),
  );
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('This file cannot be importedThis file is too large to be a theme file.');
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeDisabled();
  await expectStoredTheme(await store(), herald, 1);
});

test('chart library changes refresh both theme usage and the open delete dialog', async () => {
  const studio = await editor();
  await expect
    .element(studio.getByRole('row', { name: 'Herald 1 chart', exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Herald, theme menu', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete theme…', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Delete theme', exact: true });
  const explanation =
    'in this browser. They keep their current look, and their Theme section says the theme is gone.';
  await expect
    .element(dialog.getByText(`Herald is used by 1 chart ${explanation}`, { exact: true }))
    .toBeVisible();
  const { store: charts } = await openStore();
  const records = await charts.list();
  await charts.delete(records[0].id, Date.now());
  announceLibraryChange(records[0].id);
  await expect
    .element(dialog.getByText('No charts in this browser use Herald.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect
    .element(studio.getByRole('row', { name: 'Herald No charts', exact: true }))
    .toBeVisible();
  // A new chart write exercises the opposite transition too.
  const project = newProject(chart.spec);
  const meta = recordFor({ ...project, theme: chart.theme }, null, Date.now());
  await charts.put({ meta, body: serializeProject({ ...project, theme: chart.theme }) });
  announceLibraryChange(meta.id);
  await expect
    .element(studio.getByRole('row', { name: 'Herald 1 chart', exact: true }))
    .toBeVisible();
});

test('Layout shows a default-theme permission refusal verbatim without logging', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const original = IDBObjectStore.prototype.put;
  const refusal = new ThemeNotAllowedError('You may not change the default theme.');
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'settings') throw refusal;
    return original.call(this, value, key);
  });
  const error = vi.spyOn(console, 'error');
  onTestFinished(() => {
    put.mockRestore();
    error.mockRestore();
  });
  await studio.getByRole('button', { name: 'More for Broadsheet', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Use for new charts', exact: true }).click();
  await expect.element(studio.getByRole('alert')).toHaveTextContent(refusal.message);
  expect(error.mock.calls).toEqual([]);
});

test('browser Back clears a previous theme apply confirmation', async () => {
  const changed = { ...herald, config: { ...herald.config, locale: 'de-DE' } };
  const studio = await renderStudio({
    project: chart,
    themes: { stored: [changed] },
    hash: '#/themes/broadsheet',
  });
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Broadsheet');
  await studio.getByRole('row', { name: 'Herald 1 chart', exact: true }).click();
  await studio.getByRole('button', { name: 'Apply to all charts', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Apply Herald to 1 chart?', exact: true });
  await expect.element(dialog).toBeVisible();
  history.back();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Broadsheet');
});

test('an imported custom body stack remains labelled in Typography and Font', async () => {
  const custom = {
    ...herald,
    config: { ...herald.config, fonts: { family: '"Archive Serif", Georgia, serif' } },
  };
  const studio = await editor();
  await studio.getByRole('button', { name: 'Import', exact: true }).click();
  const dialog = await upload(studio, custom);
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect.element(select(studio, 'Font')).toHaveTextContent('Archive Serif');
  await expect
    .element(studio.getByRole('button', { name: 'Typography Archive Serif', exact: true }))
    .toBeVisible();
  await select(studio, 'Font').click();
  await expect
    .element(studio.getByRole('option', { name: 'Archive Serif', exact: true }))
    .toHaveAttribute('aria-disabled', 'true');
});
