/** Browser coverage for save state and its recovery notices. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { openDB, unwrap } from 'idb';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { LIBRARY_DB } from '../store/open-store';
import { captureProjectDownload, RENDERED_DOWNLOAD, renameDocument } from '../test/document-menu';
import { failChartWrites, restoreChartWrites, seedDamagedChart } from '../test/storage';
import { renderStudio } from '../test/studio';
import { AUTOSAVE_DELAY_MS } from './autosave';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function saveStatus(studio: Pick<Studio, 'getByRole'>) {
  return studio.getByRole('banner').getByRole('status');
}

function notice(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

function notifications(studio: Studio) {
  return studio.getByRole('status', { name: 'Notifications', exact: true });
}

function freezeDebounce() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  onTestFinished(() => {
    vi.useRealTimers();
    visibility.mockRestore();
  });
  return visibility;
}

test('save status goes from Saved to Saving to Saved and stays Saved when reopened', async () => {
  const studio = await renderStudio();
  const status = saveStatus(studio);
  await expect.element(status).toMatchTextContent(/^Saved$/);
  const output = await status.findElement();
  const states = [output.textContent];
  const observer = new MutationObserver(() => {
    if (states.at(-1) !== output.textContent) states.push(output.textContent);
  });
  observer.observe(output, { childList: true, characterData: true, subtree: true });
  onTestFinished(() => observer.disconnect());

  await renameDocument(studio, 'Saved title');
  await expect.element(status).toMatchTextContent(/^Saved$/);
  expect(states).toEqual(['Saved', 'Saving', 'Saved']);

  // Mount a fresh app with the chart the edit wrote still in browser storage.
  await studio.unmount();
  const reopened = await render(<App />);
  await expect.element(saveStatus(reopened)).toMatchTextContent(/^Saved$/);
  await expect
    .element(reopened.getByRole('button', { name: 'Saved title, document menu', exact: true }))
    .toBeVisible();
});

test('opening a stored chart shows Saved', async () => {
  const studio = await renderStudio({ project: newProject(revenueSpec) });
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
});

test('a failed save shows Not saved and offers a working project download', async () => {
  const studio = await renderStudio();
  failChartWrites();
  const files = captureProjectDownload();
  await renameDocument(studio, 'Unsaved title');

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const failure = notice(studio);
  await expect
    .element(failure.getByText('This browser is out of space', { exact: true }))
    .toBeVisible();
  await failure.getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['openchart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Unsaved title');
});

test('the failed-save notice still offers Download project after a later save succeeds', async () => {
  const studio = await renderStudio();
  failChartWrites();
  await renameDocument(studio, 'Unsaved title');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);

  restoreChartWrites();
  await renameDocument(studio, 'Saved title');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect
    .element(notice(studio).getByRole('button', { name: 'Download project' }))
    .toBeVisible();
});

test.each([
  'visibilitychange',
  'pagehide',
] as const)('%s retries an unsaved edit after storage recovers', async (event) => {
  const studio = await renderStudio();
  const visibility = freezeDebounce();
  failChartWrites();
  await renameDocument(studio, 'Recovered while hidden');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);
  vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);

  restoreChartWrites();
  visibility.mockReturnValue('hidden');
  if (event === 'visibilitychange') document.dispatchEvent(new Event(event));
  else window.dispatchEvent(new PageTransitionEvent(event));

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await studio.unmount();
  const reopened = await render(<App />);
  await expect
    .element(
      reopened.getByRole('button', {
        name: 'Recovered while hidden, document menu',
        exact: true,
      }),
    )
    .toBeVisible();
});

test('a failed write is reported while a newer edit waits for its debounce', async () => {
  const studio = await renderStudio();
  freezeDebounce();
  failChartWrites();
  await renameDocument(studio, 'First edit');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);

  const db = await openDB(LIBRARY_DB);
  const transaction = db.transaction('bodies', 'readwrite');
  const bodies = unwrap(transaction.store);
  let held = true;
  // Keep the readwrite transaction open so the editor's real read waits behind it.
  function holdRead() {
    if (held) bodies.count().onsuccess = holdRead;
  }
  holdRead();
  try {
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    await renameDocument(studio, 'Newer edit');
    await expect
      .element(
        studio.getByRole('button', {
          name: 'Newer edit, document menu',
          exact: true,
        }),
      )
      .toBeVisible();
    // Browser assertions can advance fake timers. Discard the newer timer before releasing the read.
    vi.useRealTimers();
  } finally {
    held = false;
    await transaction.done;
    db.close();
  }

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const files = captureProjectDownload();
  await notice(studio).getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['openchart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Newer edit');
});

test('exporting a chart keeps the active failed-save notice', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const files = captureProjectDownload();
  failChartWrites();
  await renameDocument(studio, 'Unsaved title');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const download = notice(studio).getByRole('button', { name: 'Download project', exact: true });
  await expect.element(download).toBeVisible();

  const exportButton = studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByRole('button', { name: 'Export image', exact: true });
  await exportButton.click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['unsaved-title.png']);
  await expect.element(exportButton).toBeEnabled();
  await expect.element(download).toBeVisible();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
});

test('a failed pending save keeps the edited chart open when choosing a sample', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const original = location.hash;
  const setTimer = globalThis.setTimeout;
  const debounce = vi
    .spyOn(globalThis, 'setTimeout')
    .mockImplementation((callback, delay, ...args) =>
      setTimer(callback, delay === AUTOSAVE_DELAY_MS ? 60_000 : delay, ...args),
    );
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  onTestFinished(() => {
    debounce.mockRestore();
    visibility.mockRestore();
  });
  failChartWrites();
  await renameDocument(studio, 'Unsaved title');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);

  await studio.getByRole('button', { name: 'A clear comparison', exact: true }).click();

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  await expect
    .element(notice(studio).getByRole('button', { name: 'Download project', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Unsaved title, document menu', exact: true }))
    .toBeVisible();
  expect(location.hash).toBe(original);
});

test('View JSON keeps edited rows and reports when the separate chart cannot be created', async () => {
  const studio = await renderStudio();
  const original = location.hash;
  failChartWrites();
  await studio
    .getByRole('banner')
    .getByRole('button', { name: /, document menu$/ })
    .click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  const json = dialog.getByRole('textbox', { name: 'JSON spec', exact: true });
  const edited = JSON.stringify({ ...revenueSpec, data: revenueSpec.data.slice(0, -1) });
  await json.fill(edited);

  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();

  await expect
    .element(dialog.getByRole('alert'))
    .toMatchTextContent(/^The chart was not created\./);
  await expect.element(json).toHaveValue(edited);
  expect(location.hash).toBe(original);
});

test('a damaged chart opens its library row, not the editor', async () => {
  const studio = await renderStudio();
  await seedDamagedChart('  { damaged original\n');
  location.hash = '#/chart/damaged-chart/data';
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  await expect.element(studio.getByText('Damaged chart', { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('navigation', { name: 'Steps' })).not.toBeInTheDocument();
});
test('the Notifications live region starts mounted and empty', async () => {
  const studio = await renderStudio();
  await expect.element(notice(studio)).not.toBeInTheDocument();
  await expect.element(notifications(studio)).toBeInTheDocument();
  await expect.element(notifications(studio)).toMatchTextContent(/^$/);
});

test('an export notice persists across steps and dismissal empties the live region', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  captureProjectDownload();
  const liveRegion = notifications(studio);
  const message = /^Your PNG export is ready\.$/;
  const announcement = await liveRegion.findElement();
  await studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByRole('button', { name: 'Export image', exact: true })
    .click();
  await expect.element(liveRegion).toMatchTextContent(message);

  const steps = studio.getByRole('navigation', { name: 'Steps' });
  for (const name of [/^Data$/, /^Visualize$/, /^Publish(, \d+ checks?)?$/]) {
    await steps.getByRole('link', { name }).click();
    await expect.element(steps.getByRole('link', { name })).toHaveAttribute('aria-current', 'step');
    await expect.element(notice(studio).getByText(message)).toBeVisible();
  }

  await notice(studio).getByRole('button', { name: 'Dismiss notification' }).click();
  await expect.element(notice(studio)).not.toBeInTheDocument();
  await expect.element(liveRegion).toMatchTextContent(/^$/);
  expect(liveRegion.element()).toBe(announcement);
});
