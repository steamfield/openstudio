/**
 * The publish section's words and data: the sample it draws, the downloads'
 * labels, and the Embed folder written out as its file list. The list follows
 * core's `embedFolder` (packages/core/src/embed-folder.ts) as the editor's
 * Embed export assembles it (apps/web/src/editor/commands/embed-download.ts);
 * the site shows it and never builds the folder, so published output has one
 * assembler. studio-export.test.ts checks the list against `embedFolder`'s output.
 */

import { click, type DemoStep, drag, settle, wait } from '../demo/authoring';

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
  lede: 'The preview redraws the chart at Phone, Tablet and Desktop width, or any width between as you drag its edge, as a reader’s screen would. The PNG, SVG and CSV below are the files the editor exports for this chart.',
  widthGroup: 'Preview width',
  frameLabel: 'Chart preview',
  resizeLabel: 'Custom width',
  customLabel: 'Custom',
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

/** How far the pointer drags the frame's edge from Phone: out to about 640 px, a large phone held sideways. */
export const PUBLISH_DRAG_PX = 320;

/** How long that drag takes, slow enough to watch the chart lay out again as the frame widens. */
export const PUBLISH_DRAG_MS = 2600;

/** A pause on one width, long enough to read the redrawn chart. */
const HOLD_MS = 1400;

/** Desktop for a moment, then Tablet and Phone. */
const PRESET_BEATS: readonly DemoStep[] = [
  settle(),
  wait(2000),
  click({ role: 'radio', name: 'Tablet' }),
  settle(),
  wait(HOLD_MS),
  click({ role: 'radio', name: 'Phone' }),
  settle(),
  wait(HOLD_MS),
];

/** Back to Desktop, the state the server renders. */
const BACK_TO_DESKTOP: readonly DemoStep[] = [click({ role: 'radio', name: 'Desktop' }), settle()];

/**
 * The beat, once the chart has drawn at Desktop and the reader has had a
 * moment with it: Tablet, then Phone, then a drag of the frame's edge out
 * through the widths in between, and back to Desktop. Each stop holds long
 * enough to read the redrawn chart.
 */
const PUBLISH_SCRIPT: readonly DemoStep[] = [
  ...PRESET_BEATS,
  drag(
    { role: 'slider', name: publishCopy.resizeLabel },
    { x: PUBLISH_DRAG_PX, y: 0 },
    PUBLISH_DRAG_MS,
  ),
  settle(),
  wait(HOLD_MS),
  ...BACK_TO_DESKTOP,
];

/** The beat where the column is too narrow for the edge (a phone): the presets alone. */
const PUBLISH_SCRIPT_NO_EDGE: readonly DemoStep[] = [...PRESET_BEATS, ...BACK_TO_DESKTOP];

/** The drag beats ending at Desktop, or preset beats ending at rest where no edge fits. */
export function publishScript(edge: boolean, endLabel: string): readonly DemoStep[] {
  const script = edge ? PUBLISH_SCRIPT : PUBLISH_SCRIPT_NO_EDGE;
  if (edge || endLabel === 'Desktop') return script;
  return [...script.slice(0, -2), click({ role: 'radio', name: endLabel }), settle()];
}

/** Registry metadata; landing scripts have one implicit chapter. */
export const publishMeta = { title: 'Preview published widths', chapters: [] };
