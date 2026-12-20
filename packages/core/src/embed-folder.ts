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

/**
 * The width Download embed and a server publish both draw at: the chart's saved width, else the
 * embed default. A table has no saved width.
 */
export function publishedWidth(spec: StudioProject['spec']): number {
  return ('width' in spec ? spec.width : undefined) ?? DEFAULT_EMBED_WIDTH;
}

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
  /** Present only when Get the data is on. */
  csv?: string;
  /** Where index.html loads runtime.js from; defaults to "runtime/". */
  runtimeBase?: string;
  /** Absolute asset references for a local preview; omitted paths stay relative. */
  assetURL?: (path: string, contents: Uint8Array | string) => string;
  /** The local preview's CSP; omitted for portable folders. */
  contentSecurityPolicy?: string;
  /** Public-page additions for a hosted publish; omitted for the downloaded folder and previews. */
  page?: EmbedPage;
}

/** What a hosted public page adds to the folder's index.html. */
export interface EmbedPage {
  /** The page's own address, used as its canonical and social URL. */
  canonical: string;
  description: string;
  /** The social card, an absolute PNG URL with its CSS size. */
  image: { url: string; width: number; height: number };
  noindex: boolean;
  /** Escaped markup that takes the fallback image's place inside #openstudio-embed. */
  fallbackHTML?: string;
  /** Escaped markup kept at the end of #openstudio-embed, below the chart. */
  footerHTML: string;
  /** Extra rules for the page's stylesheet. */
  css: string;
}

/** One file in the folder, its path under `<slug>/`. */
export interface EmbedFolderFile {
  path: string;
  contents: Uint8Array | string;
}

/** Files ready to zip or serve in a local preview. */
export interface EmbedFolder {
  files: EmbedFolderFile[];
}

/** Escapes text for an HTML text node or a double-quoted attribute. @throws Never. */
export function escapeHTML(value: string): string {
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
  return `<ol aria-label="Chart steps">${steps.map((step) => `<li>${step.atMs / 1000} s · ${escapeHTML(step.name ?? step.id)} · ${escapeHTML(descriptions.get(step.id) ?? '')}</li>`).join('')}</ol>`;
}

const FONT_WEIGHT = /^(?:normal|bold|\d{1,4}(?: \d{1,4})?)$/;
const FONT_STYLE = /^(?:normal|italic|oblique)$/;

/**
 * The @font-face rules for `fonts`, each naming its file through `fontURL`. The family is a CSS
 * string, and the weight and style must be plain CSS keywords or numbers, so a theme's values can
 * never add a rule of their own.
 * @throws {Error} When a font's weight or style is not a CSS font-weight or font-style value.
 */
function fontFaceRules(
  fonts: EmbedFont[],
  sequence: boolean,
  fontURL: (font: EmbedFont, index: number) => string,
): string {
  return fonts
    .map((font, index) => {
      if (!FONT_WEIGHT.test(font.weight) || !FONT_STYLE.test(font.style))
        throw new Error(`The ${font.family} font has an unusable weight or style.`);
      const family = JSON.stringify(font.family);
      const rule = `@font-face { font-family: ${family}; font-weight: ${font.weight}; font-style: ${font.style}; src: url("${fontURL(font, index)}") format("woff2"); font-display: swap; }`;
      // Match the chart's first family during measurement without shipping another font.
      return sequence &&
        font.family === 'Inter' &&
        !fonts.some((f) => f.family === 'Inter Variable')
        ? `${rule}\n${rule.replace('font-family: "Inter";', 'font-family: "Inter Variable";')}`
        : rule;
    })
    .join('\n');
}

/** The description, canonical, social card and robots tags of a hosted public page. */
function pageMeta(page: EmbedPage, title: string): string {
  const tags = [
    `<meta name="description" content="${escapeHTML(page.description)}">`,
    `<link rel="canonical" href="${escapeHTML(page.canonical)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escapeHTML(title)}">`,
    `<meta property="og:description" content="${escapeHTML(page.description)}">`,
    `<meta property="og:url" content="${escapeHTML(page.canonical)}">`,
    `<meta property="og:image" content="${escapeHTML(page.image.url)}">`,
    `<meta property="og:image:width" content="${Math.round(page.image.width)}">`,
    `<meta property="og:image:height" content="${Math.ceil(page.image.height)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    ...(page.noindex ? ['<meta name="robots" content="noindex">'] : []),
  ];
  return `${tags.join('\n')}\n`;
}

/** The fallback image, with the excerpt a table's image carries ahead of the alt text. */
function fallbackImage(input: EmbedFolderInput): string {
  const { fallback, document: chart } = input;
  const src = input.assetURL?.('fallback.png', fallback.bytes) ?? 'fallback.png';
  const alt = fallback.excerpt ? `${fallback.excerpt} ${chart.alt}` : chart.alt;
  return `<img src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" width="${Math.round(fallback.width)}" height="${Math.ceil(fallback.height)}">`;
}

/** The folder's index.html. */
function indexPage(input: EmbedFolderInput, stylesHref: string, fontsCSS: string): string {
  const { document: chart, page } = input;
  const runtimeURL = runtimeLocation(input);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${input.contentSecurityPolicy ? `<meta http-equiv="Content-Security-Policy" content="${escapeHTML(input.contentSecurityPolicy)}">\n` : ''}<title>${escapeHTML(chart.title)}</title>
${page ? pageMeta(page, chart.title) : ''}<link rel="stylesheet" href="${escapeHTML(stylesHref)}">
<link rel="stylesheet" href="${escapeHTML(input.assetURL?.('fonts/fonts.css', fontsCSS) ?? 'fonts/fonts.css')}">
<style>body{margin:0}#openstudio-embed img{display:block;max-width:100%;height:auto}${page?.css ?? ''}</style>
${chart.getTheData && input.csv !== undefined ? `<link rel="alternate" type="text/csv" href="${escapeHTML(input.assetURL?.('data.csv', input.csv) ?? 'data.csv')}">\n` : ''}</head>
<body>
<!-- Serve this page over HTTP to load the chart runtime. -->
<div id="openstudio-embed">${page?.fallbackHTML ?? fallbackImage(input)}${sequenceList(chart)}${page?.footerHTML ?? ''}</div>
<script type="application/json" id="openstudio-chart">${inlineJSON(chart)}</script>
<script type="module" src="${escapeHTML(runtimeURL(input.entry))}"></script>
</body>
</html>`;
}

/** Resolves a manifest path such as `runtime/runtime.js` against the folder's runtime base. */
function runtimeLocation(input: EmbedFolderInput): (path: string) => string {
  const base = `${(input.runtimeBase ?? 'runtime/').replace(/\/+$/, '')}/`;
  return (path) => `${base}${path.replace(/^runtime\//, '')}`;
}

/** Builds the folder.
 * @throws {Error} When Get the data is on without CSV, the manifest stylesheet is missing, or a
 * font's weight or style is not a CSS value.
 */
export function embedFolder(input: EmbedFolderInput): EmbedFolder {
  const { document: chart, fallback, slug } = input;
  if (chart.getTheData && input.csv === undefined)
    throw new Error(`Get the data is on for "${slug}" but no CSV was given.`);
  const styles = input.runtimeFiles.find(({ path }) => `runtime/${path}` === input.styles);
  if (!styles) throw new Error(`Missing ${input.styles} in runtime files.`);
  const fontPath = (index: number) => `fonts/font-${index + 1}.woff2`;
  const fontsCSS = fontFaceRules(
    input.fonts,
    Boolean(chart.sequence),
    (font, index) => input.assetURL?.(fontPath(index), font.bytes) ?? `font-${index + 1}.woff2`,
  );
  const stylesHref =
    input.assetURL?.(input.styles, styles.bytes) ?? runtimeLocation(input)(input.styles);
  const files: EmbedFolderFile[] = [
    { path: 'index.html', contents: indexPage(input, stylesHref, fontsCSS) },
    { path: 'embed.js', contents: input.loader },
    ...input.runtimeFiles.map(({ path, bytes }) => ({ path: `runtime/${path}`, contents: bytes })),
    { path: 'fonts/fonts.css', contents: fontsCSS },
    ...input.fonts.map((font, index) => ({ path: fontPath(index), contents: font.bytes })),
    { path: 'fallback.png', contents: fallback.bytes },
    ...(chart.getTheData && input.csv !== undefined
      ? [{ path: 'data.csv', contents: input.csv }]
      : []),
  ];
  return {
    files: files.map((file) => ({ ...file, path: `${slug}/${file.path}` })),
  };
}

/** Reserve room for reader controls in addition to the initial interactive drawing. */
export function embedHeight(
  chart: Pick<EmbedDocument, 'getTheData' | 'sequence'>,
  height: number,
): number {
  return (
    height + (chart.sequence ? PLAYBACK_HEIGHT : 0) + (chart.getTheData ? DATA_LINK_ROW_HEIGHT : 0)
  );
}

/** Builds only the escaped paste-in code, with a whole-pixel iframe height. @throws Never. */
export function embedSnippets(
  slug: string,
  title: string,
  height: number,
  siteAddress?: string,
  getTheData = false,
): { responsive: string; iframe: string } {
  const site = siteAddress?.trim() || 'https://YOUR-SITE';
  const url = escapeHTML(`${site.replace(/\/+$/, '')}/${slug}/`);
  return {
    responsive: `<div data-openstudio="${url}" title="${escapeHTML(title)}"></div>\n<script async src="${url}embed.js"></script>`,
    iframe: `<iframe src="${url}index.html" title="${escapeHTML(title)}" width="100%" height="${Math.ceil(height) + (getTheData ? DATA_LINK_ROW_HEIGHT : 0)}" style="border:0"></iframe>`,
  };
}
