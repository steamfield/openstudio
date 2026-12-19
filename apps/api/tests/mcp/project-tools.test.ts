/** Covers the project tools: listing, creating, changing and deleting projects, and moving charts. */
import { expect, test } from 'bun:test';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { RouteStore } from '../../src/routes/charts';
import { mcpClient } from '../helpers/mcp-client';
import { clean } from '../helpers/mcp-results';

const eras = ['modern', 'legacy'] as const;

const text = (value: string, isError?: true) => ({
  content: [{ type: 'text', text: value }],
  ...(isError ? { isError } : {}),
});

/** A project made the way an author would, returning its generated id. */
async function project(store: RouteStore, name: string, note?: string) {
  return (await store.projects.create({ name, ...(note === undefined ? {} : { note }) })).id;
}

/** Each chart's id and filing, in id order, so a lost or moved chart shows up. */
async function filings(store: RouteStore) {
  return (await store.list({ includeDeleted: true }))
    .map(({ id, projectId, deletedAt }) => ({ id, projectId, deleted: deletedAt !== undefined }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

test.each(eras)('%s list_projects says there are none in a new library', async (era) => {
  const { client } = await mcpClient({ era });
  try {
    const result = await client.callTool({ name: 'list_projects', arguments: {} });
    expect(clean(result)).toEqual(text('No projects yet. Make one with create_project.'));
  } finally {
    await client.close();
  }
});

test.each(eras)(
  '%s list_projects names each project with its note, archive state and live chart count',
  async (era) => {
    const { client, store } = await mcpClient({ era });
    try {
      const transit = await project(store, 'Transit', 'Runs Sunday');
      const budget = await project(store, 'Budget');
      await store.projects.update(budget, { archived: true });
      await store.put(chartFixture('fares'));
      await store.put(chartFixture('broken', { status: 'damaged' }, '{not json'));
      await store.put(chartFixture('old-route'));
      for (const id of ['fares', 'broken', 'old-route']) await store.projects.move(id, transit);
      await store.delete('old-route', 200);
      const result = await client.callTool({ name: 'list_projects', arguments: {} });
      expect(clean(result)).toEqual(
        text(
          [
            '2 projects',
            `${budget}  "Budget"  0 charts  (archived)`,
            `${transit}  "Transit"  2 charts\n  Note: Runs Sunday`,
          ].join('\n\n'),
        ),
      );
    } finally {
      await client.close();
    }
  },
);

test.each(eras)('%s create_project saves an empty project and returns its id', async (era) => {
  const { client, store } = await mcpClient({ era });
  try {
    const result = await client.callTool({
      name: 'create_project',
      arguments: { name: '  Election night ', note: 'Desk A' },
    });
    const [created] = await store.projects.list();
    expect(await store.projects.list()).toEqual([
      {
        id: created?.id ?? '',
        name: 'Election night',
        note: 'Desk A',
        archived: false,
        createdAt: created?.createdAt ?? 0,
        visibility: 'workspace',
      },
    ]);
    expect(clean(result)).toEqual(
      text(`Created project "Election night".\n\nProject: ${created?.id}`),
    );
  } finally {
    await client.close();
  }
});

test.each([
  [
    'a name another project has in other case',
    'transit',
    'A project named Transit already exists.',
  ],
  ['an empty name', '   ', 'Enter a project name.'],
  [
    'a name over 120 characters',
    'x'.repeat(121),
    'Use one line of up to 120 characters for the project name.',
  ],
])(
  'create_project refuses %s and leaves the projects as they were',
  async (_case, name, message) => {
    const { client, store } = await mcpClient({ era: 'modern' });
    try {
      await project(store, 'Transit');
      const before = await store.projects.list();
      const result = await client.callTool({ name: 'create_project', arguments: { name } });
      expect(clean(result)).toEqual(text(message, true));
      expect(await store.projects.list()).toEqual(before);
    } finally {
      await client.close();
    }
  },
);

test.each(eras)(
  '%s update_project renames and archives a project, keeping the omitted note',
  async (era) => {
    const { client, store } = await mcpClient({ era });
    try {
      const id = await project(store, 'Transit', 'Runs Sunday');
      await store.put(chartFixture('fares'));
      await store.projects.move('fares', id);
      const result = await client.callTool({
        name: 'update_project',
        arguments: { id, name: 'Transit 2027', archived: true },
      });
      expect(clean(result)).toEqual(
        text(
          `Updated project "Transit 2027".\n\n${id}  "Transit 2027"  1 chart  (archived)\n  Note: Runs Sunday`,
        ),
      );
      expect(
        (await store.projects.list()).map(({ name, note, archived }) => ({ name, note, archived })),
      ).toEqual([{ name: 'Transit 2027', note: 'Runs Sunday', archived: true }]);
      expect(await filings(store)).toEqual([{ id: 'fares', projectId: id, deleted: false }]);
    } finally {
      await client.close();
    }
  },
);

test.each([
  ['a project that does not exist', { id: 'gone', note: 'x' }, 'This project no longer exists.'],
  [
    'a call that changes nothing',
    { id: 'TRANSIT' },
    'Choose a project name, note or archive setting to change.',
  ],
])('update_project refuses %s', async (_case, args, message) => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const id = await project(store, 'Transit');
    const before = await store.projects.list();
    const result = await client.callTool({
      name: 'update_project',
      arguments: { ...args, ...(args.id === 'TRANSIT' ? { id } : {}) },
    });
    expect(clean(result)).toEqual(text(message, true));
    expect(await store.projects.list()).toEqual(before);
  } finally {
    await client.close();
  }
});

test.each(eras)('%s delete_project removes the project and keeps its charts', async (era) => {
  const { client, store } = await mcpClient({ era });
  try {
    const transit = await project(store, 'Transit');
    const budget = await project(store, 'Budget');
    await store.put(chartFixture('fares'));
    await store.put(chartFixture('old-route'));
    await store.put(chartFixture('levy'));
    await store.projects.move('fares', transit);
    await store.projects.move('old-route', transit);
    await store.projects.move('levy', budget);
    await store.delete('old-route', 200);
    const bodies = await Promise.all(['fares', 'old-route'].map((id) => store.get(id)));
    const result = await client.callTool({ name: 'delete_project', arguments: { id: transit } });
    expect(clean(result)).toEqual(
      text(
        'Deleted project "Transit". Its charts are now unfiled, including any in Trash. No charts were deleted.',
      ),
    );
    expect((await store.projects.list()).map(({ name }) => name)).toEqual(['Budget']);
    expect(await filings(store)).toEqual([
      { id: 'fares', projectId: undefined, deleted: false },
      { id: 'levy', projectId: budget, deleted: false },
      { id: 'old-route', projectId: undefined, deleted: true },
    ]);
    expect(
      (await Promise.all(['fares', 'old-route'].map((id) => store.get(id)))).map((r) => r?.body),
    ).toEqual(bodies.map((r) => r?.body));
  } finally {
    await client.close();
  }
});

test('delete_project refuses an id no project has', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    await project(store, 'Transit');
    const result = await client.callTool({ name: 'delete_project', arguments: { id: 'gone' } });
    expect(clean(result)).toEqual(
      text('No project has the id gone. Call list_projects for the current ids.', true),
    );
    expect((await store.projects.list()).map(({ name }) => name)).toEqual(['Transit']);
  } finally {
    await client.close();
  }
});

test.each(eras)(
  '%s move_charts files live charts, damaged ones included, and names each chart it could not move',
  async (era) => {
    const { client, store } = await mcpClient({ era });
    try {
      const transit = await project(store, 'Transit');
      await store.put(chartFixture('fares'));
      await store.put(chartFixture('broken', { status: 'damaged' }, '{not json'));
      await store.put(chartFixture('old-route'));
      await store.delete('old-route', 200);
      const result = await client.callTool({
        name: 'move_charts',
        arguments: {
          ids: ['fares', 'old-route', 'broken', 'missing', '../x', 'fares'],
          projectId: transit,
        },
      });
      expect(clean(result)).toEqual(
        text(
          [
            'Moved 2 charts into project "Transit": fares, broken.',
            [
              'Not moved (3):',
              '- old-route: There is no chart old-route.',
              '- missing: There is no chart missing.',
              '- ../x: There is no chart ../x.',
            ].join('\n'),
          ].join('\n\n'),
        ),
      );
      expect(await filings(store)).toEqual([
        { id: 'broken', projectId: transit, deleted: false },
        { id: 'fares', projectId: transit, deleted: false },
        { id: 'old-route', projectId: undefined, deleted: true },
      ]);
    } finally {
      await client.close();
    }
  },
);

test('move_charts with projectId null takes charts out of their projects', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const transit = await project(store, 'Transit');
    await store.put(chartFixture('fares'));
    await store.put(chartFixture('levy'));
    await store.projects.move('fares', transit);
    await store.projects.move('levy', transit);
    const result = await client.callTool({
      name: 'move_charts',
      arguments: { ids: ['fares'], projectId: null },
    });
    expect(clean(result)).toEqual(text('Moved 1 chart out of their projects: fares.'));
    expect(await filings(store)).toEqual([
      { id: 'fares', projectId: undefined, deleted: false },
      { id: 'levy', projectId: transit, deleted: false },
    ]);
  } finally {
    await client.close();
  }
});

test('move_charts is an error when no chart moves', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const transit = await project(store, 'Transit');
    const result = await client.callTool({
      name: 'move_charts',
      arguments: { ids: ['missing'], projectId: transit },
    });
    expect(clean(result)).toEqual(
      text(
        'Moved 0 charts into project "Transit".\n\nNot moved (1):\n- missing: There is no chart missing.',
        true,
      ),
    );
  } finally {
    await client.close();
  }
});

test.each([
  [
    'an archived project',
    'archived',
    'Project "Budget" is archived. Unarchive it with update_project before moving charts into it.',
  ],
  [
    'a project id that does not exist',
    'gone',
    'No project has the id gone. Call list_projects for the current ids.',
  ],
  [
    'the reserved examples group',
    'examples',
    'No project has the id examples. Call list_projects for the current ids.',
  ],
])('move_charts into %s refuses and moves nothing', async (_case, target, message) => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const budget = await project(store, 'Budget');
    await store.projects.update(budget, { archived: true });
    await store.put(chartFixture('fares'));
    const result = await client.callTool({
      name: 'move_charts',
      arguments: { ids: ['fares'], projectId: target === 'archived' ? budget : target },
    });
    expect(clean(result)).toEqual(text(message, true));
    expect(await filings(store)).toEqual([{ id: 'fares', projectId: undefined, deleted: false }]);
  } finally {
    await client.close();
  }
});

test('a large project catalogue is readable in full across bounded pages', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const lines: string[] = [];
    for (let i = 0; i < 10; i++) {
      const name = String(i) + 'n'.repeat(119);
      const note = 'a'.repeat(500);
      const id = await project(store, name, note);
      lines.push(`${id}  "${name}"  0 charts\n  Note: ${note}`);
    }
    const first = await client.callTool({ name: 'list_projects', arguments: {} });
    expect(clean(first)).toEqual(
      text(
        ['10 projects', ...lines.slice(0, 8), '2 more. Call list_projects with offset 8.'].join(
          '\n\n',
        ),
      ),
    );
    const rest = await client.callTool({ name: 'list_projects', arguments: { offset: 8 } });
    expect(clean(rest)).toEqual(text(['10 projects', ...lines.slice(8)].join('\n\n')));
  } finally {
    await client.close();
  }
});
