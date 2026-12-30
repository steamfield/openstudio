import { parseProject, serializeProject } from '@openstudio/core/project';
import { v1Fixture } from '@openstudio/core/test/fixtures/v1-fixtures';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { expect, it } from 'vitest';
import { LEGACY_DRAFT_KEY, LIBRARY_MARKER_KEY, legacyStorage } from '../test/legacy-storage';
import { migrateLegacyDraft } from './legacy-migration';

const now = 1000;
const draft = v1Fixture('line').text;
const raw = '  { unreadable original draft\n';

it('upgrades a readable v1 draft into the deterministic chart and keeps its original bytes', async () => {
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: draft });
  const store = createMemoryStore();
  expect(await migrateLegacyDraft(store, storage, now)).toEqual({
    migrated: ['legacy-draft'],
    problem: null,
  });
  const project = parseProject(draft);
  expect(await store.get('legacy-draft')).toMatchObject({
    meta: { status: 'ok', formatVersion: 2, revision: 1 },
    body: serializeProject(project),
  });
  expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(draft);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(draft));
  const sha256 = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  expect(JSON.parse(storage.getItem(LIBRARY_MARKER_KEY) ?? '{}')).toMatchObject({
    migratedDraft: sha256,
  });
});

it.each([raw, ''])(
  'preserves an unreadable draft exactly as a damaged chart (%j)',
  async (body) => {
    const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: body });
    const store = createMemoryStore();
    await migrateLegacyDraft(store, storage, now);
    expect(await store.get('legacy-draft')).toMatchObject({
      meta: { status: 'damaged', formatVersion: null },
      body,
    });
    expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(body);
  },
);

it('keeps a recognized v1 file that cannot upgrade and records the upgrade error', async () => {
  const body = JSON.stringify({ ...v1Fixture('line').value, source: 'not rows' });
  let reason = '';
  try {
    parseProject(body);
  } catch (error) {
    reason = (error as Error).message;
  }
  expect(reason).toMatch(/^This project could not be upgraded:/);
  const store = createMemoryStore();
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: body });
  await migrateLegacyDraft(store, storage, now);
  expect(await store.get('legacy-draft')).toMatchObject({
    meta: { status: 'damaged', statusReason: reason },
    body,
  });
  expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(body);
});

it('keeps original recovery keys and gives readable copies a stable chart link', async () => {
  const recoveries = {
    [`${LEGACY_DRAFT_KEY}.recovery.123.a`]: raw,
    [`${LEGACY_DRAFT_KEY}.recovery.456.b`]: draft,
  };
  const store = createMemoryStore();
  const storage = legacyStorage(recoveries);
  const migration = await migrateLegacyDraft(store, storage, now);
  expect(migration.migrated.sort()).toEqual([
    'legacy-recovery-123.a',
    'legacy-recovery-6f4898af0f968500bc402df87869781ff534a2dcb4e4e5ae',
  ]);
  expect(await store.get('legacy-recovery-123.a')).toMatchObject({
    meta: { status: 'damaged' },
    body: raw,
  });
  expect(
    await store.get('legacy-recovery-6f4898af0f968500bc402df87869781ff534a2dcb4e4e5ae'),
  ).toMatchObject({
    meta: { status: 'ok', title: 'Recovered draft' },
    body: draft,
  });
  for (const [key, body] of Object.entries(recoveries)) expect(storage.getItem(key)).toBe(body);
});

it('does not rewrite or duplicate saved charts on a second run', async () => {
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: draft });
  const store = createMemoryStore();
  await migrateLegacyDraft(store, storage, now);
  const before = await store.list();
  expect(before.map(({ id }) => id)).toEqual(['legacy-draft']);
  expect(await migrateLegacyDraft(store, storage, now + 1)).toEqual({
    migrated: [],
    problem: null,
  });
  expect(await store.list()).toEqual(before);
});

it('adds the draft just once when two tabs migrate at the same time', async () => {
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: draft });
  const store = createMemoryStore();
  const results = await Promise.all([
    migrateLegacyDraft(store, storage, now),
    migrateLegacyDraft(store, storage, now + 1),
  ]);
  expect(results.flatMap(({ migrated }) => migrated)).toEqual(['legacy-draft']);
  expect(results.map(({ problem }) => problem)).toEqual([null, null]);
  expect(await store.list()).toMatchObject([{ id: 'legacy-draft', revision: 1 }]);
});

it('does not mark migration complete when the stored bytes fail verification', async () => {
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: raw });
  const store = createMemoryStore();
  const migration = await migrateLegacyDraft(
    {
      ...store,
      async get(id) {
        const record = await store.get(id);
        return record && { ...record, body: 'different' };
      },
    },
    storage,
    now,
  );
  expect(migration.problem).toMatch(/read|verify|retained/i);
  expect(storage.getItem(LIBRARY_MARKER_KEY)).toBeNull();
  expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(raw);
  expect(await store.get('legacy-draft')).toMatchObject({ body: raw });
});
