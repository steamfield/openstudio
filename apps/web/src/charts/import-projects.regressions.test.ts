import { serializeProject } from '@openstudio/core/project';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { importProjectFiles } from './import-projects';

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

describe('importProjectFiles regressions', () => {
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
