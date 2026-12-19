/** Selection, archive downloads and filing against real browser storage. */
import { chartProject } from '@openstudio/core/test/generate/charts';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { announceProjectsChanged } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { captureBinaryDownloads } from './backup.test-support';

const chart = (title: string) => chartProject('line', { title });

test('Shift extends a selection in list order and dragging the range moves just those charts', async () => {
  const studio = await renderStudio({
    hash: '#/',
    charts: [chart('Costs'), chart('Inflation'), chart('Wages')],
  });
  const { store } = await openStore();
  const original = await store.list();
  const group = await store.projects.create({ name: 'Economy' });
  announceProjectsChanged();
  const target = studio.getByRole('link', { name: 'Economy' });
  await expect.element(target).toBeVisible();
  const select = async (name: string, shift = false) => {
    const box = studio.getByRole('checkbox', { name: `Select ${name}`, exact: true });
    (await box.findElement()).focus();
    await studio.userEvent.keyboard(shift ? '{Shift>}[Space]{/Shift}' : '[Space]');
  };
  await select('Wages');
  await expect
    .element(studio.getByRole('checkbox', { name: 'Select all charts' }))
    .toBePartiallyChecked();
  await select('Costs', true);
  await expect.element(studio.getByText('3 selected', { exact: true })).toBeVisible();
  const row = studio.getByRole('listitem').filter({ hasText: 'Inflation' });
  await studio.userEvent.dragAndDrop(row, target);
  await expect
    .element(studio.getByText('Moved 3 charts to Economy.', { exact: true }))
    .toBeVisible();
  expect(await store.list()).toEqual(
    original.map((c) => (c.title === SAMPLE_TITLE ? c : { ...c, projectId: group.id })),
  );
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => store.list()).toEqual(original);
});

test('a selection download keeps only the selected charts and names a missing chart', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Fares'), chart('Trains')] });
  const { store } = await openStore();
  const original = await store.list();
  const fares = original.find((c) => c.title === 'Fares');
  const trains = original.find((c) => c.title === 'Trains');
  if (!fares || !trains) throw new Error('Missing chart fixture.');
  const group = await store.projects.create({ name: 'Transit' });
  await store.projects.move(fares.id, group.id);
  announceProjectsChanged();
  await expect.element(studio.getByRole('link', { name: 'Transit' })).toBeVisible();
  for (const name of ['Fares', 'Trains']) {
    const box = studio.getByRole('checkbox', { name: `Select ${name}`, exact: true });
    (await box.findElement()).focus();
    await studio.userEvent.keyboard('[Space]');
  }
  const downloads = captureBinaryDownloads();
  const saved = await store.get(fares.id);
  await store.delete(trains.id, 1);
  await store.purge(2);
  await studio.getByRole('button', { name: 'Download', exact: true }).click();
  await expect
    .element(studio.getByText('Some charts could not be downloaded', { exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText(/^Trains: /)).toBeVisible();
  const archive = unzipSync(await downloads[0].bytes);
  const filing = JSON.parse(strFromU8(archive['projects.json']));
  const [name] = Object.keys(filing.assignments);
  expect(filing).toEqual({
    format: 'openstudio-projects',
    version: 1,
    projects: [{ id: group.id, name: 'Transit', note: '', archived: false }],
    assignments: { [name]: group.id },
  });
  expect(Object.keys(archive).sort()).toEqual([name, 'projects.json'].sort());
  expect(strFromU8(archive[name])).toBe(saved?.body);
});

test('the project filter finds archived stories and keeps the pinned places available', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  for (let i = 0; i < 15; i++) await store.projects.create({ name: `Desk ${i + 1}` });
  const old = await store.projects.create({ name: 'Elections' });
  await store.projects.update(old.id, { archived: true });
  announceProjectsChanged();
  const rail = studio.getByRole('navigation', { name: 'Library' });
  const item = rail.getByRole('link', { name: 'Elections' });
  await expect.element(rail.getByRole('button', { name: /Archived projects/ })).toBeVisible();
  await expect.element(item).not.toBeInTheDocument();
  await rail.getByRole('searchbox', { name: 'Filter projects' }).fill('ELEC');
  await expect.element(item).toBeVisible();
  expect(
    rail
      .getByRole('link')
      .elements()
      .map((link) => link.getAttribute('href')),
  ).toEqual(['#/', `#/project/${old.id}`, '#/examples', '#/trash']);
  await item.click();
  await expect
    .element(studio.getByRole('heading', { name: 'Elections', exact: true }))
    .toBeVisible();
});

test('a switcher search with no match cannot start a new chart by mistake', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await studio.userEvent.keyboard('{Control>}k{/Control}');
  const dialog = studio.getByRole('dialog', { name: 'Find a chart or project' });
  await dialog.getByRole('combobox').fill('a chart nobody has made');
  await expect.element(dialog.getByText('No charts or projects match.')).toBeVisible();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog.getByRole('combobox')).toHaveValue('a chart nobody has made');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(studio.getByRole('heading', { name: 'All charts' })).toBeVisible();
});

test('an empty project downloads with its note and no unrelated charts or projects', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const next = await store.projects.create({ name: 'Next week', note: 'Budget deadline' });
  await store.projects.create({ name: 'Last week' });
  announceProjectsChanged();
  await studio.getByRole('link', { name: 'Next week', exact: true }).click();
  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'More for Next week' }).click();
  await studio.getByRole('menuitem', { name: 'Download project charts' }).click();
  await expect
    .poll(() => downloads.map(({ name }) => name))
    .toEqual([expect.stringMatching(/^next-week-\d{4}-\d\d-\d\d\.zip$/)]);
  const archive = unzipSync(await downloads[0].bytes);
  expect(Object.keys(archive)).toEqual(['projects.json']);
  expect(JSON.parse(strFromU8(archive['projects.json']))).toEqual({
    format: 'openstudio-projects',
    version: 1,
    projects: [{ id: next.id, name: 'Next week', note: 'Budget deadline', archived: false }],
    assignments: {},
  });
});
