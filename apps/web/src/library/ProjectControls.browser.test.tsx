/** Project administration, the Move picker and Move charts here, through the real library. */
import { chartProject } from '@openstudio/core/test/generate/charts';
import { HttpResponse, http } from 'msw';
import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../store/open-store';
import { SAMPLE_TITLE } from '../test/document-menu';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { holdStudioRequest, STUDIO_V1 } from '../test/network/studio-server';
import { holdOverlayExit } from '../test/overlay-motion';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const chart = (title: string) => chartProject('line', { title });

function heading(studio: Studio, name: string) {
  return studio.getByRole('heading', { name, exact: true, level: 1 });
}

function notice(studio: Studio, text: string | RegExp) {
  return studio.getByText(text, { exact: true });
}

async function newProject(studio: Studio, name: string, note = '') {
  await studio.getByRole('button', { name: 'New project', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'New project' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  if (note) await dialog.getByRole('textbox', { name: 'Note' }).fill(note);
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect.element(heading(studio, name)).toBeVisible();
}

function picker(studio: Studio) {
  return studio.getByRole('dialog', { name: /^Move \d+ charts? to a project$/ });
}

/** Selects a row from the keyboard, as LibrarySelection does; its box shows only on hover or focus. */
async function selectRow(studio: Studio, title: string) {
  const box = studio.getByRole('checkbox', { name: `Select ${title}`, exact: true });
  (await box.findElement()).focus();
  await studio.userEvent.keyboard('[Space]');
  await expect.element(box).toBeChecked();
}

async function openRowPicker(studio: Studio, title: string) {
  await studio.getByRole('button', { name: `Actions for ${title}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Move to project', exact: true }).click();
  return picker(studio);
}

async function moveRow(studio: Studio, title: string, project: string) {
  const dialog = await openRowPicker(studio, title);
  await dialog.getByRole('option', { name: project, exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
}

async function projectMenu(studio: Studio, name: string, item: string) {
  await studio.getByRole('button', { name: `More for ${name}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: item, exact: true }).click();
}

async function filing() {
  const { store } = await openStore();
  const projects = await store.projects.list();
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const charts = await store.list({ includeDeleted: true });
  return charts
    .map((c) => [c.title, c.projectId ? names.get(c.projectId) : null, c.deletedAt !== undefined])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
}

async function catalogue() {
  const { store } = await openStore();
  return (await store.projects.list()).map(({ name, note, archived }) => ({
    name,
    note,
    archived,
  }));
}

test('New project fades out on cancel and reopens with a fresh name', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const trigger = studio.getByRole('button', { name: 'New project', exact: true });
  const dialog = studio.getByRole('dialog', { name: 'New project' });
  const name = dialog.getByRole('textbox', { name: 'Name' });
  await trigger.click();
  await name.fill('Unfinished');
  const form = dialog.element();
  let fading = false;
  const record = (event: AnimationEvent) => {
    if (
      event.animationName === 'overlay-exit' &&
      event.target instanceof Element &&
      event.target.contains(form)
    )
      fading = true;
  };
  document.addEventListener('animationstart', record);
  onTestFinished(() => document.removeEventListener('animationstart', record));
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => fading).toBe(true);
  await expect.element(trigger).toHaveFocus();
  await trigger.click();
  await expect.element(name).toHaveValue('');
  await expect.element(name).toHaveFocus();
});

test('New project refuses a duplicate name while typing, then opens the new project page', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await newProject(studio, 'Texas schools', 'Runs Sunday');
  await studio.getByRole('button', { name: 'New project', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'New project' });
  const name = dialog.getByRole('textbox', { name: 'Name' });
  await name.fill('texas SCHOOLS ');
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('A project named Texas schools already exists.');
  await expect.element(dialog.getByRole('button', { name: 'Create project' })).toBeDisabled();
  await name.fill('Texas budgets');
  await expect.element(dialog.getByRole('alert')).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(heading(studio, 'Texas budgets')).toBeVisible();
  expect(location.hash).toMatch(/^#\/project\//);
  expect(await catalogue()).toEqual([
    { name: 'Texas budgets', note: '', archived: false },
    { name: 'Texas schools', note: 'Runs Sunday', archived: false },
  ]);
});

test('Pressing Create again while the save is held sends one project', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/' });
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  let posts = 0;
  network.use(
    holdStudioRequest('/projects', release.promise, { method: 'POST', onHeld: () => posts++ }),
  );
  await studio.getByRole('button', { name: 'New project', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'New project' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Transit');
  await studio.userEvent.keyboard('{Enter}');
  await expect.poll(() => posts).toBe(1);
  await studio.userEvent.keyboard('{Enter}');
  release.resolve();
  await expect.element(heading(studio, 'Transit')).toBeVisible();
  // A later create is sent after any queued duplicate, so its count shows whether one was sent.
  await newProject(studio, 'Rail');
  expect(posts).toBe(2);
  expect((await catalogue()).map((p) => p.name)).toEqual(['Rail', 'Transit']);
});

test('A refused create keeps the form, its text and focus', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/' });
  await newProject(studio, 'Transit');
  const dialog = studio.getByRole('dialog', { name: 'New project' });
  network.use(
    http.post(`${STUDIO_V1}/projects`, () => HttpResponse.json({}, { status: 500 }), {
      once: true,
    }),
  );
  await studio.getByRole('button', { name: 'New project', exact: true }).click();
  const name = dialog.getByRole('textbox', { name: 'Name' });
  await name.fill('Elections');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('OpenStudio could not complete the request. Try again, or reload the page.');
  await expect.element(name).toHaveValue('Elections');
  await expect.element(name).toHaveFocus();
  await expect.element(heading(studio, 'Transit')).toBeVisible();
  expect((await catalogue()).map((p) => p.name)).toEqual(['Transit']);
});

test('Add a note edits in place: Escape leaves the project as it was and Enter saves', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await newProject(studio, 'Housing');
  const add = studio.getByRole('button', { name: 'Add a note', exact: true });
  await add.click();
  const field = studio.getByRole('textbox', { name: 'Project note' });
  await field.fill('Draft that should go away');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(field).not.toBeInTheDocument();
  await expect.element(add).toHaveFocus();
  expect(await catalogue()).toEqual([{ name: 'Housing', note: '', archived: false }]);

  await add.click();
  await field.fill('Runs Sunday. Data from TEA, Dec 4 pull.');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(notice(studio, 'Runs Sunday. Data from TEA, Dec 4 pull.')).toBeVisible();
  await expect.element(add).not.toBeInTheDocument();
  expect(await catalogue()).toEqual([
    { name: 'Housing', note: 'Runs Sunday. Data from TEA, Dec 4 pull.', archived: false },
  ]);
});

test('Rename project shows the new name in the header and the rail and refuses a taken name', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await newProject(studio, 'Weather');
  await newProject(studio, 'Rainfall');
  await projectMenu(studio, 'Rainfall', 'Rename project');
  const dialog = studio.getByRole('dialog', { name: 'Rename project' });
  const name = dialog.getByRole('textbox', { name: 'Name' });
  await expect.element(name).toHaveValue('Rainfall');
  await name.fill('weather');
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('A project named Weather already exists.');
  await name.fill('Drought');
  await dialog.getByRole('button', { name: 'Rename project' }).click();
  await expect.element(heading(studio, 'Drought')).toBeVisible();
  const rail = studio.getByRole('navigation', { name: 'Library' });
  await expect.element(rail.getByRole('link', { name: /^Drought/ })).toBeVisible();
  expect((await catalogue()).map((p) => p.name)).toEqual(['Drought', 'Weather']);
});

test('Archive project offers Unarchive and Undo returns the project to active', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await newProject(studio, 'Election');
  await projectMenu(studio, 'Election', 'Archive project');
  await expect.element(notice(studio, 'Archived Election.')).toBeVisible();
  await expect.element(studio.getByText(/· Archived$/)).toBeVisible();
  expect(await catalogue()).toEqual([{ name: 'Election', note: '', archived: true }]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(notice(studio, 'Unarchived Election.')).toBeVisible();
  expect(await catalogue()).toEqual([{ name: 'Election', note: '', archived: false }]);
  await studio.getByRole('button', { name: 'More for Election', exact: true }).click();
  await expect
    .element(studio.getByRole('menuitem', { name: 'Archive project', exact: true }))
    .toBeVisible();
});

test('Deleting a project keeps its charts by default and Undo files them back', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Turnout')] });
  await newProject(studio, 'Election');
  await studio.getByRole('link', { name: 'All charts', exact: true }).click();
  await moveRow(studio, 'Turnout', 'Election');
  await studio.getByRole('link', { name: /^Election/ }).click();
  await projectMenu(studio, 'Election', 'Delete project');
  const dialog = studio.getByRole('dialog', { name: 'Delete Election?' });
  await expect.element(dialog.getByRole('radio', { name: 'Keep it, in no project' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Delete project' }).click();
  await expect
    .element(notice(studio, 'Deleted Election. Its 1 chart is in no project now.'))
    .toBeVisible();
  await expect.element(heading(studio, 'All charts')).toBeVisible();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Turnout', null, false],
  ]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(notice(studio, 'Restored Election with 1 chart.')).toBeVisible();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Turnout', 'Election', false],
  ]);
});

test('Deleting a project into Trash names and leaves out a chart open in another tab', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Turnout'), chart('Polls')] });
  await newProject(studio, 'Election');
  await studio.getByRole('link', { name: 'All charts', exact: true }).click();
  await moveRow(studio, 'Turnout', 'Election');
  await moveRow(studio, 'Polls', 'Election');
  const { store } = await openStore();
  const polls = (await store.list()).find((c) => c.title === 'Polls');
  if (!polls) throw new Error('Expected Polls in the library.');
  const hold = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  void navigator.locks.request(`openstudio.chart.${polls.id}`, () => {
    held.resolve();
    return hold.promise;
  });
  onTestFinished(() => hold.resolve());
  await held.promise;
  await studio.getByRole('link', { name: /^Election/ }).click();
  await projectMenu(studio, 'Election', 'Delete project');
  const dialog = studio.getByRole('dialog', { name: 'Delete Election?' });
  await dialog.getByRole('radiogroup').getByText('Move them to Trash', { exact: true }).click();
  await expect
    .element(dialog.getByText('“Polls” is open in another tab and will stay, in no project.'))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Delete project' }).click();
  await expect
    .element(
      notice(
        studio,
        'Deleted Election and moved 1 chart to Trash. 1 is open in another tab: Polls. Charts left out are in no project now.',
      ),
    )
    .toBeVisible();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Polls', null, false],
    ['Turnout', null, true],
  ]);
});

test('The picker filters as you type, never offers an archived project and moves with Enter', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Turnout'), chart('Polls')] });
  await newProject(studio, 'Texas schools');
  await newProject(studio, 'Texas archive');
  await projectMenu(studio, 'Texas archive', 'Archive project');
  await newProject(studio, 'Austin textbooks');
  await studio.getByRole('link', { name: 'All charts', exact: true }).click();
  await selectRow(studio, 'Turnout');
  await selectRow(studio, 'Polls');
  await studio.getByRole('button', { name: 'Move to project', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Move 2 charts to a project' });
  await studio.userEvent.keyboard('tex');
  const options = dialog.getByRole('option');
  await expect
    .poll(() => options.elements().map((o) => o.textContent))
    .toEqual(['Austin textbooks0', 'Texas schools0', 'No project', 'New project named “tex”']);
  await studio.userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
  await expect.element(notice(studio, 'Moved 2 charts to Texas schools.')).toBeVisible();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Polls', 'Texas schools', false],
    ['Turnout', 'Texas schools', false],
  ]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(filing).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Polls', null, false],
    ['Turnout', null, false],
  ]);
});

test('A row picker moves only its own chart while other charts are selected', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Turnout'), chart('Polls')] });
  await newProject(studio, 'Election');
  await studio.getByRole('link', { name: 'All charts', exact: true }).click();
  await selectRow(studio, 'Turnout');
  await expect.element(studio.getByText('1 selected', { exact: true })).toBeVisible();
  await moveRow(studio, 'Polls', 'Election');
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Polls', 'Election', false],
    ['Turnout', null, false],
  ]);
});

test('New project in the picker creates it with the typed name and moves the selection there', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Turnout')] });
  const dialog = await openRowPicker(studio, 'Turnout');
  await studio.userEvent.keyboard('Runoff');
  await dialog.getByRole('option', { name: 'New project named “Runoff”' }).click();
  const form = studio.getByRole('dialog', { name: 'New project' });
  await expect.element(form.getByRole('textbox', { name: 'Name' })).toHaveValue('Runoff');
  await expect.element(form.getByText('The selected chart moves into it.')).toBeVisible();
  await form.getByRole('button', { name: 'Create project' }).click();
  await expect.element(notice(studio, 'Moved 1 chart to Runoff.')).toBeVisible();
  await expect.element(heading(studio, 'All charts')).toBeVisible();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Turnout', 'Runoff', false],
  ]);
});

test('A move the server refuses for one chart is reported by title and moves nothing', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/', charts: [chart('Turnout')] });
  await newProject(studio, 'Election');
  await studio.getByRole('link', { name: 'All charts', exact: true }).click();
  network.use(
    http.put(`${STUDIO_V1}/charts/:id/project`, () => HttpResponse.json({}, { status: 500 })),
  );
  const dialog = await openRowPicker(studio, 'Turnout');
  await dialog.getByRole('option', { name: 'Election', exact: true }).click();
  await expect
    .element(
      notice(
        studio,
        'Moved 0 of 1 chart to Election. Turnout: OpenStudio could not complete the request. Try again, or reload the page.',
      ),
    )
    .toBeVisible();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Turnout', null, false],
  ]);
});

test('A move that cannot read its destination keeps the picker open with the reason', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/', charts: [chart('Turnout')] });
  await newProject(studio, 'Election');
  await studio.getByRole('link', { name: 'All charts', exact: true }).click();
  const dialog = await openRowPicker(studio, 'Turnout');
  network.use(
    http.get(`${STUDIO_V1}/projects`, () => HttpResponse.json({}, { status: 500 }), { once: true }),
  );
  const election = dialog.getByRole('option', { name: 'Election', exact: true });
  await election.click();
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('OpenStudio could not complete the request. Try again, or reload the page.');
  await election.click();
  await expect.element(notice(studio, 'Moved 1 chart to Election.')).toBeVisible();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Turnout', 'Election', false],
  ]);
});

test('Move charts here picks charts from across the library into an empty project', async () => {
  const studio = await renderStudio({ hash: '#/', charts: [chart('Turnout'), chart('Polls')] });
  await newProject(studio, 'Election');
  await studio.getByRole('button', { name: 'Move charts here', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Move charts to Election' });
  await dialog.getByRole('option', { name: /^Polls/ }).click();
  await studio.userEvent.keyboard('Tur');
  await expect.element(dialog.getByRole('option', { name: /^Polls/ })).not.toBeInTheDocument();
  await dialog.getByRole('option', { name: /^Turnout/ }).click();
  await dialog.getByRole('button', { name: 'Move 2 charts here' }).click();
  await expect.element(notice(studio, 'Moved 2 charts to Election.')).toBeVisible();
  const list = studio.getByRole('list', { name: 'Charts' });
  await expect.element(list.getByRole('link', { name: 'Turnout', exact: true })).toBeVisible();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, false],
    ['Polls', 'Election', false],
    ['Turnout', 'Election', false],
  ]);
});

async function servedProject(as: 'admin' | 'member', maker: 'admin' | 'member') {
  const server = await accountsServer({ as });
  const created = await server.as(server.accounts[maker].email).request('/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Desk budget' }),
  });
  expect(created.status).toBe(201);
  const { id } = created.body as { id: string };
  const studio = await renderStudio({ hash: `#/project/${id}`, charts: [chart('Overtime')] });
  await expect.element(heading(studio, 'Desk budget')).toBeVisible();
  return { server, studio, id };
}

test('A member sees why another member’s project can’t be changed, and can still move and download', async () => {
  const { studio } = await servedProject('member', 'admin');
  await studio.getByRole('button', { name: 'More for Desk budget', exact: true }).click();
  const menu = studio.getByRole('menu');
  await expect
    .element(
      studio.getByText(
        'Only Ada or an admin can rename, archive or delete it. Anyone can move charts in or out.',
      ),
    )
    .toBeVisible();
  const states = ['Rename project', 'Edit note', 'Archive project', 'Delete project'].map((name) =>
    menu.getByRole('menuitem', { name }).element().getAttribute('aria-disabled'),
  );
  expect(states).toEqual(['true', 'true', 'true', 'true']);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(studio.getByRole('button', { name: 'Add a note' })).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Move charts here', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Move charts to Desk budget' });
  await dialog.getByRole('option', { name: /^Overtime/ }).click();
  await dialog.getByRole('button', { name: 'Move 1 chart here' }).click();
  await expect.element(notice(studio, 'Moved 1 chart to Desk budget.')).toBeVisible();
  await studio.getByRole('button', { name: 'More for Desk budget', exact: true }).click();
  await expect
    .element(studio.getByRole('menuitem', { name: 'Download project charts' }))
    .not.toHaveAttribute('aria-disabled');
});

test('An admin deletes another member’s project after being told who made it, and Undo restores it', async () => {
  const { server, studio, id } = await servedProject('admin', 'member');
  await projectMenu(studio, 'Desk budget', 'Delete project');
  const dialog = studio.getByRole('dialog', { name: 'Delete Desk budget?' });
  await expect
    .element(dialog.getByText('Only Bea, who made this project, or an admin can delete it.'))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Delete project' }).click();
  await expect.element(notice(studio, 'Deleted Desk budget.')).toBeVisible();
  expect((await server.request('/projects').then((r) => r.json())).projects).toEqual([]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(notice(studio, 'Restored Desk budget.')).toBeVisible();
  const { projects } = await server.request('/projects').then((r) => r.json());
  expect(projects.map((p: { id: string; name: string }) => [p.id, p.name])).toEqual([
    [id, 'Desk budget'],
  ]);
});

test('a new chart saved before a filing refusal is available in All charts with a single warning', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/', empty: true });
  await newProject(studio, 'Budget');
  network.use(
    http.put(`${STUDIO_V1}/charts/:id/project`, () => HttpResponse.json({}, { status: 500 })),
  );
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await studio.getByRole('button', { name: 'Change over time', exact: true }).click();
  await expect.element(studio.getByRole('heading', { name: 'All charts', level: 1 })).toBeVisible();
  await expect
    .element(
      studio.getByText(
        `“${SAMPLE_TITLE}” was saved. Check its project in All charts before making another copy.`,
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('link', { name: SAMPLE_TITLE, exact: true })).toBeVisible();
  expect(await filing()).toEqual([[SAMPLE_TITLE, null, false]]);
});

test('a late filing refusal tells the author the chart was saved without pulling them off Trash', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/', empty: true });
  await newProject(studio, 'Budget');
  const held = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  network.use(
    http.put(`${STUDIO_V1}/charts/:id/project`, async () => {
      held.resolve();
      await release.promise;
      return HttpResponse.json({}, { status: 500 });
    }),
  );
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await studio.getByRole('button', { name: 'Change over time', exact: true }).click();
  await held.promise;
  location.hash = '#/trash';
  await expect.element(heading(studio, 'Trash')).toBeVisible();
  release.resolve();
  await expect
    .element(
      studio.getByText(
        `“${SAMPLE_TITLE}” was saved. Check its project in All charts before making another copy.`,
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(location.hash).toBe('#/trash');
  expect(await filing()).toEqual([[SAMPLE_TITLE, null, false]]);
});

test('Trash disables permanent removal until a pending restore finishes', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/', charts: [chart('Fares')] });
  const { store } = await openStore();
  const charts = await store.list();
  for (const item of charts) await store.delete(item.id, Date.now());
  const fares = charts.find((c) => c.title === 'Fares');
  if (!fares) throw new Error('Missing fares fixture');
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  network.use(
    holdStudioRequest(`/charts/${fares.id}/restore`, release.promise, { method: 'POST' }),
  );
  await studio.getByRole('link', { name: 'Trash', exact: true }).click();
  const row = studio.getByRole('listitem').filter({ hasText: 'Fares' });
  await row.getByRole('button', { name: 'Restore' }).click();
  const empty = studio.getByRole('button', { name: 'Empty trash' });
  await expect.element(empty).toBeDisabled();
  await expect.element(row.getByRole('button', { name: 'Delete now' })).toBeDisabled();
  await expect.element(row.getByRole('button', { name: 'Restore' })).toBeDisabled();
  release.resolve();
  await expect.element(row).not.toBeInTheDocument();
  await expect.element(empty).toBeEnabled();
  expect(await filing()).toEqual([
    [SAMPLE_TITLE, null, true],
    ['Fares', null, false],
  ]);
});

test('a long project name ends in an ellipsis and leaves the count inside the sidebar', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const name = 'A very long project name that a newsroom might really use for a story';
  await newProject(studio, name);
  const rail = studio.getByRole('navigation', { name: 'Library' });
  const link = rail.getByRole('link', { name, exact: true });
  const label = await link.getByText(name, { exact: true }).findElement();
  const count = await link.getByText('0', { exact: true }).findElement();
  expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
  expect(getComputedStyle(label).textOverflow).toBe('ellipsis');
  expect(count.getBoundingClientRect().right).toBeLessThanOrEqual(
    rail.element().getBoundingClientRect().right,
  );
});

test('reopening a fading project form clears its draft and focuses the new name', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const trigger = studio.getByRole('button', { name: 'New project', exact: true });
  const name = studio
    .getByRole('dialog', { name: 'New project' })
    .getByRole('textbox', { name: 'Name' });
  const paused = holdOverlayExit();
  await trigger.click();
  await name.fill('Unfinished');
  await studio.userEvent.keyboard('{Escape}');
  await paused();
  await trigger.click();
  await expect.element(name).toHaveValue('');
  await expect.element(name).toHaveFocus();
});
