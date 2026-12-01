import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SOURCE = import.meta.dirname;
const PACKAGE = path.resolve(SOURCE, '..');
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;
const FORBIDDEN: readonly [string, RegExp][] = [
  [
    'window',
    /(?<![.\w$])(?!(?<=[{,]\s*)window\s*:)window\b|\b(?:globalThis|self)\s*(?:\?\.|\.)\s*window\b/,
  ],
  ['document.', /\bdocument\.[A-Za-z_$]/],
  ['localStorage', /\blocalStorage\b/],
  ['navigator', /\bnavigator\b/],
  ['fetch(', /\bfetch\(/],
  ['react', /\breact\b/i],
];

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    return statSync(file).isDirectory() ? filesUnder(file) : [file];
  });
}
function crossing(file: string, specifier: string): string | null {
  const test = /\.test\.ts$/.test(file);
  if (!specifier.startsWith('.')) {
    const allowed =
      specifier.startsWith('@openstudio/core/') ||
      specifier === '@opendata-ai/openchart-core' ||
      specifier === '@opendata-ai/openchart-vanilla/static';
    return allowed || (test && (specifier === 'vitest' || specifier.startsWith('node:')))
      ? null
      : `imports package ${specifier}`;
  }
  const target = path.resolve(path.dirname(file), specifier);
  const base = test ? PACKAGE : SOURCE;
  const relative = path.relative(base, target);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`)
    ? null
    : `imports ${specifier}, outside ${test ? 'package' : 'src'}`;
}
function violations(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const imports = [...text.matchAll(SPECIFIER)]
    .map(([, specifier]) => crossing(file, specifier))
    .filter((v): v is string => v !== null);
  const globals = /\.test\.ts$/.test(file)
    ? []
    : FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(([name]) => `uses ${name}`);
  return [...imports, ...globals].map((why) => `${path.relative(PACKAGE, file)}: ${why}`);
}
describe('library boundary', () => {
  it('checks source and test files', () => {
    const files = filesUnder(SOURCE).filter((file) => /\.ts$/.test(file));
    expect(files.some((file) => !file.endsWith('.test.ts'))).toBe(true);
    expect(files.some((file) => file.endsWith('.test.ts'))).toBe(true);
    expect(files.filter((file) => file !== import.meta.filename).flatMap(violations)).toEqual([]);
  });
  it('catches forbidden imports and browser globals without flagging local names', () => {
    const file = path.join(SOURCE, 'example.ts');
    expect(crossing(file, '../../../apps/web/src/app/routes')).toBe(
      'imports ../../../apps/web/src/app/routes, outside src',
    );
    expect(crossing(file, 'react')).toBe('imports package react');
    expect(crossing(file, './types')).toBeNull();
    expect(crossing(file, '@openstudio/core/project')).toBeNull();
    expect(crossing(file, '@opendata-ai/openchart-vanilla/static')).toBeNull();
    expect(
      [
        'window.location',
        'document.body',
        'localStorage.getItem',
        'navigator.storage',
        'fetch(url)',
        "import 'react'",
      ].map((sample, i) => FORBIDDEN[i][1].test(sample)),
    ).toEqual([true, true, true, true, true, true]);
    expect(
      ['transform.window', '{ window: steps }'].filter((sample) => FORBIDDEN[0][1].test(sample)),
    ).toEqual([]);
    expect(FORBIDDEN[1][1].test('a valid table document.')).toBe(false);
  });
});
