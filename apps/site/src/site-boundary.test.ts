/**
 * The site reaches the editor's packages through one seam: `src/lib/studio-*.ts`
 * (the landing demos and the build-time exports) and the generated operation
 * reference under `src/pages/docs/reference/`, and only `@openstudio/core` and
 * `@openstudio/mount` through it, plus `@openstudio/geography` from `src/lib/studio-*.ts`
 * alone and only with `import()`. Nothing in the site imports the editor app, the
 * library (it writes the reader's own charts) or the assistant. The site's runtime
 * dependencies are pinned too, since its pages share an origin with the editor.
 * OpenChart is a direct dependency because `staticSvg` draws the server render with
 * its static renderer at build time. The workspace's own boundary tests don't scan `apps/site`, so this one does.
 * @vitest-environment node
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SITE = path.resolve(import.meta.dirname, '..');
const SOURCE = path.join(SITE, 'src');
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    return statSync(file).isDirectory() ? filesUnder(file) : [file];
  });
}

/** Whether `file` (relative to the site) may import `@openstudio/*`. */
function mayImportStudio(file: string): boolean {
  return /^src\/lib\/studio-[\w-]+\.ts$/.test(file) || file.startsWith('src/pages/docs/reference/');
}

/** The bundled boundaries: only the seam's map loader reads them, and only on demand. */
const GEOGRAPHY = /^@openstudio\/geography(?:\/|$)/;

/**
 * Why an import of `@openstudio/geography` in `file` crosses the seam, or null when it doesn't.
 * Only `src/lib/studio-*.ts` may import it, and only with `import()`, so neither its loader nor a
 * boundary file is in any page's first requests.
 */
function geographyCrossing(file: string, specifier: string, statement: string): string | null {
  if (!/^src\/lib\/studio-[\w-]+\.ts$/.test(file))
    return `${file}: imports ${specifier} outside src/lib/studio-*.ts`;
  if (!/^import\s*\(/.test(statement))
    return `${file}: imports ${specifier} statically; load it with import()`;
  return null;
}

/** Each import in `text` that crosses the seam, as `file: why`. */
function crossings(file: string, text: string): string[] {
  return [...text.matchAll(SPECIFIER)].flatMap(([statement, specifier = '']) => {
    if (GEOGRAPHY.test(specifier)) {
      const why = geographyCrossing(file, specifier, statement);
      return why ? [why] : [];
    }
    if (
      /^@openstudio\/test-network(?:\/|$)/.test(specifier) &&
      (file === 'src/test/network.ts' || /\.(?:test|test-support)\.tsx?$/.test(file))
    )
      return [];
    // Test data comes from core's generator; production imports still go through the seam.
    if (
      specifier.startsWith('@openstudio/core/test/generate/') &&
      (/\.(?:browser\.)?test(?:-support)?\.tsx?$/.test(file) ||
        file.startsWith('src/test/') ||
        file.startsWith('src/demo/test/'))
    )
      return [];
    if (specifier.startsWith('@openstudio/')) {
      if (!/^@openstudio\/(?:core|mount)(?:\/|$)/.test(specifier))
        return [`${file}: imports ${specifier}, which the site never uses`];
      if (!mayImportStudio(file))
        return [`${file}: imports ${specifier} outside src/lib/studio-*.ts`];
    }
    const target = specifier.startsWith('.')
      ? path.relative(SITE, path.resolve(SITE, path.dirname(file), specifier))
      : specifier;
    if (/^(?:\.\.\/web|apps\/web)(?:\/|$)/.test(target))
      return [`${file}: imports the editor app (${specifier})`];
    return [];
  });
}

/** Modules that run only at build time (they read files and render with Node-only code), so no island may reach them. */
const BUILD_ONLY = ['src/lib/studio-export.ts', 'src/components/landing/themes/theme-renders.ts'];

/** The site files `file` imports by relative path, resolved against `sources` (site-relative path to text). */
function localImports(file: string, sources: ReadonlyMap<string, string>): string[] {
  return runtimeImports(file, sources.get(file) ?? '').flatMap((specifier) => {
    if (!specifier.startsWith('.')) return [];
    const target = path.posix.join(path.posix.dirname(file), specifier);
    const found = [
      target,
      `${target}.ts`,
      `${target}.tsx`,
      `${target}/index.ts`,
      `${target}/index.tsx`,
    ].find((candidate) => sources.has(candidate));
    return found ? [found] : [];
  });
}

/** Each build-only module an island (`.tsx`) reaches, directly or through other site modules, as `file: why`. */
function islandReaches(sources: ReadonlyMap<string, string>): string[] {
  // Parse each file once; the walks below revisit shared modules for every island.
  const graph = new Map([...sources.keys()].map((file) => [file, localImports(file, sources)]));
  return [...sources.keys()]
    .filter((file) => file.endsWith('.tsx') && !/\.(?:test|test-support)\.tsx$/.test(file))
    .flatMap((island) => {
      const seen = new Set([island]);
      const queue = [island];
      const reached: string[] = [];
      for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
        for (const next of graph.get(file) ?? []) {
          if (seen.has(next)) continue;
          seen.add(next);
          if (BUILD_ONLY.includes(next)) reached.push(`${island}: reaches build-only ${next}`);
          else queue.push(next);
        }
      }
      return reached;
    });
}

/** Player and state modules that drive the page (DOM, timers on elements); the build reads metadata in Node, so metadata never imports them. */
const DOM_ONLY = [
  'src/demo/player/controller.ts',
  'src/demo/player/cursor.ts',
  'src/demo/player/perform-step.ts',
  'src/demo/player/resolve-target.ts',
  'src/demo/player/run-script.ts',
  'src/demo/player/stage.ts',
  'src/demo/state/bind-field.ts',
];

/** Pure authoring metadata is read by the build without a browser or a React island. */
function isMetadata(file: string): boolean {
  return (
    !/\.(?:test|test-support)\.ts$/.test(file) &&
    (/^src\/landing\/[^/]+\.ts$/.test(file) ||
      /^src\/docs-demos\/.*\.ts$/.test(file) ||
      /^src\/test\/docs-demo-[\w-]+\.ts$/.test(file) ||
      file === 'src/demo/test/fixture/meta.ts')
  );
}

/**
 * Metadata entries that run the real operations, so they reach `@openstudio/mount` through the
 * seam's `studio-demo.ts` re-export; a mount import anywhere else on their path still fails.
 */
const RUNS_OPERATIONS = [
  'src/test/docs-demo-project.ts',
  'src/docs-demos/make-the-chart/maps/maps-project.ts',
];

/** Runtime imports only: erased type imports cannot introduce a renderer dependency. */
function runtimeImports(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const imports: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!node.importClause?.isTypeOnly) imports.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (!node.isTypeOnly) imports.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const argument = node.arguments[0];
      if (argument && ts.isStringLiteral(argument)) imports.push(argument.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return imports;
}

function metadataCrossings(sources: ReadonlyMap<string, string>): string[] {
  const graph = new Map([...sources].map(([file, text]) => [file, runtimeImports(file, text)]));
  return [...sources.keys()].filter(isMetadata).flatMap((entry) => {
    const failures: string[] = [];
    const seen = new Set<string>();
    const walk = (file: string, chain: string[]) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const specifier of graph.get(file) ?? []) {
        const target = specifier.startsWith('.')
          ? path.posix.join(path.posix.dirname(file), specifier)
          : specifier;
        const resolved =
          [
            target,
            `${target}.ts`,
            `${target}.tsx`,
            `${target}/index.ts`,
            `${target}/index.tsx`,
          ].find((candidate) => sources.has(candidate)) ?? target;
        const next = [...chain, resolved];
        const viaSeam =
          RUNS_OPERATIONS.includes(entry) &&
          resolved === '@openstudio/mount' &&
          file === 'src/lib/studio-demo.ts';
        if (viaSeam) continue;
        if (
          /^(?:react|react-dom|gsap|@openstudio\/mount)(?:\/|$)/.test(resolved) ||
          /\.(?:tsx|css)$/.test(resolved) ||
          resolved.startsWith('src/demo/react/') ||
          DOM_ONLY.includes(resolved)
        )
          failures.push(next.join(' → '));
        else if (sources.has(resolved)) walk(resolved, next);
      }
    };
    walk(entry, [entry]);
    return failures;
  });
}

describe('site boundary', () => {
  it('flags an @openstudio import outside the seam and an import of the editor app', () => {
    expect(
      crossings(
        'src/components/landing/hero/Desk.tsx',
        "import { operations } from '@openstudio/core/operations/registry';\nimport x from '../../../../../web/src/main';",
      ),
    ).toEqual([
      'src/components/landing/hero/Desk.tsx: imports @openstudio/core/operations/registry outside src/lib/studio-*.ts',
      'src/components/landing/hero/Desk.tsx: imports the editor app (../../../../../web/src/main)',
    ]);
  });

  it('allows @openstudio imports in the studio modules and the operation reference', () => {
    const text = "import { imageSpec } from '@openstudio/core/publish/image-spec';";
    expect(crossings('src/lib/studio-demo.ts', text)).toEqual([]);
    expect(crossings('src/lib/studio-export.ts', text)).toEqual([]);
    expect(crossings('src/pages/docs/reference/operations.astro', text)).toEqual([]);
    expect(crossings('src/lib/studio.ts', text)).toHaveLength(1);
    const network = "import { network } from '@openstudio/test-network/browser';";
    expect(crossings('src/test/network.ts', network)).toEqual([]);
    expect(crossings('src/components/Desk.browser.test.tsx', network)).toEqual([]);
    expect(crossings('src/components/Desk.test-support.tsx', network)).toEqual([]);
    expect(crossings('src/components/Desk.tsx', network)).toEqual([
      'src/components/Desk.tsx: imports @openstudio/test-network/browser, which the site never uses',
    ]);
    expect(crossings('src/lib/studio-demo.ts', network)).toEqual([
      'src/lib/studio-demo.ts: imports @openstudio/test-network/browser, which the site never uses',
    ]);
  });

  it('allows the core generator only in tests and their support files', () => {
    const text = "import { chartProject } from '@openstudio/core/test/generate/charts';";
    expect([
      ...crossings('src/components/Desk.browser.test.tsx', text),
      ...crossings('src/components/Desk.test-support.tsx', text),
      ...crossings('src/test/fixtures.ts', text),
      ...crossings('src/demo/test/fixture/state.ts', text),
      ...crossings('src/components/Desk.tsx', text),
    ]).toEqual([
      'src/components/Desk.tsx: imports @openstudio/core/test/generate/charts outside src/lib/studio-*.ts',
    ]);
  });

  it('refuses every other @openstudio package, even inside the seam', () => {
    expect(
      crossings(
        'src/lib/studio-demo.ts',
        "import { App } from '@openstudio/web';\nimport { openLibrary } from '@openstudio/library';\nimport { mountVisualization } from '@openstudio/mount';",
      ),
    ).toEqual([
      'src/lib/studio-demo.ts: imports @openstudio/web, which the site never uses',
      'src/lib/studio-demo.ts: imports @openstudio/library, which the site never uses',
    ]);
  });

  it('allows the geography package only in the seam and only through import()', () => {
    const dynamic = "const { loadGeography } = await import('@openstudio/geography/load');";
    const fromStatic = "import { loadGeography } from '@openstudio/geography/load';";
    const bare = "import '@openstudio/geography/load';";
    expect(crossings('src/lib/studio-map.ts', dynamic)).toEqual([]);
    expect(crossings('src/lib/studio-map.ts', `${fromStatic}\n${bare}`)).toEqual([
      'src/lib/studio-map.ts: imports @openstudio/geography/load statically; load it with import()',
      'src/lib/studio-map.ts: imports @openstudio/geography/load statically; load it with import()',
    ]);
    expect(crossings('src/components/landing/maps/MapsDemo.tsx', dynamic)).toEqual([
      'src/components/landing/maps/MapsDemo.tsx: imports @openstudio/geography/load outside src/lib/studio-*.ts',
    ]);
    expect(crossings('src/pages/docs/reference/operations.astro', dynamic)).toEqual([
      'src/pages/docs/reference/operations.astro: imports @openstudio/geography/load outside src/lib/studio-*.ts',
    ]);
  });

  it('flags an island that reaches a build-only module, directly or through another module', () => {
    const sources = new Map([
      [
        'src/components/landing/publish/Frame.tsx',
        "import { publishDownloads } from '../../../lib/studio-export';",
      ],
      ['src/components/landing/themes/Grid.tsx', "import { names } from './names';"],
      ['src/components/landing/themes/names.ts', "import { themeRenders } from './theme-renders';"],
      ['src/components/landing/themes/theme-renders.ts', ''],
      ['src/lib/studio-export.ts', ''],
      [
        'src/components/landing/themes/Themes.astro',
        "import { themeRenders } from './theme-renders';",
      ],
    ]);
    expect(islandReaches(sources)).toEqual([
      'src/components/landing/publish/Frame.tsx: reaches build-only src/lib/studio-export.ts',
      'src/components/landing/themes/Grid.tsx: reaches build-only src/components/landing/themes/theme-renders.ts',
    ]);
  });

  it('follows inline type and empty imports while erasing type-only declarations', () => {
    const sources = new Map([
      ['src/components/TypeOnly.tsx', "import type { StudioTheme } from '../lib/studio-export';"],
      ['src/components/InlineType.tsx', "import { type StudioTheme } from '../lib/studio-export';"],
      ['src/components/Empty.tsx', "import {} from '../lib/studio-export';"],
      ['src/components/Runtime.tsx', "import { parseTheme } from '../lib/studio-export';"],
      ['src/lib/studio-export.ts', ''],
    ]);
    expect(islandReaches(sources)).toEqual([
      'src/components/InlineType.tsx: reaches build-only src/lib/studio-export.ts',
      'src/components/Empty.tsx: reaches build-only src/lib/studio-export.ts',
      'src/components/Runtime.tsx: reaches build-only src/lib/studio-export.ts',
    ]);
  });

  it('keeps metadata transitively free of React, GSAP, mount, TSX, CSS and demo React imports', () => {
    const sources = new Map(
      filesUnder(SOURCE)
        .filter((file) => /\.(?:ts|tsx)$/.test(file))
        .map((file) => [path.relative(SITE, file), readFileSync(file, 'utf8')]),
    );
    expect(metadataCrossings(sources)).toEqual([]);
  });

  it('keeps docs-demos metadata modules free of React, GSAP and DOM-only modules, and leaves their islands alone', () => {
    const sources = new Map([
      [
        'src/docs-demos/get-started/first-chart.ts',
        "import { meta } from './steps'; import './first-chart.css';",
      ],
      [
        'src/docs-demos/get-started/steps.ts',
        "import { useState } from 'react'; import gsap from 'gsap';",
      ],
      [
        'src/docs-demos/get-started/clean.ts',
        "import type { ReactNode } from 'react'; import { chapter } from '../../demo/player/script';",
      ],
      ['src/demo/player/script.ts', ''],
      [
        'src/docs-demos/get-started/drives-page.ts',
        "import { createController } from '../../demo/player/controller';",
      ],
      ['src/demo/player/controller.ts', ''],
      ['src/docs-demos/get-started/FirstChart.tsx', "import { useState } from 'react';"],
      [
        'src/docs-demos/get-started/first-chart.browser.test.tsx',
        "import { render } from 'react';",
      ],
    ]);
    expect(metadataCrossings(sources)).toEqual([
      'src/docs-demos/get-started/first-chart.ts → src/docs-demos/get-started/steps.ts → react',
      'src/docs-demos/get-started/first-chart.ts → src/docs-demos/get-started/steps.ts → gsap',
      'src/docs-demos/get-started/first-chart.ts → src/docs-demos/get-started/first-chart.css',
      'src/docs-demos/get-started/steps.ts → react',
      'src/docs-demos/get-started/steps.ts → gsap',
      'src/docs-demos/get-started/drives-page.ts → src/demo/player/controller.ts',
    ]);
  });

  it('names runtime dependency chains and ignores erased type imports and exports', () => {
    const sources = new Map([
      [
        'src/landing/probe.ts',
        "import './helper'; import type { X } from 'react'; export type { Y } from 'gsap'; import { type Z } from '@openstudio/mount'; export { type W } from './Bad.tsx';",
      ],
      ['src/landing/helper.ts', "export * from '../demo/index';"],
      [
        'src/demo/index.ts',
        "export * from './bad'; import './bad.css'; import 'gsap'; import '@openstudio/mount'; import 'react-dom'; import './react/pure';",
      ],
      ['src/demo/bad/index.tsx', ''],
      ['src/demo/react/pure.ts', ''],
    ]);
    const from = (entry: string) => [
      `${entry} → src/landing/helper.ts → src/demo/index.ts → src/demo/bad/index.tsx`,
      `${entry} → src/landing/helper.ts → src/demo/index.ts → src/demo/bad.css`,
      `${entry} → src/landing/helper.ts → src/demo/index.ts → gsap`,
      `${entry} → src/landing/helper.ts → src/demo/index.ts → @openstudio/mount`,
      `${entry} → src/landing/helper.ts → src/demo/index.ts → react-dom`,
      `${entry} → src/landing/helper.ts → src/demo/index.ts → src/demo/react/pure.ts`,
    ];
    expect(metadataCrossings(sources)).toEqual([
      ...from('src/landing/probe.ts'),
      'src/landing/probe.ts → @openstudio/mount',
      'src/landing/probe.ts → src/landing/Bad.tsx',
      ...from('src/landing/helper.ts').map((chain) =>
        chain.replace('src/landing/helper.ts → src/landing/helper.ts', 'src/landing/helper.ts'),
      ),
    ]);
  });

  it('pins the runtime dependencies', () => {
    const manifest = JSON.parse(readFileSync(path.join(SITE, 'package.json'), 'utf8'));
    expect(Object.keys(manifest.dependencies).sort()).toEqual([
      '@astrojs/markdown-satteri',
      '@astrojs/mdx',
      '@astrojs/react',
      '@astrojs/sitemap',
      // OpenChart's renderStaticPNG rasterizes the publish PNG at build time with the fonts it measured.
      '@cf-wasm/resvg',
      '@fontsource-variable/newsreader',
      '@fontsource-variable/schibsted-grotesk',
      // The Broadsheet theme's face, as the editor ships it, loaded in the themes section and the build-time measure.
      '@fontsource-variable/source-serif-4',
      '@fontsource/ibm-plex-mono',
      '@fontsource/inter',
      // The Loud theme's rounded face, loaded in the themes section and in the build-time font measure.
      '@fontsource/nunito',
      '@opendata-ai/openchart-core',
      '@opendata-ai/openchart-vanilla',
      '@openstudio/core',
      // The bundled boundaries the maps section draws, loaded on demand by src/lib/studio-map.ts.
      '@openstudio/geography',
      '@openstudio/mount',
      '@steamfield/ui',
      '@tailwindcss/typography',
      '@tailwindcss/vite',
      'astro',
      // bidi-js, buffer, fontkit and unicode-properties are the optional peers OpenChart's static PNG renderer and font measure import.
      'bidi-js',
      'buffer',
      'fontkit',
      'gsap',
      'posthog-js',
      'react',
      'react-dom',
      'satori',
      'sharp',
      'shiki',
      'tailwindcss',
      'unicode-properties',
      'yaml',
    ]);
  });

  it('holds for every source file in the site', () => {
    const files = filesUnder(SOURCE).filter(
      // This file quotes forbidden imports as test input.
      (file) => /\.(?:ts|tsx|astro|mdx)$/.test(file) && file !== import.meta.filename,
    );
    expect(files.length).toBeGreaterThan(50);
    expect(
      files.flatMap((file) =>
        crossings(path.relative(SITE, file).split(path.sep).join('/'), readFileSync(file, 'utf8')),
      ),
    ).toEqual([]);
    const sources = new Map(
      files.map((file) => [
        path.relative(SITE, file).split(path.sep).join('/'),
        readFileSync(file, 'utf8'),
      ]),
    );
    expect(islandReaches(sources)).toEqual([]);
  });
});
