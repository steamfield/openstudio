/** Browser coverage for save state and its recovery notices. */

import { revenueSpec } from '@openstudio/core/samples/patterns';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { openDB, unwrap } from 'idb';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { LIBRARY_DB } from '../store/open-store';
import { dropHeldAutosave, holdAutosave, saveStatus } from '../test/autosave';
import { downloadProject, openPublishedData } from '../test/data-step';
import { captureProjectDownload, RENDERED_DOWNLOAD, renameDocument } from '../test/document-menu';
import { recipeStep } from '../test/recipe-controls';
import { failChartWrites, restoreChartWrites, seedDamagedChart } from '../test/storage';
import { renderStudio } from '../test/studio';
import { pressSample } from '../test/visualize-step';
import { whenVisible } from '../test/when-visible';
import { AUTOSAVE_DELAY_MS } from './autosave';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function notice(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

function notifications(studio: Studio) {
  return studio.getByRole('status', { name: 'Notifications', exact: true });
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
  const studio = await renderStudio();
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
  expect(files.map(({ name }) => name)).toEqual(['unsaved-title.studio.json']);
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

test.each(['visibilitychange', 'pagehide'] as const)(
  '%s retries an unsaved edit after storage recovers',
  async (event) => {
    const studio = await renderStudio();
    const visibility = holdAutosave();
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
  },
);

test('a failed write is reported while a newer edit waits for its debounce', async () => {
  const studio = await renderStudio();
  holdAutosave();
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
    // Browser assertions can advance fake timers, so drop the newer edit's save before releasing the read.
    dropHeldAutosave();
  } finally {
    held = false;
    await transaction.done;
    db.close();
  }

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const files = captureProjectDownload();
  await notice(studio).getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['newer-edit.studio.json']);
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
    .getByRole('group', { name: 'Image export', exact: true })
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

  await pressSample(studio, 'A clear comparison');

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
  // Historical initial rows make this JSON edit change source data, the refusal under test.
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
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText('Damaged chart', { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('navigation', { name: 'Steps' })).not.toBeInTheDocument();
});
test('the Notifications live region starts mounted and empty', async () => {
  const studio = await renderStudio();
  await expect.element(notice(studio)).not.toBeInTheDocument();
  await expect.element(notifications(studio)).toBeInTheDocument();
  await expect.element(notifications(studio)).toMatchTextContent(/^$/);
});

test('an export notice persists across steps within 3 seconds and dismissal empties the live region', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  captureProjectDownload();
  const liveRegion = notifications(studio);
  const message = /^Your PNG export is ready\.$/;
  holdClock();
  const announcement = await liveRegion.findElement();
  const formats = await studio
    .getByRole('radiogroup', { name: 'Format', exact: true })
    .findElement();
  const before = formats.getBoundingClientRect().top;
  await studio
    .getByRole('group', { name: 'Image export', exact: true })
    .getByRole('button', { name: 'Export image', exact: true })
    .click();
  await expect.element(liveRegion).toMatchTextContent(message);
  expect(formats.getBoundingClientRect().top).toBe(before);

  const steps = studio.getByRole('navigation', { name: 'Steps' });
  for (const name of [/^Data$/, /^Visualize$/, /^Publish(, \d+ checks?)?$/]) {
    steps.getByRole('link', { name }).element().focus();
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(steps.getByRole('link', { name })).toHaveAttribute('aria-current', 'step');
    await expect.element(notice(studio).getByText(message)).toBeVisible();
  }

  await notice(studio).getByRole('button', { name: 'Dismiss notification' }).click();
  await expect.element(notice(studio)).not.toBeInTheDocument();
  await expect.element(liveRegion).toMatchTextContent(/^$/);
  expect(liveRegion.element()).toBe(announcement);
});

/** Hold the notice's delay and elapsed time together until cleanup. */
function holdClock() {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

async function readyCsv(studio: Studio) {
  await openPublishedData(studio);
  return finishExport(studio, 'Download data', 'Your CSV export is ready.');
}

test("A failed export's inline feedback stays until retried", async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
    throw new Error('Download blocked');
  });
  onTestFinished(() => click.mockRestore());
  holdClock();
  await openPublishedData(studio);
  await studio.getByRole('button', { name: 'Download data', exact: true }).click();
  const alert = studio
    .getByRole('group', { name: 'Published data', exact: true })
    .getByRole('alert');
  await expect
    .element(alert.getByText('The data could not be downloaded.', { exact: true }))
    .toBeVisible();
  advanceClock(3000);
  expect(alert.query()).not.toBeNull();
  click.mockRestore();
  captureProjectDownload();
  await alert.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(alert).not.toBeInTheDocument();
});

test("The close button sits at the right end of the notice's title line", async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  captureProjectDownload();
  holdClock();
  await readyCsv(studio);
  // The info notice is not a live region itself (the hidden Notifications output announces
  // it), so measure against the Notification region's content edge.
  const region = notice(studio);
  const title = region
    .getByText('Your CSV export is ready.', { exact: true })
    .element()
    .getBoundingClientRect();
  const close = region
    .getByRole('button', { name: 'Dismiss notification', exact: true })
    .element()
    .getBoundingClientRect();
  const section = region.element();
  const contentRight =
    section.getBoundingClientRect().right -
    Number.parseFloat(getComputedStyle(section).paddingRight);
  const centre = (close.top + close.bottom) / 2;
  expect(centre).toBeGreaterThanOrEqual(title.top);
  expect(centre).toBeLessThanOrEqual(title.bottom);
  expect(close.left).toBeGreaterThanOrEqual(title.right);
  expect(Math.abs(close.right - contentRight)).toBeLessThanOrEqual(1);
});

/** Prepares a first export before it owns a notice countdown. */
async function finishExport(studio: Studio, buttonName: string, message: string) {
  await studio.getByRole('banner').hover();
  const button = studio.getByRole('button', { name: buttonName, exact: true });
  await expect.element(button).toBeEnabled();
  button.element().focus();
  await pressExport(studio, message);
}

/** Presses the focused export without letting any waiting command move the held clock. */
async function pressExport(studio: Studio, message: string) {
  const title = notice(studio).getByText(message, { exact: true });
  const appeared = whenVisible(title, title.query());
  await studio.userEvent.keyboard('{Enter}');
  await appeared;
  flushEffects();
  expect(title.element()).toBeVisible();
}

/**
 * Runs the effects of React's last commit now, such as the one that arms a notice countdown.
 * React flushes an earlier commit's effects before any new commit, so a synchronous commit of a
 * scratch root runs them without a wait that would advance the held clock.
 */
function flushEffects() {
  const scratch = createRoot(document.createElement('div'));
  flushSync(() => scratch.render(null));
  scratch.unmount();
}

/** Steps the held clock with pending effects run first and the updates it fires committed. */
function advanceClock(milliseconds: number) {
  flushEffects();
  flushSync(() => vi.advanceTimersByTime(milliseconds));
}

test.each(['PNG', 'SVG', 'embed'] as const)(
  'A finished %s export notice closes after 3 seconds and empties the live region',
  async (format) => {
    const studio = await renderStudio({ hash: '#/publish' });
    captureProjectDownload();
    if (format === 'embed')
      await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
    if (format === 'SVG') {
      await studio
        .getByRole('radiogroup', { name: 'Format', exact: true })
        .getByText('SVG', { exact: true })
        .click();
    }
    holdClock();
    await finishExport(
      studio,
      format === 'embed' ? 'Download embed' : 'Export image',
      format === 'embed' ? 'Your embed is ready.' : `Your ${format} export is ready.`,
    );
    advanceClock(2999);
    expect(notice(studio).query()).not.toBeNull();
    advanceClock(1);
    expect(notice(studio).query()).toBeNull();
    expect(notifications(studio).element().textContent).toBe('');
  },
);

test.each(['hover', 'focus'] as const)(
  'An export notice pauses while it has %s',
  async (interaction) => {
    const studio = await renderStudio({ hash: '#/publish' });
    captureProjectDownload();
    holdClock();
    await readyCsv(studio);
    advanceClock(1000);
    if (interaction === 'hover') await notice(studio).hover();
    else
      flushSync(() =>
        notice(studio).getByRole('button', { name: 'Dismiss notification' }).element().focus(),
      );
    advanceClock(5000);
    expect(notice(studio).query()).not.toBeNull();
    if (interaction === 'hover') await studio.getByRole('banner').hover();
    else
      flushSync(() =>
        studio.getByRole('button', { name: 'Download data', exact: true }).element().focus(),
      );
    advanceClock(2000);
    expect(notice(studio).query()).toBeNull();
  },
);

test('A second export restarts the notice countdown', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  captureProjectDownload();
  holdClock();
  await readyCsv(studio);
  advanceClock(2000);
  await pressExport(studio, 'Your CSV export is ready.');
  advanceClock(2999);
  expect(notice(studio).query()).not.toBeNull();
  advanceClock(1);
  expect(notice(studio).query()).toBeNull();
});

test('An older export timer leaves a newer failure visible', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  captureProjectDownload();
  holdClock();
  await readyCsv(studio);
  advanceClock(2000);
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
    throw new Error('Download blocked');
  });
  onTestFinished(() => click.mockRestore());
  await studio.userEvent.keyboard('{Enter}');
  const failure = studio
    .getByRole('group', { name: 'Published data', exact: true })
    .getByRole('alert');
  await expect
    .element(failure.getByText('The data could not be downloaded.', { exact: true }))
    .toBeVisible();
  advanceClock(3000);
  expect(failure.query()).not.toBeNull();
});

test('Visualize keeps the previous picture under a standing warning that routes to the broken step from the keyboard', async () => {
  const project = brokenFilterChart();
  const studio = await renderStudio({ hash: '#/visualize/refine', project });
  const warning = notice(studio).getByRole('status').filter({ hasText: 'Showing previous data' });
  await expect
    .element(warning)
    .toHaveTextContent(
      'Showing previous dataFilter needs Region. Repair the recipe before using these rows.Review filter',
    );
  await expect
    .element(warning.getByRole('button', { name: 'Review filter', exact: true }))
    .toBeVisible();
  await expect
    .element(warning.getByRole('button', { name: 'Dismiss notification' }))
    .not.toBeInTheDocument();
  // Opening the project drops the missing Region from the kept rows; the recipe stays whole.
  const kept = project.spec.data.map(({ Region: _gone, ...row }: Record<string, unknown>) => row);
  const backup = await downloadProject(studio);
  expect([backup.recipe, backup.spec.data]).toEqual([project.recipe, kept]);

  (await warning.getByRole('button', { name: 'Review filter', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByText('Broken: Region is missing', { exact: true }))
    .toHaveFocus();
  await expect
    .element(recipeStep(studio, 'Filtered: Region = West'))
    .toMatchTextContent('Broken: Region is missing');
  await expect.element(warning).toBeVisible();
  const review = warning.getByRole('button', { name: 'Review filter', exact: true });
  await expect.element(review).toBeVisible();
  await review.click();
  await expect
    .element(studio.getByText('Broken: Region is missing', { exact: true }))
    .toHaveFocus();
});

test('Review filter reopens a collapsed recipe on Data and focuses the problem', async () => {
  const studio = await renderStudio({ hash: '#/data', project: brokenFilterChart() });
  const recipe = studio.getByRole('button', { name: /^Recipe\b/ });
  await recipe.click();
  await expect.element(recipe).toHaveAttribute('aria-expanded', 'false');
  await studio.getByRole('button', { name: 'Review filter', exact: true }).click();
  await expect.element(recipe).toHaveAttribute('aria-expanded', 'true');
  await expect
    .element(studio.getByText('Broken: Region is missing', { exact: true }))
    .toHaveFocus();
});
