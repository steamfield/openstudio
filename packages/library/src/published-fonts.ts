/**
 * Chooses the font faces a published chart ships: a stored theme's uploaded faces for the families
 * the chart names, and the bundled faces the reader draws that no upload replaces. The editor and
 * the server both call it, each passing its own bundled catalog, so Download embed and a server
 * publish choose the same faces. Bytes come from the theme store; nothing here fetches or logs.
 */
import { resolveTheme } from '@opendata-ai/openchart-core';
import type { StudioProject } from '@openstudio/core/project';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { themeFamilies } from '@openstudio/core/theme/files';
import { parseTheme } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ThemeRecord, ThemeStore } from './theme-types';

/** One uploaded face with its file, as a reader downloads it. */
export interface UploadedFace {
  family: string;
  /** A CSS weight or a variable range, such as "400" or "100 900". */
  weight: string;
  style: 'normal' | 'italic';
  bytes: Uint8Array;
}

/** The uploaded faces a chart uses, and what could not be resolved. */
export interface UploadedFaces {
  fonts: UploadedFace[];
  /** Families no stored theme could supply that have no bundled face either. */
  missingFamilies: string[];
  /** Asset ids a matching theme names that the store no longer holds. */
  missingAssets: string[];
  /** Stored themes skipped because their body no longer parses. */
  damagedThemes: { id: string; cause: unknown }[];
}

/**
 * The families an upload can't take: the Clarity and Broadsheet fonts built-in themes rely on.
 * The editor's own list in `apps/web/src/themes/fonts.ts` holds the same names.
 */
export const RESERVED_UPLOAD_FAMILIES: readonly string[] = [
  'Inter Variable',
  'Inter',
  'Schibsted Grotesk Variable',
  'Source Serif 4',
];

/** Which families uploads may not take, and which ones have a bundled face to fall back on. */
export interface FaceRules {
  reserved: readonly string[];
  bundled: readonly string[];
}

/**
 * Every face of each family the chart's theme names, taken from one stored theme: the theme the
 * chart was made from first, then the most recently updated. A theme's own faces of a bundled
 * family replace the bundled face; reserved families are never looked up.
 *
 * @throws {StoreUnavailableError} When the theme store cannot list themes or read an asset.
 */
export async function uploadedFaces(
  store: ThemeStore,
  project: StudioProject,
  rules: FaceRules,
): Promise<UploadedFaces> {
  const reserved = lowerSet(rules.reserved);
  const families = themeFamilies(project.spec.theme).filter(
    (family) => !reserved.has(family.toLowerCase()),
  );
  const found: UploadedFaces = {
    fonts: [],
    missingFamilies: [],
    missingAssets: [],
    damagedThemes: [],
  };
  if (!families.length) return found;
  const records = (await store.list()).filter(({ meta }) => meta.status === 'ok');
  const themes = readableThemes(sortedForProject(records, project), found.damagedThemes);
  const bundled = lowerSet(rules.bundled);
  for (const family of families) {
    const faces = await familyFaces(store, themes, family, found.missingAssets);
    if (faces) found.fonts.push(...faces);
    else if (!bundled.has(family.toLowerCase())) found.missingFamilies.push(family);
  }
  return found;
}

/**
 * The bundled faces the reader draws: `always`, plus the catalog's faces for each family the
 * resolved theme names (OpenChart's defaults included) that an uploaded face doesn't replace.
 * Each face appears once, in first-use order.
 *
 * @param catalog - Bundled faces keyed by lowercase family name.
 */
export function bundledFaces<Face>(
  spec: SupportedSpec,
  uploaded: readonly { family: string }[],
  catalog: ReadonlyMap<string, readonly Face[]>,
  always: readonly Face[],
): Face[] {
  const chosen = new Set(always);
  const own = lowerSet(uploaded.map(({ family }) => family));
  // Sparse themes inherit OpenChart's headline font, so read the families after resolving.
  const { fonts, chrome } = resolveTheme(structuredClone(spec.theme));
  for (const family of themeFamilies({ fonts, chrome })) {
    const key = family.toLowerCase();
    if (own.has(key)) continue;
    for (const face of catalog.get(key) ?? []) chosen.add(face);
  }
  return [...chosen];
}

function lowerSet(names: readonly string[]): Set<string> {
  return new Set(names.map((name) => name.toLowerCase()));
}

function sortedForProject(records: ThemeRecord[], project: StudioProject): ThemeRecord[] {
  const ref = project.theme?.ref?.id;
  return [...records].sort(
    (a, b) =>
      Number(b.meta.id === ref) - Number(a.meta.id === ref) ||
      b.meta.updatedAt - a.meta.updatedAt ||
      a.meta.id.localeCompare(b.meta.id),
  );
}

function readableThemes(
  records: ThemeRecord[],
  damaged: UploadedFaces['damagedThemes'],
): StudioTheme[] {
  return records.flatMap(({ meta, body }) => {
    try {
      return [parseTheme(JSON.parse(body))];
    } catch (cause) {
      damaged.push({ id: meta.id, cause });
      return [];
    }
  });
}

/** The first theme holding every file of the family wins; a theme missing one file is skipped. */
async function familyFaces(
  store: ThemeStore,
  themes: StudioTheme[],
  family: string,
  missingAssets: string[],
): Promise<UploadedFace[] | null> {
  for (const theme of themes) {
    const faces = theme.fonts.filter((font) => font.family.toLowerCase() === family.toLowerCase());
    if (!faces.length) continue;
    const files = await Promise.all(faces.map((font) => store.getAsset(font.assetId)));
    const absent = faces.filter((_, index) => files[index] === null);
    if (absent.length) {
      missingAssets.push(...absent.map((font) => font.assetId));
      continue;
    }
    return Promise.all(
      faces.map(async (font, index) => ({
        family: font.family,
        weight: font.weight,
        style: font.style,
        bytes: new Uint8Array(await (files[index] as Blob).arrayBuffer()),
      })),
    );
  }
  return null;
}
