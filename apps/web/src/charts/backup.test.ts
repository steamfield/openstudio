import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartRecord } from '@openstudio/library/types';
import { strFromU8, strToU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { backupName, backupZips } from './backup';
import { importProjectFiles } from './import-projects';

const MIB = 1024 * 1024;
const BACKUP_DAY = Date.UTC(2026, 10, 28, 12, 0, 0);

function onlyArchive(records: ChartRecord[]): Uint8Array {
  const [archive, ...rest] = backupZips(records);
  expect(rest).toEqual([]);
  return archive;
}

/** A readable chart whose body is padded with trailing spaces to exactly `bytes` bytes. */
function paddedChart(index: number, bytes: number): ChartRecord {
  const plain = chartFixture(`padded-${index}`, { title: `Padded ${index}` });
  const body = plain.body + ' '.repeat(bytes - new TextEncoder().encode(plain.body).length);
  return chartFixture(`padded-${index}`, { title: `Padded ${index}` }, body);
}

/** Splits `records` into a backup, then imports every archive in one selection. */
async function restoreBackup(records: ChartRecord[]) {
  const archives = backupZips(records);
  const store = createMemoryStore();
  const files = archives.map((bytes, index) => ({
    name: backupName(BACKUP_DAY, index + 1),
    bytes,
  }));
  const result = await importProjectFiles(store, files, 9_000, { kind: 'browser' });
  return { entryCounts: archives.map(entryCount), result, stored: await store.list() };
}

/** Counts an archive's entries from its directory, without inflating them. */
function entryCount(archive: Uint8Array): number {
  let count = 0;
  unzipSync(archive, {
    filter() {
      count++;
      return false;
    },
  });
  return count;
}

function titlesOf(charts: { title: string }[]): string[] {
  return charts.map(({ title }) => title).sort();
}

describe('backup', () => {
  // Writing and restoring 501 charts runs past the 5 s default on a slow CI runner.
  it(
    'splits 501 charts at 500 entries, and importing both archives restores every chart',
    {
      timeout: 30_000,
    },
    async () => {
      const records = Array.from({ length: 501 }, (_, index) =>
        chartFixture(`chart-${index}`, { title: `Chart ${index}` }),
      );
      const { entryCounts, result, stored } = await restoreBackup(records);
      expect(entryCounts).toEqual([500, 1]);
      expect(result.failed).toEqual([]);
      expect(titlesOf(result.created)).toEqual(titlesOf(records.map(({ meta }) => meta)));
      expect(stored).toHaveLength(501);
    },
  );

  // Zipping and reading back 100 MB takes about 1.5 s alone and up to 6 s beside the rest of
  // the suite, so this case gets its own timeout.
  it(
    'fills an archive to exactly 100 MB, moves the next chart to a second one, and restores all',
    {
      timeout: 30_000,
    },
    async () => {
      const largest = MAX_PROJECT_BYTES;
      const records = [
        ...Array.from({ length: 5 }, (_, index) => paddedChart(index, largest)),
        paddedChart(5, 100 * MIB - 5 * largest),
        chartFixture('after-limit', { title: 'After the limit' }),
      ];
      const { entryCounts, result, stored } = await restoreBackup(records);
      expect(entryCounts).toEqual([6, 1]);
      expect(result.failed).toEqual([]);
      expect(titlesOf(result.created)).toEqual(titlesOf(records.map(({ meta }) => meta)));
      expect(stored).toHaveLength(7);
    },
  );

  it('writes .studio.json for ok charts, .raw.json for damaged and newer charts, and excludes deleted charts', () => {
    const ok = chartFixture('12345678-aaaa-bbbb-cccc-000000000001', {
      title: 'Unemployment rate',
      status: 'ok',
    });
    const damaged = chartFixture(
      'abcdef12-0000-0000-0000-000000000002',
      {
        title: 'School enrollment',
        status: 'damaged',
        statusReason: "This chart's file is damaged and cannot be opened here.",
        formatVersion: null,
      },
      '  { unreadable\r\nsecond line\n',
    );
    const newer = chartFixture(
      '99887766-0000-0000-0000-000000000003',
      {
        title: 'Future chart',
        status: 'newer',
        statusReason: 'Saved by OpenStudio 9.0.0. Update this install to open it.',
        formatVersion: 9,
      },
      '{"format":"openchart-studio","version":9}\r\n',
    );
    const deleted = chartFixture('deadbeef-0000-0000-0000-000000000004', {
      title: 'Deleted chart',
      status: 'ok',
      deletedAt: 500,
    });

    const entries = unzipSync(onlyArchive([ok, damaged, newer, deleted]));
    expect(Object.keys(entries).sort()).toEqual([
      'future-chart-99887766.raw.json',
      'school-enrollment-abcdef12.raw.json',
      'unemployment-rate-12345678.studio.json',
    ]);
    expect(strFromU8(entries['unemployment-rate-12345678.studio.json'])).toBe(ok.body);
    expect(strFromU8(entries['school-enrollment-abcdef12.raw.json'])).toBe(damaged.body);
    expect(strFromU8(entries['future-chart-99887766.raw.json'])).toBe(newer.body);
  });

  it('produces unique entry names when two charts share the same slug and 8-character id prefix', () => {
    const first = chartFixture('samepref-1111', { title: 'Revenue' });
    const second = chartFixture('samepref-2222', { title: 'Revenue' }, `${first.body}\n`);

    const entries = unzipSync(onlyArchive([first, second]));
    const names = Object.keys(entries);
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
    for (const name of names) {
      expect(name).toMatch(/^revenue-samepref.*\.studio\.json$/);
    }
    expect(names.map((name) => strFromU8(entries[name])).sort()).toEqual(
      [first.body, second.body].sort(),
    );
  });

  it('caps ASCII slugs at 60 characters and uses chart for all-non-ASCII titles', () => {
    const longTitle = `${'Quarterly Revenue Comparison '.repeat(4)}— 2026!`;
    const longChart = chartFixture('abcd1234-xxxx', { title: longTitle });
    const nonAscii = chartFixture('ef567890-xxxx', { title: '日本語のグラフ 🚀' });

    const entries = unzipSync(onlyArchive([longChart, nonAscii]));
    const names = Object.keys(entries).sort();
    expect(names).toHaveLength(2);
    expect(names).toContain('chart-ef567890.studio.json');

    const longName = names.find((name) => name !== 'chart-ef567890.studio.json')!;
    const suffix = '-abcd1234.studio.json';
    expect(longName.endsWith(suffix)).toBe(true);
    const slug = longName.slice(0, -suffix.length);
    expect(slug.length).toBeGreaterThan(0);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug).toMatch(/^[a-z0-9-]+$/);
  });

  it('formats the archive name as openstudio-backup-YYYY-MM-DD.zip', () => {
    expect(backupName(Date.UTC(2026, 10, 28, 12, 0, 0))).toBe('openstudio-backup-2026-11-28.zip');
    expect(backupName(Date.UTC(2026, 0, 5, 12, 0, 0))).toBe('openstudio-backup-2026-01-05.zip');
  });

  it('names the archives after the first with their part number', () => {
    expect(backupName(BACKUP_DAY, 1)).toBe('openstudio-backup-2026-11-28.zip');
    expect(backupName(BACKUP_DAY, 2)).toBe('openstudio-backup-2026-11-28-part-2.zip');
    expect(() => backupName(BACKUP_DAY, 0)).toThrow(RangeError);
  });
});

it('places theme entries before charts and splits at the same import limits', () => {
  const theme = { name: 'themes/herald.theme.json', bytes: strToU8('{}') };
  const defaults = { name: 'themes/default.json', bytes: strToU8('{}') };
  const chart = chartFixture('12345678', { title: 'Chart' });
  expect(
    backupZips([chart], [theme, defaults]).map((bytes) => Object.keys(unzipSync(bytes))),
  ).toEqual([['themes/herald.theme.json', 'themes/default.json', 'chart-12345678.studio.json']]);
  const extras = Array.from({ length: 500 }, (_, i) => ({
    name: `themes/${i}.theme.json`,
    bytes: strToU8('{}'),
  }));
  expect(
    backupZips([], [...extras, defaults]).map((bytes) => Object.keys(unzipSync(bytes))),
  ).toEqual([extras.map(({ name }) => name), [defaults.name]]);
});
