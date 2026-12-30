/** Checks project resources and chart filing through createApp with the folder token. */
import { describe, expect, it } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { ErrorEnvelope } from '../../src/errors';
import { testApp } from '../helpers/app';

const root = '/_studio/v1';
const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

async function refusal(response: Response, status: number, code: string, message: string) {
  const envelope = ErrorEnvelope.parse(await response.json());
  expect([response.status, envelope.error.code, envelope.error.message]).toEqual([
    status,
    code,
    message,
  ]);
  return envelope;
}

/** An app at a fixed clock with one saved chart. */
async function withChart() {
  const fixture = testApp({ now: () => 1000 });
  const meta = await fixture.store.put(chartFixture());
  const create = async (body: unknown) => {
    const response = await fixture.app.request(`${root}/projects`, send('POST', body));
    return { status: response.status, project: await response.json() };
  };
  return { ...fixture, meta, create };
}

describe('project lifecycle', () => {
  it('creates a trimmed project with its note and lists it with no creator', async () => {
    const { create, app } = await withChart();
    const created = await create({ name: ' Schools ', note: ' Runs Sunday. ' });
    expect(created).toEqual({
      status: 201,
      project: {
        id: expect.any(String),
        name: 'Schools',
        note: 'Runs Sunday.',
        archived: false,
        createdAt: expect.any(Number),
        visibility: 'workspace',
      },
    });
    const listed = await app.request(`${root}/projects`);
    expect([listed.status, await listed.json()]).toEqual([200, { projects: [created.project] }]);
  });

  it('renames, re-notes and archives in one change and returns every field', async () => {
    const { create, app } = await withChart();
    const { project } = await create({ name: 'Schools', note: 'Old' });
    const response = await app.request(
      `${root}/projects/${project.id}`,
      send('PATCH', { name: 'Budgets', note: 'Weekly', archived: true }),
    );
    const changed = { ...project, name: 'Budgets', note: 'Weekly', archived: true };
    expect([response.status, await response.json()]).toEqual([200, changed]);
    const listed = await app.request(`${root}/projects`);
    expect(await listed.json()).toEqual({ projects: [changed] });
  });

  it('deletes a project, keeps its chart unfiled, and restores the same project once', async () => {
    const { create, app, meta, store, records } = await withChart();
    const { project } = await create({ name: 'Schools', note: 'Weekly' });
    await app.request(`${root}/charts/${meta.id}/project`, send('PUT', { projectId: project.id }));
    const removed = await app.request(`${root}/projects/${project.id}`, { method: 'DELETE' });
    const { receipt } = await removed.json();
    expect([removed.status, typeof receipt, receipt.length > 0]).toEqual([200, 'string', true]);
    expect([await store.list(), await (await app.request(`${root}/projects`)).json()]).toEqual([
      [meta],
      { projects: [] },
    ]);
    const restored = await app.request(`${root}/projects/restore`, send('POST', { receipt }));
    expect([restored.status, await restored.json()]).toEqual([200, project]);
    // The caller files charts separately so Undo can respect intervening moves.
    expect(await store.getMeta(meta.id)).toEqual(meta);
    await app.request(`${root}/charts/${meta.id}/project`, send('PUT', { projectId: project.id }));
    expect(await store.getMeta(meta.id)).toEqual({ ...meta, projectId: project.id });
    expect(await (await app.request(`${root}/projects`)).json()).toEqual({ projects: [project] });
    await refusal(
      await app.request(`${root}/projects/restore`, send('POST', { receipt })),
      422,
      'invalid_project',
      'This project can no longer be restored.',
    );
    expect(JSON.stringify(records)).not.toContain(receipt);
  });
});

describe('filing charts', () => {
  it('files and unfiles a chart without changing its revision or body', async () => {
    const { create, app, meta, store } = await withChart();
    const { body } = chartFixture();
    const { project } = await create({ name: 'Schools' });
    const filed = await app.request(
      `${root}/charts/${meta.id}/project`,
      send('PUT', { projectId: project.id }),
    );
    expect([filed.status, await filed.text()]).toEqual([204, '']);
    expect(await store.get(meta.id)).toEqual({ meta: { ...meta, projectId: project.id }, body });
    const unfiled = await app.request(
      `${root}/charts/${meta.id}/project`,
      send('PUT', { projectId: null }),
    );
    expect([unfiled.status, await store.get(meta.id)]).toEqual([204, { meta, body }]);
  });

  it('refuses an archived destination and leaves the chart unfiled', async () => {
    const { create, app, meta, store } = await withChart();
    const { project } = await create({ name: 'Schools' });
    await app.request(`${root}/projects/${project.id}`, send('PATCH', { archived: true }));
    await refusal(
      await app.request(
        `${root}/charts/${meta.id}/project`,
        send('PUT', { projectId: project.id }),
      ),
      422,
      'invalid_project',
      'Unarchive this project before moving charts into it.',
    );
    expect(await store.list()).toEqual([meta]);
  });

  it.each([
    ['a missing chart', 'chart-9', 'There is no chart chart-9.'],
    ['an invalid chart id', 'bad_name', 'There is no chart bad_name.'],
  ])('refuses %s with the not-found envelope', async (_, id, message) => {
    const { app } = await withChart();
    const envelope = await refusal(
      await app.request(`${root}/charts/${id}/project`, send('PUT', { projectId: null })),
      404,
      'not_found',
      message,
    );
    expect(envelope.error.id).toBe(id);
  });
});

describe('refused project input', () => {
  it.each([
    ['a duplicate name', { name: ' schools ' }, 'A project named Schools already exists.'],
    ['a blank name', { name: ' ' }, 'Enter a project name.'],
    [
      'a multi-line note',
      { name: 'Jobs', note: 'a\nb' },
      'Use one line of up to 500 characters for the project note.',
    ],
  ])('refuses %s with 422 and adds nothing', async (_, body, message) => {
    const { create, app } = await withChart();
    const { project } = await create({ name: 'Schools' });
    await refusal(
      await app.request(`${root}/projects`, send('POST', body)),
      422,
      'invalid_project',
      message,
    );
    expect(await (await app.request(`${root}/projects`)).json()).toEqual({ projects: [project] });
  });

  it.each([
    ['PATCH', { name: 'Gone' }],
    ['DELETE', undefined],
  ])('refuses %s of a missing project with 422', async (method, body) => {
    const { app } = await withChart();
    await refusal(
      await app.request(`${root}/projects/gone`, body ? send(method, body) : { method }),
      422,
      'invalid_project',
      'This project no longer exists.',
    );
  });

  it('refuses an empty change and keeps the project', async () => {
    const { create, app } = await withChart();
    const { project } = await create({ name: 'Schools' });
    await refusal(
      await app.request(`${root}/projects/${project.id}`, send('PATCH', {})),
      422,
      'invalid_project',
      'Choose a project name, note or archive setting to change.',
    );
    expect(await (await app.request(`${root}/projects`)).json()).toEqual({ projects: [project] });
  });

  it.each([
    ['POST', '/projects', { name: 'Jobs', createdBy: { id: 'u', name: 'Eve' } }, 'json'],
    ['POST', '/projects', { name: 'Jobs', id: 'chosen' }, 'json'],
    ['POST', '/projects', { name: 'Jobs', visibility: 'workspace' }, 'json'],
    ['POST', '/projects', {}, 'json.name'],
    ['POST', '/projects', { name: 7 }, 'json.name'],
    ['PATCH', '/projects/{id}', { createdBy: { id: 'u', name: 'Eve' } }, 'json'],
    ['PATCH', '/projects/{id}', { archived: 'yes' }, 'json.archived'],
    ['PUT', '/charts/chart-1/project', {}, 'json.projectId'],
    ['PUT', '/charts/chart-1/project', { projectId: 3 }, 'json.projectId'],
    ['POST', '/projects/restore', {}, 'json.receipt'],
    ['POST', '/projects/restore', { receipt: '' }, 'json.receipt'],
  ])('%s %s with %j is the 400 envelope', async (method, path, body, issuePath) => {
    const { create, app, meta, store } = await withChart();
    const { project } = await create({ name: 'Schools' });
    const response = await app.request(
      `${root}${path.replace('{id}', project.id)}`,
      send(method, body),
    );
    const envelope = await refusal(response, 400, 'bad_request', 'Invalid request.');
    expect(envelope.error.issues).toEqual([{ path: issuePath, message: expect.any(String) }]);
    expect([await (await app.request(`${root}/projects`)).json(), await store.list()]).toEqual([
      { projects: [project] },
      [meta],
    ]);
  });

  it.each([
    ['POST', '/projects'],
    ['PUT', '/charts/chart-1/project'],
  ])('%s %s with malformed JSON is the 400 envelope', async (method, path) => {
    const { app } = await withChart();
    await refusal(
      await app.request(`${root}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: '{not json',
      }),
      400,
      'bad_request',
      'Invalid request.',
    );
  });

  it('a project body that is not JSON is the 415 envelope', async () => {
    const { app } = await withChart();
    await refusal(
      await app.request(`${root}/projects`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: 'name=Jobs',
      }),
      415,
      'unsupported_media_type',
      'Expected a JSON body.',
    );
  });

  it('an unknown list query key is the 400 envelope', async () => {
    const { app } = await withChart();
    const envelope = await refusal(
      await app.request(`${root}/projects?archived=1`),
      400,
      'bad_request',
      'Invalid request.',
    );
    expect(envelope.error.issues).toEqual([{ path: 'query', message: expect.any(String) }]);
  });

  it('a store failure is the fixed 500 sentence', async () => {
    const store = createMemoryStore();
    const failing = {
      ...store,
      projects: {
        ...store.projects,
        list: async () => {
          throw new Error('disk gone');
        },
      },
    };
    const { app } = testApp({ store: failing });
    await refusal(await app.request(`${root}/projects`), 500, 'internal', 'Internal server error.');
  });
});

describe('targeted purge', () => {
  it('permanently removes only the confirmed deleted chart', async () => {
    const { app, store } = testApp({ now: () => 1000 });
    const a = await store.put(chartFixture('a'));
    const b = await store.put(chartFixture('b'));
    await store.delete(a.id, 10);
    await store.delete(b.id, 10);
    const response = await app.request(`${root}/purge`, send('POST', { before: 20, only: [a.id] }));
    expect([response.status, await response.json()]).toEqual([200, { purged: 1 }]);
    expect(await store.list({ includeDeleted: true })).toEqual([
      { ...b, revision: b.revision + 1, deletedAt: 10 },
    ]);
  });
});
