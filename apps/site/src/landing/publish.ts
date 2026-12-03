/**
 * The publish section's words and data: the sample it draws, the downloads'
 * labels, and the Embed folder written out as its file list. The list follows
 * core's `embedFolder` (packages/core/src/embed-folder.ts) as the editor's
 * Embed export assembles it (apps/web/src/editor/commands/embed-download.ts);
 * the site shows it and never builds the folder, so published output has one
 * assembler. studio-export.test.ts checks the list against `embedFolder`'s output.
 */

/** Core's sample the section draws: the life-expectancy dot chart. */
export const PUBLISH_SAMPLE = 'change';

/** The Publish and embed guide (plans/deliver-landing-site.md, "Docs": Guides, The editor). */
export const PUBLISH_DOCS_URL = '/docs/editor/publish-and-embed/';

/** One file in the Embed folder and what it is for. */
export type EmbedFile = { path: string; purpose: string };

/** The Embed folder's contents, in the order core writes them. */
export const EMBED_FILES: readonly EmbedFile[] = [
  { path: 'index.html', purpose: 'The chart as a page of its own, for an iframe' },
  { path: 'embed.js', purpose: 'The loader the paste-in snippet calls' },
  { path: 'runtime/', purpose: 'The code that draws the chart' },
  { path: 'fonts/', purpose: 'The chart’s fonts and their fonts.css' },
  { path: 'fallback.png', purpose: 'The image readers see without JavaScript' },
  { path: 'data.csv', purpose: 'The data, when Get the data is on' },
];

/** The section's words. */
export const publishCopy = {
  lede: 'The preview redraws the chart at Phone, Tablet and Desktop width, as a reader’s screen would. The PNG, SVG and CSV below are the files the editor exports for this chart.',
  widthGroup: 'Preview width',
  frameLabel: 'Chart preview',
  followHint: 'Follows your scroll until you pick a width.',
  downloadsHeading: 'Export',
  downloadsNote: (width: number, scale: number) =>
    `Drawn at ${width} pixels wide, the PNG at ${scale === 2 ? 'twice' : `${scale} times`} that.`,
  downloadLabel: (format: string) => `Download ${format.toUpperCase()}`,
  embedHeading: 'Embed folder',
  embedText:
    'The Embed export is a folder of static files. Upload it to your CMS or web server and paste its snippet into the article. To fix a published chart, export it again and replace the folder.',
  docsLink: 'Read the Publish and embed guide',
  notYet: 'Not yet: hosted publishing.',
};
