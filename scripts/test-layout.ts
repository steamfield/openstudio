/**
 * The rules behind `docs/test-map.md`: which folders hold tests, the per-file size cap and unique
 * basenames, and that no test file suppresses a check. `test-layout.test.ts` applies them to the repo.
 */

/** The most lines a test file may have, so an agent can open one without loading thousands of lines. */
export const MAX_TEST_LINES = 800;

/** A test file and its line count. */
export interface TestFile {
  readonly path: string;
  readonly lines: number;
}

/** Reads the folders a map page lists: the first cell of each table row, when it is one code span. */
export function mappedFolders(page: string): string[] {
  const folders: string[] = [];
  for (const line of page.split('\n')) {
    const match = /^\|\s*`([^`]+)`\s*\|/.exec(line);
    if (match?.[1] !== undefined) folders.push(match[1].replace(/\/$/, ''));
  }
  return folders;
}

/**
 * Lists the comments in a test file that turn off the type checker or a lint rule. Biome's plugins
 * can't read comments, so this is checked here.
 */
export function suppressions(path: string, source: string): string[] {
  const comment = /\/[/*]+\s*(@ts-(?:expect-error|ignore|nocheck)|biome-ignore)/;
  return source.split('\n').flatMap((line, index) => {
    const name = comment.exec(line)?.[1];
    return name === undefined
      ? []
      : [`${path}:${index + 1} has ${name}; fix what it hides instead`];
  });
}

const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/'));
const baseOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The app or package a path belongs to (`apps/web`, `packages/core`), or its top folder (`e2e`). */
const unitOf = (path: string): string => {
  const parts = path.split('/');
  return parts[0] === 'apps' || parts[0] === 'packages' ? parts.slice(0, 2).join('/') : (parts[0] ?? '');
};

/** True when a test is named for a source module beside it (`columns.test.ts` next to `columns.ts`). */
const namedForModuleBeside = (path: string, sources: ReadonlySet<string>): boolean => {
  // Editor tests are selected by basename even when they sit beside a matching module.
  if (path.startsWith('apps/web/src/')) return false;
  const stem = path.replace(/(\.browser)?\.(test|spec)\.tsx?$/, '');
  return ['.ts', '.tsx', '.astro'].some((extension) => sources.has(`${stem}${extension}`));
};

/**
 * Lists every way the test files break the layout rules, or nothing when they follow them.
 * Basenames are unique within each app or package; outside the editor a test named for a module beside it may
 * repeat another such test's name, because its folder already says which module it is.
 */
export function checkTestLayout(input: {
  readonly files: readonly TestFile[];
  readonly mapped: readonly string[];
  readonly sources?: ReadonlySet<string>;
}): string[] {
  const sources = input.sources ?? new Set<string>();
  const problems: string[] = [];
  const mapped = new Set(input.mapped);
  const folders = new Set(input.files.map((file) => folderOf(file.path)));

  for (const folder of [...folders].sort()) {
    if (!mapped.has(folder)) problems.push(`${folder} holds tests but is not in docs/test-map.md`);
  }
  for (const folder of [...mapped].sort()) {
    if (!folders.has(folder)) problems.push(`${folder} is in docs/test-map.md but holds no tests`);
  }
  for (const file of [...input.files].sort((a, b) => a.path.localeCompare(b.path))) {
    if (file.lines > MAX_TEST_LINES) {
      problems.push(
        `${file.path} has ${file.lines} lines; split it by behavior to ${MAX_TEST_LINES} or fewer`,
      );
    }
  }
  const byBase = new Map<string, string[]>();
  for (const file of input.files) {
    const key = `${unitOf(file.path)} ${baseOf(file.path)}`;
    byBase.set(key, [...(byBase.get(key) ?? []), file.path]);
  }
  for (const [key, paths] of [...byBase].sort(([a], [b]) => a.localeCompare(b))) {
    const clashing = paths.filter((path) => !namedForModuleBeside(path, sources));
    if (paths.length > 1 && clashing.length > 0) {
      problems.push(`${key.split(' ')[1]} is used by ${paths.sort().join(' and ')}`);
    }
  }
  return problems;
}
