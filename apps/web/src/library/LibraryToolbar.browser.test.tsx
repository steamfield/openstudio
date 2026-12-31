/** Exercises the library toolbar on seeded charts: filters, tokens, dates, sort and saved views. */
import { pendingTableProject } from '@openstudio/core/new-chart';
import type { StudioProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import { expect, test } from 'vitest';
import { announceLibraryChange, announceProjectsChanged } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const DAY = 24 * 60 * 60 * 1000;

interface Seed {
  project: StudioProject;
  /** Days since the chart was last edited. */
  age?: number;
  /** The project the chart is filed in, by name. */
  filed?: string;
  deleted?: boolean;
  by?: { id: string; name: string | null };
}

/** The title a seeded chart has in the library. */
const titleOf = (project: StudioProject): string => String(project.spec.chrome?.title);

/**
 * Seeds charts the way a library collects them. Their ages, filing and authors are set through
 * the store because replaying months of edits is impractical; `archived` names projects that
 * have been finished.
 */
async function openLibrary(seeds: Seed[], archived: string[] = [], hash = '#/') {
  const studio = await renderStudio({ hash, empty: true, charts: seeds.map((s) => s.project) });
  const { store } = await openStore();
  const names = [...new Set(seeds.flatMap((s) => (s.filed ? [s.filed] : [])))];
  const projects = new Map<string, string>();
  for (const name of names) {
    projects.set(name, (await store.projects.create({ name })).id);
  }
  const now = Date.now();
  for (const record of await store.list()) {
    const seed = seeds.find((s) => titleOf(s.project) === record.title);
    if (!seed) continue;
    const full = await store.get(record.id);
    if (!full) throw new Error(`Seeded chart ${record.title} is missing.`);
    await store.put({
      meta: {
        ...full.meta,
        updatedAt: now - (seed.age ?? 0) * DAY,
        ...(seed.by ? { createdBy: seed.by, updatedBy: seed.by } : {}),
      },
      body: full.body,
    });
    if (seed.filed) await store.projects.move(record.id, projects.get(seed.filed) ?? null);
    if (seed.deleted) await store.delete(record.id, now);
    announceLibraryChange(record.id);
  }
  // A finished project takes no more charts, so it is archived once the charts are filed.
  for (const name of archived)
    await store.projects.update(projects.get(name) ?? '', { archived: true });
  announceProjectsChanged();
  return { studio, projects };
}

const chart = (type: 'line' | 'bar' | 'table', title: string, theme?: string) =>
  chartProject(type, { title, ...(theme ? { theme: builtInTheme(theme) } : {}) });

const rows = (studio: Studio) =>
  studio
    .getByRole('list', { name: 'Charts' })
    .getByRole('link')
    .elements()
    .map((link) => link.textContent?.trim());

async function showsExactly(studio: Studio, titles: string[]) {
  await expect.poll(() => rows(studio).toSorted()).toEqual(titles.toSorted());
}

const toolbar = (studio: Studio) => studio.getByRole('toolbar', { name: 'Find charts' });
const tokens = (studio: Studio) =>
  studio
    .getByRole('list', { name: 'Active filters' })
    .getByRole('listitem')
    .elements()
    .map((item) => item.textContent?.trim())
    .filter((text) => text !== 'Clear filters');

async function choose(studio: Studio, filter: string, option: string) {
  await toolbar(studio).getByRole('button', { name: filter }).click();
  await studio
    .getByRole('dialog', { name: filter })
    .getByRole('radiogroup')
    .getByText(option, { exact: true })
    .click();
}

const LIBRARY: Seed[] = [
  { project: chart('line', 'Enrollment trend'), filed: 'Schools', age: 2 },
  { project: chart('bar', 'Enrollment by district'), filed: 'Schools', age: 9 },
  { project: chart('table', 'District table'), filed: 'Schools', age: 40 },
  { project: chart('line', 'Rent index'), age: 3 },
  { project: pendingTableProject('Rents waiting'), filed: 'Housing', age: 1 },
];

test('Type, Status and Project narrow together, each shows as a token and each token removes only itself', async () => {
  const { studio } = await openLibrary(LIBRARY);
  await showsExactly(
    studio,
    LIBRARY.map((s) => titleOf(s.project)),
  );
  await choose(studio, 'Type', 'Line chart');
  await showsExactly(studio, ['Enrollment trend', 'Rent index']);
  await choose(studio, 'Project', 'Schools');
  await showsExactly(studio, ['Enrollment trend']);
  await expect.element(studio.getByText('1 of 5 charts', { exact: true })).toBeVisible();
  await choose(studio, 'Status', 'Draft');
  expect(tokens(studio)).toEqual(['Project: Schools', 'Type: Line chart', 'Status: Draft']);
  await studio.getByRole('button', { name: 'Remove Project: Schools' }).click();
  await showsExactly(studio, ['Enrollment trend', 'Rent index']);
  expect(tokens(studio)).toEqual(['Type: Line chart', 'Status: Draft']);
  await studio.getByRole('button', { name: 'Remove Type: Line chart' }).click();
  await showsExactly(studio, [
    'Enrollment trend',
    'Enrollment by district',
    'District table',
    'Rent index',
  ]);
  expect(tokens(studio)).toEqual(['Status: Draft']);
});

test('Clear filters removes every filter and keeps the search', async () => {
  const { studio } = await openLibrary(LIBRARY);
  const search = studio.getByRole('textbox', { name: 'Search charts' });
  await search.fill('Enrollment');
  await choose(studio, 'Type', 'Table');
  await choose(studio, 'Status', 'Waiting for data');
  // Nothing is both a table named for Enrollment and waiting for data.
  await expect.element(studio.getByText('0 of 5 charts', { exact: true })).toBeVisible();
  expect(rows(studio)).toEqual([]);
  expect(tokens(studio)).toEqual(['Type: Table', 'Status: Waiting for data']);
  await studio
    .getByRole('list', { name: 'Active filters' })
    .getByRole('button', { name: 'Clear filters' })
    .click();
  await showsExactly(studio, ['Enrollment trend', 'Enrollment by district']);
  await expect.element(search).toHaveValue('Enrollment');
  await expect
    .element(studio.getByRole('list', { name: 'Active filters' }))
    .not.toBeInTheDocument();
});

test('Waiting for data and Draft split the library by whether the table has its data', async () => {
  const { studio } = await openLibrary(LIBRARY);
  await choose(studio, 'Status', 'Waiting for data');
  await showsExactly(studio, ['Rents waiting']);
  await choose(studio, 'Status', 'Draft');
  await showsExactly(studio, [
    'Enrollment trend',
    'Enrollment by district',
    'District table',
    'Rent index',
  ]);
  await toolbar(studio).getByRole('button', { name: 'Status' }).click();
  expect(
    studio
      .getByRole('dialog', { name: 'Status' })
      .getByRole('radio')
      .elements()
      .map((radio) => radio.closest('label')?.textContent),
  ).toEqual(['Any status', 'Draft', 'Waiting for data']);
});

test('Edited narrows to a period, and Older than 30 days is the other side of the month', async () => {
  const { studio } = await openLibrary(LIBRARY);
  await choose(studio, 'Edited', 'Past 7 days');
  await showsExactly(studio, ['Rents waiting', 'Enrollment trend', 'Rent index']);
  await choose(studio, 'Edited', 'Past 30 days');
  await showsExactly(studio, [
    'Rents waiting',
    'Enrollment trend',
    'Rent index',
    'Enrollment by district',
  ]);
  await choose(studio, 'Edited', 'Older than 30 days');
  await showsExactly(studio, ['District table']);
  expect(tokens(studio)).toEqual(['Edited: Older than 30 days']);
  await choose(studio, 'Edited', 'Any time');
  await showsExactly(
    studio,
    LIBRARY.map((s) => titleOf(s.project)),
  );
  expect(tokens(studio)).toEqual([]);
});

/** A local calendar day written as the filter takes it. */
function daysAgo(days: number): string {
  const at = new Date(Date.now() - days * DAY);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

async function enterDates(studio: Studio, from: string, to: string) {
  await toolbar(studio).getByRole('button', { name: 'Edited' }).click();
  const panel = studio.getByRole('dialog', { name: 'Edited' });
  await panel.getByRole('radiogroup').getByText('Choose dates', { exact: true }).click();
  await panel.getByRole('textbox', { name: 'From' }).fill(from);
  await panel.getByRole('textbox', { name: 'To' }).fill(to);
  await panel.getByRole('button', { name: 'Apply dates' }).click();
  return panel;
}

test('A date range that is not a real date or runs backwards is refused and filters nothing', async () => {
  const { studio } = await openLibrary(LIBRARY);
  const everything = LIBRARY.map((s) => titleOf(s.project));
  const panel = await enterDates(studio, '2026-02-30', daysAgo(0));
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent(
      'Write the dates as year-month-day, such as 2026-03-09. "2026-02-30" is not a date.',
    );
  await showsExactly(studio, everything);
  expect(tokens(studio)).toEqual([]);
  await panel.getByRole('textbox', { name: 'From' }).fill(daysAgo(1));
  await panel.getByRole('textbox', { name: 'To' }).fill(daysAgo(5));
  await panel.getByRole('button', { name: 'Apply dates' }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('The first date is after the last date.');
  await showsExactly(studio, everything);
  expect(tokens(studio)).toEqual([]);
});

test('A range of dates keeps the charts edited on those days and shows as one token', async () => {
  const { studio } = await openLibrary(LIBRARY);
  const [from, to] = [daysAgo(10), daysAgo(8)];
  await enterDates(studio, from, to);
  await showsExactly(studio, ['Enrollment by district']);
  expect(tokens(studio)).toEqual([`Edited: ${from} to ${to}`]);
  await studio.getByRole('button', { name: `Remove Edited: ${from} to ${to}` }).click();
  await showsExactly(
    studio,
    LIBRARY.map((s) => titleOf(s.project)),
  );
});

const ARCHIVED_LIBRARY: Seed[] = [
  ...LIBRARY,
  { project: chart('line', 'Back to school chart'), filed: 'Back to school 2025', age: 20 },
];

test('Project filters to a project or to charts in none, and archived projects need Include archived', async () => {
  const { studio } = await openLibrary(ARCHIVED_LIBRARY, ['Back to school 2025']);
  const everyone = LIBRARY.map((s) => titleOf(s.project));
  await showsExactly(studio, everyone);
  await choose(studio, 'Project', 'No project');
  await showsExactly(studio, ['Rent index']);
  expect(tokens(studio)).toEqual(['Project: No project']);
  await toolbar(studio).getByRole('button', { name: 'Project' }).click();
  const panel = studio.getByRole('dialog', { name: 'Project' });
  expect(
    panel
      .getByRole('radio')
      .elements()
      .map((radio) => radio.closest('label')?.textContent),
  ).toEqual(['Any project', 'No project', 'Housing', 'Schools']);
  await panel.getByText('Include archived', { exact: true }).click();
  await expect.element(panel.getByRole('checkbox', { name: 'Include archived' })).toBeChecked();
  expect(
    panel
      .getByRole('radio')
      .elements()
      .map((radio) => radio.closest('label')?.textContent),
  ).toEqual(['Any project', 'No project', 'Back to school 2025', 'Housing', 'Schools']);
  await panel.getByRole('radiogroup').getByText('Any project', { exact: true }).click();
  await showsExactly(studio, [...everyone, 'Back to school chart']);
  expect(tokens(studio)).toEqual(['Include archived']);
  await choose(studio, 'Project', 'Back to school 2025');
  await showsExactly(studio, ['Back to school chart']);
  expect(tokens(studio)).toEqual(['Project: Back to school 2025', 'Include archived']);
  // Without archived projects the chosen archived project would match nothing, so it goes too.
  await studio.getByRole('button', { name: 'Remove Include archived' }).click();
  await showsExactly(studio, everyone);
  expect(tokens(studio)).toEqual([]);
});

const TRASHED: Seed[] = [
  { project: chart('line', 'Live line'), age: 1 },
  { project: chart('line', 'Dropped line'), filed: 'Housing', deleted: true },
  { project: chart('table', 'Dropped table'), deleted: true },
  { project: chart('bar', 'Dropped bar'), filed: 'Schools', deleted: true },
];

/** Trash titles are plain text rather than links, so each chart is checked against the whole set. */
async function trashShows(studio: Studio, shown: string[]) {
  for (const title of TRASHED.filter((s) => s.deleted).map((s) => titleOf(s.project)))
    await (shown.includes(title)
      ? expect.element(studio.getByText(title, { exact: true })).toBeVisible()
      : expect.element(studio.getByText(title, { exact: true })).not.toBeInTheDocument());
}

async function buttonNames(studio: Studio) {
  return toolbar(studio)
    .getByRole('button')
    .elements()
    .map((button) => button.textContent?.trim());
}

test('Trash filters by Project and Type only and has no Status or Edited', async () => {
  const { studio } = await openLibrary(TRASHED, [], '#/trash');
  await trashShows(studio, ['Dropped line', 'Dropped table', 'Dropped bar']);
  expect(await buttonNames(studio)).toEqual(['Project', 'Type']);
  await expect
    .element(studio.getByRole('textbox', { name: 'Search charts' }))
    .toHaveAttribute('placeholder', 'Search in Trash');
  await choose(studio, 'Type', 'Line chart');
  await trashShows(studio, ['Dropped line']);
  await choose(studio, 'Type', 'Any type');
  await choose(studio, 'Project', 'No project');
  await trashShows(studio, ['Dropped table']);
  await toolbar(studio).getByRole('button', { name: 'Project' }).click();
  // Trash keeps charts from archived projects too, so there is no switch for them.
  await expect
    .element(studio.getByRole('dialog', { name: 'Project' }).getByRole('checkbox'))
    .not.toBeInTheDocument();
  expect(tokens(studio)).toEqual(['Project: No project']);
  await trashShows(studio, ['Dropped table']);
});

test('Sort offers Recently deleted instead of Last edited in Trash', async () => {
  const { studio } = await openLibrary(TRASHED, [], '#/trash');
  await showAs(studio, 'Grid');
  await toolbar(studio).getByRole('button', { name: 'Sort: Recently deleted' }).click();
  const options = studio.getByRole('dialog', { name: 'Sort' }).getByRole('radio');
  expect(options.elements().map((radio) => radio.closest('label')?.textContent)).toEqual([
    'Recently deleted',
    'Created',
    'Title',
    'Project',
  ]);
});

const SEARCHABLE: Seed[] = [
  { project: chart('line', 'Enrollment trend'), filed: 'Schools', age: 2 },
  { project: chart('line', 'Enrollment by district'), filed: 'Schools', age: 9 },
  { project: chart('line', 'Budget notes on enrollment'), age: 1 },
  { project: chart('bar', 'Rent index'), age: 3 },
];

test('Typing a search sorts by Best match, a chosen sort wins, and ending the search gives the old sort back', async () => {
  const { studio } = await openLibrary(SEARCHABLE);
  await showAs(studio, 'Grid');
  await toolbar(studio).getByRole('button', { name: 'Sort: Last edited' }).click();
  await studio
    .getByRole('dialog', { name: 'Sort' })
    .getByRole('radiogroup')
    .getByText('Created', { exact: true })
    .click();
  await expect
    .element(toolbar(studio).getByRole('button', { name: 'Sort: Created' }))
    .toBeVisible();
  const search = studio.getByRole('textbox', { name: 'Search charts' });
  await search.fill('enrollment');
  await expect
    .element(toolbar(studio).getByRole('button', { name: 'Sort: Best match' }))
    .toBeVisible();
  // Titles that start with the words come before one that only mentions them.
  await expect
    .poll(() => rows(studio))
    .toEqual(['Enrollment trend', 'Enrollment by district', 'Budget notes on enrollment']);
  await toolbar(studio).getByRole('button', { name: 'Sort: Best match' }).click();
  const sort = studio.getByRole('dialog', { name: 'Sort' });
  await sort.getByRole('radiogroup').getByText('Title', { exact: true }).click();
  await expect
    .poll(() => rows(studio))
    .toEqual(['Budget notes on enrollment', 'Enrollment by district', 'Enrollment trend']);
  await search.fill('');
  await expect
    .element(toolbar(studio).getByRole('button', { name: 'Sort: Created' }))
    .toBeVisible();
  await toolbar(studio).getByRole('button', { name: 'Sort: Created' }).click();
  // Best match belongs to a search, so it is not offered without one.
  expect(
    studio
      .getByRole('dialog', { name: 'Sort' })
      .getByRole('radio')
      .elements()
      .map((radio) => radio.closest('label')?.textContent),
  ).toEqual(['Last edited', 'Created', 'Title', 'Project', 'Status']);
});

test('A project page searches in its project and offers no Project filter', async () => {
  const { studio } = await openLibrary(SEARCHABLE);
  await studio.getByRole('link', { name: /^Schools/ }).click();
  await expect.element(studio.getByRole('heading', { name: 'Schools', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Search charts' }))
    .toHaveAttribute('placeholder', 'Search in Schools');
  expect(await buttonNames(studio)).toEqual(['Type', 'Status', 'Edited']);
});

const view = (studio: Studio, name: 'List' | 'Grid') =>
  studio.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name });

async function showAs(studio: Studio, name: 'List' | 'Grid') {
  await studio.getByRole('radiogroup', { name: 'View' }).getByTitle(name, { exact: true }).click();
  await expect.element(view(studio, name)).toBeChecked();
}

test('Each place remembers its own view and sort and a project page does not borrow them', async () => {
  const { studio } = await openLibrary([...SEARCHABLE, ...TRASHED]);
  await showAs(studio, 'Grid');
  await toolbar(studio).getByRole('button', { name: 'Sort: Last edited' }).click();
  await studio
    .getByRole('dialog', { name: 'Sort' })
    .getByRole('radiogroup')
    .getByText('Title', { exact: true })
    .click();
  await expect.element(toolbar(studio).getByRole('button', { name: 'Sort: Title' })).toBeVisible();
  await studio.getByRole('link', { name: /^Trash/ }).click();
  await expect.element(studio.getByRole('heading', { name: 'Trash', exact: true })).toBeVisible();
  await expect.element(view(studio, 'List')).toBeChecked();
  await showAs(studio, 'Grid');
  await expect
    .element(toolbar(studio).getByRole('button', { name: 'Sort: Recently deleted' }))
    .toBeVisible();
  await studio.getByRole('link', { name: /^Schools/ }).click();
  await expect.element(studio.getByRole('heading', { name: 'Schools', exact: true })).toBeVisible();
  await expect.element(view(studio, 'List')).toBeChecked();
  await expect
    .element(studio.getByRole('button', { name: 'Sort by Last edited, descending' }))
    .toBeVisible();
  await studio.getByRole('link', { name: /^All charts/ }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect.element(view(studio, 'Grid')).toBeChecked();
  await expect.element(toolbar(studio).getByRole('button', { name: 'Sort: Title' })).toBeVisible();
});

test('Saved views that cannot be read leave a list in the default order', async () => {
  localStorage.setItem('openstudio.library.view.all', '{"grid": tru');
  localStorage.setItem('openstudio.library.view.trash', '{"grid":true,"sort":"shuffle"}');
  const { studio } = await openLibrary(TRASHED);
  await expect.element(view(studio, 'List')).toBeChecked();
  await expect
    .element(studio.getByRole('button', { name: 'Sort by Last edited, descending' }))
    .toBeVisible();
  await studio.getByRole('link', { name: /^Trash/ }).click();
  // The grid choice is kept; only the sort that does not exist is dropped.
  await expect.element(view(studio, 'Grid')).toBeChecked();
  await expect
    .element(toolbar(studio).getByRole('button', { name: 'Sort: Recently deleted' }))
    .toBeVisible();
});

test('All charts keeps the same filters across themes and editors', async () => {
  const { studio } = await openLibrary([
    { project: chart('line', 'Wire chart', 'wire'), by: { id: 'dana', name: 'Dana Ruiz' } },
    { project: chart('line', 'Broadsheet chart', 'broadsheet'), by: { id: 'sam', name: null } },
  ]);
  await showsExactly(studio, ['Wire chart', 'Broadsheet chart']);
  expect(await buttonNames(studio)).toEqual(['Project', 'Type', 'Status', 'Edited']);
});

test('Project wraps long names inside the panel and lets the author select the full name', async () => {
  const name = `Newsroom | A long project with a reference ${'A'.repeat(60)}`;
  const { studio } = await openLibrary([
    { project: chart('line', 'Budget'), filed: name },
    { project: chart('bar', 'Schools') },
  ]);
  await showsExactly(studio, ['Budget', 'Schools']);
  await toolbar(studio).getByRole('button', { name: 'Project' }).click();
  const panel = studio.getByRole('dialog', { name: 'Project' });
  const label = panel.getByText(name, { exact: true });
  await expect.element(label).toBeVisible();
  expect(panel.element().scrollWidth).toBe(panel.element().clientWidth);
  expect(label.element().scrollWidth).toBe(label.element().clientWidth);
  await label.click();
  await showsExactly(studio, ['Budget']);
  expect(tokens(studio)).toEqual([`Project: ${name}`]);
});

test('list headers sort by the displayed column and reverse on a second press', async () => {
  const { studio } = await openLibrary([
    { project: chart('line', 'Budget'), filed: 'Transport', age: 1 },
    { project: pendingTableProject('Attendance'), filed: 'Schools', age: 2 },
    { project: chart('bar', 'Rent'), age: 3 },
  ]);
  const header = (name: string) =>
    studio.getByRole('button', { name: `Sort by ${name}`, exact: true });
  await expect.poll(() => rows(studio)).toEqual(['Budget', 'Attendance', 'Rent']);
  await header('Last edited, descending').click();
  await expect.poll(() => rows(studio)).toEqual(['Rent', 'Attendance', 'Budget']);
  await header('Title').click();
  await expect.poll(() => rows(studio)).toEqual(['Attendance', 'Budget', 'Rent']);
  await header('Title, ascending').click();
  await expect.poll(() => rows(studio)).toEqual(['Rent', 'Budget', 'Attendance']);
  await header('Project').click();
  await expect.poll(() => rows(studio)).toEqual(['Rent', 'Attendance', 'Budget']);
  await header('Status').click();
  await expect.poll(() => rows(studio)).toEqual(['Budget', 'Rent', 'Attendance']);
  await header('Status, ascending').click();
  await expect.poll(() => rows(studio)).toEqual(['Attendance', 'Budget', 'Rent']);
  await showAs(studio, 'Grid');
  await toolbar(studio).getByRole('button', { name: 'Sort: Status' }).click();
  const sort = studio.getByRole('dialog', { name: 'Sort' });
  await expect.element(sort.getByRole('checkbox', { name: 'Reverse order' })).toBeChecked();
  await sort.getByText('Reverse order').click();
  await expect.poll(() => rows(studio)).toEqual(['Budget', 'Rent', 'Attendance']);
});

test('a search starts in Best match and clearing it restores the saved header direction', async () => {
  const { studio } = await openLibrary(SEARCHABLE);
  const title = studio.getByRole('button', { name: /^Sort by Title/ });
  await title.click();
  await title.click();
  await studio.getByRole('link', { name: /^Schools/ }).click();
  await expect.element(studio.getByRole('heading', { name: 'Schools' })).toBeVisible();
  await studio.getByRole('link', { name: /^All charts/ }).click();
  await expect.element(title).toHaveAccessibleName('Sort by Title, descending');
  const search = toolbar(studio).getByRole('textbox', { name: 'Search charts' });
  await search.fill('enrollment');
  await expect.element(title).toHaveAccessibleName('Sort by Title');
  await expect
    .poll(() => rows(studio))
    .toEqual(['Enrollment trend', 'Enrollment by district', 'Budget notes on enrollment']);
  await title.click();
  await expect
    .poll(() => rows(studio))
    .toEqual(['Budget notes on enrollment', 'Enrollment by district', 'Enrollment trend']);
  await search.fill('');
  await expect
    .poll(() => rows(studio))
    .toEqual([
      'Rent index',
      'Enrollment trend',
      'Enrollment by district',
      'Budget notes on enrollment',
    ]);
});
