/** The editor's storage failure messages and recovery actions. */

import { serializeProject } from '@openstudio/core/project';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { RecoveryBoundary } from '../app/RecoveryBoundary';
import { parseAppRoute } from '../app/routes';
import { StoreProvider } from '../app/StoreProvider';
import { openStore } from '../store/open-store';
import { readAs } from '../test/data-step';
import { captureProjectDownload, renameDocument } from '../test/document-menu';
import { failChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

const FULL_TITLE = 'This browser is out of space';
const FULL_BODY = 'Download the project to keep them.';
const CONFLICT_TITLE = 'This chart was changed in another tab.';

test('a full store offers Download project first and retries the same edit', async () => {
  const studio = await renderStudio();
  const proceed = studio.getByRole('button', { name: 'Proceed', exact: true });
  await expect.element(proceed).toBeVisible();
  const primaryFill = getComputedStyle(await proceed.findElement()).backgroundColor;
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);
  failChartWrites();
  await renameDocument(studio, 'Retry this chart');

  await expect.element(status).toMatchTextContent(/^Not saved$/);
  const alert = studio.getByRole('region', { name: 'Notification' });
  await expect.element(alert.getByText(FULL_TITLE, { exact: true })).toBeVisible();
  await expect.element(alert.getByText(FULL_BODY, { exact: true })).toBeVisible();
  const download = alert.getByRole('button', { name: 'Download project', exact: true });
  await expect.element(download).toBeVisible();
  await expect
    .poll(async () => getComputedStyle(await download.findElement()).backgroundColor)
    .toBe(primaryFill);
  await expect
    .poll(async () => getComputedStyle(await proceed.findElement()).backgroundColor)
    .not.toBe(primaryFill);

  restoreChartWrites();
  await alert.getByRole('button', { name: 'Try saving again', exact: true }).click();
  await expect.element(status).toMatchTextContent(/^Saved$/);
  await expect.element(alert.getByText(FULL_TITLE, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(alert.getByRole('button', { name: 'Try saving again', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(alert.getByRole('button', { name: 'Dismiss notification', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Retry this chart, document menu' }))
    .toBeVisible();
});

test('the full-storage notice opens the library in a separate tab', async () => {
  const studio = await renderStudio();
  failChartWrites();
  await renameDocument(studio, 'Keep this edit in this tab');
  const notice = studio.getByRole('region', { name: 'Notification' });
  const library = notice.getByRole('link', { name: 'Open library', exact: true });
  await expect.element(library).toHaveAttribute('href', '#/');
  await expect.element(library).toHaveAttribute('target', '_blank');
  await expect
    .element(studio.getByRole('button', { name: 'Keep this edit in this tab, document menu' }))
    .toBeVisible();
});

test('a refused edit leaves the full-storage recovery actions available', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const proceed = studio.getByRole('button', { name: 'Proceed', exact: true });
  await expect.element(proceed).toBeVisible();
  const primaryFill = getComputedStyle(await proceed.findElement()).backgroundColor;
  failChartWrites();
  await renameDocument(studio, 'Unsaved title');

  const status = studio.getByRole('banner').getByRole('status');
  const notice = studio.getByRole('region', { name: 'Notification' });
  const download = notice.getByRole('button', { name: 'Download project', exact: true });
  const retry = notice.getByRole('button', { name: 'Try saving again', exact: true });
  const library = notice.getByRole('link', { name: 'Open library', exact: true });
  await expect.element(notice.getByText(FULL_TITLE, { exact: true })).toBeVisible();
  await expect.element(download).toBeVisible();
  await expect.element(retry).toBeVisible();
  await expect.element(library).toBeVisible();

  await readAs(studio, 'company', 'Number');

  await expect
    .element(
      studio
        .getByRole('region', { name: 'company column error', exact: true })
        .getByRole('status')
        .getByText("Some company values aren't numbers", { exact: true }),
    )
    .toBeVisible();
  await expect.element(status).toHaveTextContent('Not saved');
  await expect.element(download).toBeVisible();
  await expect.element(retry).toBeVisible();
  await expect.element(library).toBeVisible();
  await expect
    .poll(async () => getComputedStyle(await download.findElement()).backgroundColor)
    .toBe(primaryFill);
  await expect
    .poll(async () => getComputedStyle(await proceed.findElement()).backgroundColor)
    .not.toBe(primaryFill);
});

async function saveNewerTitle(title: string) {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the seeded chart to be open.');
  const { store } = await openStore();
  const record = await store.get(route.id);
  if (!record) throw new Error('Expected the open chart to have a saved record.');
  await store.put(
    { meta: { ...record.meta, title }, body: serializeProject(titledChart(title)) },
    { expectedRevision: record.meta.revision },
  );
}

test('another editor message leaves both save conflict actions available', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const savedTitle = 'Newer saved chart';
  await saveNewerTitle(savedTitle);
  await renameDocument(studio, 'An edit in this tab');
  const notice = studio.getByRole('region', { name: 'Notification' });
  await expect.element(notice.getByText(CONFLICT_TITLE, { exact: true })).toBeVisible();

  await readAs(studio, 'company', 'Number');
  await expect
    .element(
      studio
        .getByRole('region', { name: 'company column error', exact: true })
        .getByRole('status')
        .getByText("Some company values aren't numbers", { exact: true }),
    )
    .toBeVisible();
  await expect.element(notice.getByText(CONFLICT_TITLE, { exact: true })).toBeVisible();
  await expect
    .element(notice.getByRole('button', { name: "Keep this tab's version", exact: true }))
    .toBeVisible();
  await notice.getByRole('button', { name: 'Load the newer version', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: `${savedTitle}, document menu`, exact: true }))
    .toBeVisible();
  await expect.element(notice.getByText(CONFLICT_TITLE, { exact: true })).not.toBeInTheDocument();
});

function CrashedChart(): never {
  throw new Error('The test chart could not render.');
}

test('crash recovery can return to the library when it cannot save an example', async () => {
  const studio = await renderStudio();
  const chartHash = location.hash;
  const route = parseAppRoute(chartHash);
  if (route.name !== 'chart') throw new Error('Expected the seeded chart to be open.');
  const { store } = await openStore();
  const saved = await store.get(route.id);
  if (!saved) throw new Error('Expected a saved chart for recovery.');
  await studio.unmount();
  failChartWrites();
  const files = captureProjectDownload();
  const recovery = await render(
    <StoreProvider>
      <RecoveryBoundary>
        <CrashedChart />
      </RecoveryBoundary>
    </StoreProvider>,
  );
  await recovery.getByRole('button', { name: 'Download saved chart', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name))
    .toEqual(['openchart-recovery.studio.json']);
  expect(await files[0].text).toBe(saved.body);

  await recovery.getByRole('button', { name: 'Restart with an example', exact: true }).click();
  await expect
    .element(recovery.getByRole('status'))
    .toMatchTextContent(/^The chart was not created\. \S/);
  expect(location.hash).toBe(chartHash);
  const library = recovery.getByRole('link', { name: 'Open library', exact: true });
  await expect.element(library).toBeVisible();
  await library.click({ timeout: 3000 });
  await expect.poll(() => location.hash).toBe('#/');
});

function formatLocaleTime(at: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(at);
}

test('the full-storage notice names the first unsaved edit time in the browser locale and keeps it across later edits', async () => {
  const studio = await renderStudio();
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);

  const firstEditAt = new Date(2026, 10, 28, 14, 2, 0).getTime();
  const laterEditAt = new Date(2026, 10, 28, 14, 19, 0).getTime();
  const firstTime = formatLocaleTime(firstEditAt);
  const laterTime = formatLocaleTime(laterEditAt);

  let clock = firstEditAt;
  const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => clock);
  onTestFinished(() => nowSpy.mockRestore());

  failChartWrites();
  await renameDocument(studio, 'First unsaved edit');
  await expect.element(status).toMatchTextContent(/^Not saved$/);

  const notice = studio.getByRole('region', { name: 'Notification' });
  await expect.element(notice.getByText(FULL_TITLE, { exact: true })).toBeVisible();
  await expect
    .element(notice.getByText(`Edits since ${firstTime} are only in this tab.`, { exact: true }))
    .toBeVisible();
  await expect.element(notice).toMatchTextContent(`Edits since ${firstTime}`);

  clock = laterEditAt;
  await renameDocument(studio, 'Second unsaved edit');
  await expect
    .element(studio.getByRole('button', { name: 'Second unsaved edit, document menu' }))
    .toBeVisible();
  await expect.element(status).toMatchTextContent(/^Not saved$/);
  await expect.element(notice).toMatchTextContent(`Edits since ${firstTime}`);
  await expect.element(notice).not.toMatchTextContent(laterTime);

  restoreChartWrites();
  await notice.getByRole('button', { name: 'Try saving again', exact: true }).click();
  await expect.element(status).toMatchTextContent(/^Saved$/);

  const thirdEditAt = new Date(2026, 10, 28, 15, 7, 0).getTime();
  const thirdTime = formatLocaleTime(thirdEditAt);
  clock = thirdEditAt;
  failChartWrites();
  await renameDocument(studio, 'Third unsaved edit');
  await expect.element(status).toMatchTextContent(/^Not saved$/);
  await expect.element(notice).toMatchTextContent(`Edits since ${thirdTime}`);
  await expect.element(notice).not.toMatchTextContent(firstTime);
});
