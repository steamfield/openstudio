import { expect, test } from 'vitest';
import { back, editor } from './test-support';

test('Back asks before discarding, Keep editing retains the draft and clean navigation proceeds', async () => {
  const studio = await editor();
  const clean = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(clean);
  expect(clean.defaultPrevented).toBe(false);
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Herald draft');
  const dirty = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(dirty);
  expect(dirty.defaultPrevented).toBe(true);
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  const dialog = studio.getByRole('dialog', {
    name: 'Discard changes to “Herald draft”?',
    exact: true,
  });
  await expect
    .element(
      dialog.getByText(
        'Your edits since the last save are lost. The saved theme stays as it was.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald draft');
  await expect.poll(() => location.hash).toBe(`#/themes/herald?back=${encodeURIComponent(back)}`);
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect.poll(() => location.hash).toBe(back);
});
test.each(['hash', 'row', 'duplicate'])('guards dirty navigation by %s', async (kind) => {
  const studio = await editor();
  const initial = location.hash;
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Draft');
  if (kind === 'hash') location.hash = '#/';
  else if (kind === 'row')
    await studio.getByRole('row', { name: 'Broadsheet Built in', exact: true }).click();
  else await studio.getByRole('button', { name: 'Duplicate', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Discard changes to “Draft”?', exact: true });
  await expect.element(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect.poll(() => location.hash).toBe(initial);
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Draft');
  if (kind === 'hash') {
    location.hash = '#/';
    await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
    await expect.poll(() => location.hash).toBe('#/');
    await expect
      .element(studio.getByRole('heading', { name: 'Your charts', exact: true }))
      .toBeVisible();
  }
});
