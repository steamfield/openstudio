/** Exercises the new-chart route and data intake against the real browser store. */

import { newProject, parseProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { EXAMPLES_ID } from '@openstudio/library/projects';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { EXAMPLE_SEARCHES } from '../opendata/copy';
import { openStore } from '../store/open-store';
import { paste } from '../test/clipboard';
import { downloadProject } from '../test/data-step';
import { dropImport } from '../test/drag';
import { expectCell } from '../test/grid';
import {
  discoverResponse,
  FAIR_MARKET_RENTS,
  MEDIAN_HOUSEHOLD_INCOME,
  STATE_UNEMPLOYMENT,
  stubOpenData,
} from '../test/opendata';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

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
      'Paste a table or drop a filePaste spreadsheet cells or an OpenData chart here or anywhere on this page.Choose a fileCSVTSVXLSXJSONUp to 5 MB and 20,000 rowsCreate chart',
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
    .getByText('Paste spreadsheet cells or an OpenData chart here or anywhere on this page.', {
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
  const samples = studio.getByRole('list', { name: 'Try a sample' });
  await expect.element(samples).toBeVisible();
  await field.click();
  await paste(await field.findElement(), 'country,value\nJapan,84.7');
  await expect.element(field).toHaveValue('country,value\nJapan,84.7');
  expect(location.hash).toBe('#/new');
  await expect
    .element(studio.getByRole('button', { name: 'Create chart', exact: true }))
    .toBeEnabled();
  await expect.element(samples).not.toBeInTheDocument();
  await expect
    .element(
      studio.getByText('Create a chart to see suggestions based on your columns.', { exact: true }),
    )
    .toBeVisible();
  await field.fill('  ');
  await expect.element(samples).toBeVisible();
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

test.each(referencePatterns)(
  'sample "$title" has a drawing and opens its themed project by keyboard',
  async ({ title, description, spec }) => {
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
    // Compare the saved body with the exact sample the author selected.
    const expected = withTheme(newProject(spec), theme);
    expect({ spec: project.spec, theme: project.theme }).toEqual({
      spec: expected.spec,
      theme: expected.theme,
    });
  },
);

/**
 * Opens New chart, then makes a project in the store, so the library reads it when it next
 * opens. Seeded through the store because the project dialogs are built in another lane; the
 * record is what New project writes.
 */
async function withProject() {
  const studio = await renderStudio({ hash: '#/new' });
  const { store } = await openStore();
  const project = await store.projects.create({ name: 'Texas schools' });
  return { studio, store, project };
}

/** The id of the chart the editor has open. */
function openChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error(`Expected a chart route, not ${location.hash}.`);
  return route.id;
}

test('New chart on a project page names the project and files a pasted chart in it', async () => {
  const { studio, store, project } = await withProject();
  location.hash = `#/project/${project.id}`;
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/new?project=${project.id}`);
  await expect
    .element(studio.getByText('New charts go in Texas schools.', { exact: true }))
    .toBeVisible();
  await studio
    .getByRole('textbox', { name: 'Your data', exact: true })
    .fill('district,students\nHouston ISD,183603');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expectCell(studio, 'district', 1, 'Houston ISD');
  expect((await store.getMeta(openChartId()))?.projectId).toBe(project.id);
});

test('a sample started inside a project goes in that project, not Examples', async () => {
  const { studio, store, project } = await withProject();
  location.hash = `#/new?project=${project.id}`;
  const [sample] = referencePatterns;
  await studio
    .getByRole('list', { name: 'Try a sample' })
    .getByRole('button', { name: sample.title, exact: true })
    .click();
  await expect
    .element(
      studio.getByRole('button', {
        name: `${sample.spec.chrome?.title}, document menu`,
        exact: true,
      }),
    )
    .toBeVisible();
  expect((await store.getMeta(openChartId()))?.projectId).toBe(project.id);
});

test('a sample started outside a project goes in Examples', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const [sample] = referencePatterns;
  await studio
    .getByRole('list', { name: 'Try a sample' })
    .getByRole('button', { name: sample.title, exact: true })
    .click();
  await expect
    .element(
      studio.getByRole('button', {
        name: `${sample.spec.chrome?.title}, document menu`,
        exact: true,
      }),
    )
    .toBeVisible();
  const { store } = await openStore();
  expect((await store.getMeta(openChartId()))?.projectId).toBe(EXAMPLES_ID);
});

test('an archived project refuses the new chart with its reason, unlogged, and saves nothing', async () => {
  const { studio, store, project } = await withProject();
  await store.projects.update(project.id, { archived: true });
  const before = await store.list({ includeDeleted: true });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  location.hash = `#/new?project=${project.id}`;
  await studio
    .getByRole('textbox', { name: 'Your data', exact: true })
    .fill('district,students\nHouston ISD,183603');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Could not create the chartUnarchive this project before moving charts into it.',
    );
  expect(location.hash).toBe(`#/new?project=${project.id}`);
  expect(await store.list({ includeDeleted: true })).toEqual(before);
  expect(log).not.toHaveBeenCalled();
});

test('a public-data search from a project’s New chart keeps the project', async () => {
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([]) });
  const { studio, project } = await withProject();
  location.hash = `#/new?project=${project.id}`;
  await studio
    .getByRole('complementary', { name: 'Public data' })
    .getByRole('textbox', { name: 'Search public data', exact: true })
    .fill('rent');
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/new/find?q=rent&project=${project.id}`);
  await expect
    .element(studio.getByText('OpenData has nothing on this yet.', { exact: true }))
    .toBeVisible();
});

test('the Data step on a project’s New chart links back to the same project', async () => {
  const { studio, project } = await withProject();
  location.hash = `#/new?project=${project.id}`;
  await expect
    .element(
      studio
        .getByRole('navigation', { name: 'Steps' })
        .getByRole('link', { name: 'Data', exact: true }),
    )
    .toHaveAttribute('href', `#/new?project=${project.id}`);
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

const WIDTH_NOTE =
  'The chart editor needs a window at least 1024 pixels wide. In a narrower window it scrolls sideways.';
/** A resized desktop window narrower than the editor's 1024 px minimum. */
const NARROW = { width: 900, height: 900 };

async function rect(locator: { findElement(): Promise<Element> }) {
  return (await locator.findElement()).getBoundingClientRect();
}

/** The element sits inside the window's width, so no sideways scroll is needed to reach it. */
async function expectWithinWidth(locator: { findElement(): Promise<Element> }) {
  const box = await rect(locator);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(window.innerWidth);
}

test('below the editor width, intake stacks and states the editor minimum before any input', async () => {
  const studio = await renderStudio({ hash: '#/new', viewport: NARROW });
  const main = studio.getByRole('main');
  const note = main.getByText(WIDTH_NOTE, { exact: true });
  await expect.element(note).toBeVisible();
  const box = studio.getByRole('group', { name: 'Paste a table or drop a file', exact: true });
  expect(
    (await note.findElement()).compareDocumentPosition(await box.findElement()) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const card = studio.getByRole('complementary', { name: 'Public data' });
  expect((await rect(card)).top).toBeGreaterThanOrEqual((await rect(box)).bottom);
  const page = await main.findElement();
  expect(page.scrollWidth).toBe(page.clientWidth);
  for (const control of [
    studio.getByRole('link', { name: 'OpenStudio', exact: true }),
    box.getByRole('textbox', { name: 'Your data', exact: true }),
    box.getByRole('button', { name: 'Create chart', exact: true }),
    card.getByRole('textbox', { name: 'Search public data', exact: true }),
    card.getByRole('button', { name: 'Search', exact: true }),
    studio.getByRole('list', { name: 'Try a sample' }),
  ])
    await expectWithinWidth(control);
});

test('at the 1024 px editor minimum, import and public search stay side by side without the width note', async () => {
  const studio = await renderStudio({ hash: '#/new', viewport: { width: 1024, height: 800 } });
  const box = studio.getByRole('group', { name: 'Paste a table or drop a file', exact: true });
  const card = studio.getByRole('complementary', { name: 'Public data' });
  await expect.element(card).toBeVisible();
  await expect.element(studio.getByRole('main').getByText(WIDTH_NOTE)).not.toBeVisible();
  const [boxRect, cardRect] = [await rect(box), await rect(card)];
  expect(cardRect.top).toBe(boxRect.top);
  expect(cardRect.left).toBeGreaterThan(boxRect.right);
  expect(cardRect.width).toBe(328);
});

test('below the editor width, public results stack above the chosen dataset and its action', async () => {
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([MEDIAN_HOUSEHOLD_INCOME, STATE_UNEMPLOYMENT]),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=income', viewport: NARROW });
  const results = studio.getByRole('listbox', { name: 'Search results' });
  await expect.element(studio.getByText(WIDTH_NOTE, { exact: true })).toBeVisible();
  await expect
    .element(results.getByRole('option').first())
    .toHaveAttribute('aria-selected', 'true');
  const use = studio.getByRole('button', { name: 'Use this dataset', exact: true });
  const detail = studio.getByRole('heading', {
    name: 'Census Median Household Income',
    exact: true,
  });
  expect((await rect(detail)).top).toBeGreaterThanOrEqual((await rect(results)).bottom);
  const page = await studio.getByRole('main').findElement();
  expect(page.scrollWidth).toBe(page.clientWidth);
  for (const control of [
    studio.getByRole('link', { name: 'OpenStudio', exact: true }),
    studio.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'New chart' }),
    studio.getByRole('button', { name: 'Search', exact: true }),
    results,
    detail,
    use,
  ])
    await expectWithinWidth(control);
  (await use.findElement()).scrollIntoView({ block: 'nearest' });
  await expect.poll(async () => (await rect(use)).bottom).toBeLessThanOrEqual(window.innerHeight);
});

test('a chart opened below the editor width scrolls sideways inside the app, not the whole page', async () => {
  // 700 px, not 900: the visually hidden toolbar text sits about 770 px into the 1024 px editor,
  // so only a window narrower than that shows whether it widens the page.
  const studio = await renderStudio({ hash: '#/new', viewport: { width: 700, height: 900 } });
  await expect.element(studio.getByText(WIDTH_NOTE, { exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: 'Your data' }).fill('state,value\nMaryland,1\nUtah,2');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expectCell(studio, 'state', 1, 'Maryland');
  const steps = studio.getByRole('navigation', { name: 'Steps' });
  await expect.element(steps.getByRole('link', { name: /^Publish/ })).toBeVisible();
  expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
  const publish = await steps.getByRole('link', { name: /^Publish/ }).findElement();
  publish.scrollIntoView({ inline: 'nearest' });
  await expect.poll(() => publish.getBoundingClientRect().right).toBeLessThanOrEqual(700);
  expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
});

test('the coverage interval fits beside the period or wraps intact in narrow search results', async () => {
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
  });
  const studio = await renderStudio({
    hash: '#/new/find?q=income',
    viewport: { width: 390, height: 844 },
  });
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  const bar = detail.getByRole('img', { name: 'Covers 2005 to 2025' });
  await expect.element(bar).toBeVisible();
  expect((await rect(bar)).width).toBe(128);
  for (const pane of [studio.getByRole('listbox', { name: 'Search results' }), detail]) {
    const element = await pane.findElement();
    expect(element.scrollWidth).toBe(element.clientWidth);
    const period = await pane.getByText('2005–2025', { exact: true }).findElement();
    const range = document.createRange();
    range.selectNodeContents(period.firstChild ?? period);
    expect(range.getClientRects()).toHaveLength(1);
  }
});
