import { strToU8, type Zippable, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { importProjectFiles } from '../charts/import-projects';
import { serializeProject } from '../core/project';
import { revenueSpec } from '../patterns';
import { createMemoryStore } from '../store/memory-store';
import { chartFixture, titledChart } from '../test/chart-fixtures';
import { v1Fixture } from './v1-fixtures';

const MIB = 1024 * 1024;
const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_HEADER_SIG = 0x02014b50;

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
      [{ name: 'plain-line.json', bytes: strToU8(JSON.stringify(revenueSpec)) }],
      4_000,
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
    const result = await importProjectFiles(store, [{ name: 'huge.zip', bytes: archive }], 6_000);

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
    const result = await importProjectFiles(store, files, 7_000);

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
    );

    expect(result.created.map((meta) => meta.title)).toEqual(['Safe chart']);
    const [{ id }] = result.created;
    expect(id).not.toBe('valid-chart');
    expect(id).not.toBe('valid-chart.studio.json');
    expect(id).not.toMatch(/[/\\.]|\.\./);
    expect((await store.list()).map((meta) => meta.title)).toEqual(['Safe chart']);
  });
});
