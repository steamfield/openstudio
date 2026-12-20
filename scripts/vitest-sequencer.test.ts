/** Duration-balanced Vitest shards: run with `bun test scripts/vitest-sequencer.test.ts`. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { durationsFromReports, parseReport } from './refresh-vitest-durations';
import { browserCacheDir } from './vitest-browser-memory';
import {
  DURATIONS_PATH,
  filesForPass,
  loadDurations,
  partitionByDuration,
  type RecordedDurations,
  type ShardableSpec,
} from './vitest-sequencer';

const ROOT = '/repo';

/** A test file as Vitest hands it to the sequencer, at `path` under ROOT. */
function spec(project: string, path: string): ShardableSpec {
  return { project: { name: project }, moduleId: join(ROOT, path), pool: 'threads' };
}

/** Each shard as `project path` labels, so a failure shows which file went where. */
function labels(shards: ShardableSpec[][]): string[][] {
  return shards.map((shard) =>
    shard.map((item) => `${item.project.name} ${item.moduleId.slice(ROOT.length + 1)}`),
  );
}

/** The same specs in reverse order, as a CI job's file walk might return them. */
function reversed<T>(items: readonly T[]): T[] {
  return [...items].reverse();
}

let scratch: string;

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'vitest-sequencer-'));
});

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe('shared runner cache directories', () => {
  const original = process.env.OPENSTUDIO_VITEST_SLOT;
  afterEach(() => {
    if (original === undefined) delete process.env.OPENSTUDIO_VITEST_SLOT;
    else process.env.OPENSTUDIO_VITEST_SLOT = original;
  });

  test('concurrent slots keep distinct caches under the project’s usual directory', () => {
    delete process.env.OPENSTUDIO_VITEST_SLOT;
    expect(browserCacheDir()).toBe('node_modules/.vite');
    expect(browserCacheDir('.vite/react-production')).toBe('.vite/react-production');
    process.env.OPENSTUDIO_VITEST_SLOT = '1';
    expect(browserCacheDir()).toBe('node_modules/.vite/slot-1');
    process.env.OPENSTUDIO_VITEST_SLOT = '2';
    expect(browserCacheDir()).toBe('node_modules/.vite/slot-2');
    expect(browserCacheDir('.vite/react-production')).toBe('.vite/react-production/slot-2');
  });

  test('a slot cannot supply a path', () => {
    process.env.OPENSTUDIO_VITEST_SLOT = '1/../../other';
    expect(() => browserCacheDir()).toThrow('Invalid Vitest runner slot.');
  });
});

test('the two runner passes cover exactly the selected shard, preserving order', () => {
  const files = [
    spec('web-node', 'apps/web/src/first.test.ts'),
    spec('web-browser (chromium)', 'apps/web/src/page.browser.test.tsx'),
    spec('site-browser (chromium)', 'apps/site/src/home.browser.test.tsx'),
    spec('web-browser (chromium)', 'apps/web/src/edit.browser.test.tsx'),
  ];
  expect(
    labels([
      filesForPass(files, 'editor'),
      filesForPass(files, 'rest'),
      filesForPass(files, undefined),
    ]),
  ).toEqual([
    [
      'web-browser (chromium) apps/web/src/page.browser.test.tsx',
      'web-browser (chromium) apps/web/src/edit.browser.test.tsx',
    ],
    [
      'web-node apps/web/src/first.test.ts',
      'site-browser (chromium) apps/site/src/home.browser.test.tsx',
    ],
    labels([files])[0],
  ]);
});

test('a misspelled pass fails instead of silently skipping a group', () => {
  expect(() => filesForPass([], 'editro')).toThrow('Unknown Vitest pass: editro');
});

describe('partitionByDuration', () => {
  test('gives the same shards whatever order the files arrive in', () => {
    // Equal times, so only the stable key decides which file goes where.
    const specs = [
      spec('core', 'packages/core/src/b.test.ts'),
      spec('web-node', 'apps/web/src/a.test.ts'),
      spec('core', 'packages/core/src/a.test.ts'),
      spec('core', 'packages/core/src/c.test.ts'),
      spec('web-node', 'apps/web/src/b.test.ts'),
    ];

    const forward = labels(partitionByDuration(specs, {}, ROOT, 2));
    const backward = labels(partitionByDuration(reversed(specs), {}, ROOT, 2));

    expect(forward).toEqual([
      [
        'core packages/core/src/a.test.ts',
        'core packages/core/src/c.test.ts',
        'web-node apps/web/src/b.test.ts',
      ],
      ['core packages/core/src/b.test.ts', 'web-node apps/web/src/a.test.ts'],
    ]);
    expect(backward).toEqual(forward);
  });

  test('packs the longest files first into the lightest shard', () => {
    const durations: RecordedDurations = {
      'web-browser (chromium)': {
        'apps/web/src/a.browser.test.tsx': 9_000,
        'apps/web/src/b.browser.test.tsx': 8_000,
        'apps/web/src/c.browser.test.tsx': 7_000,
        'apps/web/src/d.browser.test.tsx': 1_000,
        'apps/web/src/e.browser.test.tsx': 1_000,
        'apps/web/src/f.browser.test.tsx': 1_000,
      },
    };
    const specs = Object.keys(durations['web-browser (chromium)']).map((path) =>
      spec('web-browser (chromium)', path),
    );

    const shards = labels(partitionByDuration(specs, durations, ROOT, 3));

    // Totals 9 s, 9 s and 9 s; dealing the sorted files out in turn would give 10, 9 and 8.
    expect(shards).toEqual([
      ['web-browser (chromium) apps/web/src/a.browser.test.tsx'],
      [
        'web-browser (chromium) apps/web/src/b.browser.test.tsx',
        'web-browser (chromium) apps/web/src/e.browser.test.tsx',
      ],
      [
        'web-browser (chromium) apps/web/src/c.browser.test.tsx',
        'web-browser (chromium) apps/web/src/d.browser.test.tsx',
        'web-browser (chromium) apps/web/src/f.browser.test.tsx',
      ],
    ]);
  });

  test('puts every file, recorded or not, in exactly one shard', () => {
    const durations: RecordedDurations = {
      core: { 'packages/core/src/a.test.ts': 400, 'packages/core/src/b.test.ts': 50 },
    };
    const specs = [
      spec('core', 'packages/core/src/a.test.ts'),
      spec('core', 'packages/core/src/b.test.ts'),
      spec('core', 'packages/core/src/new.test.ts'),
      spec('site', 'apps/site/src/new.test.ts'),
      spec('web-node', 'apps/web/src/new.test.ts'),
    ];

    const shards = labels(partitionByDuration(specs, durations, ROOT, 3));

    expect(shards.flat().sort()).toEqual(labels([specs]).flat().sort());
  });

  test('times an unrecorded file at the median of its project', () => {
    // web's median is 500 ms. At the 1 s default or at zero the new file would land elsewhere.
    const durations: RecordedDurations = {
      web: { 'x.test.ts': 100, 'y.test.ts': 500, 'z.test.ts': 900 },
    };
    const specs = ['x.test.ts', 'y.test.ts', 'z.test.ts', 'u.test.ts'].map((path) =>
      spec('web', path),
    );

    const shards = labels(partitionByDuration(specs, durations, ROOT, 2));

    expect(shards).toEqual([
      ['web x.test.ts', 'web z.test.ts'],
      ['web u.test.ts', 'web y.test.ts'],
    ]);
  });

  test('ignores records for files that no longer exist', () => {
    // web's median is 400 ms. Counting the deleted file would lift it to 700 ms and move u.
    const durations: RecordedDurations = {
      web: { 'a.test.ts': 300, 'b.test.ts': 400, 'c.test.ts': 1_000, 'gone.test.ts': 60_000 },
      removed: { 'old.test.ts': 60_000 },
    };
    const specs = ['a.test.ts', 'b.test.ts', 'c.test.ts', 'u.test.ts'].map((path) =>
      spec('web', path),
    );

    const shards = labels(partitionByDuration(specs, durations, ROOT, 2));

    expect(shards).toEqual([
      ['web c.test.ts'],
      ['web a.test.ts', 'web b.test.ts', 'web u.test.ts'],
    ]);
  });

  test('leaves the extra shards empty when there are more shards than files', () => {
    const specs = [spec('core', 'a.test.ts'), spec('core', 'b.test.ts')];

    const shards = labels(partitionByDuration(specs, {}, ROOT, 6));

    expect(shards).toEqual([['core a.test.ts'], ['core b.test.ts'], [], [], [], []]);
  });

  test('nine shards reserve capacity for development React only on editor browser files', () => {
    // With ten equally expensive files the tenth would normally go to shard one.
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    function assignments(project: string) {
      const specs = files.map((path) => spec(project, path));
      const durations = { [project]: Object.fromEntries(files.map((path) => [path, 100])) };
      return partitionByDuration(specs, durations, ROOT, 9).map((shard) =>
        shard.map((item) => item.moduleId.slice(ROOT.length + 1)),
      );
    }

    expect(assignments('web-browser (chromium)')).toEqual([
      ['a'],
      ['b', 'j'],
      ['c'],
      ['d'],
      ['e'],
      ['f'],
      ['g'],
      ['h'],
      ['i'],
    ]);
    expect(assignments('core')).toEqual([
      ['a', 'j'],
      ['b'],
      ['c'],
      ['d'],
      ['e'],
      ['f'],
      ['g'],
      ['h'],
      ['i'],
    ]);
  });

  test('keeps the checked-in durations within 15% across nine shards', () => {
    const durations = loadDurations(DURATIONS_PATH);
    const specs = Object.entries(durations).flatMap(([project, files]) =>
      Object.keys(files).map((path) => spec(project, path)),
    );

    const totals = partitionByDuration(specs, durations, ROOT, 9).map((shard) =>
      shard.reduce((sum, item) => {
        const path = item.moduleId.slice(ROOT.length + 1);
        return sum + durations[item.project.name][path];
      }, 0),
    );

    expect(specs.length).toBeGreaterThan(0);
    expect(Math.max(...totals) / Math.min(...totals)).toBeLessThanOrEqual(1.15);
  });
});

describe('loadDurations', () => {
  test('spreads files evenly by count when the durations file is missing', () => {
    const durations = loadDurations(join(scratch, 'missing.json'));
    const specs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) =>
      spec('core', `${name}.test.ts`),
    );

    const sizes = partitionByDuration(specs, durations, ROOT, 3).map((shard) => shard.length);

    expect(durations).toEqual({});
    expect(sizes).toEqual([3, 2, 2]);
  });

  test('refuses a malformed durations file, naming it and the bad entry', () => {
    const path = join(scratch, 'durations.json');
    writeFileSync(path, JSON.stringify({ core: { 'a.test.ts': '12ms' } }));

    expect(() => loadDurations(path)).toThrow(`${path}: "core" a.test.ts is "12ms", not ms.`);
  });

  test('refuses a durations file that is not JSON', () => {
    const path = join(scratch, 'durations.json');
    writeFileSync(path, '{ "core": ');

    expect(() => loadDurations(path)).toThrow(`${path} isn't valid JSON.`);
  });
});

describe('refreshing durations from JSON reports', () => {
  test('keys each reported file by project and repo path, dropping files the suite lacks', () => {
    // CI's checkout lives at another absolute path than this one.
    const ci = '/home/runner/work/openstudio/openstudio';
    const shardOne = parseReport(
      JSON.stringify({
        testResults: [
          { name: `${ci}/packages/core/src/a.test.ts`, startTime: 1_000, endTime: 1_250.4 },
          { name: `${ci}/apps/web/src/gone.browser.test.tsx`, startTime: 0, endTime: 9_000 },
        ],
      }),
      'shard-1.json',
    );
    const shardTwo = parseReport(
      JSON.stringify({
        testResults: [
          { name: `${ci}/apps/web/src/b.browser.test.tsx`, startTime: 50, endTime: 2_050 },
        ],
      }),
      'shard-2.json',
    );
    const projects = new Map([
      ['packages/core/src/a.test.ts', 'core'],
      ['apps/web/src/b.browser.test.tsx', 'web-browser (chromium)'],
    ]);

    expect(durationsFromReports([shardOne, shardTwo], projects)).toEqual({
      core: { 'packages/core/src/a.test.ts': 250 },
      'web-browser (chromium)': { 'apps/web/src/b.browser.test.tsx': 2_000 },
    });
  });

  test('leaves out a file whose report spans no time, so it keeps the median', () => {
    const ci = '/home/runner/work/openstudio/openstudio';
    const report = parseReport(
      JSON.stringify({
        testResults: [
          { name: `${ci}/packages/core/src/a.test.ts`, startTime: 1_000, endTime: 1_400 },
          { name: `${ci}/packages/core/src/broken.test.ts`, startTime: 7_000, endTime: 7_000 },
        ],
      }),
      'shard-1.json',
    );
    const projects = new Map([
      ['packages/core/src/a.test.ts', 'core'],
      ['packages/core/src/broken.test.ts', 'core'],
    ]);

    expect(durationsFromReports([report], projects)).toEqual({
      core: { 'packages/core/src/a.test.ts': 400 },
    });
  });

  test('refuses a file that is not a Vitest JSON report', () => {
    expect(() => parseReport(JSON.stringify({ files: [] }), 'shard-3.json')).toThrow(
      "shard-3.json isn't a Vitest JSON report (run Vitest with --reporter=json).",
    );
  });
});
