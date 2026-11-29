/** What the JSON dialog says when this tab cannot apply its edit because another tab owns the chart. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { renderStudio } from '../test/studio';
import { holdChartLock, storedTitle } from './chart-lock.browser';
import { documentTrigger, renameDocument, SAMPLE_TITLE } from './document-menu.browser';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const READ_ONLY_NOTICE = 'This chart is open in another tab.';

/** Opens View JSON and replaces its text with `edit` applied to the spec it shows. */
async function editJson(studio: Studio, edit: (spec: Record<string, unknown>) => object) {
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  const json = dialog.getByRole('textbox', { name: 'JSON spec', exact: true });
  const shown = (await json.findElement()) as HTMLTextAreaElement;
  const edited = JSON.stringify(edit(JSON.parse(shown.value)));
  await json.fill(edited);
  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();
  return { dialog, json, edited };
}

test('a viewer applying edited JSON keeps the dialog open with the reason and the chart unchanged', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();

  const { dialog, json, edited } = await editJson(studio, (spec) => ({
    ...spec,
    chrome: { ...(spec.chrome as object), title: 'Edited in JSON' },
  }));

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('This chart is open in another tab. Take over to edit here.');
  await expect.element(json).toHaveValue(edited);
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
  expect(await storedTitle(chart.id)).toBe(SAMPLE_TITLE);
});

test('JSON with new rows, after the lock took an unsaved edit, gives its own reason in the dialog', async () => {
  const studio = await renderStudio();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the seeded chart to be open.');
  const original = location.hash;
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);

  // Keep the rename in the autosave delay so the lock loss drops it.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await renameDocument(studio, 'Unsaved after lock loss');
  await expect.element(status).toMatchTextContent(/^Saving$/);
  await holdChartLock(route.id, true);
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();
  vi.useRealTimers();
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .toHaveTextContent(
      'Your changes are not saved in this browserThis edit was not saved because another tab took over the chart.Download project',
    );

  const { dialog, json, edited } = await editJson(studio, (spec) => ({
    ...spec,
    data: (spec.data as unknown[]).slice(0, -1),
  }));

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'The new chart was not opened because this chart has edits that are not saved. Save or download them first.',
    );
  await expect.element(json).toHaveValue(edited);
  expect(location.hash).toBe(original);
});
