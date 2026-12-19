/**
 * The theme service: built-ins plus stored themes, and the default for new charts. Phase 1 is the
 * read side and the default; save, duplicate, delete, import and `themeAssets` are phase 4.
 */

import { resolveTheme } from '@opendata-ai/openchart-core';
import { sameJson } from '@openstudio/core/document';
import type { StudioProject } from '@openstudio/core/project';
import { BUILT_IN_THEMES, builtInTheme } from '@openstudio/core/theme/built-in';
import {
  checkWoff2,
  decodeFontData,
  encodeFontData,
  FontFileError,
  MAX_FONT_BYTES,
  themeFamilies,
} from '@openstudio/core/theme/files';
import { parseTheme, ThemeFormatError } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
} from '@openstudio/library/theme-errors';
import { allowWrite } from '@openstudio/library/theme-record';
import type { ThemeMeta, ThemeStore } from '@openstudio/library/theme-types';
import type { ChartMeta } from '@openstudio/library/types';
import { BUNDLED_CHART_FAMILIES, RESERVED_UPLOAD_FAMILIES } from './fonts';
import { announceThemeChange } from './theme-events';

/** The themes this browser can offer. */
export interface ThemeListing {
  themes: ListedTheme[];
  /** The store's list failed; built-ins are still listed. */
  failed: boolean;
}

/** One row of the theme list. */
export interface ListedTheme {
  id: string;
  name: string;
  builtIn: boolean;
  /** False for damaged and newer stored themes. */
  selectable: boolean;
  /** Why a stored row cannot be selected; null for a readable theme. */
  unreadable: 'damaged' | 'newer' | null;
  /** The first six categorical colors, light values. */
  swatches: string[];
  /** The parsed theme, or null when it is not selectable. */
  theme: StudioTheme | null;
}

/** Built-ins first in `BUILT_IN_IDS` order, then stored themes by name. Never rejects. */
export async function listThemes(store: ThemeStore): Promise<ThemeListing> {
  const builtIns = BUILT_IN_THEMES.map((theme) => listed(theme, true));
  try {
    const records = (await store.list()).sort((a, b) => a.meta.name.localeCompare(b.meta.name));
    const stored = records.map(({ meta, body }): ListedTheme => {
      if (meta.status === 'ok') {
        try {
          return listed(parseTheme(JSON.parse(body)), false);
        } catch (cause) {
          warnUnreadable(meta.id, 'damaged', cause);
        }
      } else warnUnreadable(meta.id, meta.status);
      return {
        id: meta.id,
        name: meta.name,
        builtIn: false,
        selectable: false,
        unreadable: meta.status === 'newer' ? 'newer' : 'damaged',
        swatches: [],
        theme: null,
      };
    });
    return { themes: [...builtIns, ...stored], failed: false };
  } catch (cause) {
    console.error('This browser could not load themes.', cause);
    return { themes: builtIns, failed: true };
  }
}

/** The default for new charts. Never rejects: null when unset, missing, damaged, newer or unreadable. */
export async function defaultTheme(store: ThemeStore): Promise<StudioTheme | null> {
  try {
    const id = await store.getDefaultId();
    if (id === null) return null;
    const builtIn = builtInTheme(id);
    if (builtIn) return builtIn;
    const record = await store.get(id);
    if (record?.meta.status === 'ok') {
      try {
        return parseTheme(JSON.parse(record.body));
      } catch (cause) {
        warnDefault(id, cause);
        return null;
      }
    }
    warnDefault(id);
  } catch (cause) {
    if (!reportedDefaultError) {
      reportedDefaultError = true;
      console.error('This browser could not load its default theme.', cause);
    }
  }
  return null;
}

/** Sets or clears the default. @throws StoreFullError, ThemeNotAllowedError, StoreUnavailableError */
export async function setDefaultTheme(store: ThemeStore, id: string | null): Promise<void> {
  await store.setDefaultId(id);
  announceThemeChange({ type: 'defaultChanged' });
}

const warned = new Set<string>();
let reportedDefaultError = false;

function warnOnce(key: string, message: string, cause?: unknown) {
  if (warned.has(key)) return;
  warned.add(key);
  if (cause === undefined) console.warn(message);
  else console.warn(message, cause);
}

function warnUnreadable(id: string, status: Exclude<ThemeMeta['status'], 'ok'>, cause?: unknown) {
  const message =
    status === 'newer'
      ? `The theme “${id}” was saved by a newer version of OpenStudio.`
      : `The theme “${id}” is damaged.`;
  warnOnce(id, message, cause);
}

function warnDefault(id: string, cause?: unknown) {
  warnOnce(
    `default:${id}`,
    `The default theme “${id}” is missing or cannot be read. Using no default theme.`,
    cause,
  );
}

/** A readable theme and the swatches shown in both theme lists. */
export function listed(theme: StudioTheme, builtIn: boolean): ListedTheme {
  return {
    id: theme.id,
    name: theme.name,
    builtIn,
    selectable: true,
    unreadable: null,
    swatches: resolveTheme(theme.config).colors.categorical.slice(0, 6),
    theme,
  };
}

export type OpenedTheme =
  | { kind: 'built-in'; theme: StudioTheme }
  | { kind: 'stored'; theme: StudioTheme; meta: ThemeMeta }
  | { kind: 'unreadable'; meta: ThemeMeta }
  | { kind: 'missing' };
/** @throws StoreUnavailableError */
export async function openTheme(store: ThemeStore, id: string): Promise<OpenedTheme> {
  const builtIn = builtInTheme(id);
  if (builtIn) return { kind: 'built-in', theme: builtIn };
  const record = await store.get(id);
  if (!record) return { kind: 'missing' };
  if (record.meta.status === 'ok') {
    try {
      return { kind: 'stored', theme: parseTheme(JSON.parse(record.body)), meta: record.meta };
    } catch (cause) {
      warnUnreadable(id, 'damaged', cause);
    }
  }
  return { kind: 'unreadable', meta: record.meta };
}
/** Slug of name in [a-z0-9-] (max 40), never a built-in or taken id; "-2", "-3"… on collision; "theme" when empty. */
export function themeIdFor(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'theme';
  let id = base;
  let suffix = 2;
  while (builtInTheme(id) || taken.has(id)) {
    const ending = `-${suffix++}`;
    id = base.slice(0, 40 - ending.length).replace(/-+$/, '') + ending;
  }
  return id;
}

function withoutFontData(theme: StudioTheme): StudioTheme {
  return { ...theme, fonts: theme.fonts.map(({ data: _data, ...font }) => font) };
}

async function fontHash(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
/** Puts the theme with every fonts[].data removed and updatedAt = now, then announces themeChanged.
 * @throws StaleThemeError, StoreFullError, StoreUnavailableError, ThemeNotAllowedError, ThemeFormatError, ThemeAssetMissingError */
export async function saveTheme(
  store: ThemeStore,
  theme: StudioTheme,
  expectedRevision: number | null,
): Promise<ThemeMeta> {
  const stored = withoutFontData(parseTheme(theme));
  const meta = await store.put(
    {
      meta: {
        id: stored.id,
        name: stored.name,
        revision: 0,
        updatedAt: Date.now(),
        status: 'ok',
        assetIds: [...new Set(stored.fonts.map(({ assetId }) => assetId))],
        editable: true,
      },
      body: JSON.stringify(stored),
    },
    { expectedRevision },
  );
  announceThemeChange({ type: 'themeChanged', id: stored.id });
  return meta;
}
/** Saves source under themeIdFor(name) with name `Copy of <source.name>` unless given; same assetIds. @throws as saveTheme */
export async function duplicateTheme(
  store: ThemeStore,
  source: StudioTheme,
  name?: string,
): Promise<{ theme: StudioTheme; meta: ThemeMeta }> {
  const valid = parseTheme(source);
  const copyName = name ?? `Copy of ${valid.name}`;
  const taken = new Set((await store.list()).map(({ meta }) => meta.id));
  for (let attempt = 1; ; attempt += 1) {
    const theme = withoutFontData({ ...valid, id: themeIdFor(copyName, taken), name: copyName });
    try {
      return { theme, meta: await saveTheme(store, theme, null) };
    } catch (cause) {
      // A competing creation can claim the slug after list. Limit retries under contention.
      if (!(cause instanceof StaleThemeError) || cause.current === null || attempt >= 8)
        throw cause;
      taken.add(theme.id);
    }
  }
}
/** Deletes and announces. @throws ThemeNotFoundError, StaleThemeError, ThemeNotAllowedError, StoreFullError, StoreUnavailableError */
export async function deleteTheme(
  store: ThemeStore,
  id: string,
  expectedRevision: number,
): Promise<void> {
  const wasDefault = (await store.getDefaultId()) === id;
  await store.delete(id, { expectedRevision });
  announceThemeChange({ type: 'themeChanged', id });
  if (wasDefault) announceThemeChange({ type: 'defaultChanged' });
}
/** Validates and hashes a font without persisting its bytes. @throws FontFileError */
export async function prepareFont(file: Blob): Promise<{ assetId: string; bytes: Uint8Array }> {
  if (file.size > MAX_FONT_BYTES)
    throw new FontFileError('too-large', 'This font is over 2 MB. Choose a file of 2 MB or less.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  checkWoff2(bytes);
  return { assetId: await fontHash(bytes), bytes };
}

/** checkWoff2, then putAsset. @throws FontFileError, StoreFullError, StoreUnavailableError */
export async function uploadFont(store: ThemeStore, file: Blob): Promise<string> {
  const { bytes } = await prepareFont(file);
  return store.putAsset(new Blob([new Uint8Array(bytes)]));
}
export const MAX_THEME_FILE_BYTES = 12 * 1024 * 1024;

/** UTF-8 JSON, parseTheme, every font has data passing decodeFontData; assetId rewritten to sha256(data). @throws ThemeFormatError */
export async function readThemeFile(bytes: Uint8Array): Promise<StudioTheme> {
  if (bytes.byteLength > MAX_THEME_FILE_BYTES)
    throw new ThemeFormatError('This file is too large to be a theme file.');
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (cause) {
    throw new ThemeFormatError(
      'This file is not a theme file. Choose a .theme.json file exported from OpenStudio.',
      { cause },
    );
  }
  const theme = parseTheme(value);
  const fonts = await Promise.all(
    theme.fonts.map(async (font, index) => {
      if (font.data === undefined)
        throw new ThemeFormatError(
          `The theme's "fonts.${index}.data" field must hold the font file.`,
        );
      return { ...font, assetId: await fontHash(decodeFontData(font.data, index)) };
    }),
  );
  return { ...theme, fonts };
}
export type ThemeImportPlan =
  | { kind: 'add'; theme: StudioTheme }
  | { kind: 'same'; theme: StudioTheme }
  | { kind: 'collision'; theme: StudioTheme; existing: ThemeMeta | null; canReplace: boolean };
/** @throws StoreUnavailableError, ThemeFormatError */
export async function planThemeImport(
  store: ThemeStore,
  theme: StudioTheme,
): Promise<ThemeImportPlan> {
  const normalized = parseTheme(theme);
  const fonts = await Promise.all(
    normalized.fonts.map(async (font, index) =>
      font.data === undefined
        ? font
        : { ...font, assetId: await fontHash(decodeFontData(font.data, index)) },
    ),
  );
  const incoming = { ...normalized, fonts };
  const opened = await openTheme(store, incoming.id);
  if (opened.kind === 'missing') return { kind: 'add', theme: incoming };
  if (
    (opened.kind === 'built-in' || opened.kind === 'stored') &&
    sameJson(withoutFontData(opened.theme), withoutFontData(incoming))
  )
    return { kind: 'same', theme: incoming };
  return {
    kind: 'collision',
    theme: incoming,
    existing: opened.kind === 'built-in' ? null : opened.meta,
    canReplace: opened.kind !== 'built-in' && opened.meta.editable,
  };
}
/** putAsset for each font, then saveTheme. 'copy' uses duplicate naming. @throws as saveTheme */
export async function importTheme(
  store: ThemeStore,
  plan: Exclude<ThemeImportPlan, { kind: 'same' }>,
  choice: 'add' | 'replace' | 'copy',
): Promise<{ theme: StudioTheme; meta: ThemeMeta }> {
  const valid = parseTheme(plan.theme);
  // Only the store defines reserved ids. Consult it before any upload or HTTP write.
  if (choice !== 'copy') allowWrite(valid.id);
  let revision: number | null = null;
  if (choice === 'replace') {
    if (plan.kind !== 'collision')
      throw new Error('importTheme: replace requires a collision plan.');
    // A missing replacement target must never turn a replace into a create.
    if (!plan.existing || !plan.canReplace) throw new ThemeNotAllowedError();
    revision = plan.existing.revision;
  }
  // Validate all embedded files before the first asset write.
  const files = valid.fonts.map((font, index) => {
    if (font.data === undefined)
      throw new ThemeFormatError(
        `The theme's "fonts.${index}.data" field must hold the font file.`,
      );
    return decodeFontData(font.data, index);
  });
  const fonts = await Promise.all(
    valid.fonts.map(async (font, index) => ({
      ...font,
      assetId: await store.putAsset(new Blob([new Uint8Array(files[index])])),
    })),
  );
  const theme = withoutFontData({ ...valid, fonts });
  if (choice === 'copy') return duplicateTheme(store, theme);
  return { theme, meta: await saveTheme(store, theme, revision) };
}
/** `<id>.theme.json` with every font's data filled. @throws ThemeAssetMissingError, StoreUnavailableError */
export async function exportThemeFile(
  store: ThemeStore,
  theme: StudioTheme,
): Promise<{ name: string; bytes: Uint8Array }> {
  const assets = await Promise.all(
    theme.fonts.map(async (font) => ({ font, file: await store.getAsset(font.assetId) })),
  );
  const missing = new Set<string>();
  const available: { font: StudioTheme['fonts'][number]; file: Blob }[] = [];
  for (const { font, file } of assets) {
    if (file === null) missing.add(font.assetId);
    else available.push({ font, file });
  }
  if (missing.size) throw new ThemeAssetMissingError([...missing]);
  const fonts = await Promise.all(
    available.map(async ({ font, file }) => ({
      ...font,
      data: encodeFontData(new Uint8Array(await file.arrayBuffer())),
    })),
  );
  return {
    name: `${theme.id}.theme.json`,
    bytes: new TextEncoder().encode(JSON.stringify({ ...theme, fonts }, null, 2)),
  };
}
export interface ThemeAssetFont {
  family: string;
  weight: string;
  style: 'normal' | 'italic';
  bytes: Uint8Array;
}
export interface ThemeAssets {
  fonts: ThemeAssetFont[];
  missingFamilies: string[];
}
/** Finding 18: for each themeFamilies(spec.theme) not in RESERVED_UPLOAD_FAMILIES, every face of that family from one stored ok theme
 * (the ref'd theme first, then the latest updatedAt), so a theme's own faces replace a bundled family of the same name.
 * Unresolved families go to missingFamilies, except bundled ones, which fall back to the bundled face. Never rejects: on a store failure, one console.error and no fonts. */
export async function themeAssets(store: ThemeStore, project: StudioProject): Promise<ThemeAssets> {
  const reserved = new Set(RESERVED_UPLOAD_FAMILIES.map((family) => family.toLowerCase()));
  const bundled = new Set(BUNDLED_CHART_FAMILIES.map((family) => family.toLowerCase()));
  const families = themeFamilies(project.spec.theme).filter(
    (family) => !reserved.has(family.toLowerCase()),
  );
  if (!families.length) return { fonts: [], missingFamilies: [] };
  try {
    const records = (await store.list())
      .filter(({ meta }) => meta.status === 'ok')
      .sort((a, b) => {
        const ref = project.theme?.ref?.id;
        return (
          Number(b.meta.id === ref) - Number(a.meta.id === ref) ||
          b.meta.updatedAt - a.meta.updatedAt ||
          a.meta.id.localeCompare(b.meta.id)
        );
      });
    const themes = records.flatMap(({ meta, body }) => {
      try {
        return [parseTheme(JSON.parse(body))];
      } catch (cause) {
        warnUnreadable(meta.id, 'damaged', cause);
        return [];
      }
    });
    const fonts: ThemeAssetFont[] = [];
    const missingFamilies: string[] = [];
    for (const family of families) {
      let resolved = false;
      for (const theme of themes) {
        const faces = theme.fonts.filter(
          (font) => font.family.toLowerCase() === family.toLowerCase(),
        );
        if (!faces.length) continue;
        const files = await Promise.all(faces.map((font) => store.getAsset(font.assetId)));
        if (files.some((file) => file === null)) continue;
        const loaded = await Promise.all(
          faces.map(async (font, index) => {
            const file = files[index];
            if (!file) throw new ThemeAssetMissingError([font.assetId]);
            return {
              family: font.family,
              weight: font.weight,
              style: font.style,
              bytes: new Uint8Array(await file.arrayBuffer()),
            };
          }),
        );
        fonts.push(...loaded);
        resolved = true;
        break;
      }
      if (!resolved && !bundled.has(family.toLowerCase())) missingFamilies.push(family);
    }
    return { fonts, missingFamilies };
  } catch (cause) {
    console.error('This browser could not load theme fonts.', cause);
    return { fonts: [], missingFamilies: families };
  }
}
/** Live ok charts per themeId. */
export function chartsByTheme(
  charts: readonly Pick<ChartMeta, 'themeId' | 'deletedAt' | 'status'>[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const chart of charts) {
    if (chart.status === 'ok' && chart.deletedAt === undefined && chart.themeId)
      counts.set(chart.themeId, (counts.get(chart.themeId) ?? 0) + 1);
  }
  return counts;
}
