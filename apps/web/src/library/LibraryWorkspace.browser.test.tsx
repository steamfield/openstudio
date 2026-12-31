/** Exercises real library navigation, selection, recovery and keyboard switching. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../store/open-store';
import { SAMPLE_TITLE } from '../test/document-menu';
import { network } from '../test/network/browser';
import { holdStudioRequest } from '../test/network/studio-server';
import { holdOverlayExit, settleOverlays } from '../test/overlay-motion';
import { renderStudio } from '../test/studio';

const chart = (title: string) => chartProject('line', { title });
type Studio = Awaited<ReturnType<typeof renderStudio>>;

async function newProject(studio: Studio, name: string) {
  await studio.getByRole('button', { name: 'New project', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'New project' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect.element(studio.getByRole('heading', { name, exact: true })).toBeVisible();
}

test('a project started from the rail stays in the editor and on the return trip', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await newProject(studio, 'Schools');
  await studio.getByRole('link', { name: 'New chart' }).click();
  const paste = studio.getByRole('textbox', { name: 'Your data' }).first();
  await paste.fill('Year,Students\n2024,150\n2025,164');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  const crumb = studio.getByRole('banner').getByRole('link', { name: 'Schools' });
  await expect.element(crumb).toBeVisible();
  await crumb.click();
  await expect.element(studio.getByRole('heading', { name: 'Schools', exact: true })).toBeVisible();
  const { store } = await openStore();
  const [project] = await store.projects.list();
  const entries = (await store.list()).filter((c) => c.projectId === project.id);
  expect(entries.map((c) => c.search?.columns)).toEqual([['Year', 'Students']]);
  await expect
    .element(
      studio.getByRole('list', { name: 'Charts' }).getByRole('link', { name: entries[0].title }),
    )
    .toBeVisible();
});

test('the switcher keeps focus and filters the arriving charts using words typed while loading', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/', charts: [chart('Metro map')] });
  await expect.element(studio.getByRole('link', { name: 'Metro map' })).toBeVisible();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  network.use(holdStudioRequest('/projects', release.promise));
  await studio.userEvent.keyboard('{Control>}k{/Control}');
  const dialog = studio.getByRole('dialog', { name: 'Find a chart or project' });
  const waiting = dialog.getByRole('status', { name: 'Searching charts and projects' });
  const input = dialog.getByRole('combobox');
  await expect.element(waiting).toBeVisible();
  await settleOverlays();
  const frame = dialog.element().getBoundingClientRect();
  const field = input.element().getBoundingClientRect();
  await input.fill('Metro');
  release.resolve();
  await expect
    .element(dialog.getByRole('option'))
    .toHaveTextContent('Metro mapLine chart · Edited just now');
  await expect.element(input).toHaveFocus();
  await expect.element(input).toHaveValue('Metro');
  await expect.element(waiting).not.toBeInTheDocument();
  expect(dialog.element().getBoundingClientRect().toJSON()).toEqual(frame.toJSON());
  expect(input.element().getBoundingClientRect().toJSON()).toEqual(field.toJSON());
});

test('the switcher keeps Actions and keyboard help in place while charts scroll', async () => {
  const studio = await renderStudio({
    hash: '#/',
    charts: Array.from({ length: 6 }, (_, i) => chart(`Report ${i}`)),
  });
  const { store } = await openStore();
  for (const name of ['Transit', 'Education', 'Budget']) await store.projects.create({ name });
  await studio.userEvent.keyboard('{Control>}k{/Control}');
  const dialog = studio.getByRole('dialog', { name: 'Find a chart or project' });
  const action = dialog.getByRole('option', { name: 'New chart', exact: true });
  const help = dialog.getByText(/Arrow keys move/);
  await expect.element(action).toBeVisible();
  const top = () => [action, help].map((item) => item.element().getBoundingClientRect().top);
  await settleOverlays();
  const before = top();
  const lastChart = dialog.getByRole('group', { name: 'Charts' }).getByRole('option').last();
  const bottom = () => lastChart.element().getBoundingClientRect().bottom;
  const initial = bottom();
  await studio.userEvent.keyboard('{ArrowUp}{ArrowUp}');
  await expect.element(lastChart).toHaveAttribute('aria-selected', 'true');
  await expect.poll(bottom).toBeLessThan(initial);
  expect(bottom()).toBeLessThanOrEqual(before[0]);
  expect(top()).toEqual(before);
  await studio.userEvent.keyboard('{ArrowDown}{Enter}');
  await expect.element(studio.getByRole('textbox', { name: 'Your data' })).toBeVisible();
});

test('Ctrl K reaches a different chart from the editor, then a project from the library', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Metro map')] });
  await newProject(studio, 'Transit');
  await studio.getByRole('link', { name: 'All charts' }).click();
  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .toBeVisible();
  const jump = async (term: string) => {
    await studio.userEvent.keyboard('{Control>}k{/Control}');
    const dialog = studio.getByRole('dialog', { name: 'Find a chart or project' });
    await dialog.getByRole('combobox').fill(term);
    await expect
      .element(dialog.getByRole('option').filter({ hasText: term }).first())
      .toBeVisible();
    await studio.userEvent.keyboard('{Enter}');
  };
  await jump('Metro map');
  await expect
    .element(studio.getByRole('button', { name: 'Metro map, document menu' }))
    .toBeVisible();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await jump('Transit');
  await expect.element(studio.getByRole('heading', { name: 'Transit', exact: true })).toBeVisible();
});

test('Select all deletes matches outside the window and Undo restores exactly the same charts', async () => {
  const workspace = Array.from({ length: 38 }, (_, i) => chart(`District ${i + 1}`));
  const studio = await renderStudio({ hash: '#/', charts: workspace });
  const { store } = await openStore();
  const original = await store.list();
  const search = studio.getByRole('textbox', { name: 'Search charts' });
  await search.fill('District');
  await expect.element(studio.getByText('38 of 39 charts', { exact: true })).toBeVisible();
  const list = studio.getByRole('list', { name: 'Charts' });
  await expect
    .element(list.getByRole('link', { name: 'District 1', exact: true }))
    .not.toBeInTheDocument();
  (await list.getByRole('link', { name: 'District 38', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard('{Control>}a{/Control}');
  await expect.element(studio.getByText('38 selected', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Delete', exact: true }).click();
  const live = async () => (await store.list()).map((c) => [c.id, c.title]);
  await expect
    .poll(live)
    .toEqual(original.filter((c) => c.title === SAMPLE_TITLE).map((c) => [c.id, c.title]));
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(live).toEqual(original.map((c) => [c.id, c.title]));
});

test('Trash restores one chart and only permanently removes the confirmed remainder', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Ridership')] });
  const { store } = await openStore();
  await expect.element(studio.getByRole('link', { name: 'Ridership' })).toBeVisible();
  await studio.userEvent.keyboard('{Control>}a{/Control}');
  await studio.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.element(studio.getByText('Make your first chart', { exact: true })).toBeVisible();
  await studio.getByRole('link', { name: 'Trash', exact: true }).click();
  const row = studio.getByRole('listitem').filter({ hasText: 'Ridership' });
  await row.getByRole('button', { name: 'Restore' }).click();
  await expect.element(row).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Empty trash' }).click();
  const dialog = studio.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(studio.getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Empty trash' }).click();
  await dialog.getByRole('button', { name: 'Remove 1 chart' }).click();
  await expect
    .element(studio.getByText('Nothing deleted in the last 30 days.', { exact: true }))
    .toBeVisible();
  expect((await store.list({ includeDeleted: true })).map((c) => [c.title, c.deletedAt])).toEqual([
    ['Ridership', undefined],
  ]);
});

test('Search everywhere carries an unmatched project search into All charts', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Metro budget')] });
  await newProject(studio, 'Transit');
  await studio.getByRole('button', { name: 'Move charts here', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Move charts to Transit' });
  await dialog.getByRole('option', { name: /^Metro budget/ }).click();
  await dialog.getByRole('button', { name: 'Move 1 chart here' }).click();
  const search = studio.getByRole('textbox', { name: 'Search charts' });
  await search.fill('Amazon');
  await studio.getByRole('button', { name: 'Search everywhere' }).click();
  await expect.element(studio.getByRole('heading', { name: 'All charts', level: 1 })).toBeVisible();
  await expect.element(search).toHaveValue('Amazon');
  const list = studio.getByRole('list', { name: 'Charts' });
  await expect.element(list.getByRole('link', { name: SAMPLE_TITLE })).toBeVisible();
  await expect.element(list.getByRole('link', { name: 'Metro budget' })).not.toBeInTheDocument();
});

test('Clear filters in empty search results brings the full list back', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Metro budget')] });
  const search = studio.getByRole('textbox', { name: 'Search charts' });
  await search.fill('No such headline');
  await expect
    .element(
      studio.getByRole('heading', { name: 'No charts match “No such headline” in All charts.' }),
    )
    .toBeVisible();
  await studio.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect.element(search).toHaveValue('');
  const list = studio.getByRole('list', { name: 'Charts' });
  await expect.element(list.getByRole('link', { name: 'Metro budget' })).toBeVisible();
  await expect.element(list.getByRole('link', { name: SAMPLE_TITLE })).toBeVisible();
});

test('Ctrl K reopens a fading switcher with a fresh search and keyboard focus', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const input = studio
    .getByRole('dialog', { name: 'Find a chart or project' })
    .getByRole('combobox');
  const paused = holdOverlayExit();
  await studio.userEvent.keyboard('{Control>}k{/Control}');
  await input.fill('Metro');
  await studio.userEvent.keyboard('{Escape}');
  await paused();
  await studio.userEvent.keyboard('{Control>}k{/Control}');
  await expect.element(input).toHaveValue('');
  await expect.element(input).toHaveFocus();
});
