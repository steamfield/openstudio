import { serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { v1Fixture } from '@openstudio/core/test/fixtures/v1-fixtures';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import 'fake-indexeddb/auto';
import { strToU8, type Zippable, zipSync } from 'fflate';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { importProjectFiles } from './import-projects';
import { withUnknownCompression } from './import-projects.test-support';
import { announceLibraryChange, onLibraryChange } from './library-events';

const MIB = 1024 * 1024;
const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const UNSAFE_PATH = 'Archive entry path is not allowed.';

/**
 * Builds a small deflate-compressed zip whose entry headers declare `declaredSize` bytes
 * without allocating multi-megabyte buffers in the test.
 */
function zipWithDeclaredSize(
  entries: Record<string, Uint8Array>,
  declaredSize: number,
): Uint8Array {
  const compressed: Zippable = Object.fromEntries(
    Object.entries(entries).map(([name, bytes]) => [name, [bytes, { level: 6 }]]),
  );
  const zip = zipSync(compressed);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let offset = 0; offset <= zip.length - 28; offset++) {
    const sig = view.getUint32(offset, true);
    if (sig === LOCAL_FILE_HEADER_SIG) view.setUint32(offset + 22, declaredSize, true);
    else if (sig === CENTRAL_DIR_HEADER_SIG) view.setUint32(offset + 24, declaredSize, true);
  }
  return zip;
}

function projectBytes(title: string): Uint8Array {
  return strToU8(serializeProject(titledChart(title)));
}

/** Rewrites every occurrence of `from` in the archive bytes, headers included, to `to`. */
function renameEntries(zip: Uint8Array, from: string, to: string): Uint8Array {
  const source = strToU8(from);
  const target = strToU8(to);
  const renamed = zip.slice();
  for (let offset = 0; offset <= renamed.length - source.length; offset++) {
    if (source.every((byte, index) => renamed[offset + index] === byte)) {
      renamed.set(target, offset);
    }
  }
  return renamed;
}

describe('importProjectFiles', () => {
  it('imports three project files as three charts and upgrades version 1 files', async () => {
    const store = createMemoryStore();
    const filteredV1 = v1Fixture('filtered');
    const result = await importProjectFiles(
      store,
      [
        { name: 'first.studio.json', bytes: projectBytes('First import') },
        { name: 'second.studio.json', bytes: projectBytes('Second import') },
        { name: 'legacy-filtered.studio.json', bytes: strToU8(filteredV1.text) },
      ],
      1_000,
      { kind: 'browser' },
    );

    expect(result.failed).toEqual([]);
    expect(result.created.map((meta) => meta.title)).toEqual([
      'First import',
      'Second import',
      'Amazon pulls away from its peers',
    ]);
    expect(new Set(result.created.map((meta) => meta.id)).size).toBe(3);

    const upgraded = await store.get(result.created[2].id);
    expect(upgraded?.meta.formatVersion).toBe(2);
    const parsed = JSON.parse(upgraded!.body);
    expect(parsed.version).toBe(2);
    expect(parsed.recipe).toEqual([
      {
        id: 'v1-filter',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: 'company', op: 'equals', value: 'Amazon' }],
      },
    ]);
    expect(await store.list()).toHaveLength(3);
  });

  it('restores a backup zip as new charts without overwriting existing ids', async () => {
    const store = createMemoryStore();
    const existing = chartFixture('existing-1234', { title: 'Original' });
    await store.put(existing);

    const archive = zipSync({
      'original-existing.studio.json': projectBytes('Restored original'),
      'second-abcdef12.studio.json': projectBytes('Restored second'),
    });
    const result = await importProjectFiles(
      store,
      [{ name: 'openstudio-backup-2026-11-28.zip', bytes: archive }],
      2_000,
      { kind: 'browser' },
    );

    expect(result.failed).toEqual([]);
    expect(result.created.map((meta) => meta.title).sort()).toEqual([
      'Restored original',
      'Restored second',
    ]);
    for (const meta of result.created) expect(meta.id).not.toBe('existing-1234');

    const storedOriginal = await store.get('existing-1234');
    expect(storedOriginal?.meta.title).toBe('Original');
    expect(storedOriginal?.meta.revision).toBe(1);
    expect(await store.list()).toHaveLength(3);
  });

  it('reports a malformed file by name while importing the remaining files', async () => {
    const store = createMemoryStore();
    const result = await importProjectFiles(
      store,
      [
        { name: 'good-one.studio.json', bytes: projectBytes('Good one') },
        { name: 'broken.studio.json', bytes: strToU8('{ not valid json') },
        { name: 'good-two.studio.json', bytes: projectBytes('Good two') },
      ],
      3_000,
      { kind: 'browser' },
    );

    expect(result.created.map((meta) => meta.title)).toEqual(['Good one', 'Good two']);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].name).toBe('broken.studio.json');
    expect(result.failed[0].reason.length).toBeGreaterThan(0);
    expect(await store.list()).toHaveLength(2);
  });

  it('imports a plain OpenChart spec with a derived chartType', async () => {
    const store = createMemoryStore();
    const result = await importProjectFiles(
      store,
      // Historical raw OpenChart sample exercises the non-project JSON import format.
      [{ name: 'plain-line.json', bytes: strToU8(JSON.stringify(revenueSpec)) }],
      4_000,
      { kind: 'browser' },
    );

    expect(result.failed).toEqual([]);
    expect(result.created).toHaveLength(1);
    expect(result.created[0].typeLabel).toBe('Line chart');
    const saved = await store.get(result.created[0].id);
    expect(JSON.parse(saved!.body)).toMatchObject({ version: 2, chartType: 'line' });
  });

  it('refuses a zip entry whose declared size exceeds 20 MB', async () => {
    const store = createMemoryStore();
    const archive = zipWithDeclaredSize(
      { 'oversized.studio.json': projectBytes('Too large') },
      20 * MIB + 1,
    );
    const result = await importProjectFiles(
      store,
      [{ name: 'oversized.zip', bytes: archive }],
      5_000,
      { kind: 'browser' },
    );

    expect(result.created).toEqual([]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].reason).toMatch(/20\s*MB/i);
    expect(await store.list()).toEqual([]);
  });

  it('refuses a zip whose combined declared size exceeds 100 MB', async () => {
    const store = createMemoryStore();
    const entries: Record<string, Uint8Array> = {};
    for (let index = 1; index <= 6; index++) {
      entries[`chart-${index}.studio.json`] = projectBytes(`Chart ${index}`);
    }
    const archive = zipWithDeclaredSize(entries, 18 * MIB);
    const result = await importProjectFiles(store, [{ name: 'huge.zip', bytes: archive }], 6_000, {
      kind: 'browser',
    });

    expect(result.created.length).toBeLessThan(6);
    expect(result.failed.length).toBeGreaterThan(0);
    expect(result.failed.some((entry) => /100\s*MB/i.test(entry.reason))).toBe(true);
    expect(await store.list()).toHaveLength(result.created.length);
  });

  it('refuses an import exceeding 500 files with the limit in the reason', async () => {
    const store = createMemoryStore();
    const sharedBytes = projectBytes('Repeated');
    const files = Array.from({ length: 501 }, (_, index) => ({
      name: `chart-${index + 1}.studio.json`,
      bytes: sharedBytes,
    }));
    const result = await importProjectFiles(store, files, 7_000, { kind: 'browser' });

    expect(result.created).toEqual([]);
    expect(result.failed.length).toBeGreaterThan(0);
    expect(result.failed.some((entry) => /500/.test(entry.reason))).toBe(true);
    expect(await store.list()).toEqual([]);
  });

  it('skips or reports unsafe and metadata zip entries and never uses entry names as ids', async () => {
    const store = createMemoryStore();
    const archive = zipSync({
      'valid-chart.studio.json': projectBytes('Safe chart'),
      '../escape.studio.json': projectBytes('Escaped'),
      '/absolute.studio.json': projectBytes('Absolute'),
      'nested\\backslash.studio.json': projectBytes('Backslash'),
      'folder/': new Uint8Array(0),
      '__MACOSX/valid-chart.studio.json': projectBytes('Mac metadata'),
      '._valid-chart.studio.json': projectBytes('AppleDouble'),
    });
    const result = await importProjectFiles(
      store,
      [{ name: 'mixed-safety.zip', bytes: archive }],
      8_000,
      { kind: 'browser' },
    );

    expect(result.created.map((meta) => meta.title)).toEqual(['Safe chart']);
    expect(result.failed).toEqual([
      { name: '../escape.studio.json', reason: UNSAFE_PATH },
      { name: '/absolute.studio.json', reason: UNSAFE_PATH },
      { name: 'nested\\backslash.studio.json', reason: UNSAFE_PATH },
    ]);
    const [{ id }] = result.created;
    expect(id).not.toBe('valid-chart');
    expect(id).not.toBe('valid-chart.studio.json');
    expect(id).not.toMatch(/[/\\.]|\.\./);
    expect((await store.list()).map((meta) => meta.title)).toEqual(['Safe chart']);
  });

  it('restores readable entries around a broken entry and imports the next zip', async () => {
    const store = createMemoryStore();
    const broken = withUnknownCompression(
      zipSync({
        'read-first.studio.json': projectBytes('Read before the break'),
        '../refused.studio.json': projectBytes('Refused before the break'),
        'breaks.studio.json': projectBytes('Unreadable entry'),
        'last.studio.json': projectBytes('Read after the break'),
      }),
      'breaks.studio.json',
    );
    const after = zipSync({ 'after.studio.json': projectBytes('After the broken zip') });
    const result = await importProjectFiles(
      store,
      [
        { name: 'broken.zip', bytes: broken },
        { name: 'after.zip', bytes: after },
      ],
      9_000,
      { kind: 'browser' },
    );

    expect(result.failed).toEqual([
      { name: '../refused.studio.json', reason: UNSAFE_PATH },
      { name: 'breaks.studio.json', reason: 'This file could not be read from the zip archive.' },
    ]);
    expect(result.created.map((meta) => meta.title)).toEqual([
      'Read before the break',
      'Read after the break',
      'After the broken zip',
    ]);
    expect((await store.list()).map((meta) => meta.title).sort()).toEqual([
      'After the broken zip',
      'Read after the break',
      'Read before the break',
    ]);
  });

  it('keeps charts and themes after a broken deflate stream and names an unreadable zip', async () => {
    const theme = { name: 'themes/night.theme.json', bytes: strToU8('{}') };
    const bytes = zipSync({
      'broken.studio.json': projectBytes('Unreadable'),
      'intact.studio.json': projectBytes('Intact'),
      [theme.name]: theme.bytes,
    });
    // The first block type (bits 1 and 2) is reserved, even though the directory is intact.
    const header = new DataView(bytes.buffer, bytes.byteOffset);
    const start = 30 + header.getUint16(26, true) + header.getUint16(28, true);
    bytes[start] |= 6;
    const result = await importProjectFiles(
      createMemoryStore(),
      [
        { name: 'backup.zip', bytes },
        { name: 'not-a-zip.zip', bytes: strToU8('not a zip') },
      ],
      9_000,
      { kind: 'browser' },
    );
    expect(result.created.map(({ title }) => title)).toEqual(['Intact']);
    expect(result.themeEntries).toEqual([theme]);
    expect(result.failed).toEqual([
      { name: 'broken.studio.json', reason: 'This file could not be read from the zip archive.' },
      { name: 'not-a-zip.zip', reason: 'This zip archive could not be read.' },
    ]);
  });

  it('announces a whole import to other tabs once', async () => {
    const heard: string[] = [];
    const stop = onLibraryChange((changedId) => heard.push(changedId));
    onTestFinished(stop);
    const result = await importProjectFiles(
      createMemoryStore(),
      ['First', 'Second', 'Third'].map((title) => ({
        name: `${title}.studio.json`,
        bytes: projectBytes(title),
      })),
      10_000,
      { kind: 'browser' },
    );
    expect(result.created).toHaveLength(3);
    // Announced after the import, so it arrives after anything the import posted.
    announceLibraryChange('after-import');

    await expect.poll(() => heard.at(-1)).toBe('after-import');
    expect(heard).toEqual([result.created[0].id, 'after-import']);
  });
});

it('returns theme entries from archives and loose files without treating them as projects', async () => {
  const theme = { name: 'themes/herald.theme.json', bytes: strToU8('{}') };
  const defaults = { name: 'themes/default.json', bytes: strToU8('{}') };
  const raw = { name: 'themes/broken.raw.json', bytes: strToU8('{') };
  const loose = { name: 'loose.theme.json', bytes: strToU8('{}') };
  const result = await importProjectFiles(
    createMemoryStore(),
    [
      {
        name: 'backup.zip',
        bytes: zipSync(
          Object.fromEntries([theme, defaults, raw].map(({ name, bytes }) => [name, bytes])),
        ),
      },
      loose,
    ],
    100,
    { kind: 'browser' },
  );
  expect(result).toEqual({ created: [], failed: [], themeEntries: [theme, defaults, raw, loose] });
});

it('a chart-store stop reports both zip entries and still returns the second zip’s themes', async () => {
  const { store } = await openStore(new IDBFactory());
  const original = IDBObjectStore.prototype.put;
  const writes = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'bodies')
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
    return original.call(this, value, key);
  });
  onTestFinished(() => writes.mockRestore());
  const theme = { name: 'themes/herald.theme.json', bytes: strToU8('{}') };
  const result = await importProjectFiles(
    store,
    [
      { name: 'first.zip', bytes: zipSync({ 'first.studio.json': projectBytes('First') }) },
      {
        name: 'second.zip',
        bytes: zipSync({ 'second.studio.json': projectBytes('Second'), [theme.name]: theme.bytes }),
      },
    ],
    100,
    { kind: 'browser' },
  );
  expect(result).toEqual({
    created: [],
    failed: [
      { name: 'first.studio.json', reason: 'This browser is out of space.' },
      { name: 'second.studio.json', reason: 'This browser is out of space.' },
    ],
    themeEntries: [theme],
  });
  expect(await store.list()).toEqual([]);
});

describe('invalid file text, duplicate archive names and existing charts', () => {
  it('reports bytes that are not UTF-8 text and imports the file after it', async () => {
    const store = createMemoryStore();

    const result = await importProjectFiles(
      store,
      [
        { name: 'binary.studio.json', bytes: new Uint8Array([0xff, 0xfe, 0x00]) },
        { name: 'good.studio.json', bytes: projectBytes('Good') },
      ],
      1_000,
      { kind: 'browser' },
    );

    expect(result.failed).toEqual([
      { name: 'binary.studio.json', reason: 'File is not valid UTF-8 text.' },
    ]);
    expect(result.created.map((meta) => meta.title)).toEqual(['Good']);
  });

  it('reports a zip entry name that appears twice instead of dropping a chart silently', async () => {
    const store = createMemoryStore();
    const distinct = zipSync({
      'first.studio.json': projectBytes('First copy'),
      'other.studio.json': projectBytes('Second copy'),
    });
    const archive = renameEntries(distinct, 'other.studio.json', 'first.studio.json');

    const result = await importProjectFiles(store, [{ name: 'dupes.zip', bytes: archive }], 1_000, {
      kind: 'browser',
    });

    expect(result.created.map((meta) => meta.title)).toEqual(['First copy']);
    expect(result.failed).toEqual([
      { name: 'first.studio.json', reason: 'Archive holds this name more than once.' },
    ]);
    expect((await store.list()).map((meta) => meta.title)).toEqual(['First copy']);
  });

  it('imports a file matching an existing chart as a new chart and leaves the existing record unchanged', async () => {
    const store = createMemoryStore();
    const existing = chartFixture('existing-1234', { title: 'Revenue' });
    await store.put(existing);
    const before = await store.get('existing-1234');

    const result = await importProjectFiles(
      store,
      [{ name: 'revenue.studio.json', bytes: strToU8(existing.body) }],
      2_000,
      { kind: 'browser' },
    );

    expect(result.failed).toEqual([]);
    expect(result.created).toHaveLength(1);
    expect(result.created[0].id).not.toBe('existing-1234');
    const after = await store.get('existing-1234');
    expect(after?.body).toBe(before?.body);
    expect(after?.meta).toEqual(before?.meta);
    expect((await store.list()).map((meta) => meta.id).sort()).toEqual(
      [result.created[0].id, 'existing-1234'].sort(),
    );
  });
});
