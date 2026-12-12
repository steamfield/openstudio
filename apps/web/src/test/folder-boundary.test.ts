/** Checks the editor's local imports against the folder map in docs/architecture.md. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const SOURCE = path.resolve(import.meta.dirname, '..');
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

type ImportRule = string | { folder: string; source?: string; target?: string };

const MAY_IMPORT: Readonly<Record<string, readonly ImportRule[] | '*'>> = {
  '.': ['app', 'styles'],
  app: [
    'accounts',
    'admin',
    'assistant',
    'charts',
    'editor',
    'library',
    'opendata',
    'shared',
    'specimen',
    'steps',
    'store',
    'styles',
    'theme-editor',
    'themes',
    'ui',
  ],
  accounts: ['app'],
  admin: ['accounts', 'app', 'assistant', 'library', 'ui'],
  store: [],
  charts: ['store'],
  themes: ['store', { folder: 'charts', source: 'themes/apply-all.ts' }],
  library: [
    'accounts',
    'app',
    'assistant',
    'charts',
    'themes',
    'store',
    'shared',
    'ui',
    'opendata',
  ],
  opendata: ['shared', 'ui', { folder: 'assistant', target: 'assistant/keys/' }],
  'theme-editor': ['app', 'themes', 'store', 'shared', 'ui', 'charts'],
  assistant: ['accounts', 'app', 'charts', 'editor', 'store', 'shared', 'ui', 'opendata'],
  editor: [
    'accounts',
    'app',
    'assistant',
    'charts',
    'themes',
    'store',
    'shared',
    'ui',
    'opendata',
    { folder: 'steps', source: 'editor/Shell.tsx' },
  ],
  steps: [
    'accounts',
    'app',
    'assistant',
    'charts',
    'editor',
    'themes',
    'store',
    'shared',
    'ui',
    'opendata',
    'theme-editor',
  ],
  shared: ['ui', { folder: 'styles', target: 'styles/brand-mark-motion.css' }],
  ui: [],
  specimen: [
    'ui',
    'shared',
    { folder: 'steps', target: 'steps/visualize/refine/map/ScaleHistogram' },
  ],
  styles: [],
  test: '*',
};

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(file) && !/\.test(-support)?\.tsx?$/.test(file) ? [file] : [];
  });
}

function folderOf(file: string): string {
  return file.includes('/') ? file.split('/')[0] : '.';
}

function allows(rule: ImportRule, source: string, target: string): boolean {
  if (typeof rule === 'string') return rule === target.split('/')[0];
  return (
    rule.folder === target.split('/')[0] &&
    (!rule.source || rule.source === source) &&
    (!rule.target ||
      target === rule.target ||
      (rule.target.endsWith('/') && target.startsWith(rule.target)))
  );
}

function crossings(file: string): string[] {
  const source = path.relative(SOURCE, file).split(path.sep).join('/');
  const folder = folderOf(source);
  const rules = MAY_IMPORT[folder];
  if (rules === undefined) return [`${source}: ${folder}/ has no MAY_IMPORT rule`];
  const failures: string[] = [];
  for (const [, specifier] of readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
    if (!specifier.startsWith('.')) continue;
    const target = path
      .relative(SOURCE, path.resolve(path.dirname(file), specifier.split('?')[0]))
      .split(path.sep)
      .join('/');
    if (target.startsWith('../')) continue;
    if (target.split('/')[0] === folder || rules === '*') continue;
    if (!rules.some((rule) => allows(rule, source, target)))
      failures.push(
        `${source}: imports '${specifier}'; ${folder}/ -> ${target.split('/')[0]}/ is outside MAY_IMPORT ${JSON.stringify(rules)}`,
      );
  }
  return failures;
}

it('keeps source imports within the documented folder rules', () => {
  expect(sourceFiles(SOURCE).flatMap(crossings)).toEqual([]);
});
