/**
 * Attaches the saved geography and prepares the server-specific inputs to publishedVersion: the
 * reader's font faces, the fallback PNG drawn at the published width, and the CSV writer.
 */
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import type { StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { embedDocument } from '@openstudio/core/embed-document';
import { publishedWidth } from '@openstudio/core/embed-folder';
import type { StudioProject } from '@openstudio/core/project';
import type { VersionInput } from '@openstudio/core/published-folder';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import {
  bundledFaces,
  RESERVED_UPLOAD_FAMILIES,
  type UploadedFace,
  uploadedFaces,
} from '@openstudio/library/published-fonts';
import { PublishRefusedError } from '@openstudio/library/publishing';
import { ThemeAssetMissingError } from '@openstudio/library/theme-errors';
import type { ThemeStore } from '@openstudio/library/theme-types';
import type { FONT_FACES } from '../fonts';
import type { ServerGeography } from '../geography';
import { renderFallback } from './fallback';

/** A bundled face with its file, as `main.ts` reads them at start. */
type BundledFace = (typeof FONT_FACES)[number] & { data: Uint8Array };

export interface RenderInputs {
  geography: ServerGeography;
  themes: ThemeStore;
  bundled: BundledFace[];
  runtime: string;
}

export interface RenderedProject extends Pick<VersionInput, 'fonts' | 'csv' | 'fallback'> {
  project: StudioProject;
}

/** The family every embed ships, whatever its theme names. */
const DEFAULT_FAMILY = 'Inter';

/**
 * Prepare the reader projection and static fallback using the saved project. The project passed in
 * is never changed; a bundled map is attached on a copy.
 *
 * @throws {ThemeAssetMissingError} When a stored theme has lost an uploaded file.
 * @throws {PublishRefusedError} When a family is neither bundled nor available from the theme.
 * @throws {EmbedRefusedError} When the published columns omit one the chart reads.
 * @throws {ProjectFormatError} For a map that cannot be attached, a broken recipe, or a fallback
 * over the canvas area or file cap.
 * @throws {GeographyLoadError} When a bundled boundary set fails to load.
 * @throws {StoreUnavailableError} When the theme store cannot be read.
 */
export async function renderPublish(
  project: StudioProject,
  inputs: RenderInputs,
): Promise<RenderedProject> {
  const attached = await inputs.geography.attachedCopy(project);
  const width = publishedWidth(attached.spec);
  const chart = embedDocument(attached, { runtime: inputs.runtime, width });
  const uploaded = await uploadedFaces(inputs.themes, attached, {
    reserved: RESERVED_UPLOAD_FAMILIES,
    bundled: inputs.bundled.map(({ family }) => family),
  });
  if (uploaded.missingFamilies.length) {
    if (uploaded.missingAssets.length) throw new ThemeAssetMissingError(uploaded.missingAssets);
    throw new PublishRefusedError(
      'publish_render',
      `The server has no font for ${uploaded.missingFamilies.join(', ')}. Upload the font or choose another family before publishing.`,
    );
  }
  const { catalog, always } = bundledCatalog(inputs.bundled);
  const bundled = bundledFaces(chart.spec, uploaded.fonts, catalog, always);
  const fallback = await renderFallback(chart.spec, {
    width,
    darkMode: exportDarkMode(darkModeOf(attached)),
    fonts: [...bundled.map(bundledStaticFont), ...uploaded.fonts.map(uploadedStaticFont)],
  });
  return {
    project: attached,
    fonts: [...(await Promise.all(bundled.map(bundledReaderFont))), ...uploaded.fonts],
    fallback,
    csv: (getTheData) => exportCSV(getTheData.rows),
  };
}

/**
 * Bundled faces by lowercase family. Families that share a file ("Inter Variable" is Inter) map
 * to the first face with that file, so the reader downloads it once.
 */
function bundledCatalog(faces: BundledFace[]) {
  const byFile = new Map<string, BundledFace>();
  for (const face of faces) if (!byFile.has(face.file)) byFile.set(face.file, face);
  const catalog = new Map<string, BundledFace[]>();
  for (const face of faces) {
    const key = face.family.toLowerCase();
    const canonical = byFile.get(face.file) as BundledFace;
    const list = catalog.get(key) ?? [];
    if (!list.includes(canonical)) list.push(canonical);
    catalog.set(key, list);
  }
  const always = catalog.get(DEFAULT_FAMILY.toLowerCase());
  if (!always) throw new Error(`The bundled faces must include ${DEFAULT_FAMILY}.`);
  return { catalog, always };
}

async function bundledReaderFont(face: BundledFace): Promise<RenderedProject['fonts'][number]> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(face.data));
  return {
    family: face.family,
    weight: Array.isArray(face.weight) ? face.weight.join(' ') : String(face.weight),
    style: face.style,
    bytes: face.data,
    bundledHash: Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join(''),
  };
}

function bundledStaticFont(face: BundledFace): StaticFont {
  return { family: face.family, weight: face.weight, style: face.style, data: face.data };
}

/** A CSS weight string becomes the renderer's number or range; anything else draws at 400. */
function uploadedStaticFont(face: UploadedFace): StaticFont {
  const weights = face.weight.trim().split(/\s+/).map(Number);
  return {
    family: face.family,
    weight: staticWeight(weights),
    style: face.style,
    data: face.bytes,
  };
}

function staticWeight(weights: number[]): StaticFont['weight'] {
  if (!weights.every(Number.isFinite)) return undefined;
  if (weights.length === 2) return [weights[0], weights[1]];
  return weights.length === 1 ? weights[0] : undefined;
}
