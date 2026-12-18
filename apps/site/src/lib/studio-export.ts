/**
 * Build-time output from the editor's packages for the landing page: charts drawn
 * as static SVG with text measured in real font files (as the MCP server's
 * render.ts does), the publish section's PNG, SVG and CSV downloads, and the bits
 * of core the themes and publish sections need as plain data (a built-in theme,
 * the theme-file parser, the preview widths, the Embed folder's name and entries). It reads font files and runs
 * OpenChart's static PNG renderer, so only `.astro` frontmatter and endpoints
 * import it, never an island.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import {
  createFontMeasure,
  renderStaticPNG,
  type StaticFont,
} from '@opendata-ai/openchart-vanilla/static-png';
import { embedDocument } from '@openstudio/core/embed-document';
import { DEFAULT_EMBED_WIDTH, embedFolder, embedSlug } from '@openstudio/core/embed-folder';
import {
  DEFAULT_IMAGE_OPTIONS,
  imageFileName,
  SIZE_PRESETS,
} from '@openstudio/core/export-options';
import { measureFor } from '@openstudio/core/render-report/measure';
import { shippedData } from '@openstudio/core/shipped-data';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import { parseTheme } from '@openstudio/core/theme/parse';
import type { StudioTheme, ThemeInput } from '@openstudio/core/theme/types';
import { type StaticSvgOptions, type StudioProject, specFor, staticSvg } from './studio-demo';

export type { StudioTheme, ThemeInput };

/** Core's theme-file reader, as the editor's theme import runs it. @throws {ThemeFormatError} Naming the first bad field. */
export { parseTheme };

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

/** Thrown at build time when src/landing/themes.ts names a theme core does not build in; the message names the file. */
export class UnknownThemeError extends Error {
  override name = 'UnknownThemeError';
}

/** Thrown at build time when core's SIZE_PRESETS lacks a width the publish section offers; the message names both files. */
export class MissingPresetError extends Error {
  override name = 'MissingPresetError';
}

/** The width the downloads are drawn at: core's reference width for a chart with no preview. */
export const DOWNLOAD_WIDTH = DEFAULT_EMBED_WIDTH;

/** Pixels per CSS pixel in the PNG, the editor's default image scale. */
export const PNG_SCALE = DEFAULT_IMAGE_OPTIONS.scale;

/**
 * The faces the build lays chart text out with and the PNG draws it in: Inter
 * (body), Schibsted Grotesk (headline), Newsreader, Source Serif 4 (Broadsheet's face) and
 * Nunito (the Loud theme's rounded face). Each family name is the one the themes'
 * stacks ask for, so the measure picks it.
 */
const FONT_FILES: readonly { family: string; weight: StaticFont['weight']; file: string }[] = [
  { family: 'Inter', weight: 400, file: '@fontsource/inter/files/inter-latin-400-normal.woff2' },
  { family: 'Inter', weight: 500, file: '@fontsource/inter/files/inter-latin-500-normal.woff2' },
  { family: 'Inter', weight: 600, file: '@fontsource/inter/files/inter-latin-600-normal.woff2' },
  { family: 'Inter', weight: 700, file: '@fontsource/inter/files/inter-latin-700-normal.woff2' },
  {
    family: 'Schibsted Grotesk Variable',
    weight: [400, 900],
    file: '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
  },
  {
    family: 'Newsreader',
    weight: [200, 800],
    file: '@fontsource-variable/newsreader/files/newsreader-latin-standard-normal.woff2',
  },
  {
    family: 'Source Serif 4',
    weight: [200, 900],
    file: '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2',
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
  options: StaticSvgOptions,
): Promise<string> {
  return staticSvg(project, { ...options, measureText: await chartMeasure(project) });
}

/** The same real font metrics for a single file or a set of responsive stills. */
export async function chartMeasure(project: StudioProject) {
  return measureFor(project.spec, (await chartFonts()).measure);
}

/**
 * The built-in theme `id` as `theme.apply` takes it.
 * @throws {UnknownThemeError} When core has no built-in theme with that id.
 */
export function builtInThemeInput(id: string): ThemeInput {
  const theme = builtInTheme(id);
  if (!theme)
    throw new UnknownThemeError(
      `src/landing/themes.ts names the built-in theme "${id}", which OpenStudio does not have.`,
    );
  return { id: theme.id, name: theme.name, config: theme.config, footer: theme.footer };
}

const PREVIEW_IDS = ['phone', 'tablet', 'desktop'] as const;

/**
 * The Phone, Tablet and Desktop presets, narrowest first, as the editor's Size control lists them.
 * @throws {MissingPresetError} When core no longer has one of them.
 */
export function previewWidths(): [PreviewWidth, PreviewWidth, PreviewWidth] {
  const [phone, tablet, desktop] = PREVIEW_IDS.map((id) => {
    const preset = SIZE_PRESETS.find((candidate) => candidate.id === id);
    if (!preset || !('width' in preset) || 'height' in preset)
      throw new MissingPresetError(
        `packages/core/src/export-options.ts has no "${id}" width preset, which src/components/landing/publish/Publish.astro offers.`,
      );
    return { id, label: preset.label, width: preset.width };
  });
  if (!phone || !tablet || !desktop) throw new MissingPresetError('Expected three presets.');
  return [phone, tablet, desktop];
}

/** A preview width with the chart's height there, so the frame can reserve its tallest step. */
export type PreviewFrame = PreviewWidth & { height: number };

/** Each of `previewWidths` with `project`'s height at that width, from a measured render. */
export async function previewFrames(
  project: StudioProject,
): Promise<[PreviewFrame, PreviewFrame, PreviewFrame]> {
  const frame = async (preset: PreviewWidth): Promise<PreviewFrame> => ({
    ...preset,
    height: svgHeight(await measuredSvg(project, { width: preset.width })),
  });
  const [phone, tablet, desktop] = previewWidths();
  return Promise.all([frame(phone), frame(tablet), frame(desktop)]);
}

/** The folder name an embed of `project` downloads as (core's `embedSlug`). */
export function embedFolderName(project: StudioProject): string {
  return embedSlug(project);
}

/**
 * The top-level entries of the Embed folder core's `embedFolder` writes for
 * `project`, folders as "name/", in the order it writes them, with Get the data
 * on so data.csv is among them. The runtime, loader, font and fallback bytes are
 * empty stand-ins: only the paths are read.
 */
export function embedFolderEntries(project: StudioProject): string[] {
  const slug = embedSlug(project);
  const empty = new Uint8Array();
  const { files } = embedFolder({
    slug,
    document: {
      ...embedDocument(project, { runtime: 'site', width: DEFAULT_EMBED_WIDTH }),
      getTheData: true,
    },
    runtimeFiles: [
      { path: 'runtime.js', bytes: empty },
      { path: 'runtime.css', bytes: empty },
    ],
    loader: empty,
    entry: 'runtime/runtime.js',
    styles: 'runtime/runtime.css',
    fonts: [{ family: 'Inter', weight: '400', style: 'normal', bytes: empty }],
    fallback: { bytes: empty, width: DEFAULT_EMBED_WIDTH, height: 1 },
    csv: '',
  });
  const entries = files.map(({ path }) => {
    const [head = '', ...rest] = path.slice(slug.length + 1).split('/');
    return rest.length ? `${head}/` : head;
  });
  return [...new Set(entries)];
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
