import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `@openstudio/geography` holds data and loaders with no browser: its source imports only its own
 * files, core's modules, OpenChart core, the atlas files and topojson-client, and nothing of
 * `apps/`. Tests and `test/` scripts may also import Vitest, Node built-ins, OpenChart's engine and
 * its static renderer. Apps import it, and so does the reader, which draws maps in a site's build.
 * No other package does.
 */

const SOURCE = import.meta.dirname;
const PACKAGE = path.resolve(SOURCE, '..');
const TEST = path.join(PACKAGE, 'test');
const SELF = '@openstudio/geography';
const SPECIFIER = /(?:(?<!['"])\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;
const SOURCE_PACKAGES = new Set([
  '@opendata-ai/openchart-core',
  'topojson-client',
  'topojson-specification',
]);
const SOURCE_PREFIXES = ['@openstudio/core/', 'world-atlas/', 'us-atlas/'];
const TEST_PACKAGES = new Set([
  'vitest',
  '@opendata-ai/openchart-engine',
  '@opendata-ai/openchart-vanilla/static',
]);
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

function isTest(file: string): boolean {
  return file.endsWith('.test.ts') || !path.relative(TEST, file).startsWith('..');
}

/** Why `specifier`, imported by `file`, crosses the boundary, or null when it stays inside. */
function crossing(file: string, specifier: string): string | null {
  const test = isTest(file);
  if (!specifier.startsWith('.')) {
    const allowed =
      SOURCE_PACKAGES.has(specifier) ||
      SOURCE_PREFIXES.some((prefix) => specifier.startsWith(prefix));
    const testOnly = TEST_PACKAGES.has(specifier) || specifier.startsWith('node:');
    return allowed || (test && testOnly) ? null : `imports package ${specifier}`;
  }
  const target = path.resolve(path.dirname(file), specifier);
  const base = test ? PACKAGE : SOURCE;
  const relative = path.relative(base, target);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`)
    ? null
    : `imports ${specifier}, outside ${test ? 'package' : 'src'}`;
}

/** Every boundary violation in `file`, as "<file>: <why>". Browser-global checks cover source files only. */
function violations(file: string, text = readFileSync(file, 'utf8')): string[] {
  const imports = [...text.matchAll(SPECIFIER)]
    .map(([, specifier]) => crossing(file, specifier))
    .filter((why): why is string => why !== null);
  const globals = isTest(file)
    ? []
    : FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(([name]) => `uses ${name}`);
  return [...imports, ...globals].map((why) => `${path.relative(PACKAGE, file)}: ${why}`);
}

describe('geography boundary', () => {
  it('checks source and test files and finds no violation', () => {
    const files = [...filesUnder(SOURCE), ...filesUnder(TEST)].filter((file) =>
      file.endsWith('.ts'),
    );
    expect(files.some((file) => !isTest(file))).toBe(true);
    expect(files.some((file) => isTest(file))).toBe(true);
    expect(
      files.filter((file) => file !== import.meta.filename).flatMap((file) => violations(file)),
    ).toEqual([]);
  });

  it('is imported by apps and the reader, and by no other package', () => {
    const packages = path.resolve(PACKAGE, '..');
    const others = readdirSync(packages)
      .map((name) => path.join(packages, name))
      .filter((directory) => directory !== PACKAGE && statSync(directory).isDirectory());
    const files = others.flatMap((directory) =>
      readdirSync(directory)
        .filter((name) => name !== 'node_modules' && name !== 'dist')
        .flatMap((name) => {
          const file = path.join(directory, name);
          return statSync(file).isDirectory() ? filesUnder(file) : [file];
        })
        .filter((file) => /\.(?:ts|tsx|mjs)$/.test(file)),
    );
    expect(files.length).toBeGreaterThan(0);
    const importers = files.filter((file) =>
      [...readFileSync(file, 'utf8').matchAll(SPECIFIER)].some(([, specifier]) =>
        specifier.startsWith(SELF),
      ),
    );
    const outside = importers
      .map((file) => path.relative(packages, file))
      .filter((file) => !file.startsWith(`reader${path.sep}`));
    expect(outside).toEqual([]);
  });

  it('catches forbidden imports and browser globals without flagging allowed imports', () => {
    const source = path.join(SOURCE, 'example.ts');
    const web = '@openstudio/' + 'web/x';
    const library = '@openstudio/' + 'library/chart-id';
    const app = '../../../apps/' + 'web/src/app/routes';
    const example = [
      "import type { GeoMapSpec } from '@opendata-ai/openchart-core';",
      "import type { LoadedGeography } from '@openstudio/core/geography/types';",
      "import { feature } from 'topojson-client';",
      "import type { Topology } from 'topojson-specification';",
      "const states = import('us-atlas/states-10m.json');",
      "const world = import('world-atlas/countries-50m.json');",
      "import { US_STATE_NAMES } from './names/us';",
      "import 'vitest';",
      "import 'node:fs';",
      "import '@opendata-ai/openchart-engine';",
      `import '${web}';`,
      `import '${library}';`,
      "import 'react';",
      `import '${app}';`,
      'window.location;',
    ].join('\n');
    expect(violations(source, example)).toEqual([
      'src/example.ts: imports package vitest',
      'src/example.ts: imports package node:fs',
      'src/example.ts: imports package @opendata-ai/openchart-engine',
      `src/example.ts: imports package ${web}`,
      `src/example.ts: imports package ${library}`,
      'src/example.ts: imports package react',
      `src/example.ts: imports ${app}, outside src`,
      'src/example.ts: uses window',
      'src/example.ts: uses react',
    ]);
    expect(violations(path.join(TEST, 'example.ts'), example)).toEqual([
      `test/example.ts: imports package ${web}`,
      `test/example.ts: imports package ${library}`,
      'test/example.ts: imports package react',
      `test/example.ts: imports ${app}, outside package`,
    ]);
    expect(violations(source, "import '../test/helper';")).toEqual([
      'src/example.ts: imports ../test/helper, outside src',
    ]);
    expect(
      violations(source, 'transform.window; const x = { window: steps }; a valid table document.'),
    ).toEqual([]);
    expect(
      violations(source, 'document.body; localStorage.getItem; navigator.storage; fetch(url);'),
    ).toEqual([
      'src/example.ts: uses document.',
      'src/example.ts: uses localStorage',
      'src/example.ts: uses navigator',
      'src/example.ts: uses fetch(',
    ]);
  });
});
