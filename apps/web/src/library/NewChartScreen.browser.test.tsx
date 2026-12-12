/** Exercises the new-chart route and data intake against the real browser store. */

import { newProject, parseProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { EXAMPLE_SEARCHES } from '../opendata/copy';
import { openStore } from '../store/open-store';
import { paste } from '../test/clipboard';
import { downloadProject } from '../test/data-step';
import { drag, fileTransfer } from '../test/drag';
import { expectCell } from '../test/grid';
import { discoverResponse, stubOpenData } from '../test/opendata';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** Drops a real browser file on the box's chooser. */
async function dropImport(studio: Studio, file: File) {
  await drag(
    studio.getByRole('button', { name: 'Choose a file', exact: true }),
    'drop',
    fileTransfer(file),
  );
}

test('New chart opens the new-chart screen', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/new');
  await expect
    .element(studio.getByRole('heading', { name: 'New chart', exact: true }))
    .toBeVisible();
  const box = studio.getByRole('group', { name: 'Paste a table or drop a file', exact: true });
  await expect
    .element(box)
    .toHaveTextContent(
      'Paste a table or drop a fileCopy cells from a spreadsheet and paste them here, or anywhere on this page.Choose a fileCSVTSVXLSXJSONUp to 5 MB and 20,000 rowsCreate chart',
    );
  await expect
    .element(box.getByRole('textbox', { name: 'Your data' }))
    .toHaveAttribute('rows', '12');
  expect(
    studio
      .getByRole('textbox')
      .elements()
      .map((field) => field.getAttribute('aria-label')),
  ).toEqual(['Your data', 'Search public data']);
  await expect.element(studio.getByRole('complementary', { name: 'Public data' })).toBeVisible();
  await expect.element(studio.getByRole('list', { name: 'Try a sample' })).toBeVisible();
  const anywhere = await box
    .getByText('Copy cells from a spreadsheet and paste them here, or anywhere on this page.', {
      exact: true,
    })
    .findElement();
  const formats = await box.getByText('CSV', { exact: true }).findElement();
  expect(anywhere.compareDocumentPosition(formats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await expect
    .element(studio.getByRole('main').getByText(/datasets? found/))
    .not.toBeInTheDocument();
});

test('a held file read cannot take over a new form after leaving and returning', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const read = Promise.withResolvers<string>();
  const text = vi.spyOn(File.prototype, 'text').mockImplementationOnce(() => read.promise);
  onTestFinished(() => text.mockRestore());
  await dropImport(studio, new File([''], 'earlier.csv', { type: 'text/csv' }));
  await expect.poll(() => text.mock.calls.length).toBe(1);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  const fresh = studio.getByRole('textbox', { name: 'Your data', exact: true });
  await fresh.fill('country,value\nJapan,84.7');
  read.resolve('country,value\nDiscarded,12.5');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expectCell(studio, 'country', 1, 'Japan');
  location.hash = '#/';
  await expect.element(studio.getByText('2 charts', { exact: true })).toBeVisible();
  expect(
    studio.getByRole('link', { name: 'What does your data show?', exact: true }).elements(),
  ).toHaveLength(1);
});

test('pasted CSV with a brace in its first heading opens as a table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio
    .getByRole('textbox', { name: 'Your data', exact: true })
    .fill('{group},value\nJapan,84.7');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expectCell(studio, '{group}', 1, 'Japan');
  const grid = studio.getByRole('grid', { name: 'Data editor', exact: true });
  expect(
    grid
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Row', '{group}', 'value']);
  expect(
    grid
      .getByRole('gridcell')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Japan', '84.7']);
  await expect
    .element(
      studio.getByRole('button', { name: 'What does your data show?, document menu', exact: true }),
    )
    .toBeVisible();
});

test('pasted JSON with a syntax error is refused, not read as a table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const paste = studio.getByRole('textbox', { name: 'Your data', exact: true });
  await paste.fill('{\n  "mark": "bar",\n}');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Could not create the chartThis is not valid JSON. Check it and try again.');
  expect(location.hash).toBe('#/new');
  await expect.element(paste).toHaveValue('{\n  "mark": "bar",\n}');
});

test('a refused paste is not logged, but a store that cannot save is, once, with its own sentence', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const paste = studio.getByRole('textbox', { name: 'Your data', exact: true });
  const create = studio.getByRole('button', { name: 'Create chart', exact: true });

  await paste.fill('{\n  "mark": "bar",\n}');
  await create.click();
  await expect.element(studio.getByRole('alert')).toBeVisible();
  expect(log).not.toHaveBeenCalled();

  failChartWrites();
  await paste.fill('country,value\nJapan,84.7');
  await create.click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Could not create the chartThis browser is out of space; download a project or delete charts.',
    );
  expect(log.mock.calls.map(([message]) => message)).toEqual(['Could not create the chart.']);
});

test('a paste anywhere on the page creates the chart and opens Data', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await expect
    .element(studio.getByRole('heading', { name: 'Paste a table or drop a file', exact: true }))
    .toBeVisible();
  await paste(document.body, 'country,value\nJapan,84.7\nBrazil,75.8');
  await expectCell(studio, 'country', 1, 'Japan');
  const grid = studio.getByRole('grid', { name: 'Data editor', exact: true });
  expect(
    grid
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Row', 'country', 'value']);
  expect(
    grid
      .getByRole('gridcell')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Japan', '84.7', 'Brazil', '75.8']);
  expect(location.hash).toMatch(/\/data$/);
});

test('pasted JSON on the page goes through the JSON import, refusals included', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await paste(document.body, '{\n  "mark": "bar",\n}');
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Could not create the chartThis is not valid JSON. Check it and try again.');
  expect(location.hash).toBe('#/new');
});

test('a paste while typing in the paste field goes into the field only', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const field = studio.getByRole('textbox', { name: 'Your data', exact: true });
  await field.click();
  await paste(await field.findElement(), 'country,value\nJapan,84.7');
  await expect.element(field).toHaveValue('country,value\nJapan,84.7');
  expect(location.hash).toBe('#/new');
  await expect
    .element(studio.getByRole('button', { name: 'Create chart', exact: true }))
    .toBeEnabled();
});

test('a new table has no subtitle', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio.getByRole('textbox', { name: 'Your data' }).fill('name\nAlice\nBob');
  await studio.getByRole('button', { name: 'Create chart' }).click();
  await expectCell(studio, 'name', 1, 'Alice');
  const project = await downloadProject(studio);
  expect(project.spec.chrome).toEqual({ title: 'What does your data show?' });
});

test('pasting a table in the public-data field only fills the field and sends nothing', async () => {
  const api = stubOpenData({});
  const studio = await renderStudio({ hash: '#/new' });
  const card = studio.getByRole('complementary', { name: 'Public data' });
  await expect
    .element(card)
    .toHaveTextContent(
      'No data yet? via OpenDataSearch tables from the Census Bureau, BLS, the Fed and other agencies.SearchUnemployment rate since 2000Median household income by stateUS electricity generation by sourceYour search is sent to OpenData.',
    );
  const field = card.getByRole('textbox', { name: 'Search public data' });
  await field.click();
  await paste(await field.findElement(), 'country\tvalue\nJapan\t84.7');
  await expect.element(field).toHaveValue('country\tvalue Japan\t84.7');
  expect(location.hash).toBe('#/new');
  expect(api.requests).toEqual([]);
});

test('public-data search encodes and trims the whole query', async () => {
  const api = stubOpenData({ '/v1/discover/batch': () => discoverResponse([]) });
  const studio = await renderStudio({ hash: '#/new' });
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('  租金 & # ?  ');
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/new/find?q=%E7%A7%9F%E9%87%91%20%26%20%23%20%3F');
  expect(parseAppRoute(location.hash)).toEqual({ name: 'new', view: 'find', q: '租金 & # ?' });
  await expect
    .element(studio.getByText('OpenData has nothing on this yet.', { exact: true }))
    .toBeVisible();
  expect(api.requests).toEqual([
    {
      method: 'POST',
      path: '/v1/discover/batch',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: { queries: ['租金 & # ?'], limit_per_query: 10 },
    },
  ]);
});

test.each(EXAMPLE_SEARCHES)('the example "%s" opens its search route', async (query) => {
  const api = stubOpenData({ '/v1/discover/batch': () => discoverResponse([]) });
  const studio = await renderStudio({ hash: '#/new' });
  await studio.getByRole('button', { name: query, exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/new/find?q=${encodeURIComponent(query)}`);
  await expect
    .element(studio.getByText('OpenData has nothing on this yet.', { exact: true }))
    .toBeVisible();
  expect(api.requests).toEqual([
    {
      method: 'POST',
      path: '/v1/discover/batch',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: { queries: [query], limit_per_query: 10 },
    },
  ]);
});

test('empty and whitespace public-data searches stay on the page without a request', async () => {
  const api = stubOpenData({});
  const studio = await renderStudio({ hash: '#/new' });
  const search = studio.getByRole('button', { name: 'Search', exact: true });
  await search.click();
  expect(location.hash).toBe('#/new');
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('   ');
  await studio.userEvent.keyboard('{Enter}');
  expect(location.hash).toBe('#/new');
  expect(api.requests).toEqual([]);
});

test.each(
  referencePatterns,
)('sample "$title" has a drawing and opens its themed project by keyboard', async ({
  title,
  description,
  spec,
}) => {
  const index = referencePatterns.findIndex((sample) => sample.title === title);
  const theme = builtInTheme('broadsheet');
  if (!theme) throw new Error('Expected Broadsheet.');
  const studio = await renderStudio({ hash: '#/new', themes: { defaultId: theme.id } });
  const samples = studio.getByRole('list', { name: 'Try a sample' });
  expect(
    samples
      .getByRole('listitem')
      .elements()
      .map((tile) => tile.textContent),
  ).toEqual(referencePatterns.map((sample) => `${sample.title}${sample.description}`));
  const tile = samples.getByRole('button', { name: title, exact: true });
  await expect.element(tile.getByRole('img', { name: `${title} preview` })).toBeVisible();
  await expect.element(tile.getByText(description, { exact: true })).toBeVisible();
  const lastExample = studio.getByRole('button', { name: EXAMPLE_SEARCHES[2], exact: true });
  (await lastExample.findElement()).focus();
  for (let n = 0; n <= index; n++) await studio.userEvent.tab();
  await expect.element(tile).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(
      studio.getByRole('button', { name: `${spec.chrome?.title}, document menu`, exact: true }),
    )
    .toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the sample chart route.');
  expect(location.hash).toBe(`#/chart/${route.id}/data`);
  const { store } = await openStore();
  const saved = await store.get(route.id);
  if (!saved) throw new Error('Expected the saved sample.');
  const project = parseProject(saved.body);
  const expected = withTheme(newProject(spec), theme);
  expect({ spec: project.spec, theme: project.theme }).toEqual({
    spec: expected.spec,
    theme: expected.theme,
  });
});

test('storage unavailable keeps its notice above the import box', async () => {
  const original = IDBFactory.prototype.open;
  const denied = vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
    this: IDBFactory,
    name,
    version,
  ) {
    if (name === 'openstudio') throw new DOMException('Denied', 'SecurityError');
    return original.call(this, name, version);
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => {
    denied.mockRestore();
    warn.mockRestore();
  });
  const studio = await renderStudio({ hash: '#/new' });
  const notice = studio
    .getByRole('main')
    .getByText('This browser is not keeping charts', { exact: true });
  await expect.element(notice).toBeVisible();
  await expect
    .element(
      studio.getByRole('main').getByText('Download projects to save your work.', { exact: true }),
    )
    .toBeVisible();
  const box = await studio
    .getByRole('group', { name: 'Paste a table or drop a file', exact: true })
    .findElement();
  expect(
    (await notice.findElement()).compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
