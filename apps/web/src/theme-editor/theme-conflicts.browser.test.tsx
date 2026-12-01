import { expect, onTestFinished, test } from 'vitest';
import { THEMES_CHANNEL } from '../themes/theme-events';
import { openTheme, saveTheme } from '../themes/theme-library';
import { chart, editor, herald, store } from './test-support';

test.each(['reload', 'copy'])('stale save keeps the draft and can %s', async (action) => {
  const studio = await editor();
  const themes = await store();
  const previous = await themes.get('herald');
  if (!previous) throw new Error('Missing seeded theme');
  await themes.put(
    { ...previous, body: JSON.stringify({ ...herald, name: 'Other write' }) },
    { expectedRevision: previous.meta.revision },
  );
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Draft');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('This theme was changed in another tab.', { exact: true }))
    .toBeVisible();
  if (action === 'reload') {
    await studio.getByRole('button', { name: 'Reload theme', exact: true }).click();
    await expect
      .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
      .toHaveValue('Other write');
    await expect
      .element(studio.getByText('Unsaved changes', { exact: true }))
      .not.toBeInTheDocument();
  } else {
    await studio.getByRole('button', { name: 'Save as a copy', exact: true }).click();
    await expect
      .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
      .toHaveValue('Copy of Draft');
    const copy = await openTheme(themes, 'copy-of-draft');
    expect(copy.kind === 'stored' ? copy.theme : copy).toEqual({
      ...herald,
      id: 'copy-of-draft',
      name: 'Copy of Draft',
    });
    const original = await openTheme(themes, 'herald');
    expect(original.kind === 'stored' ? original.theme : original).toEqual({
      ...herald,
      name: 'Other write',
    });
  }
});
test('a save after deletion offers to preserve the draft as a copy', async () => {
  const studio = await editor();
  await (await store()).delete('herald');
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Draft');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('This theme was already deleted.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Save as a copy', exact: true }))
    .toBeVisible();
});
test.each([
  false,
  true,
])('Delete confirms usage and handles already deleted = %s', async (alreadyDeleted) => {
  const studio = await editor([chart]);
  if (alreadyDeleted) await (await store()).delete('herald');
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
  await dialog.getByRole('button', { name: 'Delete theme', exact: true }).click();
  await expect
    .element(studio.getByRole('row', { name: 'Herald 2 charts', exact: true }))
    .not.toBeInTheDocument();
  await expect.poll(() => location.hash.split('?')[0]).toBe('#/themes/clarity');
  if (alreadyDeleted)
    await expect
      .element(studio.getByText('This theme was already deleted.', { exact: true }))
      .toBeVisible();
});
test('cross-tab updates reload a clean draft and retain a dirty one', async () => {
  const studio = await editor();
  const channel = new BroadcastChannel(THEMES_CHANNEL);
  onTestFinished(() => channel.close());
  const themes = await store();
  let record = await themes.get('herald');
  if (!record) throw new Error('Missing seeded theme');
  await themes.put(
    { ...record, body: JSON.stringify({ ...herald, name: 'Clean update' }) },
    { expectedRevision: record.meta.revision },
  );
  channel.postMessage({ type: 'themeChanged', id: 'herald' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Clean update');
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('My draft');
  record = await themes.get('herald');
  if (!record) throw new Error('Missing seeded theme');
  await saveTheme(themes, { ...herald, name: 'Dirty update' }, record.meta.revision);
  channel.postMessage({ type: 'themeChanged', id: 'herald' });
  await expect
    .element(studio.getByRole('row', { name: 'Dirty update 1 chart', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('My draft');
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
});
