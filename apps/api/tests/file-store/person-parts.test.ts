/** Exercises the record of a person's edits through saves and outside changes in a real folder. */
import { expect, onTestFinished, test } from 'bun:test';
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { serializeProject } from '@openstudio/core/project';
import { StaleWriteError } from '@openstudio/library/errors';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { createFileStore, type FileStoreFs } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import { tempFolder } from '../helpers/temp-folder';
import { reads } from './fs-seam';

const id = 'chart-1';
const origin = { by: 'Agent', changes: [] };
const title = { part: 'title' as const, at: 100, revision: 2 };
const empty = { status: 'known' as const, parts: [] };
const warning = { level: 'warn', time: expect.any(String), id, errorClass: 'Error' };
const mine = { status: 'known' as const, parts: [title] };

async function fixture(files: FileStoreFs = fs) {
  const folder = tempFolder('studio-person-parts-');
  const clock = { time: 100 };
  const logs: unknown[] = [];
  const logger = createLogger('warn', {
    write: (line) => {
      logs.push(JSON.parse(line));
    },
  });
  const open = async () => {
    const store = await createFileStore(folder, { now: () => clock.time, fs: files, logger });
    onTestFinished(() => store.close());
    return store;
  };
  const record = join(folder, '.openstudio/person-parts/chart-1.json');
  const chart = join(folder, 'charts/chart-1.studio.json');
  return { store: await open(), open, clock, logs, chart, record };
}

function edit(name: string, subtitle?: string) {
  const project = titledChart(name);
  if (subtitle) project.spec.chrome = { ...project.spec.chrome, subtitle };
  return chartFixture(id, {}, serializeProject(project));
}

test('a personal chart starts without a record until the first agent save', async () => {
  const { store, record } = await fixture();
  await store.put(edit('First'));
  await store.put(edit('Second'));
  expect(await store.personParts(id)).toEqual({ status: 'none' });
  expect(existsSync(record)).toBe(false);
  await store.put(edit('Third'), { origin });
  expect(await store.personParts(id)).toEqual(empty);
});

test('an agent keeps the earlier title time and releases only the subtitle it changes', async () => {
  const { store, clock, chart, record } = await fixture();
  await store.put(edit('Draft'), { origin, expectedRevision: null });
  await store.put(edit('Mine', 'Personal'));
  clock.time = 200;
  await store.put(edit('Mine', 'Revised'), { origin, expectedRevision: 2 });
  expect(JSON.parse(await fs.readFile(record, 'utf8'))).toEqual({
    agentSave: await fs.readFile(chart, 'utf8'),
    held: { title: { at: 100, revision: 2 } },
    seen: {},
  });
  expect(await store.personParts(id)).toEqual(mine);
  await store.put(edit('Even better', 'Revised'));
  expect(await store.personParts(id)).toEqual(mine);
  await store.put(edit('Final', 'Revised'), { origin });
  expect(await store.personParts(id)).toEqual(empty);
});

test('continued typing leaves the record untouched and undo clears the first observation', async () => {
  const { store, clock, record } = await fixture();
  await store.put(edit('Draft'), { origin });
  await store.put(edit('Mine'));
  await fs.utimes(record, new Date(0), new Date(0));
  clock.time = 200;
  await store.put(edit('Mine again'));
  expect(await store.hold(() => store.personParts(id))).toEqual(mine);
  expect((await fs.stat(record)).mtimeMs).toBe(0);
  await store.put(edit('Draft'));
  expect(await store.personParts(id)).toEqual(empty);
  await store.put(edit('Mine'));
  expect(await store.personParts(id)).toEqual({
    status: 'known',
    parts: [{ part: 'title', at: 200, revision: 5 }],
  });
});

test('an unwritten agent change leaves the previous record intact', async () => {
  const { store, record } = await fixture({
    ...fs,
    rename: async (from, to) => {
      if (String(to).endsWith('.studio.json') && existsSync(to)) throw new Error('read only');
      await fs.rename(from, to);
    },
  });
  await store.put(edit('Draft'), { origin });
  const before = await fs.readFile(record, 'utf8');
  await expect(store.put(edit('Lost'), { origin })).rejects.toThrow('read only');
  expect(await fs.readFile(record, 'utf8')).toBe(before);
  expect(await store.personParts(id)).toEqual(empty);
});

test('the live comparison catches an edit between a read and a stale agent write', async () => {
  const { store, chart, record } = await fixture();
  await store.put(edit('Draft'), { origin });
  const read = await store.get(id);
  await fs.writeFile(chart, edit('New title').body);
  expect(await store.personParts(id)).toEqual(mine);
  const before = await fs.readFile(record, 'utf8');
  await expect(
    store.put(edit('Lost'), { expectedRevision: read?.meta.revision, origin }),
  ).rejects.toBeInstanceOf(StaleWriteError);
  expect(await fs.readFile(record, 'utf8')).toBe(before);
});

test('an edit saved while an agent is writing is kept, and refuses the agent', async () => {
  let edits = 0;
  let writing = false;
  const { store, chart } = await fixture({
    ...fs,
    readFile: reads(
      async () => {},
      async (path) => {
        // The first read after the agent asks is the revision check. The edit lands just after it.
        if (!writing || !path.endsWith('chart-1.studio.json') || edits++) return;
        await fs.writeFile(path, edit('Mine').body);
      },
    ),
  });
  const draft = await store.put(edit('Draft'), { origin });
  writing = true;
  const save = store.put(edit('Lost'), { expectedRevision: draft.revision, origin });
  await expect(save).rejects.toMatchObject({ current: { revision: 2, title: 'Mine' } });
  expect(await fs.readFile(chart, 'utf8')).toBe(edit('Mine').body);
  expect(await store.personParts(id)).toEqual(mine);
});

test('a time no date can hold makes the record unreadable', async () => {
  const { store, record } = await fixture();
  await store.put(edit('Draft'), { origin });
  const saved = JSON.parse(await fs.readFile(record, 'utf8'));
  await fs.writeFile(
    record,
    JSON.stringify({ ...saved, held: { title: { at: 1e20, revision: 1 } } }),
  );
  expect(await store.personParts(id)).toEqual({ status: 'unreadable' });
});

test('a checkout can remove a file and bring it back with a new edit', async () => {
  const { store, clock, chart } = await fixture();
  await store.put(edit('Draft'), { origin });
  await store.put(edit('Mine'));
  await fs.unlink(chart);
  expect(await store.get(id)).toBeNull();
  clock.time = 200;
  await fs.writeFile(chart, edit('Mine', 'Added on another branch').body);
  await store.changed('chart-1.studio.json');
  clock.time = 300;
  expect(await store.personParts(id)).toEqual({
    status: 'known',
    parts: [title, { part: 'subtitle', at: 200, revision: 4 }],
  });
});

test('a read dates an offline edit even before an agent asks about it', async () => {
  const { store, open, clock, chart, record } = await fixture();
  await store.put(edit('Draft'), { origin });
  await store.close();
  await fs.writeFile(chart, edit('Made offline').body);
  const reopened = await open();
  await reopened.get(id);
  expect(JSON.parse(await fs.readFile(record, 'utf8')).seen).toEqual({
    title: { at: 100, revision: 2 },
  });
  clock.time = 300;
  expect(await reopened.personParts(id)).toEqual(mine);
});

test('a differently capitalized id cannot read or replace another chart’s record', async () => {
  const { store } = await fixture();
  await store.put(edit('Draft'), { origin });
  await store.put(edit('Mine'));
  await expect(store.put(chartFixture('Chart-1'), { origin })).rejects.toBeInstanceOf(
    StaleWriteError,
  );
  expect(await store.personParts('Chart-1')).toEqual({ status: 'none' });
  expect(await store.personParts(id)).toEqual(mine);
});

test('older project text is migrated and unfamiliar names survive the next agent save', async () => {
  const { store, record } = await fixture();
  await store.put(edit('Draft'), { origin });
  const { format, spec, source, sourceKey, sourceFields } = titledChart('Draft');
  const agentSave = JSON.stringify({
    format,
    version: 1,
    preparation: {},
    spec,
    source,
    sourceKey,
    sourceFields,
  });
  const stamp = { at: 50, revision: 1 };
  await fs.writeFile(
    record,
    JSON.stringify({ agentSave, held: { future: stamp }, seen: { extra: stamp } }),
  );
  await store.put(edit('Mine'));
  expect(await store.personParts(id)).toEqual(mine);
  await store.put(edit('Final'), { origin });
  expect(JSON.parse(await fs.readFile(record, 'utf8'))).toEqual({
    agentSave: (await store.get(id))?.body,
    held: { future: stamp, extra: stamp },
    seen: {},
  });
});

test('a damaged chart leaves the record intact for when the chart is repaired', async () => {
  const { store, chart } = await fixture();
  await store.put(edit('Draft'), { origin });
  await fs.writeFile(chart, '{');
  expect(await store.personParts(id)).toEqual({ status: 'unreadable' });
  await fs.writeFile(chart, edit('Draft').body);
  expect(await store.personParts(id)).toEqual(empty);
});

test('a malformed record is logged once without its contents until an agent replaces it', async () => {
  const { store, record, logs } = await fixture();
  await store.put(edit('Draft'), { origin });
  await fs.writeFile(record, 'secret');
  expect(await store.personParts(id)).toEqual({ status: 'unreadable' });
  await store.put(edit('Mine'));
  expect(await store.personParts(id)).toEqual({ status: 'unreadable' });
  await store.put(edit('New draft'), { origin });
  expect(await store.personParts(id)).toEqual(empty);
  expect(logs).toEqual([
    {
      ...warning,
      errorClass: 'SyntaxError',
      msg: 'Could not read the record of personal edits.',
    },
  ]);
});

test('a read error is reported once and recovery uses the original record', async () => {
  let denied = false;
  const { store, logs } = await fixture({
    ...fs,
    readFile: reads(async (path) => {
      if (denied && path.endsWith('person-parts/chart-1.json'))
        throw Object.assign(new Error('private'), { code: 'EACCES' });
    }),
  });
  await store.put(edit('Draft'), { origin });
  denied = true;
  expect(await store.personParts(id)).toEqual({ status: 'unreadable' });
  expect(await store.personParts(id)).toEqual({ status: 'unreadable' });
  denied = false;
  expect(await store.personParts(id)).toEqual(empty);
  expect(logs).toEqual([
    {
      ...warning,
      causeCode: 'EACCES',
      msg: 'Could not read the record of personal edits.',
    },
  ]);
});

test('a record write failure is logged without failing the saved chart', async () => {
  const { store, logs } = await fixture({
    ...fs,
    rename: async (from, to) => {
      if (String(to).endsWith('person-parts/chart-1.json')) throw new Error('private');
      await fs.rename(from, to);
    },
  });
  const saved = await store.put(edit('Draft'), { origin });
  expect(await store.getMeta(id)).toEqual(saved);
  expect(logs).toEqual([
    {
      ...warning,
      msg: 'Could not save the record of personal edits.',
    },
  ]);
});
