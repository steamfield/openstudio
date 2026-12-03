/**
 * Build-time output from the editor's packages for the landing page: charts drawn
 * as static SVG with text measured in real font files (as the MCP server's
 * render.ts does), the publish section's PNG, SVG and CSV downloads, and the bits
 * of core the themes and publish sections need as plain data (a built-in theme,
 * the preview widths, the embed folder's name). It reads files and runs sharp, so
 * only `.astro` frontmatter and endpoints import it, never an island.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { createFontMeasure, type StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { embedSlug } from '@openstudio/core/embed-folder';
import { imageFileName, SIZE_PRESETS } from '@openstudio/core/export-options';
import { shippedData } from '@openstudio/core/shipped-data';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import type { ThemeInput } from '@openstudio/core/theme/types';
import sharp from 'sharp';
import { type StudioProject, staticSvg } from './studio-demo';

export type { ThemeInput };

/** A preview width the publish section's toggle offers, from core's `SIZE_PRESETS`. */
export type PreviewWidth = { id: 'phone' | 'tablet' | 'desktop'; label: string; width: number };

/** One file the publish section offers for download. */
export type DownloadFile = {
  format: 'png' | 'svg' | 'csv';
  /** The editor's name for the file, from the chart's title (`imageFileName`). */
  fileName: string;
  contentType: string;
  bytes: Uint8Array<ArrayBuffer>;
};

/** Thrown at build time when a section names a theme core does not build in. */
export class UnknownThemeError extends Error {
  override name = 'UnknownThemeError';
}

/** The width the downloads are drawn at: the editor's reference width for a chart with no preview. */
export const DOWNLOAD_WIDTH = 640;

/** Pixels per CSS pixel in the PNG, the editor's default image scale. */
export const PNG_SCALE = 2;

/** The faces the build measures chart text with: Inter (the default chart font) and Newsreader. */
const FONT_FILES: readonly { family: string; weight: StaticFont['weight']; file: string }[] = [
  { family: 'Inter', weight: 400, file: '@fontsource/inter/files/inter-latin-400-normal.woff2' },
  { family: 'Inter', weight: 500, file: '@fontsource/inter/files/inter-latin-500-normal.woff2' },
  { family: 'Inter', weight: 600, file: '@fontsource/inter/files/inter-latin-600-normal.woff2' },
  { family: 'Inter', weight: 700, file: '@fontsource/inter/files/inter-latin-700-normal.woff2' },
  {
    family: 'Newsreader',
    weight: [200, 800],
    file: '@fontsource-variable/newsreader/files/newsreader-latin-standard-normal.woff2',
  },
];

const require = createRequire(import.meta.url);
let measuring: Promise<ReturnType<typeof createFontMeasure>> | undefined;

/** One text measurer over FONT_FILES, shared by every render in the build. */
function fontMeasure(): Promise<ReturnType<typeof createFontMeasure>> {
  measuring ??= Promise.all(
    FONT_FILES.map(async ({ family, weight, file }) => ({
      family,
      weight,
      data: new Uint8Array(await readFile(require.resolve(file))),
    })),
  ).then(createFontMeasure);
  return measuring;
}

/**
 * The project drawn as standalone SVG at `width`, with its text measured in real
 * font files so the layout holds where those fonts draw it. OpenChart leaves out
 * the family for body text, so the theme's stack is put back, as render.ts does.
 * @throws {Error} When a font file is missing or OpenChart cannot draw the spec.
 */
export async function measuredSvg(
  project: StudioProject,
  options: { width: number; idPrefix?: string },
): Promise<string> {
  const measure = await fontMeasure();
  const family = resolveTheme(project.spec.theme).fonts.family;
  return staticSvg(project, {
    ...options,
    measureText: (text, size, weight, requested) =>
      measure(text, size, weight, requested ?? family),
  });
}

/**
 * The built-in theme `id` as `theme.apply` takes it.
 * @throws {UnknownThemeError} When core has no built-in theme with that id.
 */
export function builtInThemeInput(id: string): ThemeInput {
  const theme = builtInTheme(id);
  if (!theme) throw new UnknownThemeError(`OpenStudio has no built-in theme named "${id}".`);
  return { id: theme.id, name: theme.name, config: theme.config, footer: theme.footer };
}

/** The Phone, Tablet and Desktop presets, in that order, as the editor's Size control lists them. */
export function previewWidths(): PreviewWidth[] {
  return SIZE_PRESETS.flatMap((preset) =>
    preset.id === 'phone' || preset.id === 'tablet' || preset.id === 'desktop'
      ? [{ id: preset.id, label: preset.label, width: preset.width }]
      : [],
  );
}

/** The folder name an embed of `project` downloads as (core's `embedSlug`). */
export function embedFolderName(project: StudioProject): string {
  return embedSlug(project);
}

/** The SVG's drawn height, read from its viewBox. @throws {Error} When the SVG has none. */
function svgHeight(svg: string): number {
  const height = Number(/\bviewBox="[\d.e+-]+ [\d.e+-]+ [\d.e+-]+ ([\d.e+-]+)"/.exec(svg)?.[1]);
  if (!Number.isFinite(height) || height <= 0)
    throw new Error('The chart SVG has no positive viewBox height, so it cannot be rasterized.');
  return height;
}

/**
 * The PNG, SVG and CSV the editor would export for `project`: the SVG drawn at
 * DOWNLOAD_WIDTH with measured text, the PNG that SVG rasterized by sharp at
 * PNG_SCALE, and the CSV of exactly the rows and columns `shippedData` ships.
 * @throws {Error} When the chart cannot be drawn or rasterized.
 */
export async function publishDownloads(project: StudioProject): Promise<DownloadFile[]> {
  const svg = await measuredSvg(project, { width: DOWNLOAD_WIDTH, idPrefix: 'download' });
  const height = Math.ceil(svgHeight(svg) * PNG_SCALE);
  const png = await sharp(Buffer.from(svg), { density: 72 * PNG_SCALE })
    .resize(DOWNLOAD_WIDTH * PNG_SCALE, height, { fit: 'fill' })
    .png()
    .toBuffer();
  const encoder = new TextEncoder();
  return [
    {
      format: 'png',
      fileName: imageFileName(project, 'png'),
      contentType: 'image/png',
      bytes: new Uint8Array(png),
    },
    {
      format: 'svg',
      fileName: imageFileName(project, 'svg'),
      contentType: 'image/svg+xml',
      bytes: encoder.encode(svg),
    },
    {
      format: 'csv',
      fileName: imageFileName(project, 'csv'),
      contentType: 'text/csv; charset=utf-8',
      bytes: encoder.encode(exportCSV(shippedData(project).rows)),
    },
  ];
}
