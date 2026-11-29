import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { backupName, backupZip } from '../charts/backup';
import { chartFixture } from '../test/chart-fixtures';

describe('backup', () => {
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

    const entries = unzipSync(backupZip([ok, damaged, newer, deleted]));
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

    const entries = unzipSync(backupZip([first, second]));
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

    const entries = unzipSync(backupZip([longChart, nonAscii]));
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
});
