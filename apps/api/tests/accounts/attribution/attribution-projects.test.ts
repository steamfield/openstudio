/**
 * Checks who may manage projects in accounts mode, through the assembled app over a real file
 * store. Ada is the admin and Bea a member.
 */

import { expect, test } from 'bun:test';
import { ForbiddenError } from '@openstudio/library/errors';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { ErrorEnvelope } from '../../../src/errors';
import type { Browser } from '../../helpers/accounts';
import { fixture } from './fixture';

type Fixture = Awaited<ReturnType<typeof fixture>>;

const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

async function create(f: Fixture, who: Browser, name: string) {
  const response = await f.request(who, '/projects', send('POST', { name, note: 'Weekly' }));
  expect(response.status).toBe(201);
  return response.json();
}

async function listed(f: Fixture) {
  return (await (await f.request(f.browsers.ada, '/projects')).json()).projects;
}

async function forbidden(response: Response, message: string) {
  const { error } = ErrorEnvelope.parse(await response.json());
  expect([response.status, error.code, error.message]).toEqual([403, 'forbidden', message]);
}

const notOwner = 'Only the project creator or an admin can change this project.';

test('a project records the signed-in member as its creator', async () => {
  const f = await fixture();
  const project = await create(f, f.browsers.bea, 'Schools');
  expect(project).toEqual({
    id: expect.any(String),
    name: 'Schools',
    note: 'Weekly',
    archived: false,
    createdAt: 1000,
    createdBy: { id: f.bea.id, name: 'Bea' },
    visibility: 'workspace',
  });
  expect(await listed(f)).toEqual([project]);
});

test('a forged creator in the body is refused and adds no project', async () => {
  const f = await fixture();
  const forged = await f.request(
    f.browsers.bea,
    '/projects',
    send('POST', { name: 'Schools', createdBy: { id: f.ada.id, name: 'Ada' } }),
  );
  const { error } = ErrorEnvelope.parse(await forged.json());
  expect([forged.status, error.code, error.issues]).toEqual([
    400,
    'bad_request',
    [{ path: 'json', message: expect.any(String) }],
  ]);
  expect(await listed(f)).toEqual([]);
});

test("a member cannot rename, archive or delete another member's project", async () => {
  const f = await fixture();
  const project = await create(f, f.browsers.ada, 'Schools');
  const path = `/projects/${project.id}`;
  await forbidden(
    await f.request(f.browsers.bea, path, send('PATCH', { name: 'Mine', archived: true })),
    notOwner,
  );
  await forbidden(await f.request(f.browsers.bea, path, { method: 'DELETE' }), notOwner);
  expect(await listed(f)).toEqual([project]);
});

test('the creator changes their own project and an admin changes anyone’s', async () => {
  const f = await fixture();
  const project = await create(f, f.browsers.bea, 'Schools');
  const path = `/projects/${project.id}`;
  const own = await f.request(f.browsers.bea, path, send('PATCH', { note: 'Daily' }));
  expect([own.status, await own.json()]).toEqual([200, { ...project, note: 'Daily' }]);
  const admin = await f.request(f.browsers.ada, path, send('PATCH', { archived: true }));
  const archived = { ...project, note: 'Daily', archived: true };
  expect([admin.status, await admin.json()]).toEqual([200, archived]);
  const removed = await f.request(f.browsers.ada, path, { method: 'DELETE' });
  expect([removed.status, await listed(f)]).toEqual([200, []]);
});

test('only the creator or an admin can restore a deleted project', async () => {
  const f = await fixture();
  const project = await create(f, f.browsers.ada, 'Schools');
  const removed = await f.request(f.browsers.ada, `/projects/${project.id}`, { method: 'DELETE' });
  const { receipt } = await removed.json();
  await forbidden(
    await f.request(f.browsers.bea, '/projects/restore', send('POST', { receipt })),
    'Only the project creator or an admin can restore this project.',
  );
  expect(await listed(f)).toEqual([]);
  const restored = await f.request(f.browsers.ada, '/projects/restore', send('POST', { receipt }));
  expect([restored.status, await restored.json(), await listed(f)]).toEqual([
    200,
    project,
    [project],
  ]);
});

test("any member files a chart in another member's project without changing its authorship", async () => {
  const f = await fixture();
  const project = await create(f, f.browsers.ada, 'Schools');
  const saved = await f.put(f.browsers.ada, chartFixture().body);
  const meta = await saved.json();
  const filed = await f.request(
    f.browsers.bea,
    `/charts/${meta.id}/project`,
    send('PUT', { projectId: project.id }),
  );
  expect(filed.status).toBe(204);
  const read = await f.request(f.browsers.bea, `/charts/${meta.id}/meta`);
  expect(await read.json()).toEqual({ ...meta, projectId: project.id });
});

test('an admin purge with a confirmed list removes only that chart and its authorship', async () => {
  const f = await fixture();
  const store = f.attribution.storeFor(f.store, f.ada.id);
  for (const id of ['confirmed', 'other']) await store.put(chartFixture(id));
  await store.delete('confirmed', 50);
  await store.delete('other', 50);
  const purge = send('POST', { before: 100, only: ['confirmed'] });
  await forbidden(
    await f.request(f.browsers.bea, '/purge', purge),
    'Only admins can purge deleted charts.',
  );
  const response = await f.request(f.browsers.ada, '/purge', purge);
  expect([response.status, await response.json()]).toEqual([200, { purged: 1 }]);
  expect([
    (await store.list({ includeDeleted: true })).map(({ id }) => id),
    f.deps.db.query('SELECT chartId FROM chart_author').all(),
  ]).toEqual([['other'], [{ chartId: 'other' }]]);
});

test('the bound store ignores a caller claiming admin or a different identity', async () => {
  const f = await fixture();
  const owner = f.attribution.storeFor(f.store, f.ada.id).projects;
  const member = f.attribution.storeFor(f.store, f.bea.id).projects;
  const admin = { person: { id: f.ada.id, name: f.ada.name }, admin: true };
  const original = await owner.create({ name: 'News' });
  const created = await member.create({ name: 'City' }, admin);
  expect(created.createdBy).toEqual({ id: f.bea.id, name: f.bea.name });
  await expect(member.update(original.id, { archived: true }, admin)).rejects.toBeInstanceOf(
    ForbiddenError,
  );
  await expect(member.remove(original.id, admin)).rejects.toBeInstanceOf(ForbiddenError);
  const receipt = await owner.remove(original.id);
  await expect(member.restore(receipt, admin)).rejects.toBeInstanceOf(ForbiddenError);
  expect(await owner.restore(receipt)).toEqual(original);
  expect(await member.list()).toEqual([created, original]);
});
