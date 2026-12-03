/**
 * The site reaches the editor's packages through one seam: `src/lib/studio-*.ts`
 * (the landing demos and the build-time exports) and the generated operation
 * reference under `src/pages/docs/reference/`, and only `@openstudio/core` and
 * `@openstudio/mount` through it. Nothing in the site imports the editor app, the
 * library (it writes the reader's own charts) or the assistant. The site's runtime
 * dependencies are pinned too, since its pages share an origin with the editor.
 * OpenChart is a direct dependency because `staticSvg` draws the server render with
 * its static renderer at build time. The workspace's own boundary tests don't scan `apps/site`, so this one does.
 * @vitest-environment node
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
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

/** Each import in `text` that crosses the seam, as `file: why`. */
function crossings(file: string, text: string): string[] {
  return [...text.matchAll(SPECIFIER)].flatMap(([, specifier = '']) => {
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
      '@fontsource/ibm-plex-mono',
      '@fontsource/inter',
      // The Loud theme's rounded face, loaded in the themes section and in the build-time font measure.
      '@fontsource/nunito',
      '@opendata-ai/openchart-core',
      '@opendata-ai/openchart-vanilla',
      '@openstudio/core',
      '@openstudio/mount',
      '@steamfield/ui',
      '@tailwindcss/typography',
      '@tailwindcss/vite',
      'astro',
      'gsap',
      'posthog-js',
      'react',
      'react-dom',
      'satori',
      'sharp',
      'shiki',
      'tailwindcss',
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
  });
});
