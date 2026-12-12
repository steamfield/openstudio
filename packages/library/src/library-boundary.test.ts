import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SOURCE = import.meta.dirname;
const PACKAGE = path.resolve(SOURCE, '..');
const SHARED_TEST = path.join(PACKAGE, 'test');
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
  const sharedTest = !path.relative(SHARED_TEST, file).startsWith('..');
  const test = !sharedTest && /\.test\.ts$/.test(file);
  if (!specifier.startsWith('.')) {
    const allowed =
      specifier.startsWith('@openstudio/core/') ||
      specifier === '@opendata-ai/openchart-core' ||
      specifier === '@opendata-ai/openchart-vanilla/static';
    return allowed ||
      (test &&
        (specifier === 'vitest' ||
          specifier === 'msw' ||
          specifier.startsWith('@openstudio/test-network/') ||
          specifier === '@openstudio/test-network' ||
          specifier.startsWith('node:')))
      ? null
      : `imports package ${specifier}`;
  }
  const target = path.resolve(path.dirname(file), specifier);
  const base = test || sharedTest ? PACKAGE : SOURCE;
  const relative = path.relative(base, target);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`)
    ? null
    : `imports ${specifier}, outside ${test || sharedTest ? 'package' : 'src'}`;
}
function violations(file: string, text = readFileSync(file, 'utf8')): string[] {
  const imports = [...text.matchAll(SPECIFIER)]
    .map(([, specifier]) => crossing(file, specifier))
    .filter((v): v is string => v !== null);
  const globals =
    /\.test\.ts$/.test(file) && path.relative(SHARED_TEST, file).startsWith('..')
      ? []
      : FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(([name]) => `uses ${name}`);
  return [...imports, ...globals].map((why) => `${path.relative(PACKAGE, file)}: ${why}`);
}
describe('library boundary', () => {
  it('checks source and test files', () => {
    const files = [...filesUnder(SOURCE), ...filesUnder(SHARED_TEST)].filter((file) =>
      /\.ts$/.test(file),
    );
    expect(files.some((file) => !path.relative(SHARED_TEST, file).startsWith('..'))).toBe(true);
    expect(files.some((file) => !file.endsWith('.test.ts'))).toBe(true);
    expect(files.some((file) => file.endsWith('.test.ts'))).toBe(true);
    expect(
      files.filter((file) => file !== import.meta.filename).flatMap((file) => violations(file)),
    ).toEqual([]);
  });
  it('catches forbidden imports and browser globals without flagging allowed imports', () => {
    const source = path.join(SOURCE, 'example.ts');
    const web = '@openstudio/' + 'web/x';
    const app = '../../../apps/' + 'web/src/app/routes';
    const example = [
      "import 'vitest';",
      "import 'msw';",
      "import '@openstudio/test-network';",
      "import '@openstudio/test-network/node';",
      "import 'node:fs';",
      "import '@opendata-ai/openchart-core';",
      "import '@openstudio/core/project';",
      "import '@opendata-ai/openchart-vanilla/static';",
      `import '${web}';`,
      "import 'react';",
      `import '${app}';`,
      'window.location;',
    ].join('\n');
    expect(violations(source, example)).toEqual([
      'src/example.ts: imports package vitest',
      'src/example.ts: imports package msw',
      'src/example.ts: imports package @openstudio/test-network',
      'src/example.ts: imports package @openstudio/test-network/node',
      'src/example.ts: imports package node:fs',
      `src/example.ts: imports package ${web}`,
      'src/example.ts: imports package react',
      `src/example.ts: imports ${app}, outside src`,
      'src/example.ts: uses window',
      'src/example.ts: uses react',
    ]);
    expect(violations(path.join(SOURCE, 'example.test.ts'), example)).toEqual([
      `src/example.test.ts: imports package ${web}`,
      'src/example.test.ts: imports package react',
      `src/example.test.ts: imports ${app}, outside package`,
    ]);
    expect(
      violations(
        path.join(SHARED_TEST, 'fixture.ts'),
        [
          "import 'vitest';",
          "import 'msw';",
          "import '@openstudio/test-network';",
          "import '@openstudio/test-network/node';",
          "import 'node:fs';",
          "import '../src/types';",
          "import './chart-fixtures';",
          "import '@openstudio/core/project';",
          "import '@opendata-ai/openchart-core';",
          "import '@opendata-ai/openchart-vanilla/static';",
        ].join('\n'),
      ),
    ).toEqual([
      'test/fixture.ts: imports package vitest',
      'test/fixture.ts: imports package msw',
      'test/fixture.ts: imports package @openstudio/test-network',
      'test/fixture.ts: imports package @openstudio/test-network/node',
      'test/fixture.ts: imports package node:fs',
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
