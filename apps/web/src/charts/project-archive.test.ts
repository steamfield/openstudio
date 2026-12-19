/** Restoring a backup's projects.json: new projects, duplicate names, archive state, examples and refusals. */
import { serializeProject } from '@openstudio/core/project';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { EXAMPLES_ID } from '@openstudio/library/projects';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import type { ChartStore } from '@openstudio/library/types';
import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backupSelection } from './backup';
import { createFilingRestore } from './filing-restore';
import { importProjectFiles } from './import-projects';
import { ProjectsFileError, parseProjectsFile } from './project-archive';

const location = { kind: 'browser' } as const;
const RESTORED_AT = Date.UTC(2026, 11, 19, 15, 0, 0);

afterEach(() => {
  vi.useRealTimers();
});

function chartEntry(title: string) {
  return strToU8(serializeProject(titledChart(title)));
}

/** A backup archive holding a chart entry per title and `filing` as its projects.json. */
function archive(titles: string[], filing?: unknown) {
  const entries = Object.fromEntries(
    titles.map((title) => [`${title}.studio.json`, chartEntry(title)]),
  );
  if (filing !== undefined)
    entries['projects.json'] = strToU8(
      typeof filing === 'string' ? filing : JSON.stringify(filing),
    );
  return zipSync(entries);
}

function projectsFile(projects: object[], assignments: Record<string, string>) {
  return { format: 'openstudio-projects', version: 1, projects, assignments };
}

/** Each stored chart's title and the name of its project, `examples`, or null. */
async function filingByTitle(store: ChartStore) {
  const names = new Map((await store.projects.list()).map(({ id, name }) => [id, name]));
  names.set(EXAMPLES_ID, EXAMPLES_ID);
  return (await store.list())
    .map(({ title, projectId }) => [title, projectId ? names.get(projectId) : null])
    .sort();
}

describe('restoring projects from a backup', () => {
  it('creates new projects with the store’s ids, creator and clock, never the archive’s', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(RESTORED_AT);
    const store = createMemoryStore();
    const filing = projectsFile(
      [
        {
          id: 'p-1',
          name: 'Schools',
          note: 'Due Friday',
          archived: false,
          createdAt: 1,
          createdBy: { id: 'u-forged', name: 'Forged' },
        },
      ],
      { 'Enrollment.studio.json': 'p-1' },
    );
    const result = await importProjectFiles(
      store,
      [{ name: 'backup.zip', bytes: archive(['Enrollment'], filing) }],
      500,
      location,
    );
    const [project] = await store.projects.list();
    expect([result.failed, await store.projects.list(), await filingByTitle(store)]).toEqual([
      [],
      [
        {
          id: project.id,
          name: 'Schools',
          note: 'Due Friday',
          archived: false,
          createdAt: RESTORED_AT,
          visibility: 'workspace',
        },
      ],
      [['Enrollment', 'Schools']],
    ]);
    expect(project.id).not.toBe('p-1');
  });

  it('names a restored project apart from an existing one and leaves the existing one alone', async () => {
    const store = createMemoryStore();
    const existing = await store.projects.create({ name: 'schools', note: 'Mine' });
    await store.projects.create({ name: 'Schools (2)' });
    const filing = projectsFile([{ id: 'p-1', name: 'Schools', note: '', archived: false }], {
      'Enrollment.studio.json': 'p-1',
    });
    await importProjectFiles(
      store,
      [{ name: 'backup.zip', bytes: archive(['Enrollment'], filing) }],
      500,
      location,
    );
    const projects = await store.projects.list();
    expect([projects.map(({ name }) => name), projects[0], await filingByTitle(store)]).toEqual([
      ['schools', 'Schools (2)', 'Schools (3)'],
      existing,
      [['Enrollment', 'Schools (3)']],
    ]);
  });

  it('restores an archived project archived with its charts, an empty project and examples membership', async () => {
    const store = createMemoryStore();
    const filing = projectsFile(
      [
        { id: 'p-old', name: 'Old story', note: 'Ran in May', archived: true },
        { id: 'p-empty', name: 'Next week', note: '', archived: false },
      ],
      { 'Enrollment.studio.json': 'p-old', 'Sample.studio.json': EXAMPLES_ID },
    );
    const result = await importProjectFiles(
      store,
      [{ name: 'backup.zip', bytes: archive(['Enrollment', 'Sample', 'Loose'], filing) }],
      500,
      location,
    );
    const projects = await store.projects.list();
    expect([
      result.failed,
      projects.map(({ name, note, archived }) => [name, note, archived]),
      await filingByTitle(store),
    ]).toEqual([
      [],
      [
        ['Next week', '', false],
        ['Old story', 'Ran in May', true],
      ],
      [
        ['Enrollment', 'Old story'],
        ['Loose', null],
        ['Sample', EXAMPLES_ID],
      ],
    ]);
  });

  it('files the parts of a split backup, chosen in one import, into one project per backed-up project', async () => {
    const store = createMemoryStore();
    const project = { id: 'p-1', name: 'Schools', note: '', archived: true };
    const files = [
      archive(['First'], projectsFile([project], { 'First.studio.json': 'p-1' })),
      archive(['Second'], projectsFile([project], { 'Second.studio.json': 'p-1' })),
    ].map((bytes, index) => ({ name: `backup-part-${index + 1}.zip`, bytes }));
    const result = await importProjectFiles(store, files, 500, location);
    expect([
      result.failed,
      (await store.projects.list()).map(({ name, archived }) => [name, archived]),
      await filingByTitle(store),
    ]).toEqual([
      [],
      [['Schools', true]],
      [
        ['First', 'Schools'],
        ['Second', 'Schools'],
      ],
    ]);
  });

  it('imports the charts unfiled and names the problem when projects.json is malformed', async () => {
    const store = createMemoryStore();
    const existing = await store.projects.create({ name: 'Schools' });
    const result = await importProjectFiles(
      store,
      [{ name: 'backup.zip', bytes: archive(['Enrollment'], '{ broken') }],
      500,
      location,
    );
    expect([
      result.failed,
      result.filingIssues,
      await store.projects.list(),
      await filingByTitle(store),
    ]).toEqual([
      [],
      [
        {
          name: 'projects.json',
          reason: 'It is not valid JSON text. Its charts were imported without projects.',
        },
      ],
      [existing],
      [['Enrollment', null]],
    ]);
  });

  it('reports a project the store refuses and imports its charts unfiled, filing the rest', async () => {
    const store = createMemoryStore();
    const filing = projectsFile(
      [
        { id: 'p-1', name: 'Schools', note: 'two\nlines', archived: false },
        { id: 'p-2', name: 'Budgets', note: '', archived: false },
      ],
      { 'Enrollment.studio.json': 'p-1', 'Spending.studio.json': 'p-2' },
    );
    const result = await importProjectFiles(
      store,
      [{ name: 'backup.zip', bytes: archive(['Enrollment', 'Spending'], filing) }],
      500,
      location,
    );
    expect([result.failed, result.filingIssues, await filingByTitle(store)]).toEqual([
      [],
      [
        {
          name: 'projects.json',
          reason: 'Schools: Use one line of up to 500 characters for the project note.',
        },
        { name: 'Enrollment.studio.json', reason: 'Imported without its project.' },
      ],
      [
        ['Enrollment', null],
        ['Spending', 'Budgets'],
      ],
    ]);
  });

  it('treats a loose projects.json as a chart file, not as filing', async () => {
    const store = createMemoryStore();
    const filing = projectsFile([{ id: 'p-1', name: 'Schools', note: '', archived: false }], {});
    const result = await importProjectFiles(
      store,
      [{ name: 'projects.json', bytes: strToU8(JSON.stringify(filing)) }],
      500,
      location,
    );
    expect([result.failed.map(({ name }) => name), await store.projects.list()]).toEqual([
      ['projects.json'],
      [],
    ]);
  });
});

describe('parseProjectsFile', () => {
  const project = { id: 'p-1', name: 'Schools', note: '', archived: false };
  it.each([
    ['text that is not JSON', 'nope', 'It is not valid JSON text.'],
    ['another format', { format: 'other', version: 1 }, 'It is not an OpenStudio projects file.'],
    [
      'a newer version',
      { ...projectsFile([], {}), version: 2 },
      'It was saved by a different version of OpenStudio.',
    ],
    ['no project list', { ...projectsFile([], {}), projects: {} }, 'Its project list is missing.'],
    [
      'a project without its archive state',
      projectsFile([{ id: 'p-1', name: 'Schools', note: '' }], {}),
      'A project in it is missing its id, name, note or archive state.',
    ],
    [
      'a project using the examples id',
      projectsFile([{ ...project, id: EXAMPLES_ID }], {}),
      'A project in it is missing its id, name, note or archive state.',
    ],
    [
      'the same project twice',
      projectsFile([project, { ...project, name: 'Other' }], {}),
      'It lists the same project more than once.',
    ],
    [
      'no assignments',
      { ...projectsFile([project], {}), assignments: [] },
      'Its chart assignments are missing.',
    ],
    [
      'a chart assigned to an unlisted project',
      projectsFile([project], { 'a.studio.json': 'p-9' }),
      'a.studio.json is assigned to a project the file does not list.',
    ],
  ])('refuses %s', (_case, file, message) => {
    const bytes = strToU8(typeof file === 'string' ? file : JSON.stringify(file));
    expect(() => parseProjectsFile(bytes)).toThrow(new ProjectsFileError(message));
  });

  it('reads projects and assignments, ignoring fields a backup does not restore', () => {
    const file = projectsFile([{ ...project, createdAt: 1, createdBy: { id: 'u', name: 'U' } }], {
      'a.studio.json': 'p-1',
      'b.studio.json': EXAMPLES_ID,
    });
    expect(parseProjectsFile(strToU8(JSON.stringify(file)))).toEqual({
      projects: [project],
      assignments: { 'a.studio.json': 'p-1', 'b.studio.json': EXAMPLES_ID },
    });
  });
});

it('preserves an empty project download without including other projects', async () => {
  const store = createMemoryStore();
  const group = await store.projects.create({ name: 'Empty', note: 'Later' });
  await store.projects.create({ name: 'Another' });
  const { archives, missing } = await backupSelection(store, [], group.id);
  const target = createMemoryStore();
  const imported = await importProjectFiles(
    target,
    archives.map((bytes) => ({ name: 'empty.zip', bytes })),
    RESTORED_AT,
    location,
  );
  expect([missing, imported, await target.projects.list()]).toEqual([
    [],
    { created: [], failed: [], themeEntries: [] },
    [{ ...group, id: expect.any(String), createdAt: expect.any(Number) }],
  ]);
});
it('reports unfiled charts when another tab removes the destination between parts', async () => {
  const store = createMemoryStore();
  const restore = createFilingRestore(store, location);
  const p = { name: 'Schools', id: 'p', note: '', archived: false };
  const filing = strToU8(JSON.stringify(projectsFile([p], { 'b.studio.json': 'p' })));
  await restore.restore(filing, new Map());
  const [group] = await store.projects.list();
  await store.projects.remove(group.id);
  const chart = await store.put(chartFixture('b'));
  const failures = await restore.restore(filing, new Map([['b.studio.json', chart]]));
  expect([failures, await store.list(), await restore.finish()]).toEqual([
    [
      {
        name: 'b.studio.json',
        reason: 'Imported without its project. This project no longer exists.',
      },
    ],
    [chart],
    [],
  ]);
});

it('names why a chart could not be filed in its restored project', async () => {
  const store = createMemoryStore();
  const restore = createFilingRestore(store, location);
  const p = { name: 'Schools', id: 'p', note: '', archived: false };
  const filing = strToU8(
    JSON.stringify(projectsFile([p], { 'a.studio.json': 'p', 'b.studio.json': 'p' })),
  );
  const kept = await store.put(chartFixture('a'));
  const gone = await store.put(chartFixture('b'));
  await store.delete(gone.id, 1);
  await store.purge(Number.MAX_SAFE_INTEGER, { only: [gone.id] });
  const failures = await restore.restore(
    filing,
    new Map([
      ['a.studio.json', kept],
      ['b.studio.json', gone],
    ]),
  );
  const [group] = await store.projects.list();
  expect([failures, await store.list()]).toEqual([
    [
      {
        name: 'b.studio.json',
        reason:
          'Imported without its project. This chart is no longer in this browser. Refresh the list.',
      },
    ],
    [{ ...kept, projectId: group.id }],
  ]);
});
