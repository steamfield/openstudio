import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `src/core/` runs with no browser: it imports only its own files, the two
 * OpenChart packages, d3-dsv and @noble/hashes, and touches no browser global or React.
 */

const CORE = import.meta.dirname;
const PACKAGE = path.resolve(import.meta.dirname, '..');
const ALLOWED_PACKAGES = new Set([
  '@noble/hashes/sha2.js',
  '@noble/hashes/utils.js',
  '@opendata-ai/openchart-core',
  '@opendata-ai/openchart-engine',
  'd3-dsv',
]);
// APP_VERSION reads the version from this package's manifest; nothing else outside src.
const ALLOWED_OUTSIDE = new Set([path.join(PACKAGE, 'package.json')]);

/** Browser globals and React, as code rather than prose: `document.` must be followed by a property. */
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

/** Test files and test-support files may also import the test runner, Node built-ins, and the fixtures and samples core tests build on. */
const TEST_ALLOWED_OUTSIDE = [path.join(PACKAGE, 'test'), path.join(PACKAGE, 'samples')];

/** Packages only test files use: the static renderer that migration tests draw with and Ajv for tool schema checks. */
const TEST_ALLOWED_PACKAGES = new Set([
  'vitest',
  '@opendata-ai/openchart-vanilla/static',
  '@opendata-ai/openchart-core/schema/vizspec.schema.json',
  'ajv',
]);

// The lookbehind skips a quoted word such as the SQL keyword in `isWord(token, 'from')`.
const SPECIFIER = /(?:(?<!['"])\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

function isTestFile(file: string): boolean {
  return /\.test(-support)?\.ts$/.test(file);
}

function sourceFiles(directory: string): string[] {
  return filesUnder(directory).filter((file) => /\.tsx?$/.test(file) && !isTestFile(file));
}

/** Core test files, except this one, whose sample strings read like imports. */
function testFiles(directory: string): string[] {
  return filesUnder(directory).filter((file) => isTestFile(file) && file !== import.meta.filename);
}

/** Why `specifier`, imported by `file`, crosses the boundary, or null when it stays inside. */
function crossing(file: string, specifier: string): string | null {
  const test = isTestFile(file);
  if (!specifier.startsWith('.')) {
    const testOnly =
      TEST_ALLOWED_PACKAGES.has(specifier) ||
      specifier.startsWith('ajv/') ||
      specifier.startsWith('node:');
    return ALLOWED_PACKAGES.has(specifier) || (test && testOnly)
      ? null
      : `imports package ${specifier}`;
  }
  const target = path.resolve(path.dirname(file), specifier);
  if (ALLOWED_OUTSIDE.has(target)) return null;
  if (test && TEST_ALLOWED_OUTSIDE.some((dir) => !path.relative(dir, target).startsWith('..')))
    return null;
  const inside = !path.relative(CORE, target).startsWith('..');
  return inside ? null : `imports ${specifier}, outside src/core`;
}

/** Every boundary violation in `file`, as "<file>: <why>". Browser-global and React checks cover source files only. */
function violations(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const name = path.relative(PACKAGE, file);
  const imports = [...text.matchAll(SPECIFIER)]
    .map(([, specifier]) => crossing(file, specifier))
    .filter((why): why is string => why !== null);
  const globals = isTestFile(file)
    ? []
    : FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(([token]) => `uses ${token}`);
  return [...imports, ...globals].map((why) => `${name}: ${why}`);
}

describe('core boundary', () => {
  it('finds the source and test files it checks', () => {
    expect(sourceFiles(CORE).length).toBeGreaterThan(0);
    expect(testFiles(CORE).length).toBeGreaterThan(0);
  });

  it('has the moved modules in src/core', () => {
    const names = sourceFiles(CORE).map((file) => path.relative(CORE, file));
    expect(names).toEqual(
      expect.arrayContaining([
        'project.ts',
        'document.ts',
        'composition.ts',
        'spec-kind.ts',
        'edit.ts',
        'series-style.ts',
        'chart-type.ts',
      ]),
    );
  });

  it('imports nothing outside src/core but OpenChart, d3-dsv and @noble/hashes, and uses no browser global or React', () => {
    expect(sourceFiles(CORE).flatMap(violations)).toEqual([]);
  });

  it('has core test files import only core, the test runner, Node built-ins, and test fixtures and samples', () => {
    expect(testFiles(CORE).flatMap(violations)).toEqual([]);
  });

  it('reads import specifiers and not a quoted "from" in code', () => {
    const text = [
      "import { a } from './a';",
      "import b from 'react';",
      "if (isWord(token, 'from') || isWord(token, 'join')) return true;",
      "const lazy = import('../outside');",
    ].join('\n');
    expect([...text.matchAll(SPECIFIER)].map(([, specifier]) => specifier)).toEqual([
      './a',
      'react',
      '../outside',
    ]);
  });

  it('catches each kind of violation', () => {
    const file = path.join(CORE, 'example.ts');
    expect(crossing(file, '../Preview')).toBe('imports ../Preview, outside src/core');
    expect(crossing(file, 'react')).toBe('imports package react');
    expect(crossing(file, './recipe/types')).toBeNull();
    expect(crossing(file, '@opendata-ai/openchart-engine')).toBeNull();
    const testFile = path.join(CORE, 'operations/example.test.ts');
    expect(crossing(testFile, '../../steps/visualize/refine/chart-options')).toBe(
      'imports ../../steps/visualize/refine/chart-options, outside src/core',
    );
    expect(crossing(testFile, '../../editor/canvas/Preview')).toBe(
      'imports ../../editor/canvas/Preview, outside src/core',
    );
    expect(crossing(testFile, 'react')).toBe('imports package react');
    expect(crossing(testFile, 'vitest')).toBeNull();
    expect(crossing(testFile, 'ajv')).toBeNull();
    expect(crossing(testFile, 'ajv/dist/2020')).toBeNull();
    expect(crossing(testFile, 'node:fs')).toBeNull();
    expect(crossing(testFile, '../../test/fixtures/operation-assertions')).toBeNull();
    expect(crossing(file, 'vitest')).toBe('imports package vitest');
    expect(crossing(file, 'ajv')).toBe('imports package ajv');
    expect(crossing(file, 'ajv/dist/2020')).toBe('imports package ajv/dist/2020');
    const samples = [
      'window.location',
      'document.body',
      'localStorage.getItem',
      'navigator.storage',
      'fetch(url)',
      "import { useState } from 'react'",
    ];
    for (const [index, sample] of samples.entries())
      expect(FORBIDDEN[index][1].test(sample), sample).toBe(true);
    const windowPattern = FORBIDDEN[0][1];
    const windowGlobals = [
      'const w = window',
      'flag ? window : null',
      'globalThis.window',
      'self.window',
    ];
    expect(windowGlobals.filter((sample) => !windowPattern.test(sample))).toEqual([]);
    expect(
      ['transform.window', '{ window: steps }'].filter((sample) => windowPattern.test(sample)),
    ).toEqual([]);
    expect(FORBIDDEN[1][1].test('a valid table document.')).toBe(false);
  });
});
