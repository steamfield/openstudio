/** Move to my account when a save fails, the chart is gone or unreadable, or the press repeats. */
import { HttpResponse, http } from 'msw';
import { expect, test } from 'vitest';
import { LIBRARY_DB, LIBRARY_VERSION } from '../store/open-store';
import { network } from '../test/network/browser';
import { forwardToServer, STUDIO_V1 } from '../test/network/studio-server';
import { seedDamagedChart } from '../test/storage';
import { BROWSER_TITLE, signedInDemo } from './demo-transfer.test-support';

test('a failed save leaves no copy and no Moved mark, and Try again copies once', async () => {
  const { studio, copies } = await signedInDemo(
    {},
    {
      member: async () => {
        network.use(
          http.put(`${STUDIO_V1}/charts/:id`, () => HttpResponse.json({}, { status: 500 }), {
            once: true,
          }),
        );
      },
    },
  );
  const rows = studio.getByRole('list', { name: 'Charts in this browser' });
  await rows.getByRole('button', { name: 'Move to my account', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      `Could not move “${BROWSER_TITLE}”OpenStudio could not complete the request. Try again, or reload the page.Try again`,
    );
  await expect
    .element(rows.getByRole('button', { name: 'Move to my account', exact: true }))
    .toBeEnabled();
  await expect.element(rows.getByText('Moved', { exact: true })).not.toBeInTheDocument();
  expect(await copies()).toEqual([]);
  await studio.getByRole('alert').getByRole('button', { name: 'Try again' }).click();
  await expect.element(rows.getByText('Moved', { exact: true })).toBeVisible();
  expect((await copies()).length).toBe(1);
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
});

test('pressing Move to my account twice quickly makes one copy', async () => {
  const { studio, copies } = await signedInDemo();
  const move = studio.getByRole('button', { name: 'Move to my account', exact: true });
  await move.dblClick();
  await expect.element(studio.getByText('Moved', { exact: true })).toBeVisible();
  expect((await copies()).length).toBe(1);
});

test('the new copy appears in the account library under its own link', async () => {
  const { studio, copies, source } = await signedInDemo();
  const library = studio.getByRole('list', { name: 'Charts', exact: true });
  await expect
    .element(library.getByRole('link', { name: BROWSER_TITLE, exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Move to my account', exact: true }).click();
  const link = library.getByRole('link', { name: BROWSER_TITLE, exact: true });
  await expect.element(link).toBeVisible();
  const [copy] = await copies();
  await expect.element(link).toHaveAttribute('href', expect.stringContaining(copy.id));
  await expect.element(link).not.toHaveAttribute('href', expect.stringContaining(source.id));
});

test('a chart deleted from this browser after the list loaded is refused without a copy', async () => {
  const { studio, copies, browser, source } = await signedInDemo();
  const move = studio.getByRole('button', { name: 'Move to my account', exact: true });
  await expect.element(move).toBeVisible();
  await browser.delete(source.id, Date.now());
  await move.click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      `Could not move “${BROWSER_TITLE}”This chart is no longer in this browser.Try again`,
    );
  expect(await copies()).toEqual([]);
});

test('a damaged browser chart shows why it cannot move and offers no button', async () => {
  const { studio } = await signedInDemo({ empty: true }, { browser: () => seedDamagedChart('{') });
  const rows = studio.getByRole('list', { name: 'Charts in this browser' });
  await expect
    .element(rows.getByRole('listitem', { name: 'Damaged chart' }))
    .toHaveTextContent("Damaged chartThis chart's file is damaged and cannot be opened here.");
  await expect.element(rows.getByRole('button')).not.toBeInTheDocument();
});

test('a browser library from a newer OpenStudio is explained and nothing is offered', async () => {
  const { studio } = await signedInDemo(
    {},
    {
      browser: async () => {
        const upgrade = indexedDB.open(LIBRARY_DB, LIBRARY_VERSION + 1);
        await new Promise((resolve, reject) => {
          upgrade.onsuccess = () => resolve(upgrade.result.close());
          upgrade.onerror = () => reject(upgrade.error);
        });
      },
    },
  );
  const area = studio.getByRole('region', { name: 'In this browser' });
  await expect
    .element(
      area.getByText(
        'This library was upgraded by a newer OpenStudio. Update this install to open it.',
      ),
    )
    .toBeVisible();
  await expect
    .element(area.getByRole('button', { name: 'Move to my account' }))
    .not.toBeInTheDocument();
});

test('a new browser revision can be copied again when the member returns to the library', async () => {
  const { studio, source, browser, copies } = await signedInDemo();
  const move = studio.getByRole('button', { name: 'Move to my account', exact: true });
  await move.click();
  await expect.element(studio.getByText('Moved', { exact: true })).toBeVisible();
  const chart = await browser.get(source.id);
  if (!chart) throw new Error('The browser chart is missing.');
  await browser.put(chart, { expectedRevision: source.revision });
  // The empty library also offers the samples until the saved copy appears.
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.element(studio.getByRole('navigation', { name: 'Steps' })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Change over time', exact: true }))
    .toBeVisible();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(move).toBeEnabled();
  expect((await copies()).map((c) => c.title)).toEqual([BROWSER_TITLE]);
});

test('retrying after the server saved a copy but lost its answer does not create a second chart', async () => {
  const { studio, copies } = await signedInDemo();
  network.use(
    http.put(
      `${STUDIO_V1}/charts/:id`,
      async ({ request }) => {
        await forwardToServer(request);
        return HttpResponse.json({}, { status: 503 });
      },
      { once: true },
    ),
  );
  await studio.getByRole('button', { name: 'Move to my account', exact: true }).click();
  const retry = studio.getByRole('alert').getByRole('button', { name: 'Try again' });
  await expect.element(retry).toBeEnabled();
  const [copy] = await copies();
  expect(copy.title).toBe(BROWSER_TITLE);
  await retry.click();
  await expect.element(studio.getByText('Moved', { exact: true })).toBeVisible();
  expect(await copies()).toEqual([copy]);
});
