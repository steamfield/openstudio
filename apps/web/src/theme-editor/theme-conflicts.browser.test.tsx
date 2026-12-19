import { expect, onTestFinished, test } from 'vitest';
import {
  builtInRows,
  chart,
  editor,
  expectLeaveDialog,
  expectNotices,
  expectStoredTheme,
  herald,
  holdChartListing,
  store,
  themeRows,
} from '../test/theme-editor';
import { THEMES_CHANNEL } from '../themes/theme-events';
import { openTheme, saveTheme } from '../themes/theme-library';

const changed = 'This theme was changed in another tab.Reload themeSave as a copy';
const deleted = 'This theme was already deleted.Save as a copy';
async function staleDraft() {
  const studio = await editor();
  const themes = await store();
  await expectNotices(studio, []);
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Herald "東京"');
  await studio.getByRole('textbox', { name: 'Muted', exact: true }).fill('#654321');
  await studio.userEvent.tab();
  const other = {
    ...herald,
    name: 'Other write',
    config: {
      ...herald.config,
      chrome: { ...herald.config.chrome, title: { ...herald.config.chrome?.title, fontSize: 31 } },
    },
  };
  await saveTheme(themes, other, 1);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, [changed, 'Unsaved changes']);
  const draft = {
    ...herald,
    name: 'Herald "東京"',
    config: { ...herald.config, colors: { ...herald.config.colors, muted: '#654321' } },
  };
  return { studio, themes, other, draft };
}

test('Reload after a stale save replaces the entire draft with the other write', async () => {
  const { studio, themes, other } = await staleDraft();
  await studio.getByRole('button', { name: 'Reload theme', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Other write');
  await expect
    .element(studio.getByRole('textbox', { name: 'Title size', exact: true }))
    .toHaveValue('31');
  await expectNotices(studio, []);
  await expectStoredTheme(themes, other, 2);
});

test('Save as a copy preserves the dirty draft and the other stored write', async () => {
  const { studio, themes, other, draft } = await staleDraft();
  await studio.getByRole('button', { name: 'Save as a copy', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Copy of Herald "東京"');
  await expectStoredTheme(
    themes,
    { ...draft, id: 'copy-of-herald', name: 'Copy of Herald "東京"' },
    1,
  );
  await expectStoredTheme(themes, other, 2);
  await expect.element(studio.getByRole('textbox', { name: 'Name', exact: true })).toHaveFocus();
  await expectNotices(studio, []);
});

test('a save after deletion preserves the draft as a copy', async () => {
  const studio = await editor();
  const themes = await store();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Draft');
  await themes.delete('herald');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, [deleted, 'Unsaved changes']);
  await studio.getByRole('button', { name: 'Save as a copy', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Copy of Draft');
  await expectStoredTheme(themes, { ...herald, id: 'copy-of-draft', name: 'Copy of Draft' }, 1);
  expect(await openTheme(themes, 'herald')).toEqual({ kind: 'missing' });
  await expectNotices(studio, []);
});

async function confirmDelete() {
  const studio = await editor([chart]);
  const themes = await store();
  await expect
    .element(studio.getByRole('row', { name: 'Herald 2 charts', exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Herald, theme menu', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete theme…', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Delete theme', exact: true });
  await expect
    .element(
      dialog.getByText(
        'Herald is used by 2 charts in this browser. They keep their current look, and their Theme section says the theme is gone.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(
      dialog.getByText('This cannot be undone. Export the theme first if you may want it back.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(dialog.getByRole('button', { name: 'Cancel', exact: true })).toHaveFocus();
  return { studio, themes, dialog };
}
async function expectDeleted(studio: Awaited<ReturnType<typeof editor>>) {
  await expect.poll(() => location.hash.split('?')[0]).toBe('#/themes/clarity');
  await expect.poll(() => themeRows(studio)).toEqual([...builtInRows, 'Herald SportNo charts']);
  expect(await openTheme(await store(), 'herald')).toEqual({ kind: 'missing' });
}

test('Delete confirms chart usage, Cancel keeps the theme, and Delete removes it', async () => {
  const { studio, themes, dialog } = await confirmDelete();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expectStoredTheme(themes, herald, 1);
  await studio.getByRole('button', { name: 'Herald, theme menu', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete theme…', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete theme', exact: true }).click();
  await expectDeleted(studio);
  await expect
    .element(studio.getByRole('group', { name: 'Theme name', exact: true }))
    .toHaveFocus();
  await expectNotices(studio, []);
});

test('Delete after another tab removed the theme refreshes the entire list', async () => {
  const { studio, themes, dialog } = await confirmDelete();
  await themes.delete('herald');
  await dialog.getByRole('button', { name: 'Delete theme', exact: true }).click();
  await expectDeleted(studio);
  await expectNotices(studio, ['This theme was already deleted.']);
});

function themeChannel() {
  const channel = new BroadcastChannel(THEMES_CHANNEL);
  onTestFinished(() => channel.close());
  return channel;
}

test('a cross-tab change reloads every edited field while clean', async () => {
  const studio = await editor();
  const channel = themeChannel();
  const themes = await store();
  const first = await themes.get('herald');
  if (!first) throw new Error('Missing seeded theme');
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  const clean = {
    ...herald,
    name: 'Clean update',
    config: {
      ...herald.config,
      chrome: { ...herald.config.chrome, title: { ...herald.config.chrome?.title, fontSize: 31 } },
      colors: { ...herald.config.colors, muted: '#333333' },
    },
  };
  await themes.put({ ...first, body: JSON.stringify(clean) }, { expectedRevision: 1 });
  channel.postMessage({ type: 'themeChanged', id: 'herald' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Clean update');
  await expect
    .element(studio.getByRole('textbox', { name: 'Title size', exact: true }))
    .toHaveValue('31');
  await expect
    .element(studio.getByRole('textbox', { name: 'Muted', exact: true }))
    .toHaveValue('#333333');
  await expectNotices(studio, []);
  await expectStoredTheme(themes, clean, 2);
});

test('a cross-tab change keeps every dirty draft field until Save reports the conflict', async () => {
  const studio = await editor();
  const channel = themeChannel();
  const themes = await store();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('My draft');
  await studio.getByRole('textbox', { name: 'Title size', exact: true }).fill('31');
  await studio.userEvent.tab();
  await studio.getByRole('textbox', { name: 'Muted', exact: true }).fill('#333333');
  await studio.userEvent.tab();
  const first = await themes.get('herald');
  if (!first) throw new Error('Missing seeded theme');
  const other = {
    ...herald,
    name: 'Dirty update',
    config: {
      ...herald.config,
      chrome: { ...herald.config.chrome, title: { ...herald.config.chrome?.title, fontSize: 29 } },
      colors: { ...herald.config.colors, muted: '#444444' },
    },
  };
  await themes.put({ ...first, body: JSON.stringify(other) }, { expectedRevision: 1 });
  channel.postMessage({ type: 'themeChanged', id: 'herald' });
  await expect
    .poll(() => themeRows(studio))
    .toEqual([...builtInRows, 'Dirty update1 chart', 'Herald SportNo charts']);
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('My draft');
  await expect
    .element(studio.getByRole('textbox', { name: 'Title size', exact: true }))
    .toHaveValue('31');
  await expect
    .element(studio.getByRole('textbox', { name: 'Muted', exact: true }))
    .toHaveValue('#333333');
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, [changed, 'Unsaved changes']);
  await expectStoredTheme(themes, other, 2);
});

test('opening another theme clears the previous save conflict', async () => {
  const { studio } = await staleDraft();
  await studio.getByRole('row', { name: 'Herald Sport No charts', exact: true }).click();
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald Sport');
  await expectNotices(studio, []);
});

test('deleting an unused theme explains that no charts use it', async () => {
  const studio = await editor();
  await studio.getByRole('row', { name: 'Herald Sport No charts', exact: true }).click();
  await studio.getByRole('button', { name: 'Herald Sport, theme menu', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete theme…', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Delete theme', exact: true });
  await expect
    .poll(async () => (await dialog.findElement()).textContent)
    .toBe(
      'Delete themeNo charts in this browser use Herald Sport.This cannot be undone. Export the theme first if you may want it back.CancelDelete theme',
    );
  await expect.element(dialog.getByRole('button', { name: 'Cancel', exact: true })).toHaveFocus();
});

test('a clean cross-tab reload preserves focus in the inspector', async () => {
  const studio = await editor();
  const field = studio.getByRole('textbox', { name: 'Name', exact: true });
  (await field.findElement()).focus();
  await expect.element(field).toHaveFocus();
  await saveTheme(await store(), { ...herald, name: 'Updated elsewhere' }, 1);
  await expect.element(field).toHaveValue('Updated elsewhere');
  await expect.element(field).toHaveFocus();
  await expectNotices(studio, []);
});

test('Delete stays unavailable until chart usage has loaded', async () => {
  const studio = await editor();
  location.hash = '#/';
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  const release = await holdChartListing();
  location.hash = '#/themes/herald';
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  await studio.getByRole('button', { name: 'Herald, theme menu', exact: true }).click();
  await expect
    .element(studio.getByRole('menuitem', { name: 'Delete theme…', exact: true }))
    .toHaveAttribute('aria-disabled', 'true');
  await release();
  await expect
    .element(studio.getByRole('menuitem', { name: 'Delete theme…', exact: true }))
    .not.toHaveAttribute('aria-disabled', 'true');
  await studio.getByRole('menuitem', { name: 'Delete theme…', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('dialog', { name: 'Delete theme', exact: true })
        .getByText(
          'Herald is used by 1 chart in this browser. They keep their current look, and their Theme section says the theme is gone.',
          { exact: true },
        ),
    )
    .toBeVisible();
});
