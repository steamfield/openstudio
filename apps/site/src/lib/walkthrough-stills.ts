/**
 * Build-only: the still of each walkthrough chapter's result, as static SVG
 * files the docs page loads as `<img>`. A chapter's still shows the project
 * once that chapter is done (`chapterResult`: the next chapter's checkpoint,
 * and the script's end state for the last one), so the final still is what
 * the reader makes. Every state is replayed from the demo's start project with
 * `playCalls`, so each still comes from core's real operations, and drawn
 * through `studio-export`'s measured renderer at both still widths. File names
 * carry a hash of their SVG, since `_headers` serves `/_astro/*` as immutable.
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { generateAltText, isChartSpec } from '@opendata-ai/openchart-core';
import type { DemoCheckpoint } from '../demo/player/script';
import type { StillId } from '../demo/react/demo-stills';
import { type ChapterStill, chapterResult, NO_CHART_ALT } from '../demo/react/WalkthroughIsland';
import { playCalls } from '../demo/state/demo-history';
import { demoContext, type OperationCall, type StudioProject } from './studio-demo';
import { measuredSvg } from './studio-export';

/**
 * The widths a walkthrough's stills are drawn at: a phone's chart width, and
 * about the chart column of the frame on a laptop (two thirds of the docs
 * article), so a still's text shows near the live chart's size instead of
 * being scaled down from the landing's 880px.
 */
export const WALKTHROUGH_STILL_WIDTHS: Readonly<Record<StillId, number>> = {
  narrow: 335,
  wide: 560,
};

/** Where the still files go, under the build's output folder. */
export const STILLS_FOLDER = '_astro/walkthrough';

/** What the stills are made from: the demo's start, each chapter's checkpoint and the script's full set of calls. */
export type WalkthroughStillsSource = {
  /** The registry id, such as `docs/get-started/make-your-first-chart`; it names the files' folder. */
  id: string;
  start: StudioProject;
  chapters: readonly { checkpoint: DemoCheckpoint }[];
  /** Every call the script makes, in order, ending in the last chapter's result. */
  endCalls: readonly OperationCall[];
  /**
   * Whether the editor shows a chart once chapter `index` is done; a chapter
   * before the chart exists (W1's New chart screen) gets an empty still named
   * "No chart yet". Every chapter draws when this is left out.
   */
  drawsChart?: (index: number) => boolean;
};

/** One still file: its path under the output folder and its SVG. */
export type StillFile = { file: string; svg: string; height: number };

/** A walkthrough's stills, as the island reads them, and the files that back them. */
export type WalkthroughStills = {
  chapters: ChapterStill[];
  files: StillFile[];
  /** The tallest still at each width, so the frame reserves room for every chapter. */
  tallest: Record<StillId, number>;
};

/** A walkthrough with no chapters to draw. */
export class EmptyWalkthroughError extends Error {
  override name = 'EmptyWalkthroughError';
}

/** A `<Walkthrough demo>` naming a demo that isn't a walkthrough with a stills source. */
export class UnknownWalkthroughError extends Error {
  override name = 'UnknownWalkthroughError';
}

/**
 * The stills source registered for `id`.
 * @throws {UnknownWalkthroughError} Naming the page and where to register it.
 */
export async function stillsSourceFor(
  id: string,
  sources: Readonly<Record<string, () => Promise<WalkthroughStillsSource>>>,
  page: string,
): Promise<WalkthroughStillsSource> {
  const load = sources[id];
  if (!load)
    throw new UnknownWalkthroughError(
      `${page} has <Walkthrough demo="${id}">, which has no stills source. Add it to STILLS_SOURCES in src/components/docs/Walkthrough.astro.`,
    );
  return load();
}

/** An empty still the chart's width, for a chapter that ends before the chart exists. */
function noChartSvg(width: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="1" viewBox="0 0 ${width} 1"></svg>`;
}

/** A short hash of `svg`, so a changed still gets a new name under the immutable `/_astro/` cache. */
function contentHash(svg: string): string {
  return createHash('sha256').update(svg).digest('hex').slice(0, 8);
}

/**
 * The chart's alt text as the editor's embed gives it: the author's text,
 * else OpenChart's generated description, else the title.
 */
export function stillAlt(project: StudioProject): string {
  const spec = project.spec;
  const authored = spec.a11y?.description;
  if (authored) return authored;
  if (isChartSpec(spec) && Array.isArray(spec.data)) return generateAltText(spec, spec.data);
  const title = spec.chrome?.title;
  return (typeof title === 'string' ? title : title?.text) ?? '';
}

/** The SVG's drawn height, from its viewBox. @throws {Error} When the SVG has none. */
function svgHeight(svg: string): number {
  const height = Number(/\bviewBox="[\d.e+-]+ [\d.e+-]+ [\d.e+-]+ ([\d.e+-]+)"/.exec(svg)?.[1]);
  if (!Number.isFinite(height) || height <= 0)
    throw new Error('A walkthrough still has no positive viewBox height.');
  return height;
}

/**
 * Each chapter's still at both widths, from the demo's start project.
 * @throws {EmptyWalkthroughError} When the source has no chapters.
 * @throws {DemoScriptError} When a checkpoint's operation refuses, naming it.
 * @throws {Error} When OpenChart cannot draw a state or a font file is missing.
 */
export async function walkthroughStills(
  source: WalkthroughStillsSource,
): Promise<WalkthroughStills> {
  if (!source.chapters.length)
    throw new EmptyWalkthroughError(`The walkthrough "${source.id}" has no chapters to draw.`);
  const files: StillFile[] = [];
  const chapters: ChapterStill[] = [];
  for (const index of source.chapters.keys()) {
    const { calls } = chapterResult(source.chapters, { calls: source.endCalls }, index);
    const context = demoContext(source.id, () => 0);
    const { project } = playCalls(source.start, calls, context);
    const drawn = source.drawsChart?.(index) ?? true;
    const draw = async (id: StillId): Promise<StillFile> => {
      const width = WALKTHROUGH_STILL_WIDTHS[id];
      const svg = drawn
        ? await measuredSvg(project, { width, idPrefix: `still-${index}-${id}` })
        : noChartSvg(width);
      return {
        file: `${STILLS_FOLDER}/${source.id}/${index}-${width}.${contentHash(svg)}.svg`,
        svg,
        height: svgHeight(svg),
      };
    };
    const narrow = await draw('narrow');
    const wide = await draw('wide');
    files.push(narrow, wide);
    chapters.push({
      chapter: index,
      alt: drawn ? stillAlt(project) : NO_CHART_ALT,
      narrow: `/${narrow.file}`,
      wide: `/${wide.file}`,
    });
  }
  const tallest = (width: number) =>
    Math.max(
      ...files.filter(({ file }) => file.includes(`-${width}.`)).map(({ height }) => height),
    );
  return {
    chapters,
    files,
    tallest: {
      narrow: tallest(WALKTHROUGH_STILL_WIDTHS.narrow),
      wide: tallest(WALKTHROUGH_STILL_WIDTHS.wide),
    },
  };
}

/**
 * The stills as `data:` URLs, for `astro dev`, which serves nothing from the
 * build's output folder; the build writes the files instead.
 */
export function inlineStills(stills: WalkthroughStills): ChapterStill[] {
  const svgs = new Map(stills.files.map(({ file, svg }) => [`/${file}`, svg]));
  const inline = (url: string) => {
    const svg = svgs.get(url);
    if (svg === undefined) throw new Error(`The walkthrough still ${url} has no drawn file.`);
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  };
  return stills.chapters.map((still) => ({
    ...still,
    narrow: inline(still.narrow),
    wide: inline(still.wide),
  }));
}

/** Writes `files` under `outDir`, creating their folders. @throws When a file can't be written. */
export async function writeStillFiles(files: readonly StillFile[], outDir: string): Promise<void> {
  for (const { file, svg } of files) {
    const target = path.join(outDir, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, svg);
  }
}
