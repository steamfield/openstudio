/** New charts in a served folder take its `openstudio.json`, and the library says when it can't. */

import { chartTheme } from '@openstudio/core/theme/chart-theme';
import { strFromU8, unzipSync } from 'fflate';
import { HttpResponse } from 'msw';
import { beforeAll, expect, onTestFinished, test, vi } from 'vitest';
import { currentFolderSettings } from '../store/folder-settings';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { importData, type Studio } from '../test/data-step';
import { dropImport } from '../test/drag';
import { findDataKeys } from '../test/find-data';
import { house, renderFolder, writeFolderSettings } from '../test/folder-settings.test-support';
import { network } from '../test/network/browser';
import { localRoute, recordStudioExchanges, STUDIO_V1 } from '../test/network/studio-server';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { savedProject } from '../test/opened-chart-id';
import { renderStudio } from '../test/studio';
import { herald } from '../test/theme-editor';
import { chooseSample } from '../test/visualize-step';
import { workbookFile } from '../test/xlsx-fixture';
import { captureBinaryDownloads } from './backup.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const CSV = 'name,value\nAlpha,10\nBeta,20';
const SETTINGS_PATH = `${STUDIO_V1}/folder-settings`;
const SHEETS = [
  {
    name: 'Rows',
    rows: [
      ['name', 'value'],
      ['Alpha', 10],
      ['Beta', 20],
    ],
  },
];

const OWN_DEFAULT = { stored: [herald], defaultId: 'herald' };

async function expectHouseChart(from: string) {
  await expect
    .poll(() => location.hash !== from && location.hash.startsWith('#/chart/'))
    .toBe(true);
  await expect
    .poll(async () => {
      const project = await savedProject();
      return { theme: chartTheme(project), config: project.spec.theme };
    })
    .toEqual({
      theme: { ref: { id: 'house', name: 'House' }, darkMode: 'auto' },
      config: house.config,
    });
}

const LIBRARY_STARTS: Record<string, (studio: Studio) => Promise<void>> = {
  sample: (studio) => studio.getByRole('button', { name: 'Change over time', exact: true }).click(),
  'paste field': async (studio) => {
    await studio.getByRole('textbox', { name: 'Your data' }).fill(CSV);
    await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  },
  'CSV file': (studio) => dropImport(studio, new File([CSV], 'data.csv', { type: 'text/csv' })),
  workbook: (studio) => dropImport(studio, workbookFile(SHEETS)),
};

test.each(Object.keys(LIBRARY_STARTS))(
  "a library %s starts in the folder's theme and dark mode, ahead of the browser default",
  async (source) => {
    const studio = await renderFolder({ theme: house }, { hash: '#/new', themes: OWN_DEFAULT });
    await LIBRARY_STARTS[source](studio);
    const sheets = studio.getByRole('dialog', { name: 'Which sheet?' });
    if (source === 'workbook' && sheets.elements().length)
      await sheets.getByRole('button', { name: /^Import/ }).click();
    await expectHouseChart('#/new');
  },
);

test('a public dataset waits for its data in the folder theme', async () => {
  await findDataKeys({ openData: false, model: false });
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await renderFolder(
    { theme: house },
    { hash: '#/new/find?q=rent', themes: OWN_DEFAULT },
  );
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  await expectHouseChart('#/new/find?q=rent');
});

test.each(['import', 'sample'])(
  "the editor's %s starts a chart in the folder's theme and leaves the open one alone",
  async (source) => {
    const studio = await renderStudio({ store: 'local' });
    const open = location.hash;
    const before = await savedProject();
    await writeFolderSettings(studio.local, { theme: house });
    await expect.poll(() => currentFolderSettings().theme?.id).toBe('house');
    expect(await savedProject()).toEqual(before);
    if (source === 'import') await importData(studio, CSV);
    else await chooseSample(studio, 'Change over time');
    await expectHouseChart(open);
  },
);

test("a backup holds the browser's themes and default, not the folder's theme over them", async () => {
  const mine = { ...house, name: 'My house' };
  const studio = await renderFolder(
    { theme: house },
    { hash: '#/', themes: { stored: [mine, herald], defaultId: 'herald' } },
  );
  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect.poll(() => downloads.length).toBe(1);
  const archive = unzipSync(await downloads[0].bytes);
  const themes = Object.keys(archive).filter((name) => name.startsWith('themes/'));
  const contents = themes.map((name) => JSON.parse(strFromU8(archive[name])));
  expect(
    contents
      .map(({ name }) => name)
      .filter(Boolean)
      .sort(),
  ).toEqual(['Herald', 'My house']);
  expect(JSON.parse(strFromU8(archive['themes/default.json'])).id).toBe('herald');
});

test('a settings problem shows at the top of the library and leaves when the file is fixed', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/' });
  const { local } = studio;
  if (!local) throw new Error('Expected a local server.');
  await local.writeFile('openstudio.json', '{"width":12}');
  const main = studio.getByRole('main');
  const notice = main
    .getByRole('status')
    .filter({ hasText: 'openstudio.json: "width" must be a whole number from 320 to 2400.' });
  await expect.element(notice).toBeVisible();
  expect(main.element().firstElementChild).toBe(notice.element());
  await expect.element(notice.getByRole('button')).not.toBeInTheDocument();
  await local.writeFile('openstudio.json', '{"width":680}');
  await expect.element(notice).not.toBeInTheDocument();
});

test('a failed settings request opens the library with the defaults and one warning', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  network.use(
    localRoute(
      'GET',
      (path) => path === SETTINGS_PATH,
      () => HttpResponse.json({ error: { code: 'not_found', message: 'No.' } }, { status: 404 }),
    ),
  );
  const asked = recordStudioExchanges((path) => path === SETTINGS_PATH);
  const studio = await renderStudio({ store: 'local', hash: '#/' });
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  // The events stream connects after the library opens and asks for the settings again.
  await expect.poll(() => asked.map(({ status }) => status)).toEqual([404, 404]);
  expect(
    warn.mock.calls.filter(([message]) => message === "Could not read this folder's settings."),
  ).toEqual([["Could not read this folder's settings.", expect.any(Error)]]);
  await expect.element(studio.getByRole('main').getByRole('status')).not.toBeInTheDocument();
});

test('the browser library never asks for folder settings', async () => {
  const asked = recordStudioExchanges((path) => path === SETTINGS_PATH);
  const studio = await renderStudio({ hash: '#/' });
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  expect(asked).toEqual([]);
});
