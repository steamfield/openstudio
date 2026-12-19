import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SOURCE = import.meta.dirname;
const PACKAGE = path.resolve(SOURCE, '..');
const EVAL = path.join(PACKAGE, 'eval');
const TEST = path.join(PACKAGE, 'test');
const TYPESCRIPT = /\.(?:ts|tsx|mts|cts)$/;
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;
// Split so the workspace boundary scan doesn't read these names as this file's own imports.
const WEB = '@openstudio/' + 'web';
const APP_MAIN = '../../../apps/' + 'web/src/main';
const FORBIDDEN_IMPORTS = ['react', 'react-dom', WEB];
const FORBIDDEN: readonly [string, RegExp][] = [
  [
    'window',
    /(?<![.\w$])(?!(?<=[{,]\s*)window\s*:)window\b|\b(?:globalThis|self)\s*(?:\?\.|\.)\s*window\b/,
  ],
  [
    'document',
    // A quoted operation name such as 'document.replaceSpec' is not the DOM global.
    /(?<![.\w$'"`])(?!(?<=[{,]\s*)document\s*:)document\b|\b(?:globalThis|self)\s*(?:\?\.|\.)\s*document\b/,
  ],
  ['localStorage', /\blocalStorage\b/],
  ['sessionStorage', /\bsessionStorage\b/],
  ['indexedDB', /\bindexedDB\b/],
];

function filesUnder(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    return statSync(file).isDirectory() ? filesUnder(file) : [file];
  });
}

function crossing(file: string, specifier: string): string | null {
  if (FORBIDDEN_IMPORTS.some((name) => specifier === name || specifier.startsWith(`${name}/`)))
    return `imports ${specifier}`;
  const target = specifier.startsWith('.')
    ? path.resolve(path.dirname(file), specifier)
    : specifier;
  return /(?:^|[/\\])(?:apps|spike)(?:[/\\]|$)/.test(target) ? `imports ${specifier}` : null;
}

function violations(file: string, text = readFileSync(file, 'utf8')): string[] {
  const imports = [...text.matchAll(SPECIFIER)]
    .map(([, specifier]) => crossing(file, specifier))
    .filter((why): why is string => why !== null);
  const globals = FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(
    ([name]) => `uses ${name}`,
  );
  return [...imports, ...globals].map((why) => `${path.relative(PACKAGE, file)}: ${why}`);
}

describe('assistant boundary', () => {
  it('scans every TypeScript extension, components included', () => {
    expect(
      ['a.ts', 'a.tsx', 'a.mts', 'a.cts', 'a.json', 'a.js'].filter((file) => TYPESCRIPT.test(file)),
    ).toEqual(['a.ts', 'a.tsx', 'a.mts', 'a.cts']);
  });

  it('checks every existing source, evaluation and test-helper TypeScript file', () => {
    const source = filesUnder(SOURCE).filter((file) => TYPESCRIPT.test(file));
    const others = [...filesUnder(EVAL), ...filesUnder(TEST)].filter((file) =>
      TYPESCRIPT.test(file),
    );
    expect(source.length).toBeGreaterThan(0);
    expect(
      [...source, ...others]
        .filter((file) => file !== import.meta.filename)
        .flatMap((file) => violations(file)),
    ).toEqual([]);
  });

  it.each(['src', 'eval', 'test'])(
    'catches forbidden imports in %s, including subpaths and dynamic imports',
    (directory) => {
      const file = path.join(PACKAGE, directory, 'example.ts');
      const imports = [
        "import 'react';",
        "import { createRoot } from 'react-dom/client';",
        "export { jsx } from 'react/jsx-runtime';",
        `import('${WEB}');`,
        `import '${WEB}/editor';`,
        `import '${APP_MAIN}';`,
        "import '../spike/main';",
      ].join('\n');
      expect(violations(file, imports)).toEqual([
        `${directory}/example.ts: imports react`,
        `${directory}/example.ts: imports react-dom/client`,
        `${directory}/example.ts: imports react/jsx-runtime`,
        `${directory}/example.ts: imports ${WEB}`,
        `${directory}/example.ts: imports ${WEB}/editor`,
        `${directory}/example.ts: imports ${APP_MAIN}`,
        `${directory}/example.ts: imports ../spike/main`,
      ]);
    },
  );

  it('catches every forbidden global in source and test files', () => {
    for (const name of ['example.ts', 'example.test.ts']) {
      const file = path.join(SOURCE, name);
      expect(
        violations(
          file,
          [
            'const location = window.location;',
            'const page = document;',
            'localStorage.getItem("key");',
            'sessionStorage.getItem("key");',
            'indexedDB.open("db");',
          ].join('\n'),
        ),
      ).toEqual([
        `src/${name}: uses window`,
        `src/${name}: uses document`,
        `src/${name}: uses localStorage`,
        `src/${name}: uses sessionStorage`,
        `src/${name}: uses indexedDB`,
      ]);
      expect(violations(file, 'globalThis.window; self.document;')).toEqual([
        `src/${name}: uses window`,
        `src/${name}: uses document`,
      ]);
    }
  });

  it('allows core, SDKs and test tools without treating properties as globals', () => {
    expect(
      violations(
        path.join(SOURCE, 'example.test.ts'),
        [
          "import '@openstudio/core/assistant/compute';",
          "import 'openai';",
          "import '@anthropic-ai/sdk';",
          "import '@google/genai';",
          "import 'ajv';",
          "import 'vitest';",
          "import 'node:fs';",
          "import '../src/provider-id';",
          'transform.window; const fields = { window: steps, document: chart };',
          "const call = { name: 'document.replaceSpec' }; // writes through `document.replaceSpec`",
        ].join('\n'),
      ),
    ).toEqual([]);
  });
});
