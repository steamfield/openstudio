import 'fake-indexeddb/auto';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { encodeFontData, FontFileError, MAX_FONT_BYTES } from '@openstudio/core/theme/files';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { StoreFullError } from '@openstudio/library/errors';
import { createHttpThemeStore } from '@openstudio/library/http-theme-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { tokenHolder } from '@openstudio/library/test/store-token';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { network } from '@openstudio/test-network/node';
import { logRequests } from '@openstudio/test-network/request-log';
import { wrap } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { openThemeStore, THEMES_DB } from '../store/open-theme-store';
import { failThemeWrites, seedRawThemes } from '../test/storage';
import { onThemeChange, type ThemeEvent } from './theme-events';
import { fontBytes as bytes } from './theme-font.test-support';
import {
  deleteTheme,
  duplicateTheme,
  exportThemeFile,
  importTheme,
  listThemes,
  openTheme,
  planThemeImport,
  readThemeFile,
  saveTheme,
  setDefaultTheme,
  themeIdFor,
  uploadFont,
} from './theme-library';

function custom(): StudioTheme {
  return {
    format: 'openstudio-theme',
    version: 1,
    id: 'herald',
    name: 'Herald',
    config: { colors: { categorical: ['#123456', '#abcdef'] } },
    fonts: [],
    footer: { attribution: true },
  };
}
const fileBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
async function hash(data: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data))),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
}
async function fontTheme(store: ThemeStore) {
  const assetId = await uploadFont(store, new Blob([bytes]));
  return {
    ...custom(),
    fonts: [
      {
        family: 'Herald Sans',
        weight: '400',
        style: 'normal',
        assetId,
        data: encodeFontData(bytes),
      },
    ],
  } satisfies StudioTheme;
}
for (const kind of ['memory', 'indexeddb'] as const)
  describe(kind, () => {
    async function setup() {
      const factory = new IDBFactory();
      const store =
        kind === 'memory' ? createMemoryThemeStore() : (await openThemeStore(factory)).themes;
      const events: ThemeEvent[] = [];
      onTestFinished(onThemeChange((event) => events.push(event)));
      return { store, factory, events };
    }
    /** Saves the font theme at a fixed clock and returns what the store kept. */
    async function savedFontTheme(store: ThemeStore) {
      const theme = await fontTheme(store);
      const time = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(time);
      onTestFinished(() => {
        vi.restoreAllMocks();
      });
      const original = structuredClone(theme);
      const meta = await saveTheme(store, theme, null);
      const stored = { ...theme, fonts: theme.fonts.map(({ data: _data, ...font }) => font) };
      return { theme, original, meta, stored, time };
    }
    it('saves without embedded data, leaves its input unchanged and returns complete metadata', async () => {
      const { store } = await setup();
      const { theme, original, meta, stored, time } = await savedFontTheme(store);
      expect(meta).toEqual({
        id: 'herald',
        name: 'Herald',
        revision: 1,
        updatedAt: time,
        status: 'ok',
        assetIds: [theme.fonts[0].assetId],
        editable: true,
      });
      expect(await store.get('herald')).toEqual({ meta, body: JSON.stringify(stored) });
      expect(theme).toEqual(original);
    });
    it('refuses a save at a stale revision with the current metadata and keeps the stored theme', async () => {
      const { store } = await setup();
      const { theme, meta, stored } = await savedFontTheme(store);
      const changed = { ...theme, name: 'Changed' };
      await expect(saveTheme(store, changed, 0)).rejects.toMatchObject({
        name: 'StaleThemeError',
        current: meta,
      });
      await expect(saveTheme(store, changed, 0)).rejects.toBeInstanceOf(StaleThemeError);
      expect(await store.get('herald')).toEqual({ meta, body: JSON.stringify(stored) });
    });
    it('refuses to save a built-in theme', async () => {
      const { store } = await setup();
      await expect(saveTheme(store, BUILT_IN_THEMES[0], null)).rejects.toThrowError(
        new ThemeNotAllowedError(),
      );
      expect(await store.get(BUILT_IN_THEMES[0].id)).toBeNull();
    });
    it('announces only the save that succeeded, not the refused ones', async () => {
      const { store, events } = await setup();
      const { theme } = await savedFontTheme(store);
      await expect(saveTheme(store, { ...theme, name: 'Changed' }, 0)).rejects.toBeInstanceOf(
        StaleThemeError,
      );
      await expect(saveTheme(store, BUILT_IN_THEMES[0], null)).rejects.toBeInstanceOf(
        ThemeNotAllowedError,
      );
      expect(events).toEqual([{ type: 'themeChanged', id: 'herald' }]);
    });
    it('opens a stored theme, a built-in and a missing id as their kinds', async () => {
      const { store } = await setup();
      const { meta, stored } = await savedFontTheme(store);
      expect(await openTheme(store, 'herald')).toEqual({ kind: 'stored', theme: stored, meta });
      expect(await openTheme(store, 'clarity')).toEqual({
        kind: 'built-in',
        theme: BUILT_IN_THEMES[0],
      });
      expect(await openTheme(store, 'missing')).toEqual({ kind: 'missing' });
    });
    it('duplicates built-ins with stable collision names and preserves shared assets after deletion', async () => {
      const { store } = await setup();
      const first = await duplicateTheme(store, BUILT_IN_THEMES[0]);
      const second = await duplicateTheme(store, BUILT_IN_THEMES[0]);
      expect([first.theme, second.theme]).toEqual([
        { ...BUILT_IN_THEMES[0], id: 'copy-of-clarity', name: 'Copy of Clarity' },
        { ...BUILT_IN_THEMES[0], id: 'copy-of-clarity-2', name: 'Copy of Clarity' },
      ]);
      expect((await listThemes(store)).themes.map(({ theme }) => theme)).toEqual([
        ...BUILT_IN_THEMES,
        first.theme,
        second.theme,
      ]);
      const theme = await fontTheme(store);
      const meta = await saveTheme(store, theme, null);
      const copy = await duplicateTheme(store, theme, 'Herald Sport');
      expect(copy.theme).toEqual({
        ...theme,
        id: 'herald-sport',
        name: 'Herald Sport',
        fonts: theme.fonts.map(({ data: _data, ...font }) => font),
      });
      await deleteTheme(store, theme.id, meta.revision);
      const asset = await store.getAsset(theme.fonts[0].assetId);
      if (!asset) throw new Error('The shared font was collected');
      expect(new Uint8Array(await asset.arrayBuffer())).toEqual(bytes);
    });
    it('deletes with revision checks, clears only its own default and announces successful changes', async () => {
      const { store, events } = await setup();
      const { theme, meta } = await duplicateTheme(store, BUILT_IN_THEMES[0]);
      await setDefaultTheme(store, 'broadsheet');
      await expect(deleteTheme(store, theme.id, 0)).rejects.toBeInstanceOf(StaleThemeError);
      await deleteTheme(store, theme.id, meta.revision);
      expect(await store.getDefaultId()).toBe('broadsheet');
      const next = await duplicateTheme(store, BUILT_IN_THEMES[0]);
      await setDefaultTheme(store, next.theme.id);
      await deleteTheme(store, next.theme.id, next.meta.revision);
      expect(await store.getDefaultId()).toBeNull();
      expect((await listThemes(store)).themes.map(({ theme }) => theme)).toEqual(BUILT_IN_THEMES);
      await expect(deleteTheme(store, next.theme.id, next.meta.revision)).rejects.toBeInstanceOf(
        ThemeNotFoundError,
      );
      expect(events).toEqual([
        { type: 'themeChanged', id: theme.id },
        { type: 'defaultChanged' },
        { type: 'themeChanged', id: theme.id },
        { type: 'themeChanged', id: next.theme.id },
        { type: 'defaultChanged' },
        { type: 'themeChanged', id: next.theme.id },
        { type: 'defaultChanged' },
      ]);
    });
    it.each(['duplicate', 'import copy'] as const)(
      'retries a %s slug claimed after listing without changing the other theme',
      async (action) => {
        const { store } = await setup();
        const source = BUILT_IN_THEMES[0];
        const copying =
          action === 'duplicate'
            ? duplicateTheme(store, source)
            : importTheme(store, { kind: 'add', theme: source }, 'copy');
        // Import first awaits its asset writes; let it reach duplicateTheme's list.
        if (action === 'import copy') await Promise.resolve();
        const rival = { ...source, id: 'copy-of-clarity', name: 'Created in another tab' };
        const [copy, rivalMeta] = await Promise.all([copying, saveTheme(store, rival, null)]);
        const expected = { ...source, id: 'copy-of-clarity-2', name: 'Copy of Clarity' };
        expect(copy.theme).toEqual(expected);
        expect(await store.get(rival.id)).toEqual({ meta: rivalMeta, body: JSON.stringify(rival) });
        expect(await store.get(expected.id)).toEqual({
          meta: copy.meta,
          body: JSON.stringify(expected),
        });
      },
    );
    it('plans additions, identical content and each kind of collision including reserved ids', async () => {
      const { store } = await setup();
      const theme = await fontTheme(store);
      expect(await planThemeImport(store, theme)).toEqual({ kind: 'add', theme });
      const meta = await saveTheme(store, theme, null);
      expect(await planThemeImport(store, theme)).toEqual({ kind: 'same', theme });
      // JSON property order has no meaning in the theme format.
      const { name, ...rest } = theme;
      expect(await planThemeImport(store, { name, ...rest })).toEqual({ kind: 'same', theme });
      const differentBytes = new Uint8Array(bytes);
      differentBytes[differentBytes.length - 1] ^= 1;
      for (const changed of [
        { ...theme, config: { colors: { categorical: ['#654321', '#abcdef'] } } },
        { ...theme, name: 'Herald Sport' },
        {
          ...theme,
          fonts: [
            {
              ...theme.fonts[0],
              assetId: await hash(differentBytes),
              data: encodeFontData(differentBytes),
            },
          ],
        },
      ])
        expect(await planThemeImport(store, changed)).toEqual({
          kind: 'collision',
          theme: changed,
          existing: meta,
          canReplace: true,
        });
      const builtin = BUILT_IN_THEMES[0];
      expect(await planThemeImport(store, builtin)).toEqual({ kind: 'same', theme: builtin });
      const changed = { ...builtin, name: 'Other' };
      expect(await planThemeImport(store, changed)).toEqual({
        kind: 'collision',
        theme: changed,
        existing: null,
        canReplace: false,
      });
    });
    /** Reads a Herald theme file whose font claims an untrusted asset id. */
    function heraldFile() {
      return readThemeFile(
        fileBytes({
          ...custom(),
          fonts: [
            {
              family: 'Herald Sans',
              weight: '400',
              style: 'normal',
              assetId: 'untrusted',
              data: encodeFontData(bytes),
            },
          ],
        }),
      );
    }
    /** Imports Herald, then plans a recolored Herald against it: a collision. */
    async function recoloredCollision(store: ThemeStore) {
      const source = await heraldFile();
      const first = await importTheme(store, { kind: 'add', theme: source }, 'add');
      const modified = { ...source, config: { colors: { categorical: ['#654321', '#abcdef'] } } };
      const plan = await planThemeImport(store, modified);
      if (plan.kind !== 'collision') throw new Error('Expected a collision');
      return { source, first, modified, plan };
    }
    it('names an imported font asset by the hash of its bytes', async () => {
      expect((await heraldFile()).fonts[0].assetId).toBe(await hash(bytes));
    });
    it('replacing at the planned revision takes the next revision and keeps the asset', async () => {
      const { store } = await setup();
      const { first, modified, plan } = await recoloredCollision(store);
      const replaced = await importTheme(store, plan, 'replace');
      expect(replaced.meta.revision).toBe(first.meta.revision + 1);
      expect(replaced.theme.config).toEqual(modified.config);
      expect(replaced.meta.assetIds).toEqual([await hash(bytes)]);
    });
    it('importing a collision as a copy adds Copy of and leaves the original unchanged', async () => {
      const { store } = await setup();
      const { modified, plan } = await recoloredCollision(store);
      const beforeCopy = await store.get('herald');
      const copy = await importTheme(store, plan, 'copy');
      expect(copy.theme).toEqual({
        ...modified,
        id: 'copy-of-herald',
        name: 'Copy of Herald',
        fonts: modified.fonts.map(({ data: _data, ...font }) => font),
      });
      expect(await store.get('herald')).toEqual(beforeCopy);
    });
    it('an exported theme file reads back as the same theme with its font data', async () => {
      const { store } = await setup();
      const { source, modified, plan } = await recoloredCollision(store);
      const replaced = await importTheme(store, plan, 'replace');
      const exported = await exportThemeFile(store, replaced.theme);
      expect(exported.name).toBe('herald.theme.json');
      expect(await readThemeFile(exported.bytes)).toEqual({ ...modified, fonts: source.fonts });
    });
    it('replacing again from a plan already used is stale', async () => {
      const { store } = await setup();
      const { plan } = await recoloredCollision(store);
      await importTheme(store, plan, 'replace');
      await expect(importTheme(store, plan, 'replace')).rejects.toBeInstanceOf(StaleThemeError);
    });
    it('export names a font asset the store does not have', async () => {
      const { store } = await setup();
      const source = await heraldFile();
      const missing = { ...custom(), fonts: [{ ...source.fonts[0], assetId: 'absent' }] };
      await expect(exportThemeFile(store, missing)).rejects.toThrowError(
        new ThemeAssetMissingError(['absent']),
      );
    });
    it('export reports every missing asset once in font order', async () => {
      const { store } = await setup();
      const {
        fonts: [font],
      } = await heraldFile();
      const fonts = ['second', 'first', 'second'].map((assetId, index) => ({
        ...font,
        weight: String((index + 1) * 100),
        assetId,
      }));
      const result = exportThemeFile(store, { ...custom(), fonts });
      await expect(result).rejects.toBeInstanceOf(ThemeAssetMissingError);
      await expect(result).rejects.toMatchObject({ assetIds: ['second', 'first'] });
    });
    it('a replacement without an existing record cannot create a custom theme', async () => {
      const { store, events } = await setup();
      const theme = await heraldFile();
      await expect(
        importTheme(
          store,
          { kind: 'collision', theme, existing: null, canReplace: false },
          'replace',
        ),
      ).rejects.toBeInstanceOf(ThemeNotAllowedError);
      expect(await store.list()).toEqual([]);
      expect(await store.getAsset(theme.fonts[0].assetId)).toBeNull();
      expect(events).toEqual([]);
    });
    it.each([false, true])(
      'importing over a built-in is refused (embedded fonts: %s)',
      async (embedded) => {
        const { store } = await setup();
        const { fonts } = await heraldFile();
        const reserved = {
          ...BUILT_IN_THEMES[0],
          name: 'Modified',
          ...(embedded ? { fonts } : {}),
        };
        await expect(
          importTheme(
            store,
            { kind: 'collision', theme: reserved, existing: null, canReplace: false },
            'replace',
          ),
        ).rejects.toBeInstanceOf(ThemeNotAllowedError);
        expect(await store.getAsset(fonts[0].assetId)).toBeNull();
        expect(await store.list()).toEqual([]);
      },
    );
  });

it('refuses a reserved import without fonts before sending a theme write', async () => {
  const origin = 'https://studio.example.org';
  const requests = logRequests(network, (url) => url.origin === origin);
  const store = createHttpThemeStore(`${origin}/_studio/v1`, {
    fetch,
    token: tokenHolder('csrf', async () => null),
  });
  await expect(
    importTheme(store, { kind: 'add', theme: BUILT_IN_THEMES[0] }, 'add'),
  ).rejects.toBeInstanceOf(ThemeNotAllowedError);
  expect(await requests.sent()).toEqual([]);
});

it('makes bounded slugs and resolves collisions including built-ins', () => {
  expect([
    themeIdFor('Herald Sport!', new Set()),
    themeIdFor('Clarity', new Set()),
    themeIdFor('!!!', new Set()),
    themeIdFor('a'.repeat(60), new Set()),
    themeIdFor(`${'a'.repeat(39)} zz`, new Set()),
    themeIdFor('Herald', new Set(['herald', 'herald-2'])),
    themeIdFor('a'.repeat(60), new Set(['a'.repeat(40)])),
  ]).toEqual([
    'herald-sport',
    'clarity-2',
    'theme',
    'a'.repeat(40),
    'a'.repeat(39),
    'herald-3',
    `${'a'.repeat(38)}-2`,
  ]);
});
it.each([new Uint8Array([255]), new TextEncoder().encode('{bad')])(
  'refuses malformed UTF-8 or JSON with the file sentence',
  async (data) => {
    await expect(readThemeFile(data)).rejects.toThrowError(
      new ThemeFormatError(
        'This file is not a theme file. Choose a .theme.json file exported from OpenStudio.',
      ),
    );
  },
);
it('refuses oversized theme files before parsing', async () => {
  await expect(readThemeFile(new Uint8Array(12 * 1024 * 1024 + 1))).rejects.toThrowError(
    new ThemeFormatError('This file is too large to be a theme file.'),
  );
});
it('preserves parser refusals and names missing or invalid embedded data', async () => {
  await expect(readThemeFile(fileBytes({ ...custom(), format: 'other' }))).rejects.toThrowError(
    new ThemeFormatError('The theme\'s "format" field must be "openstudio-theme".'),
  );
  const font = { family: 'Herald Sans', weight: '400', style: 'normal', assetId: 'untrusted' };
  await expect(
    readThemeFile(fileBytes({ ...custom(), fonts: [{ ...font, family: 'Herald;}' }] })),
  ).rejects.toThrowError(
    new ThemeFormatError(
      'The theme\'s "fonts.0.family" field may use only letters, digits, spaces, hyphens and underscores, up to 64 characters, without leading or trailing spaces.',
    ),
  );
  await expect(readThemeFile(fileBytes({ ...custom(), fonts: [font] }))).rejects.toThrowError(
    new ThemeFormatError('The theme\'s "fonts.0.data" field must hold the font file.'),
  );
  await expect(
    readThemeFile(fileBytes({ ...custom(), fonts: [{ ...font, data: 'bad!' }] })),
  ).rejects.toThrowError(
    new ThemeFormatError('The theme\'s "fonts.0.data" field must be base64 WOFF2 data.'),
  );
});
it('opens damaged and newer stored records as unreadable', async () => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  const meta = {
    id: 'herald',
    name: 'Herald',
    revision: 1,
    updatedAt: 100,
    status: 'ok',
    assetIds: [],
    editable: true,
  } as const;
  for (const body of ['{bad', '{"version":2}']) {
    await seedRawThemes([{ meta: { ...meta, assetIds: [] }, body }], factory);
    const record = await themes.get('herald');
    expect(await openTheme(themes, 'herald')).toEqual({ kind: 'unreadable', meta: record?.meta });
  }
});
it('propagates quota refusals without announcing writes', async () => {
  const { themes } = await openThemeStore(new IDBFactory());
  const events: ThemeEvent[] = [];
  onTestFinished(onThemeChange((event) => events.push(event)));
  failThemeWrites();
  await expect(saveTheme(themes, custom(), null)).rejects.toBeInstanceOf(StoreFullError);
  await expect(setDefaultTheme(themes, 'clarity')).rejects.toBeInstanceOf(StoreFullError);
  await expect(uploadFont(themes, new Blob([bytes]))).rejects.toBeInstanceOf(StoreFullError);
  expect(events).toEqual([]);
  expect(await themes.list()).toEqual([]);
});
it('refuses non-WOFF2 uploads without storing an asset', async () => {
  const store = createMemoryThemeStore();
  const data = new Uint8Array([0, 1, 0, 0]);
  await expect(uploadFont(store, new Blob([data]))).rejects.toMatchObject({ reason: 'not-woff2' });
  expect(await store.getAsset(await hash(data))).toBeNull();
});
it('refuses export if an asset disappeared from IndexedDB', async () => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  const theme = await fontTheme(themes);
  await saveTheme(themes, theme, null);
  const db = await wrap(factory.open(THEMES_DB));
  if (!db) throw new Error('No database');
  await db.delete('themeAssets', theme.fonts[0].assetId);
  db.close();
  await expect(exportThemeFile(themes, theme)).rejects.toThrowError(
    new ThemeAssetMissingError([theme.fonts[0].assetId]),
  );
});

it('refuses an oversized upload before reading any bytes', async () => {
  class OversizedFont extends Blob {
    override get size() {
      return MAX_FONT_BYTES + 1;
    }
    override async arrayBuffer(): Promise<ArrayBuffer> {
      throw new Error('Oversized font bytes must not be read.');
    }
  }
  const store = createMemoryThemeStore();
  await expect(uploadFont(store, new OversizedFont())).rejects.toThrowError(
    new FontFileError('too-large', 'This font is over 2 MB. Choose a file of 2 MB or less.'),
  );
  expect(await store.list()).toEqual([]);
});
it('identifies replacing a non-collision import plan as a programmer error', async () => {
  const store = createMemoryThemeStore();
  const replacing = importTheme(store, { kind: 'add', theme: custom() }, 'replace');
  await expect(replacing).rejects.toThrowError(
    new Error('importTheme: replace requires a collision plan.'),
  );
  await replacing.catch((cause: unknown) => {
    if (!(cause instanceof Error)) throw new Error('Expected a programmer error.');
    expect(cause.constructor).toBe(Error);
  });
  expect(await store.list()).toEqual([]);
});
