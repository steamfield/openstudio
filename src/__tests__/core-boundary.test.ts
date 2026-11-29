import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `src/core/` runs with no browser: it imports only its own files, the two
 * OpenChart packages and d3-dsv, and touches no browser global or React.
 */

const CORE = path.resolve(import.meta.dirname, '../core');
const REPO = path.resolve(import.meta.dirname, '../..');
const ALLOWED_PACKAGES = new Set([
  '@opendata-ai/openchart-core',
  '@opendata-ai/openchart-engine',
  'd3-dsv',
]);
// APP_VERSION reads the version from the root manifest; nothing else outside src/core.
const ALLOWED_OUTSIDE = new Set([path.join(REPO, 'package.json')]);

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

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) ? [full] : [];
  });
}

/** Why `specifier`, imported by `file`, crosses the boundary, or null when it stays inside. */
function crossing(file: string, specifier: string): string | null {
  if (!specifier.startsWith('.'))
    return ALLOWED_PACKAGES.has(specifier) ? null : `imports package ${specifier}`;
  const target = path.resolve(path.dirname(file), specifier);
  if (ALLOWED_OUTSIDE.has(target)) return null;
  const inside = !path.relative(CORE, target).startsWith('..');
  return inside ? null : `imports ${specifier}, outside src/core`;
}

/** Every boundary violation in `file`, as "<file>: <why>". */
function violations(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const name = path.relative(REPO, file);
  const imports = [...text.matchAll(SPECIFIER)]
    .map(([, specifier]) => crossing(file, specifier))
    .filter((why): why is string => why !== null);
  const globals = FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(
    ([token]) => `uses ${token}`,
  );
  return [...imports, ...globals].map((why) => `${name}: ${why}`);
}

describe('core boundary', () => {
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

  it('imports nothing outside src/core but OpenChart and d3-dsv, and uses no browser global or React', () => {
    expect(sourceFiles(CORE).flatMap(violations)).toEqual([]);
  });

  it('catches each kind of violation', () => {
    const file = path.join(CORE, 'example.ts');
    expect(crossing(file, '../editor/canvas/Preview')).toBe('imports ../Preview, outside src/core');
    expect(crossing(file, 'react')).toBe('imports package react');
    expect(crossing(file, './recipe/types')).toBeNull();
    expect(crossing(file, '@opendata-ai/openchart-engine')).toBeNull();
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
