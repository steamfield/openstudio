/**
 * Build-time output from the editor's packages for the landing page: charts drawn
 * as static SVG with text measured in real font files (as the MCP server's
 * render.ts does), the publish section's PNG, SVG and CSV downloads, and the bits
 * of core the themes and publish sections need as plain data (a built-in theme,
 * the preview widths, the embed folder's name). It reads font files and runs
 * OpenChart's static PNG renderer, so only `.astro` frontmatter and endpoints
 * import it, never an island.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import {
  createFontMeasure,
  renderStaticPNG,
  type StaticFont,
} from '@opendata-ai/openchart-vanilla/static-png';
import { embedSlug } from '@openstudio/core/embed-folder';
import { imageFileName, SIZE_PRESETS } from '@openstudio/core/export-options';
import { shippedData } from '@openstudio/core/shipped-data';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import type { ThemeInput } from '@openstudio/core/theme/types';
import { type StudioProject, specFor, staticSvg } from './studio-demo';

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

/**
 * The faces the build lays chart text out with and the PNG draws it in: Inter
 * (the default chart font), Newsreader, and Nunito (the Loud theme's rounded face).
 */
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
  ...[400, 500, 600, 700, 800].map((weight) => ({
    family: 'Nunito',
    weight,
    file: `@fontsource/nunito/files/nunito-latin-${weight}-normal.woff2`,
  })),
];

const require = createRequire(import.meta.url);
let loading:
  | Promise<{ fonts: StaticFont[]; measure: ReturnType<typeof createFontMeasure> }>
  | undefined;

/** FONT_FILES read once, and one text measurer over them, shared by every render in the build. */
function chartFonts(): Promise<{
  fonts: StaticFont[];
  measure: ReturnType<typeof createFontMeasure>;
}> {
  loading ??= Promise.all(
    FONT_FILES.map(async ({ family, weight, file }) => ({
      family,
      weight,
      data: new Uint8Array(await readFile(require.resolve(file))),
    })),
  ).then((fonts) => ({ fonts, measure: createFontMeasure(fonts) }));
  return loading;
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
  const { measure } = await chartFonts();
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
 * DOWNLOAD_WIDTH with measured text, the PNG drawn by OpenChart's static PNG
 * renderer at the SVG's size and PNG_SCALE, with its text outlined in the same
 * faces it was measured in (as render.ts does), and the CSV of exactly the rows and columns `shippedData` ships.
 * @throws {Error} When the chart cannot be drawn or rasterized.
 */
export async function publishDownloads(project: StudioProject): Promise<DownloadFile[]> {
  const svg = await measuredSvg(project, { width: DOWNLOAD_WIDTH, idPrefix: 'download' });
  const { fonts } = await chartFonts();
  const png = await renderStaticPNG(specFor(project, { width: DOWNLOAD_WIDTH }), {
    width: DOWNLOAD_WIDTH,
    height: svgHeight(svg),
    scale: PNG_SCALE,
    darkMode: 'off',
    fonts,
  });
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
