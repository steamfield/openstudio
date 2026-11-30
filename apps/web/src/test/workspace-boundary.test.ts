import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, onTestFinished } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const PACKAGES = path.join(ROOT, 'packages');
const APPS = path.join(ROOT, 'apps');
const WEB = path.join(APPS, 'web');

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

const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|@import\s+(?:url\(\s*)?)['"]([^'"]+)['"]/g;

it('keeps packages independent of apps and web imports behind package names', () => {
  const packageFiles = filesUnder(PACKAGES);
  const webFiles = filesUnder(WEB);
  expect(packageFiles.length).toBeGreaterThan(0);
  expect(webFiles.length).toBeGreaterThan(0);
  const violations = [...packageFiles, ...webFiles].flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    const name = path.relative(ROOT, file);
    const inPackage = inside(PACKAGES, file);
    const findings =
      inPackage && text.includes('@openstudio/web') ? [`${name}: names @openstudio/web`] : [];
    for (const [, specifier] of text.matchAll(SPECIFIER)) {
      if (!specifier.startsWith('.') && !path.isAbsolute(specifier)) continue;
      const target = path.resolve(path.dirname(file), specifier.split('?')[0]);
      if (inPackage && inside(APPS, target))
        findings.push(`${name}: imports ${specifier} from apps`);
      if (!inPackage && inside(PACKAGES, target))
        findings.push(`${name}: imports ${specifier} without a package name`);
    }
    return findings;
  });
  expect(violations).toEqual([]);
});

it('lints both workspaces without checking generated files or fixtures', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'openstudio-lint-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(path.join(directory, 'biome.json'), readFileSync(path.join(ROOT, 'biome.json')));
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
