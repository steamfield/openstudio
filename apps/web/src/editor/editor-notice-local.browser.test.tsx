/** Real editor surfaces keep their location words and stopped-server recovery. */
import { serializeProject } from '@openstudio/core/project';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { RecoveryBoundary } from '../app/RecoveryBoundary';
import { parseAppRoute } from '../app/routes';
import { StoreProvider } from '../app/StoreProvider';
import { openStore } from '../store/open-store';
import { holdAutosave, saveStatus } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { renameDocument } from '../test/document-menu';
import { renderStudio } from '../test/studio';

function wholeText(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

const locations = [undefined, 'local'] as const;

test.each(locations)('the import dialog names where data stays (%s)', async (store) => {
  const studio = await renderStudio({ store, hash: '#/data' });
  await studio.getByRole('button', { name: 'Import data', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Start with your data', exact: true });
  await expect
    .element(
      dialog.getByText(
        `Paste CSV, TSV, an OpenChart spec, or a saved Studio project. JSON opens a new chart. CSV and TSV can replace data in the current design. Your data stays ${store ? 'on this computer' : 'in this browser'}.`,
        { exact: true },
      ),
    )
    .toBeVisible();
});

test.each(
  locations,
)('a conflicting save uses the location words and keeps both choices (%s)', async (store) => {
  const studio = await renderStudio({ store });
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const { store: charts } = await openStore();
  const record = await charts.get(route.id);
  if (!record) throw new Error('Expected the saved chart.');
  if (store === 'local') {
    holdAutosave();
    await renameDocument(studio, 'This tab title');
  }
  await charts.put(
    { meta: record.meta, body: serializeProject(titledChart('Outside title')) },
    { expectedRevision: record.meta.revision },
  );
  if (store === 'local') {
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    // Drop the held debounce: only the pagehide request can complete this save.
    vi.useRealTimers();
  } else await renameDocument(studio, 'This tab title');
  await expect.element(saveStatus(studio)).toMatchTextContent(wholeText('Not saved'));
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('alert'))
    .toMatchTextContent(
      wholeText(
        `${store ? "This chart's file was changed outside this tab." : 'This chart was changed in another tab.'}Load the newer versionKeep this tab's version`,
      ),
    );
  expect(
    notice
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual(['Load the newer version', "Keep this tab's version"]);
});

function CrashedChart(): never {
  throw new Error('The chart could not render.');
}

test.each(
  locations,
)('crash recovery names the saved location and its missing chart (%s)', async (store) => {
  const studio = await renderStudio({ store, hash: '#/' });
  await studio.unmount();
  const recovery = await render(
    <StoreProvider>
      <RecoveryBoundary>
        <CrashedChart />
      </RecoveryBoundary>
    </StoreProvider>,
  );
  const main = recovery.getByRole('main');
  await expect
    .element(
      main.getByText(
        `Download the saved chart from ${store ? 'the folder' : 'this browser'}, or start a separate chart from an example.`,
        { exact: true },
      ),
    )
    .toBeVisible();
  await main.getByRole('button', { name: 'Download saved chart', exact: true }).click();
  await expect
    .element(main.getByRole('status'))
    .toMatchTextContent(
      wholeText(`No saved chart is available in ${store ? 'the folder' : 'this browser'}.`),
    );
});

test('a stopped server shows the board notice without buttons and keeps Proceed primary', async () => {
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected the local server.');
  const proceed = studio.getByRole('button', { name: 'Proceed', exact: true });
  await expect.element(saveStatus(studio)).toMatchTextContent(wholeText('Saved'));
  const primary = getComputedStyle(await proceed.findElement()).backgroundColor;
  await studio.local.stop();
  await renameDocument(studio, 'Edit kept while stopped');
  await expect.element(saveStatus(studio)).toMatchTextContent(wholeText('Not saved'));
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('status'))
    .toMatchTextContent(
      wholeText(
        'OpenStudio on this computer stoppedStart it again; your edits are kept in this tab.',
      ),
    );
  await expect.element(notice.getByRole('button')).not.toBeInTheDocument();
  await expect.element(notice.getByRole('alert')).not.toBeInTheDocument();
  await expect
    .element(
      studio.getByRole('button', { name: 'Edit kept while stopped, document menu', exact: true }),
    )
    .toBeVisible();
  expect(getComputedStyle(await proceed.findElement()).backgroundColor).toBe(primary);
  const primaryButtons = studio
    .getByRole('button')
    .elements()
    .filter((button) => getComputedStyle(button).backgroundColor === primary)
    .map((button) => button.textContent?.trim());
  expect(primaryButtons).toEqual(['Proceed']);
});

test('a deleted chart file shows the complete folder failed-save notice', async () => {
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected the local server.');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const response = await studio.local.request(`/charts/${route.id}?at=${Date.now()}`, {
    method: 'DELETE',
  });
  expect(response.status).toBe(204);
  await renameDocument(studio, 'Kept after file deletion');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('alert'))
    .toMatchTextContent(
      wholeText(
        "Your changes are not saved to the chart's fileThis chart's file was deleted or moved.Download project",
      ),
    );
  expect(
    notice
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual(['Dismiss notification', 'Download project']);
});

test('a dropped-edit notice remains visible while the local server is stopped', async () => {
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected the local server.');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  await studio.local.stop();
  await renameDocument(studio, 'Kept while stopped');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('status'))
    .toMatchTextContent(
      wholeText(
        'OpenStudio on this computer stoppedStart it again; your edits are kept in this tab.',
      ),
    );
  holdAutosave();
  await renameDocument(studio, 'Dropped after lock loss');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);
  await holdChartLock(route.id, true);
  await expect
    .element(notice.getByRole('alert'))
    .toMatchTextContent(
      wholeText(
        "Your changes are not saved to the chart's fileThis edit was not saved because another tab took over the chart.Download project",
      ),
    );
  expect(notice.getByRole('status').element().textContent).toBe(
    'OpenStudio on this computer stoppedStart it again; your edits are kept in this tab.',
  );
});
