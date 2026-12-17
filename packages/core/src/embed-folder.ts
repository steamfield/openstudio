/**
 * Every path and its contents in a downloaded embed folder, its generated index.html and the two
 * paste-in snippets (RFC 11, "The folder"). Pure: callers fetch the files and zip the result.
 */
import type { EmbedDocument } from './embed-document';
import { fileName, imageTitle } from './export-options';
import type { StudioProject } from './project';
import { describeSequence } from './sequence-description';

/** Height reserved when the data link needs its own row. */
export const DATA_LINK_ROW_HEIGHT = 26;

/** The title-based folder name shared by archives and paste-in URLs. @throws Never. */
export function embedSlug(project: StudioProject): string {
  return fileName(imageTitle(project), '');
}

/** The reference width when a caller has no preview width. */
export const DEFAULT_EMBED_WIDTH = 640;

/** The runtime build's `files.json`. */
export interface EmbedManifest {
  /** sha256 of runtime/ and the stylesheet. */
  runtime: string;
  loader: string;
  entry: string;
  styles: string;
  files: { path: string; bytes: number; gzip: number; sequenceOnly?: boolean }[];
}

/** A font written into fonts/ and fonts.css. */
export interface EmbedFont {
  family: string;
  weight: string;
  style: string;
  bytes: Uint8Array;
}

/** What the folder is built from. */
export interface EmbedFolderInput {
  slug: string;
  document: EmbedDocument;
  /** Runtime files by path relative to runtime/, the stylesheet included. */
  runtimeFiles: { path: string; bytes: Uint8Array }[];
  loader: Uint8Array;
  /** Entry and stylesheet paths from the build manifest, relative to the folder. */
  entry: string;
  styles: string;
  fonts: EmbedFont[];
  fallback: { bytes: Uint8Array; width: number; height: number; excerpt?: string };
  /** Interactive table height, independent of the full static image or excerpt. */
  iframeHeight?: number;
  /** Present only when Get the data is on. */
  csv?: string;
  /** Where index.html loads runtime.js from; defaults to "runtime/". */
  runtimeBase?: string;
  /** Absolute asset references for a local preview; omitted paths stay relative. */
  assetURL?: (path: string, contents: Uint8Array | string) => string;
  /** The local preview's CSP; omitted for portable folders. */
  contentSecurityPolicy?: string;
  /** The site address the snippets point at; empty keeps the placeholder. */
  siteAddress?: string;
}

/** One file in the folder, its path under `<slug>/`. */
export interface EmbedFolderFile {
  path: string;
  contents: Uint8Array | string;
}

/** The folder's files and the two snippets. */
export interface EmbedFolder {
  files: EmbedFolderFile[];
  snippets: { responsive: string; iframe: string };
}

function html(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function inlineJSON(value: EmbedDocument): string {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

// At 320 px the buttons, scrubber and description wrap onto separate rows.
export const PLAYBACK_HEIGHT = 224;

function sequenceList(chart: EmbedDocument) {
  if (!chart.sequence) return '';
  const { descriptions } = describeSequence(chart, chart.width);
  const steps = [{ id: 'intro', name: 'Intro', atMs: 0 }, ...chart.sequence.steps];
  return `<ol aria-label="Chart steps">${steps.map((step) => `<li>${step.atMs / 1000} s · ${html(step.name ?? step.id)} · ${html(descriptions.get(step.id) ?? '')}</li>`).join('')}</ol>`;
}

/** Builds the folder.
 * @throws {Error} When Get the data is on without CSV, or the manifest stylesheet is missing.
 */
export function embedFolder(input: EmbedFolderInput): EmbedFolder {
  const { document: chart, fallback, slug } = input;
  if (chart.getTheData && input.csv === undefined)
    throw new Error(`Get the data is on for "${slug}" but no CSV was given.`);
  const styles = input.runtimeFiles.find(({ path }) => `runtime/${path}` === input.styles);
  if (!styles) throw new Error(`Missing ${input.styles} in runtime files.`);
  const base = `${(input.runtimeBase ?? 'runtime/').replace(/\/+$/, '')}/`;
  const runtimeURL = (path: string) => `${base}${path.replace(/^runtime\//, '')}`;
  const fontFiles = input.fonts.map((font, index) => ({
    path: `fonts/font-${index + 1}.woff2`,
    contents: font.bytes,
  }));
  const fontsCSS = input.fonts
    .map((font, index) => {
      const family = JSON.stringify(font.family);
      const rule = `@font-face { font-family: ${family}; font-weight: ${font.weight}; font-style: ${font.style}; src: url("${input.assetURL?.(`fonts/font-${index + 1}.woff2`, font.bytes) ?? `font-${index + 1}.woff2`}") format("woff2"); font-display: swap; }`;
      // Match the chart's first family during measurement without shipping another font.
      return chart.sequence &&
        font.family === 'Inter' &&
        !input.fonts.some((f) => f.family === 'Inter Variable')
        ? `${rule}\n${rule.replace('font-family: "Inter";', 'font-family: "Inter Variable";')}`
        : rule;
    })
    .join('\n');
  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${input.contentSecurityPolicy ? `<meta http-equiv="Content-Security-Policy" content="${html(input.contentSecurityPolicy)}">\n` : ''}<title>${html(chart.title)}</title>
<link rel="stylesheet" href="${html(input.assetURL?.(input.styles, styles.bytes) ?? runtimeURL(input.styles))}">
<link rel="stylesheet" href="${html(input.assetURL?.('fonts/fonts.css', fontsCSS) ?? 'fonts/fonts.css')}">
<style>body{margin:0}#openstudio-embed img{display:block;max-width:100%;height:auto}</style>
${chart.getTheData && input.csv !== undefined ? `<link rel="alternate" type="text/csv" href="${html(input.assetURL?.('data.csv', input.csv) ?? 'data.csv')}">\n` : ''}</head>
<body>
<!-- Serve this page over HTTP to load the chart runtime. -->
<div id="openstudio-embed"><img src="${html(input.assetURL?.('fallback.png', fallback.bytes) ?? 'fallback.png')}" alt="${html(fallback.excerpt ? `${fallback.excerpt} ${chart.alt}` : chart.alt)}" width="${Math.round(fallback.width)}" height="${Math.ceil(fallback.height)}">${sequenceList(chart)}</div>
<script type="application/json" id="openstudio-chart">${inlineJSON(chart)}</script>
<script type="module" src="${html(runtimeURL(input.entry))}"></script>
</body>
</html>`;
  const files: EmbedFolderFile[] = [
    { path: 'index.html', contents: page },
    { path: 'embed.js', contents: input.loader },
    ...input.runtimeFiles.map(({ path, bytes }) => ({ path: `runtime/${path}`, contents: bytes })),
    { path: 'fonts/fonts.css', contents: fontsCSS },
    ...fontFiles,
    { path: 'fallback.png', contents: fallback.bytes },
    ...(chart.getTheData && input.csv !== undefined
      ? [{ path: 'data.csv', contents: input.csv }]
      : []),
  ];
  return {
    files: files.map((file) => ({ ...file, path: `${slug}/${file.path}` })),
    snippets: embedSnippets(
      slug,
      chart.title,
      (input.iframeHeight ?? fallback.height) + (chart.sequence ? PLAYBACK_HEIGHT : 0),
      input.siteAddress,
      chart.getTheData,
    ),
  };
}

/** Builds only the escaped paste-in code, with a whole-pixel iframe height. @throws Never. */
export function embedSnippets(
  slug: string,
  title: string,
  height: number,
  siteAddress?: string,
  getTheData = false,
): EmbedFolder['snippets'] {
  const site = siteAddress?.trim() || 'https://YOUR-SITE';
  const url = html(`${site.replace(/\/+$/, '')}/${slug}/`);
  return {
    responsive: `<div data-openstudio="${url}" title="${html(title)}"></div>\n<script async src="${url}embed.js"></script>`,
    iframe: `<iframe src="${url}index.html" title="${html(title)}" width="100%" height="${Math.ceil(height) + (getTheData ? DATA_LINK_ROW_HEIGHT : 0)}" style="border:0"></iframe>`,
  };
}
