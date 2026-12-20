/** A server publish draws its fallback, fonts and CSV from the saved project and the theme store. */
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ProjectFormatError } from '@openstudio/core/errors';
import { UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { timeSeriesTable } from '@openstudio/core/test/generate/tables-series';
import { themeFixture } from '@openstudio/core/test/generate/themes';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { ThemeAssetMissingError } from '@openstudio/library/theme-errors';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { FONT_FACES } from '../../src/fonts';
import { createServerGeography } from '../../src/geography';
import { renderFallback } from '../../src/publish/fallback';
import { renderPublish } from '../../src/publish/render';

const bundled = await Promise.all(
  FONT_FACES.map(async (face) => ({
    ...face,
    data: new Uint8Array(await readFile(resolve(import.meta.dirname, '../../src', face.path))),
  })),
);
const fontFile = (file: string) =>
  readFile(new URL(import.meta.resolve(`@openstudio/fonts/files/${file}`))).then(
    (bytes) => new Uint8Array(bytes),
  );
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const INTER_HASH = sha256(await fontFile('InterVariable.woff2'));
const SCHIBSTED = await fontFile('SchibstedGrotesk-Variable.woff2');
/** Without a theme font, OpenChart's default sets titles in Schibsted Grotesk. */
const CLARITY_TITLE = {
  family: 'Schibsted Grotesk Variable',
  weight: '400 900',
  style: 'normal',
  bundledHash: sha256(SCHIBSTED),
  size: SCHIBSTED.length,
};

function publish(project: StudioProject, themes: ThemeStore = createMemoryThemeStore()) {
  return renderPublish(project, {
    themes,
    geography: createServerGeography(),
    runtime: 'b'.repeat(64),
    bundled,
  });
}

/** The PNG's pixel size, read from its IHDR chunk. */
function pngSize(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** The fonts as a reader's fonts.css lists them, without their bytes. */
function faces(fonts: Awaited<ReturnType<typeof publish>>['fonts']) {
  return fonts.map(({ bytes, ...face }) => ({ ...face, size: bytes.length }));
}

/** A stored theme whose own faces of `family` are the given font file. */
async function storeWithUpload(family: string, file: string) {
  const store = createMemoryThemeStore();
  const bytes = await fontFile(file);
  const assetId = await store.putAsset(new Blob([bytes]));
  const theme = {
    ...themeFixture({ name: 'Riverside Herald', base: 'clarity' }),
    fonts: [{ family, weight: '100 900', style: 'normal' as const, assetId }],
  };
  await store.put(
    {
      meta: {
        id: theme.id,
        name: theme.name,
        revision: 0,
        updatedAt: 100,
        status: 'ok',
        assetIds: [assetId],
        editable: true,
      },
      body: JSON.stringify(theme),
    },
    { expectedRevision: null },
  );
  return { store, bytes, assetId };
}

/** A chart whose theme sets its text in `family`. */
function chartIn(family: string): StudioProject {
  const project = chartProject('bar', { seed: 4, rows: 4 });
  project.spec.theme = { ...project.spec.theme, fonts: { family: `"${family}", sans-serif` } };
  return project;
}

test('a chart without a saved width is drawn at the embed default, 2x, with only the faces it uses', async () => {
  const project = chartProject('bar', { seed: 4, rows: 4 });
  delete (project.spec as { width?: number }).width;
  const built = await publish(project);
  expect(built.fallback.width).toBe(640);
  expect(pngSize(built.fallback.bytes)).toEqual({
    width: 1280,
    height: Math.round(built.fallback.height * 2),
  });
  expect(faces(built.fonts)).toEqual([
    {
      family: 'Inter',
      weight: '100 900',
      style: 'normal',
      bundledHash: INTER_HASH,
      size: (await fontFile('InterVariable.woff2')).length,
    },
    CLARITY_TITLE,
  ]);
});

test('the CSV writer writes the rows Get the data ships', async () => {
  const built = await publish(chartProject('table', { seed: 2, rows: 2 }));
  expect(
    built.csv({
      columns: ['Name', 'Rate'],
      rows: [
        { Name: 'Ohio', Rate: 7.3 },
        { Name: 'Texas, east', Rate: 12.5 },
      ],
    }),
  ).toBe('Name,Rate\nOhio,7.3\n"Texas, east",12.5');
});

test('a table too tall for one image publishes a labelled excerpt of its first page', async () => {
  const table = timeSeriesTable({ seed: 2, entityCount: 40, yearCount: 10 });
  const built = await publish(chartProject('table', { seed: 2, table }));
  expect(built.fallback.excerpt).toBe('Excerpt showing 5 of 400 rows.');
  expect(built.fallback.width).toBe(640);
  expect(built.fallback.height).toBeLessThan(600);
});

test('a saved bundled map is attached on a copy and drawn', async () => {
  const project = chartProject('choropleth', { seed: 3, geography: 'us-states' });
  const saved = structuredClone(project);
  const built = await publish(project);
  expect(project).toEqual(saved);
  const geo = (built.project.spec as { geo: { features: unknown } }).geo;
  expect(geo.features).not.toEqual(UNATTACHED_TOPOLOGY);
  expect(pngSize(built.fallback.bytes).width).toBe(1280);
});

test("a theme's uploaded face replaces the bundled face of the same family", async () => {
  const { store, bytes } = await storeWithUpload('Roboto', 'Lora-Variable.woff2');
  const built = await publish(chartIn('Roboto'), store);
  expect(faces(built.fonts)).toEqual([
    {
      family: 'Inter',
      weight: '100 900',
      style: 'normal',
      bundledHash: INTER_HASH,
      size: (await fontFile('InterVariable.woff2')).length,
    },
    { family: 'Roboto', weight: '100 900', style: 'normal', size: bytes.length },
  ]);
});

test('a bundled family the theme names ships with its content hash', async () => {
  const built = await publish(chartIn('Roboto'));
  expect(faces(built.fonts).map(({ family, bundledHash }) => [family, bundledHash])).toEqual([
    ['Inter', INTER_HASH],
    ['Roboto', sha256(await fontFile('Roboto-Variable.woff2'))],
  ]);
});

test('an uploaded family that is not bundled ships without a hash', async () => {
  const { store, bytes } = await storeWithUpload('Herald Sans', 'Lora-Variable.woff2');
  const built = await publish(chartIn('Herald Sans'), store);
  expect(faces(built.fonts).slice(1)).toEqual([
    { family: 'Herald Sans', weight: '100 900', style: 'normal', size: bytes.length },
  ]);
});

test('an uploaded face whose file is gone refuses the publish instead of changing the font', async () => {
  const { store, assetId } = await storeWithUpload('Herald Sans', 'Lora-Variable.woff2');
  const lost: ThemeStore = {
    ...store,
    getAsset: async (id) => (id === assetId ? null : store.getAsset(id)),
  };
  const refused = await publish(chartIn('Herald Sans'), lost).catch((error: unknown) => error);
  expect(refused).toBeInstanceOf(ThemeAssetMissingError);
  expect((refused as ThemeAssetMissingError).assetIds).toEqual([assetId]);
});

test('a missing replacement file still allows the bundled family to publish', async () => {
  const { store, assetId } = await storeWithUpload('Roboto', 'Lora-Variable.woff2');
  const lost: ThemeStore = {
    ...store,
    getAsset: async (id) => (id === assetId ? null : store.getAsset(id)),
  };
  const built = await publish(chartIn('Roboto'), lost);
  expect(faces(built.fonts).map(({ family, bundledHash }) => [family, bundledHash])).toEqual([
    ['Inter', INTER_HASH],
    ['Roboto', sha256(await fontFile('Roboto-Variable.woff2'))],
  ]);
});

test('a family no stored theme has and none bundled refuses the publish', async () => {
  const refused = await publish(chartIn('Herald Sans')).catch((error: unknown) => error);
  expect(refused).toMatchObject({
    name: 'PublishRefusedError',
    reason: 'publish_render',
    message:
      'The server has no font for Herald Sans. Upload the font or choose another family before publishing.',
  });
});

test('a fallback over the canvas area at 1x is refused', async () => {
  const project = chartProject('bar', { seed: 4, rows: 4 });
  Object.assign(project.spec, { width: 5000, height: 4000 });
  const refused = await publish(project).catch((error: unknown) => error);
  expect(refused).toBeInstanceOf(ProjectFormatError);
  expect((refused as Error).message).toBe(
    'This chart is too large to publish: its fallback image exceeds 16777216 pixels. Make the chart smaller.',
  );
});

test('a fallback too large for 2x within the canvas area is drawn at 1x', async () => {
  const project = chartProject('bar', { seed: 4, rows: 4 });
  Object.assign(project.spec, { width: 3000, height: 2000 });
  const built = await publish(project);
  expect(pngSize(built.fallback.bytes).width).toBe(3000);
});

const inter = bundled
  .filter(({ family }) => family === 'Inter')
  .map(({ family, weight, data }) => ({ family, weight, data }));

test('the published excerpt scales its sorted bars against scores beyond the first page', async () => {
  const table = tableSpec(
    Array.from({ length: 1000 }, (_, index) => ({ Rank: 1000 - index, Score: 1000 - index })),
    {
      columns: [{ key: 'Rank' }, { key: 'Score', bar: {} }],
      sort: { column: 'Rank', direction: 'asc' },
      chrome: { subtitle: { text: 'Annual scores' } },
      totalRow: true,
    },
  );
  const options = { width: 640, darkMode: 'off' as const, fonts: inter };
  const actual = await renderFallback(table, options);
  const excerpt = 'Excerpt showing 5 of 1000 rows. Totals omitted.';
  const reference = tableSpec(
    [1, 2, 3, 4, 5].map((rank) => ({ Rank: rank, Score: rank })),
    {
      columns: [{ key: 'Rank' }, { key: 'Score', bar: { maxValue: 1000 } }],
      sort: { column: 'Rank', direction: 'asc' },
      chrome: { subtitle: `${excerpt} Annual scores` },
    },
  );
  const expected = await renderFallback(reference, options);
  expect({ ...actual, bytes: sha256(actual.bytes) }).toEqual({
    ...expected,
    bytes: sha256(expected.bytes),
    excerpt,
  });
});

test('a PNG over the file cap at 2x is drawn again at 1x', async () => {
  const spec = chartProject('bar', { seed: 4, rows: 4 }).spec;
  const atTwo = await renderFallback(spec, { width: 640, darkMode: 'off', fonts: inter });
  const capped = await renderFallback(spec, {
    width: 640,
    darkMode: 'off',
    fonts: inter,
    maxBytes: atTwo.bytes.length - 1,
  });
  expect(pngSize(capped.bytes).width).toBe(640);
});

test('a PNG over the file cap at 1x is refused', async () => {
  const spec = chartProject('bar', { seed: 4, rows: 4 }).spec;
  const refused = await renderFallback(spec, {
    width: 640,
    darkMode: 'off',
    fonts: inter,
    maxBytes: 1024,
  }).catch((error: unknown) => error);
  expect(refused).toBeInstanceOf(ProjectFormatError);
});

test('forcing dark mode changes the published PNG, not its size', async () => {
  const light = chartProject('bar', { seed: 4, rows: 4 });
  const edited = applyOperation(
    light,
    { name: 'theme.setDarkMode', input: { mode: 'force' } },
    { now: () => 0, newId: () => 'id' },
  );
  if (!edited.ok) throw new Error(edited.message);
  const original = (await publish(light)).fallback;
  const dark = (await publish(edited.project)).fallback;
  expect([dark.width, dark.height]).toEqual([original.width, original.height]);
  expect(sha256(dark.bytes)).not.toBe(sha256(original.bytes));
});
