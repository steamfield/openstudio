/** Exercises the empty library as the first-run intake, against the real browser store. */

import { newProject, parseProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { EXAMPLES_ID } from '@openstudio/library/projects';
import { expect, test } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { paste } from '../test/clipboard';
import { dropImport } from '../test/drag';
import { expectCell } from '../test/grid';
import { renderStudio } from '../test/studio';

const STORAGE_LINE =
  'Charts are saved in this browser as you work. Back up your library before clearing browser data.';

/** The id of the chart the editor has open. */
function openChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error(`Expected a chart route, not ${location.hash}.`);
  return route.id;
}

test('an empty library is the first-run intake, with four examples and where charts are kept', async () => {
  const studio = await renderStudio({ empty: true });
  const main = studio.getByRole('main');
  await expect
    .element(main.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Make your first chart');
  await expect
    .element(
      main.getByText(
        'Start from your own table, search public data, or open an example to see how one is put together.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const box = main.getByRole('group', { name: 'Paste a table or drop a file', exact: true });
  await expect
    .element(box.getByRole('textbox', { name: 'Your data' }))
    .toHaveAttribute('rows', '7');
  await expect
    .element(box.getByRole('button', { name: 'Create chart', exact: true }))
    .toBeDisabled();
  await expect
    .element(main.getByRole('complementary', { name: 'Public data' }))
    .toHaveTextContent(
      'No data yet? via OpenDataSearch tables from the Census Bureau, BLS, the Fed and other agencies.Find public dataYour search is sent to OpenData.',
    );
  const examples = main.getByRole('list', { name: 'Examples' });
  expect(
    examples
      .getByRole('listitem')
      .elements()
      .map((tile) => tile.textContent),
  ).toEqual(
    ['line', 'ranking', 'map', 'table'].map((id) => {
      const sample = referencePatterns.find((pattern) => pattern.id === id);
      return `${sample?.title}${sample?.description}`;
    }),
  );
  await expect
    .element(
      main.getByText('Each opens as a finished chart under Examples, apart from your own charts.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(main.getByText(STORAGE_LINE, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('banner').getByRole('link', { name: 'New chart', exact: true }))
    .not.toBeInTheDocument();
});

test('a paste anywhere on the first-run page makes the first chart, in no project', async () => {
  const studio = await renderStudio({ empty: true });
  await expect
    .element(studio.getByRole('heading', { name: 'Make your first chart', exact: true }))
    .toBeVisible();
  await paste(document.body, 'district,students\nHouston ISD,183603');
  await expectCell(studio, 'district', 1, 'Houston ISD');
  const { store } = await openStore();
  const charts = await store.list({ includeDeleted: true });
  expect(charts.map(({ id, projectId }) => ({ id, projectId }))).toEqual([
    { id: openChartId(), projectId: undefined },
  ]);
  location.hash = '#/';
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('heading', { name: 'Make your first chart', exact: true }))
    .not.toBeInTheDocument();
});

test('a file dropped on the first-run intake makes the first chart', async () => {
  const studio = await renderStudio({ empty: true });
  await dropImport(
    studio,
    new File(['district,students\nDallas ISD,139096'], 'districts.csv', { type: 'text/csv' }),
  );
  await expectCell(studio, 'district', 1, 'Dallas ISD');
  const { store } = await openStore();
  expect((await store.getMeta(openChartId()))?.projectId).toBeUndefined();
});

test('each example opens as its own copy under Examples, and examples alone keep the first run', async () => {
  const studio = await renderStudio({ empty: true });
  const [sample] = referencePatterns;
  const title = `${sample.spec.chrome?.title}, document menu`;
  const openExample = async () => {
    await studio
      .getByRole('list', { name: 'Examples' })
      .getByRole('button', { name: sample.title, exact: true })
      .click();
    await expect.element(studio.getByRole('button', { name: title, exact: true })).toBeVisible();
    return openChartId();
  };
  const first = await openExample();
  location.hash = '#/';
  await expect
    .element(studio.getByRole('heading', { name: 'Make your first chart', exact: true }))
    .toBeVisible();
  const second = await openExample();
  expect(second).not.toBe(first);
  const { store } = await openStore();
  const charts = await store.list({ includeDeleted: true });
  expect(
    charts.map(({ id, projectId }) => ({ id, projectId })).sort((a, b) => (a.id < b.id ? -1 : 1)),
  ).toEqual([first, second].sort().map((id) => ({ id, projectId: EXAMPLES_ID })));
  const expected = newProject(sample.spec).spec;
  for (const id of [first, second]) {
    const saved = await store.get(id);
    expect(parseProject(saved?.body ?? '').spec).toEqual(expected);
  }
});

test('a paste while a dialog is open is left to the dialog and makes no chart', async () => {
  const studio = await renderStudio({ empty: true });
  await expect
    .element(studio.getByRole('heading', { name: 'Make your first chart', exact: true }))
    .toBeVisible();
  await studio.userEvent.keyboard('{Control>}k{/Control}');
  const dialog = studio.getByRole('dialog', { name: 'Find a chart or project', exact: true });
  await expect.element(dialog).toBeVisible();
  await paste(await dialog.findElement(), 'district,students\nHouston ISD,183603');
  expect(location.hash).toBe('#/');
  const { store } = await openStore();
  expect(await store.list({ includeDeleted: true })).toEqual([]);
});

test('in local mode the storage line names the charts folder', async () => {
  const studio = await renderStudio({ store: 'local', empty: true });
  const folder = studio.local?.folder;
  if (!folder) throw new Error('Expected the local server folder.');
  await expect
    .element(
      studio
        .getByRole('main')
        .getByText(
          `Charts are saved in ${folder.replace(/\/$/, '')}/charts as you work. Your data stays on this computer.`,
          { exact: true },
        ),
    )
    .toBeVisible();
});

test('Find public data opens the search page from an empty library even before typing a query', async () => {
  const studio = await renderStudio({ empty: true });
  await studio.getByRole('button', { name: 'Find public data', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'Public data', level: 1 }))
    .toBeVisible();
  expect(location.hash).toBe('#/new/find');
  const { store } = await openStore();
  expect(await store.list()).toEqual([]);
});
