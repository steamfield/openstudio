/**
 * Keeps the test tree navigable: every folder that holds tests is in `docs/test-map.md`, every
 * folder the map names exists and holds tests, no test file is over the size cap, no test
 * basename is used twice, and no test file suppresses a type or lint error. Run with `bun test scripts/test-layout.test.ts`.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { checkTestLayout, mappedFolders, MAX_TEST_LINES, suppressions } from './test-layout';

const ROOT = new URL('..', import.meta.url).pathname;

describe('mappedFolders', () => {
  test('reads the first column of each folder table row and ignores the rest of the page', () => {
    const page = [
      '# Test map',
      '',
      'Prose that mentions `apps/web/src/ignored` in passing.',
      '',
      '| Folder | Layer | Covers |',
      '| --- | --- | --- |',
      '| `apps/web/src/editor` | browser | The editor shell |',
      '| `packages/core/src` | node | Root modules |',
      '',
    ].join('\n');
    expect(mappedFolders(page)).toEqual(['apps/web/src/editor', 'packages/core/src']);
  });
});

describe('checkTestLayout', () => {
  const ok = {
    files: [
      { path: 'apps/web/src/editor/undo.browser.test.tsx', lines: 120 },
      { path: 'packages/core/src/history.test.ts', lines: 80 },
    ],
    mapped: ['apps/web/src/editor', 'packages/core/src'],
  };

  test('passes a tree whose folders are all mapped and whose files are small and uniquely named', () => {
    expect(checkTestLayout(ok)).toEqual([]);
  });

  test('names a test folder the map leaves out, and a mapped folder with no tests', () => {
    expect(
      checkTestLayout({
        files: [...ok.files, { path: 'apps/api/tests/presence/route.test.ts', lines: 40 }],
        mapped: [...ok.mapped, 'apps/web/src/gone'],
      }),
    ).toEqual([
      'apps/api/tests/presence holds tests but is not in docs/test-map.md',
      'apps/web/src/gone is in docs/test-map.md but holds no tests',
    ]);
  });

  test(`names a file over ${MAX_TEST_LINES} lines and lets one at the cap through`, () => {
    expect(
      checkTestLayout({
        files: [
          { path: 'apps/web/src/editor/undo.browser.test.tsx', lines: MAX_TEST_LINES },
          { path: 'packages/core/src/history.test.ts', lines: MAX_TEST_LINES + 1 },
        ],
        mapped: ok.mapped,
      }),
    ).toEqual([
      `packages/core/src/history.test.ts has ${MAX_TEST_LINES + 1} lines; split it by behavior to ${MAX_TEST_LINES} or fewer`,
    ]);
  });

  test('names a basename used twice in one package, unless each copy is named for a module beside it', () => {
    const files = [...ok.files, { path: 'packages/core/src/editor/history.test.ts', lines: 10 }];
    const mapped = [...ok.mapped, 'packages/core/src/editor'];
    expect(checkTestLayout({ files, mapped })).toEqual([
      'history.test.ts is used by packages/core/src/editor/history.test.ts and packages/core/src/history.test.ts',
    ]);
    expect(checkTestLayout({ files, mapped, sources: new Set(['packages/core/src/history.ts']) })).toEqual([
      'history.test.ts is used by packages/core/src/editor/history.test.ts and packages/core/src/history.test.ts',
    ]);
    const bothBeside = new Set(['packages/core/src/history.ts', 'packages/core/src/editor/history.ts']);
    expect(checkTestLayout({ files, mapped, sources: bothBeside })).toEqual([]);
  });

  test('keeps editor test names unique even beside matching modules', () => {
    const paths = ['apps/web/src/editor/undo.browser.test.tsx', 'apps/web/src/ui/undo.browser.test.tsx'];
    expect(
      checkTestLayout({
        files: paths.map((path) => ({ path, lines: 120 })),
        mapped: ['apps/web/src/editor', 'apps/web/src/ui'],
        sources: new Set(['apps/web/src/editor/undo.ts', 'apps/web/src/ui/undo.tsx']),
      }),
    ).toEqual([
      'undo.browser.test.tsx is used by apps/web/src/editor/undo.browser.test.tsx and apps/web/src/ui/undo.browser.test.tsx',
    ]);
  });

  test('lets two packages use the same basename', () => {
    expect(
      checkTestLayout({
        files: [...ok.files, { path: 'apps/api/tests/history.test.ts', lines: 10 }],
        mapped: [...ok.mapped, 'apps/api/tests'],
      }),
    ).toEqual([]);
  });
});

test('names each comment that suppresses a check, and ignores the same words in code', () => {
  // Joined, so this file doesn't hold the comments it looks for.
  const source = [
    ['//', '@ts-expect-error the wrong type'].join(' '),
    ['save(1); //', '@ts-ignore'].join(' '),
    ['{/*', 'biome-ignore lint/a11y: later */}'].join(' '),
    "expect(rule).toBe('biome-ignore');",
    '// Reads what the author typed.',
  ].join('\n');
  expect(suppressions('packages/core/src/history.test.ts', source)).toEqual([
    'packages/core/src/history.test.ts:1 has @ts-expect-error; fix what it hides instead',
    'packages/core/src/history.test.ts:2 has @ts-ignore; fix what it hides instead',
    'packages/core/src/history.test.ts:3 has biome-ignore; fix what it hides instead',
  ]);
});

test('the repo test tree matches docs/test-map.md, the size cap and unique names, with no suppressions', () => {
  const map = readFileSync(`${ROOT}docs/test-map.md`, 'utf8');
  // A remote checkout synced by rr leaves out `.claude/`. Folders and files under a top-level
  // directory this checkout doesn't have are not checked here; CI's full checkout checks them.
  const present = (path: string) => existsSync(`${ROOT}${path.split('/')[0]}`);
  // Include new tests before git add, just as the editor's filesystem check did.
  const listing = Bun.spawnSync(
    ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: ROOT },
  );
  if (!listing.success) throw new Error(listing.stderr.toString());
  const paths = listing.stdout.toString()
    .split('\0')
    .filter((path) => path && existsSync(ROOT + path));
  const sources = paths
    .filter((path) => /\.(test|spec)\.tsx?$/.test(path))
    .map((path) => ({ path, source: readFileSync(`${ROOT}${path}`, 'utf8') }));
  const files = sources.map(({ path, source }) => ({
    path,
    lines: source.trimEnd().split('\n').length,
  }));
  const mapped = mappedFolders(map).filter(present);
  expect(checkTestLayout({ files, mapped, sources: new Set(paths) })).toEqual([]);
  expect(sources.flatMap(({ path, source }) => suppressions(path, source))).toEqual([]);
});
