import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, onTestFinished } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const PACKAGES = path.join(ROOT, 'packages');
const APPS = path.join(ROOT, 'apps');
const WEB = path.join(APPS, 'web');
const E2E = path.join(ROOT, 'e2e');
/** The parts of the apps the root Playwright suite may import: their test helpers. */
const TEST_HELPERS = [path.join(WEB, 'src/test'), path.join(APPS, 'site/src/test')];

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (['node_modules', 'dist', '.vite', '.vitest'].includes(entry.name)) return [];
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(file) : [file];
  });
}

function inside(directory: string, file: string): boolean {
  const relative = path.relative(directory, file);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..');
}

/** Whether an e2e file imports app code that is not one of the apps' test helpers. */
function reachesPastTestHelpers(file: string, target: string): boolean {
  return (
    inside(E2E, file) &&
    inside(APPS, target) &&
    !TEST_HELPERS.some((helpers) => inside(helpers, target))
  );
}

const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|@import\s+(?:url\(\s*)?)['"]([^'"]+)['"]/g;

it('keeps packages independent of apps and web imports behind package names', () => {
  const appNames = readdirSync(APPS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(
      (entry) => JSON.parse(readFileSync(path.join(APPS, entry.name, 'package.json'), 'utf8')).name,
    );
  const packageFiles = filesUnder(PACKAGES);
  const webFiles = filesUnder(WEB);
  const apiFiles = filesUnder(path.join(APPS, 'api'));
  const e2eFiles = filesUnder(E2E);
  expect(packageFiles.length).toBeGreaterThan(0);
  expect(webFiles.length).toBeGreaterThan(0);
  expect(apiFiles.length).toBeGreaterThan(0);
  expect(e2eFiles.length).toBeGreaterThan(0);
  const violations = [...packageFiles, ...webFiles, ...apiFiles, ...e2eFiles].flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    const name = path.relative(ROOT, file);
    const inPackage = inside(PACKAGES, file);
    const findings = inPackage
      ? appNames
          // A longer package name can start with an app's: openstudio-reader is not the app.
          .filter((appName) => new RegExp(`${appName}(?![\\w-])`).test(text))
          .map((appName) => `${name}: names ${appName}`)
      : [];
    for (const [, specifier] of text.matchAll(SPECIFIER)) {
      if (!specifier.startsWith('.') && !path.isAbsolute(specifier)) continue;
      const target = path.resolve(path.dirname(file), specifier.split('?')[0]);
      if (
        inside(APPS, file) &&
        inside(APPS, target) &&
        path.relative(APPS, file).split(path.sep)[0] !==
          path.relative(APPS, target).split(path.sep)[0]
      )
        findings.push(`${name}: imports ${specifier} from another app`);
      if (inPackage && inside(APPS, target))
        findings.push(`${name}: imports ${specifier} from apps`);
      if (reachesPastTestHelpers(file, target))
        findings.push(`${name}: imports ${specifier} from apps outside its test helpers`);
      if (!inPackage && inside(PACKAGES, target))
        findings.push(`${name}: imports ${specifier} without a package name`);
    }
    return findings;
  });
  expect(violations).toEqual([]);
});

it('lets e2e import only the apps’ test helpers', () => {
  const spec = path.join(E2E, 'x.ts');
  const from = (relative: string) => path.join(ROOT, relative);
  expect({
    authoring: reachesPastTestHelpers(spec, from('apps/site/src/demo/authoring.ts')),
    prefixNearMiss: reachesPastTestHelpers(spec, from('apps/site/src/testing/x.ts')),
    siteHelper: reachesPastTestHelpers(spec, from('apps/site/src/test/docs-demo-scripts.ts')),
    webHelper: reachesPastTestHelpers(spec, from('apps/web/src/test/x.ts')),
  }).toEqual({ authoring: true, prefixNearMiss: true, siteHelper: false, webHelper: false });
});

it('lints both workspaces without checking generated files or fixtures', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'openstudio-lint-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(path.join(directory, 'biome.json'), readFileSync(path.join(ROOT, 'biome.json')));
  cpSync(path.join(ROOT, 'biome-plugins'), path.join(directory, 'biome-plugins'), {
    recursive: true,
  });
  const source = ['apps/web/src/source.ts', 'packages/core/src/source.ts'];
  const generated = [
    'apps/web/.vite/deps/generated.js',
    'apps/web/.vitest/generated.js',
    'apps/web/dist/generated.js',
    'packages/core/.vite/generated.js',
    'packages/core/dist/generated.js',
    'apps/web/src/test/fixtures/generated.ts',
    'packages/core/test/fixtures/generated.ts',
  ];
  for (const file of [...source, ...generated]) {
    const target = path.join(directory, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(
      target,
      source.includes(file) ? 'export const value = 1;\n' : 'export const = ;\n',
    );
  }
  const result = spawnSync(
    path.join(ROOT, 'node_modules/.bin/biome'),
    ['check', 'apps', 'packages', '--reporter=json'],
    { cwd: directory, encoding: 'utf8' },
  );
  expect(result.error).toBeUndefined();
  expect(result.status, result.stdout + result.stderr).toBe(0);
  const report = JSON.parse(result.stdout);
  expect(report.diagnostics).toEqual([]);
  expect(report.summary.unchanged).toBe(source.length);
});
