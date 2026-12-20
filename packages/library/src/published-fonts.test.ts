/** Which uploaded and bundled faces a published chart ships, shared by the editor and the server. */
import type { StudioProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { describe, expect, it } from 'vitest';
import { themeRecord } from '../test/describe-theme-store';
import { createMemoryThemeStore } from './memory-theme-store';
import { bundledFaces, RESERVED_UPLOAD_FAMILIES, uploadedFaces } from './published-fonts';
import type { ThemeStore } from './theme-types';

const RULES = { reserved: RESERVED_UPLOAD_FAMILIES, bundled: ['Inter', 'Roboto'] };

/** A chart whose theme sets its text in `family`, following the stored theme `ref` when given. */
function chartIn(family: string, ref?: string): StudioProject {
  const project = chartProject('bar', { seed: 4, rows: 4 });
  project.spec.theme = { fonts: { family: `"${family}", sans-serif` } };
  if (ref) project.theme = { ref: { id: ref, name: ref } };
  return project;
}

/** Stores a theme whose one "Herald Sans" face is `bytes`, last updated at `updatedAt`. */
async function storeTheme(store: ThemeStore, id: string, bytes: number[], updatedAt: number) {
  const assetId = await store.putAsset(new Blob([new Uint8Array(bytes)]));
  const record = themeRecord(id, [assetId]);
  await store.put({ ...record, meta: { ...record.meta, updatedAt } }, { expectedRevision: null });
  return assetId;
}

describe('uploadedFaces', () => {
  it("takes the chart's own theme before a more recently updated one", async () => {
    const store = createMemoryThemeStore();
    await storeTheme(store, 'herald', [1, 2], 100);
    await storeTheme(store, 'tribune', [3, 4], 200);
    const found = await uploadedFaces(store, chartIn('Herald Sans', 'herald'), RULES);
    expect(found).toEqual({
      fonts: [
        { family: 'Herald Sans', weight: '400', style: 'normal', bytes: new Uint8Array([1, 2]) },
      ],
      missingFamilies: [],
      missingAssets: [],
      damagedThemes: [],
    });
  });

  it('takes the most recently updated theme when the chart follows none', async () => {
    const store = createMemoryThemeStore();
    await storeTheme(store, 'herald', [1, 2], 100);
    await storeTheme(store, 'tribune', [3, 4], 200);
    const found = await uploadedFaces(store, chartIn('Herald Sans'), RULES);
    expect(found.fonts.map(({ bytes }) => [...bytes])).toEqual([[3, 4]]);
  });

  it('skips a theme missing a file for the next one and names the missing file', async () => {
    const store = createMemoryThemeStore();
    const lostId = await storeTheme(store, 'tribune', [3, 4], 200);
    await storeTheme(store, 'herald', [1, 2], 100);
    const lost: ThemeStore = {
      ...store,
      getAsset: async (id) => (id === lostId ? null : store.getAsset(id)),
    };
    const found = await uploadedFaces(lost, chartIn('Herald Sans'), RULES);
    expect(found.fonts.map(({ bytes }) => [...bytes])).toEqual([[1, 2]]);
    expect(found.missingAssets).toEqual([lostId]);
  });

  it('reports a family no theme supplies unless a bundled face covers it', async () => {
    const store = createMemoryThemeStore();
    expect(await uploadedFaces(store, chartIn('Herald Sans'), RULES)).toEqual({
      fonts: [],
      missingFamilies: ['Herald Sans'],
      missingAssets: [],
      damagedThemes: [],
    });
    expect((await uploadedFaces(store, chartIn('Roboto'), RULES)).missingFamilies).toEqual([]);
  });

  it('never looks up a reserved family, so no upload replaces it', async () => {
    const store = createMemoryThemeStore();
    const assetId = await store.putAsset(new Blob([new Uint8Array([5])]));
    const record = themeRecord('herald', [assetId]);
    const body = JSON.parse(record.body);
    body.fonts[0].family = 'Inter';
    await store.put({ ...record, body: JSON.stringify(body) }, { expectedRevision: null });
    const found = await uploadedFaces(store, chartIn('Inter'), RULES);
    expect(found).toEqual({ fonts: [], missingFamilies: [], missingAssets: [], damagedThemes: [] });
  });

  it('skips a stored theme whose body no longer parses and names it', async () => {
    const store = createMemoryThemeStore();
    await storeTheme(store, 'herald', [1, 2], 100);
    const damaged: ThemeStore = {
      ...store,
      list: async () =>
        (await store.list()).map((record) => ({ ...record, body: '{"format":"other"}' })),
    };
    const found = await uploadedFaces(damaged, chartIn('Herald Sans'), RULES);
    expect(found.damagedThemes.map(({ id }) => id)).toEqual(['herald']);
    expect(found.missingFamilies).toEqual(['Herald Sans']);
  });
});

describe('bundledFaces', () => {
  const catalog = new Map([
    ['inter', ['inter.woff2']],
    ['inter variable', ['inter.woff2']],
    ['roboto', ['roboto.woff2']],
    ['schibsted grotesk variable', ['schibsted.woff2']],
  ]);

  it('ships the default face and the faces the theme names, each once', () => {
    const spec = chartIn('Roboto').spec;
    spec.theme = {
      ...spec.theme,
      chrome: { title: { fontFamily: '"Inter Variable", sans-serif' } },
    };
    expect(bundledFaces(spec, [], catalog, ['inter.woff2'])).toEqual([
      'inter.woff2',
      'roboto.woff2',
    ]);
  });

  it('omits a bundled face an upload of the same family replaces', () => {
    expect(
      bundledFaces(chartIn('Roboto').spec, [{ family: 'roboto' }], catalog, ['inter.woff2']),
    ).toEqual(['inter.woff2']);
  });

  it("adds OpenChart's default title face when the theme sets no font", () => {
    const spec = chartIn('Roboto').spec;
    spec.theme = undefined;
    expect(bundledFaces(spec, [], catalog, ['inter.woff2'])).toEqual([
      'inter.woff2',
      'schibsted.woff2',
    ]);
  });
});
