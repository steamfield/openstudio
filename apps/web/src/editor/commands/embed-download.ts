/** Fetches the standalone runtime and packages the published chart with its fallback. */
import { resolveTheme } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import type { EmbedDocument } from '@openstudio/core/embed-document';
import {
  type EmbedFolder,
  type EmbedFolderInput,
  type EmbedFont,
  type EmbedManifest,
  embedFolder,
  embedSlug,
} from '@openstudio/core/embed-folder';
import { ProjectFormatError } from '@openstudio/core/errors';
import {
  DEFAULT_IMAGE_OPTIONS,
  largestScale,
  MAX_CANVAS_AREA,
} from '@openstudio/core/export-options';
import type { StudioProject } from '@openstudio/core/project';
import { shippedData } from '@openstudio/core/shipped-data';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { TableImageSizeError } from '@openstudio/core/table/static-image';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { themeFamilies } from '@openstudio/core/theme/files';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { strToU8, type Zippable, zip } from 'fflate';
import { downloadBlob } from '../../shared/download';
import { BUNDLED_CHART_FONTS, INTER_FONT } from '../../themes/fonts';
import { themeAssets } from '../../themes/theme-library';
import { type ImageReader, type ImageRender, withImage } from './image-export';

/** The editor's own runtime, resolved from its base so subpath deployments work too. */
export function embedAssetURL(path: string): string {
  return new URL(`embed/${path}`, document.baseURI).href;
}

/** Reads a response and its body under one URL-bearing error boundary. */
async function fetchAsset<T>(
  url: string,
  signal: AbortSignal,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await read(response);
  } catch (cause) {
    throw new Error(`Could not fetch ${url}.`, { cause });
  }
}

/** Keep the script-free fallback independent of the live iframe. */
async function withEmbedFallback<T>(
  spec: SupportedSpec,
  width: number,
  signal: AbortSignal,
  render: ImageRender,
  read: (...args: [...Parameters<ImageReader<T>>, excerpt?: string]) => Promise<T> | T,
): Promise<T> {
  try {
    return await withImage(spec, DEFAULT_IMAGE_OPTIONS, width, signal, render, read);
  } catch (error) {
    const table = tableOf(spec);
    if (!table || !(error instanceof TableImageSizeError)) throw error;
    signal.throwIfAborted();
    // Let OpenChart resolve the saved (or default bar) sort. Compile just one small page.
    const page = compileTable(
      structuredClone({ ...table, search: false, totalRow: false, pagination: { pageSize: 5 } }),
      { width, height: 400 },
    );
    const data = page.rows.map((row) => row.data);
    const excerpt = `Excerpt showing ${data.length} of ${table.data.length} rows.${table.totalRow ? ' Totals omitted.' : ''}`;
    const subtitle = table.chrome?.subtitle;
    const text = typeof subtitle === 'string' ? subtitle : subtitle?.text;
    const fallback = {
      ...table,
      data,
      totalRow: false,
      chrome: { ...table.chrome, subtitle: text ? `${excerpt} ${text}` : excerpt },
    };
    return withImage(
      fallback,
      DEFAULT_IMAGE_OPTIONS,
      width,
      signal,
      render,
      (mounted, active, size) => read(mounted, active, size, excerpt),
    );
  }
}

/** Builds the published folder. @throws {Error} When an asset, fallback, or cancellation prevents completion. */
export async function makeEmbedFolder(
  project: StudioProject,
  width: number,
  signal: AbortSignal,
  chart: EmbedDocument,
  themes: ThemeStore,
  options: Pick<EmbedFolderInput, 'runtimeBase' | 'assetURL' | 'contentSecurityPolicy'> = {},
): Promise<EmbedFolder> {
  signal.throwIfAborted();
  const manifestURL = embedAssetURL('files.json');
  const manifest: EmbedManifest = await fetchAsset(manifestURL, signal, (response) =>
    response.json(),
  );
  const assets = await Promise.all(
    manifest.files
      .filter((file) => !file.sequenceOnly || chart.sequence)
      .map(async ({ path }) => ({
        path,
        bytes: new Uint8Array(
          await fetchAsset(embedAssetURL(path), signal, (response) => response.arrayBuffer()),
        ),
      })),
  );
  const loader = assets.find(({ path }) => path === manifest.loader);
  if (!loader) throw new Error(`Missing ${manifest.loader} in ${manifestURL}.`);
  const uploaded = await themeAssets(themes, project);
  const bundled = new Set([INTER_FONT]);
  const own = new Set(uploaded.fonts.map((font) => font.family.toLowerCase()));
  // Sparse themes also inherit OpenChart's headline font. Package the faces the reader draws.
  const { fonts: fontConfig, chrome } = resolveTheme(structuredClone(chart.spec.theme));
  for (const family of themeFamilies({ fonts: fontConfig, chrome })) {
    // A theme's own faces of a bundled family replace the bundled face.
    if (own.has(family.toLowerCase())) continue;
    const font = Object.entries(BUNDLED_CHART_FONTS).find(
      ([name]) => name.toLowerCase() === family.toLowerCase(),
    )?.[1];
    if (font) bundled.add(font);
  }
  const fonts: EmbedFont[] = await Promise.all(
    [...bundled].map(async ({ url, ...font }) => ({
      ...font,
      bytes: new Uint8Array(await fetchAsset(url, signal, (response) => response.arrayBuffer())),
    })),
  );
  fonts.push(...uploaded.fonts);
  const render = { darkMode: exportDarkMode(darkModeOf(project)), fonts: uploaded.fonts };
  const fallback = await withEmbedFallback(
    chart.spec,
    width,
    signal,
    render,
    async (mounted, active, size, excerpt) => {
      const maximum = largestScale(Math.ceil(size.width), Math.ceil(size.height));
      if (!maximum)
        throw new Error(`fallback.png exceeds the ${MAX_CANVAS_AREA} pixel limit at 1x.`);
      const scale = maximum >= 2 ? 2 : 1;
      const exported = await mounted.export({
        format: 'png',
        scale,
        fonts: uploaded.fonts.map(({ bytes, ...font }) => ({ ...font, data: bytes })),
      });
      active.throwIfAborted();
      if (typeof exported === 'string') throw new Error('fallback.png was not a PNG.');
      return {
        bytes: new Uint8Array(await exported.arrayBuffer()),
        width: size.width,
        height: Math.ceil(size.height),
        excerpt,
      };
    },
  ).catch((cause: unknown) => {
    if (cause instanceof ProjectFormatError) throw cause;
    throw new Error('Could not render fallback.png.', { cause });
  });
  signal.throwIfAborted();
  return embedFolder({
    slug: embedSlug(project),
    document: { ...chart, runtime: manifest.runtime },
    loader: loader.bytes,
    entry: manifest.entry,
    styles: manifest.styles,
    runtimeFiles: assets
      .filter(({ path }) => path.startsWith('runtime/'))
      .map(({ path, bytes }) => ({ path: path.slice('runtime/'.length), bytes })),
    fonts,
    fallback,
    csv: chart.getTheData ? exportCSV(shippedData(project).getTheData?.rows ?? []) : undefined,
    ...options,
  });
}

/** Downloads the complete folder, cancelling compression and the download when the chart closes. @throws {Error} On failure or cancellation. */
export async function downloadEmbed(
  project: StudioProject,
  width: number,
  signal: AbortSignal,
  chart: EmbedDocument,
  themes: ThemeStore,
): Promise<void> {
  const folder = await makeEmbedFolder(project, width, signal, chart, themes);
  const files: Zippable = Object.fromEntries(
    folder.files.map(({ path, contents }) => [
      path,
      [
        typeof contents === 'string' ? strToU8(contents) : contents,
        { level: /\.(png|woff2)$/.test(path) ? 0 : 6 },
      ],
    ]),
  );
  const zipped = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const abort = () => {
      terminate();
      reject(signal.reason);
    };
    const terminate = zip(files, (error, bytes) => {
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(new Uint8Array(bytes));
    });
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
  signal.throwIfAborted();
  downloadBlob(new Blob([zipped], { type: 'application/zip' }), `${embedSlug(project)}.zip`);
}
