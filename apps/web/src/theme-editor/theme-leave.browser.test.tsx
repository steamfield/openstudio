import { expect, test } from 'vitest';
import {
  editor,
  expectLeaveDialog,
  expectNotices,
  expectStoredTheme,
  herald,
  store,
} from '../test/theme-editor';

test('Back asks before discarding, Keep editing retains the draft and clean navigation proceeds', async () => {
  const studio = await editor();
  const initial = location.hash;
  const clean = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(clean);
  expect(clean.defaultPrevented).toBe(false);
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Herald draft');
  const dirty = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(dirty);
  expect(dirty.defaultPrevented).toBe(true);
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await expect
    .element(
      dialog.getByText(
        'Your edits since the last save are lost. The saved theme stays as it was.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect.poll(() => location.hash).toBe(initial);
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald draft');
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect.poll(() => location.hash).toBe(studio.back);
  await expectStoredTheme(await store(), herald, 1);
});

test('a dirty hash change is cancelled or discarded without losing history state', async () => {
  const studio = await editor();
  const initial = location.hash;
  history.replaceState(
    { firstSuggestion: true, visualizeTab: 'chart-type', marker: 'origin' },
    '',
    initial,
  );
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Draft');
  location.hash = '#/';
  history.replaceState(
    { firstSuggestion: true, visualizeTab: 'chart-type', marker: 'destination' },
    '',
  );
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect.poll(() => location.hash).toBe(initial);
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Draft');
  location.hash = '#/';
  history.replaceState(
    { firstSuggestion: true, visualizeTab: 'chart-type', marker: 'accepted' },
    '',
  );
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/');
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  expect(history.state).toEqual({
    firstSuggestion: true,
    visualizeTab: 'chart-type',
    marker: 'accepted',
  });
  await expectStoredTheme(await store(), herald, 1);
});

test('choosing another theme guards the draft and Discard opens the chosen row', async () => {
  const studio = await editor();
  const initial = location.hash;
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Draft');
  const choose = () =>
    studio.getByRole('row', { name: 'Broadsheet Built in', exact: true }).click();
  await choose();
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect.poll(() => location.hash).toBe(initial);
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Draft');
  await choose();
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Broadsheet');
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), herald, 1);
});

test('Duplicate guards the draft and copies the saved theme after Discard', async () => {
  const studio = await editor();
  const initial = location.hash;
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Draft');
  await studio.getByRole('button', { name: 'Duplicate', exact: true }).click();
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect.poll(() => location.hash).toBe(initial);
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Draft');
  await studio.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Copy of Herald');
  await expectStoredTheme(
    await store(),
    { ...herald, id: 'copy-of-herald', name: 'Copy of Herald' },
    1,
  );
  await expectStoredTheme(await store(), herald, 1);
  await expectNotices(studio, []);
});

test('browser Back after Keep editing still reaches the preceding chart entry', async () => {
  const studio = await editor();
  location.hash = studio.back;
  await expect.poll(() => location.hash).toBe(studio.back);
  await expect
    .element(studio.getByRole('navigation', { name: 'Steps', exact: true }))
    .toBeVisible();
  location.hash = `#/themes/herald?back=${encodeURIComponent(studio.back)}`;
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Draft');
  history.back();
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Draft');
  history.back();
  await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect.poll(() => location.hash).toBe(studio.back);
  await expect
    .element(studio.getByRole('navigation', { name: 'Steps', exact: true }))
    .toBeVisible();
  await expectStoredTheme(await store(), herald, 1);
});
