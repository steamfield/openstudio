/**
 * Every file of one published version and of the chart's stable address, built from the saved
 * project without touching storage (RFC 28, "The build"). Keys are relative to the configured
 * public root: shared runtime and font files, the numbered version's files, and the stable page,
 * loader and image whose addresses outlive versions.
 */
import { type EmbedDocument, embedDocument } from './embed-document';
import {
  DEFAULT_EMBED_WIDTH,
  type EmbedFolderInput,
  type EmbedFont,
  type EmbedManifest,
  embedFolder,
  embedHeight,
  embedSnippets,
  escapeHTML,
} from './embed-folder';
import type { StudioProject } from './project';
import {
  type PublishedCache,
  type PublishedLayout,
  publishedBase,
  publishedContentType,
  publishedLayout,
} from './published-layout';
import {
  FOOTER_HEIGHT,
  PUBLISHED_PAGE_CSS,
  publishedFooter,
  tableFallback,
} from './published-page';
import { type ShippedData, shippedData } from './shipped-data';

export { publishedFingerprint } from './published-fingerprint';

export interface PublishedFile {
  key: string;
  contents: Uint8Array | string;
  cache: PublishedCache;
  contentType: string;
}

export interface VersionInput {
  publicId: string;
  version: number;
  /** Absolute URL ending in /, including /p/ for a disk installation. */
  base: string;
  manifest: EmbedManifest;
  /** Manifest paths relative to embed/, including embed.js and runtime/. */
  assets: { path: string; bytes: Uint8Array }[];
  fonts: (EmbedFont & { bundledHash?: string })[];
  fallback: EmbedFolderInput['fallback'];
  csv: (rows: NonNullable<import('./shipped-data').ShippedData['getTheData']>) => string;
  noindex: boolean;
  reportUrl?: string;
}

export interface PublishedVersion {
  files: PublishedFile[];
  url: string;
  height: number;
  title: string;
  snippets: { responsive: string; iframe: string; image: string };
}

/** Version files also written at the chart's stable address. */
const STABLE_COPIES = new Set(['index.html', 'fallback.png']);

/** Where each folder path is served from, absolute for the page and keyed for storage. */
interface Placement {
  key: string;
  cache: PublishedCache;
}

/**
 * Maps a path in the embed folder to its storage key. The loader sits at the stable address, so
 * the responsive snippet never names a version.
 */
function placement(path: string, input: VersionInput, layout: PublishedLayout): Placement {
  const font = /^fonts\/font-(\d+)\.woff2$/.exec(path);
  if (font) {
    const { bundledHash } = input.fonts[Number(font[1]) - 1] ?? {};
    return bundledHash
      ? { key: layout.bundledFont(bundledHash), cache: 'shared' }
      : { key: `${layout.version}${path}`, cache: 'version' };
  }
  if (path.startsWith('runtime/')) return { key: layout.runtimeFile(path), cache: 'shared' };
  if (path === 'embed.js') return { key: `${layout.chart}embed.js`, cache: 'stable' };
  return { key: `${layout.version}${path}`, cache: 'version' };
}

/** The CSV for Get the data, written only from the shipped download columns. */
function readerCSV(chart: EmbedDocument, shipped: ShippedData, input: VersionInput) {
  if (!chart.getTheData || !shipped.getTheData) return undefined;
  return input.csv(shipped.getTheData);
}

/** The subtitle when the chart has one, otherwise its alt text. */
function pageDescription(chart: EmbedDocument): string {
  const subtitle = chart.spec.chrome?.subtitle;
  const text = typeof subtitle === 'string' ? subtitle : (subtitle?.text ?? '');
  return text.trim() || chart.alt;
}

/** A table's own HTML fallback; charts and maps keep the image. */
function fallbackHTML(chart: EmbedDocument): string | undefined {
  const { spec } = chart;
  if (!('type' in spec) || spec.type !== 'table') return undefined;
  return tableFallback(spec, spec.data, chart.title);
}

/** The folder embedFolder builds for this version, with every reference absolute. */
function versionFolder(project: StudioProject, input: VersionInput, layout: PublishedLayout) {
  const url = `${input.base}${layout.chart}`;
  const { spec } = project;
  const width = ('width' in spec ? spec.width : undefined) ?? DEFAULT_EMBED_WIDTH;
  const chart = embedDocument(project, { runtime: input.manifest.runtime, width });
  const shipped = shippedData(project);
  const absolute = (path: string) => `${input.base}${placement(path, input, layout).key}`;
  const folder = embedFolder({
    slug: input.publicId,
    document: chart,
    runtimeFiles: input.assets
      .filter(({ path }) => path.startsWith('runtime/'))
      .map(({ path, bytes }) => ({ path: path.slice('runtime/'.length), bytes })),
    loader: loaderBytes(input),
    entry: input.manifest.entry,
    styles: input.manifest.styles,
    fonts: input.fonts,
    fallback: input.fallback,
    csv: readerCSV(chart, shipped, input),
    runtimeBase: `${input.base}runtime/${input.manifest.runtime}/`,
    assetURL: absolute,
    page: {
      canonical: url,
      description: pageDescription(chart),
      image: { ...input.fallback, url: absolute('fallback.png') },
      noindex: input.noindex,
      fallbackHTML: fallbackHTML(chart),
      footerHTML: publishedFooter(input.reportUrl),
      css: PUBLISHED_PAGE_CSS,
    },
  });
  return { chart, url, folder };
}

/** @throws {Error} When the manifest's loader is not among the assets. */
function loaderBytes(input: VersionInput): Uint8Array {
  const loader = input.assets.find(({ path }) => path === input.manifest.loader);
  if (!loader) throw new Error(`Missing ${input.manifest.loader} in the runtime assets.`);
  return loader.bytes;
}

function stored(key: string, contents: Uint8Array | string, cache: PublishedCache): PublishedFile {
  return { key, contents, cache, contentType: publishedContentType(key) };
}

/**
 * The files of version `input.version` and the stable page, loader and image that point at it.
 * Both pages load the runtime pinned by the manifest's hash and this version's numbered assets.
 * @throws {PublishedLayoutError} When the id, version, base, runtime hash, a font hash or a runtime path would make an unsafe key.
 * @throws {EmbedRefusedError} When the published columns leave out a column the chart reads.
 * @throws {ProjectFormatError} For a map whose boundaries are not attached, or stale recipe rows.
 * @throws {Error} When the loader or stylesheet is missing from the assets, or a font's weight or style is unusable.
 */
export function publishedVersion(project: StudioProject, input: VersionInput): PublishedVersion {
  publishedBase(input.base);
  const layout = publishedLayout(input.publicId, input.version, input.manifest.runtime);
  const { chart, url, folder } = versionFolder(project, input, layout);
  const files: PublishedFile[] = [];
  for (const file of folder.files) {
    const path = file.path.slice(`${input.publicId}/`.length);
    const place = placement(path, input, layout);
    files.push(stored(place.key, file.contents, place.cache));
    // The stable page and image are copies of this version's, so their addresses outlive it.
    if (STABLE_COPIES.has(path))
      files.push(stored(`${layout.chart}${path}`, file.contents, 'stable'));
  }
  const height =
    embedHeight({ ...chart, getTheData: false }, input.fallback.height) + FOOTER_HEIGHT;
  const snippets = embedSnippets(
    input.publicId,
    chart.title,
    height,
    `${input.base}c`,
    chart.getTheData,
  );
  const image = `<a href="${escapeHTML(url)}"><img src="${escapeHTML(`${url}fallback.png`)}" alt="${escapeHTML(chart.alt)}" width="${Math.round(input.fallback.width)}" height="${Math.ceil(input.fallback.height)}"></a>`;
  return {
    files,
    url,
    height: embedHeight(chart, input.fallback.height) + FOOTER_HEIGHT,
    title: chart.title,
    snippets: { ...snippets, image },
  };
}
