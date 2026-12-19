import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import { StoreUnavailableError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartRecord } from '@openstudio/library/types';
import { strFromU8, strToU8, unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { backupName, backupSelection, backupZips, selectionName } from './backup';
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
async function restoreBackup(records: ChartRecord[], projects: LibraryProject[] = []) {
  const archives = backupZips(records, [], projects);
  const store = createMemoryStore();
  const files = archives.map((bytes, index) => ({
    name: backupName(BACKUP_DAY, index + 1),
    bytes,
  }));
  const result = await importProjectFiles(store, files, 9_000, { kind: 'browser' });
  return {
    archives,
    entryCounts: archives.map(entryCount),
    result,
    stored: await store.list(),
    projects: await store.projects.list(),
  };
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
  it('splits 501 charts at 500 entries, and importing both archives restores every chart', {
    timeout: 30_000,
  }, async () => {
    const records = Array.from({ length: 501 }, (_, index) =>
      chartFixture(`chart-${index}`, { title: `Chart ${index}` }),
    );
    const { entryCounts, result, stored } = await restoreBackup(records);
    expect(entryCounts).toEqual([500, 1]);
    expect(result.failed).toEqual([]);
    expect(titlesOf(result.created)).toEqual(titlesOf(records.map(({ meta }) => meta)));
    expect(stored).toHaveLength(501);
  });

  // Zipping and reading back 100 MB takes about 1.5 s alone and up to 6 s beside the rest of
  // the suite, so this case gets its own timeout.
  it('fills an archive to exactly 100 MB, moves the next chart to a second one, and restores all', {
    timeout: 30_000,
  }, async () => {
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
  });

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

const SCHOOLS: LibraryProject = {
  id: 'p-schools',
  name: 'Schools',
  note: 'Due Friday',
  archived: false,
  createdAt: 1,
  createdBy: { id: 'u-ada', name: 'Ada' },
  visibility: 'workspace',
};
const BUDGETS: LibraryProject = { ...SCHOOLS, id: 'p-budgets', name: 'Budgets', note: '' };
const ARCHIVED: LibraryProject = { ...SCHOOLS, id: 'p-old', name: 'Old story', archived: true };

function filed(record: ChartRecord, projectId: string): ChartRecord {
  return { ...record, meta: { ...record.meta, projectId } };
}

function filingOf(archive: Uint8Array): unknown {
  const entry = unzipSync(archive)['projects.json'];
  return entry && JSON.parse(strFromU8(entry));
}

describe('project filing in backups', () => {
  it('writes projects.json with each entry’s project, examples, raw entries and empty projects, without creators', () => {
    const records = [
      filed(chartFixture('aaaa1111', { title: 'Enrollment' }), SCHOOLS.id),
      filed(chartFixture('bbbb2222', { title: 'Sample' }), EXAMPLES_ID),
      filed(
        chartFixture('cccc3333', { title: 'Broken', status: 'damaged' }, '{ broken'),
        SCHOOLS.id,
      ),
      chartFixture('dddd4444', { title: 'Loose' }),
      filed(chartFixture('eeee5555', { title: 'Gone', deletedAt: 9 }), BUDGETS.id),
    ];
    const [archive, ...rest] = backupZips(records, [], [SCHOOLS, BUDGETS, ARCHIVED]);
    expect(rest).toEqual([]);
    expect(Object.keys(unzipSync(archive)).sort()).toEqual([
      'broken-cccc3333.raw.json',
      'enrollment-aaaa1111.studio.json',
      'loose-dddd4444.studio.json',
      'projects.json',
      'sample-bbbb2222.studio.json',
    ]);
    expect(filingOf(archive)).toEqual({
      format: 'openstudio-projects',
      version: 1,
      projects: [
        { id: 'p-budgets', name: 'Budgets', note: '', archived: false },
        { id: 'p-old', name: 'Old story', note: 'Due Friday', archived: true },
        { id: 'p-schools', name: 'Schools', note: 'Due Friday', archived: false },
      ],
      assignments: {
        'enrollment-aaaa1111.studio.json': 'p-schools',
        'sample-bbbb2222.studio.json': EXAMPLES_ID,
        'broken-cccc3333.raw.json': 'p-schools',
      },
    });
  });

  it('writes no projects.json for a library with no projects or filed charts', () => {
    const records = [chartFixture('aaaa1111', { title: 'Enrollment' })];
    expect(backupZips(records, [], []).map(filingOf)).toEqual([undefined]);
  });

  // Writing and restoring 501 charts runs past the 5 s default on a slow CI runner.
  it('counts each part’s projects.json toward 500 files and files both parts into one project', {
    timeout: 30_000,
  }, async () => {
    const records = Array.from({ length: 501 }, (_, index) =>
      filed(chartFixture(`chart-${index}`, { title: `Chart ${index}` }), SCHOOLS.id),
    );
    const { archives, entryCounts, result, stored, projects } = await restoreBackup(records, [
      SCHOOLS,
    ]);
    expect(entryCounts).toEqual([500, 3]);
    expect(archives.map((archive) => Object.keys(filingOf(archive) as object))).toEqual([
      ['format', 'version', 'projects', 'assignments'],
      ['format', 'version', 'projects', 'assignments'],
    ]);
    const second = filingOf(archives[1]) as { assignments: object };
    expect(Object.keys(second.assignments).sort()).toEqual([
      'chart-499-chart-49.studio.json',
      'chart-500-chart-50.studio.json',
    ]);
    expect(result.failed).toEqual([]);
    expect(projects.map(({ name }) => name)).toEqual(['Schools']);
    expect(stored.filter(({ projectId }) => projectId === projects[0].id)).toHaveLength(501);
  });

  // Zipping and reading back 100 MB takes several seconds beside the rest of the suite.
  it('counts projects.json toward the 100 MB limit, moving the last filed chart to a second part', {
    timeout: 30_000,
  }, async () => {
    const largest = MAX_PROJECT_BYTES;
    const records = [
      ...Array.from({ length: 5 }, (_, index) => paddedChart(index, largest)),
      paddedChart(5, 100 * MIB - 5 * largest),
    ].map((record) => filed(record, SCHOOLS.id));
    const { archives, entryCounts, result, stored } = await restoreBackup(records, [SCHOOLS]);
    expect(entryCounts).toEqual([6, 2]);
    for (const archive of archives) {
      const bytes = Object.values(unzipSync(archive)).reduce((sum, e) => sum + e.byteLength, 0);
      expect(bytes).toBeLessThanOrEqual(100 * MIB);
    }
    expect([result.failed, stored.map(({ projectId }) => projectId !== undefined)]).toEqual([
      [],
      [true, true, true, true, true, true],
    ]);
  });
});

describe('downloads of chosen charts', () => {
  it('backs up only the chosen charts, a chosen chart in Trash included, with only their projects', async () => {
    const store = createMemoryStore();
    const schools = await store.projects.create({ name: 'Schools', note: 'Due Friday' });
    const budgets = await store.projects.create({ name: 'Budgets' });
    await store.projects.create({ name: 'Empty' });
    const chosen = await store.put(chartFixture('aaaa1111', { title: 'Enrollment' }));
    const trashed = await store.put(chartFixture('bbbb2222', { title: 'Spending' }));
    const unrelated = await store.put(chartFixture('cccc3333', { title: 'Unrelated' }));
    await store.projects.move(chosen.id, schools.id);
    await store.projects.move(trashed.id, budgets.id);
    await store.projects.move(unrelated.id, schools.id);
    await store.delete(trashed.id, 50);
    const vanished = chartFixture('dddd4444', { title: 'Purged elsewhere' }).meta;

    const { archives, missing } = await backupSelection(store, [chosen, trashed, vanished]);

    expect(missing).toEqual(['Purged elsewhere']);
    expect(archives.map((archive) => Object.keys(unzipSync(archive)).sort())).toEqual([
      ['enrollment-aaaa1111.studio.json', 'projects.json', 'spending-bbbb2222.studio.json'],
    ]);
    expect(filingOf(archives[0])).toEqual({
      format: 'openstudio-projects',
      version: 1,
      projects: [
        { id: schools.id, name: 'Schools', note: 'Due Friday', archived: false },
        { id: budgets.id, name: 'Budgets', note: '', archived: false },
      ],
      assignments: {
        'enrollment-aaaa1111.studio.json': schools.id,
        'spending-bbbb2222.studio.json': budgets.id,
      },
    });
  });

  it('backs up unfiled charts without reading the projects', async () => {
    const store = createMemoryStore();
    const chart = await store.put(chartFixture('aaaa1111', { title: 'Enrollment' }));
    vi.spyOn(store.projects, 'list').mockRejectedValue(new StoreUnavailableError('Offline.'));
    const { archives, missing } = await backupSelection(store, [chart]);
    expect([missing, archives.map((archive) => Object.keys(unzipSync(archive)))]).toEqual([
      [],
      [['enrollment-aaaa1111.studio.json']],
    ]);
  });

  it('names a download after the project, or openstudio-charts without a name', () => {
    expect(selectionName('Texas schools!', BACKUP_DAY)).toBe('texas-schools-2026-11-28.zip');
    expect(selectionName(undefined, BACKUP_DAY, 2)).toBe('openstudio-charts-2026-11-28-part-2.zip');
    expect(() => selectionName('Texas', BACKUP_DAY, 0)).toThrow(RangeError);
  });
});
