/**
 * Build-only: the still of each walkthrough chapter's result, as static SVG
 * files the docs page loads as `<img>`. A chapter's still shows the project
 * once that chapter is done: the next chapter's checkpoint, and the script's
 * end state for the last one, so the final still is what the reader makes.
 * Every state is replayed from the demo's start project with `playCalls`, so
 * each still comes from core's real operations, and drawn through
 * `studio-export`'s measured renderer at both still widths.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { generateAltText, isChartSpec } from '@opendata-ai/openchart-core';
import type { DemoCheckpoint } from '../demo/player/script';
import { STILL_WIDTHS, type StillId } from '../demo/react/demo-stills';
import type { ChapterStill } from '../demo/react/WalkthroughIsland';
import { playCalls } from '../demo/state/demo-history';
import { demoContext, type OperationCall, type StudioProject } from './studio-demo';
import { measuredSvg } from './studio-export';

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

/** The calls that lead to the end of chapter `index`. */
function callsThrough(source: WalkthroughStillsSource, index: number): readonly OperationCall[] {
  const next = source.chapters[index + 1];
  return next ? next.checkpoint.calls : source.endCalls;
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
    const calls = callsThrough(source, index);
    const context = demoContext(source.id, () => 0);
    const { project } = playCalls(source.start, calls, context);
    const draw = async (id: StillId): Promise<StillFile> => {
      const width = STILL_WIDTHS[id];
      const svg = await measuredSvg(project, { width, idPrefix: `still-${index}-${id}` });
      return {
        file: `${STILLS_FOLDER}/${source.id}/${index}-${width}.svg`,
        svg,
        height: svgHeight(svg),
      };
    };
    const narrow = await draw('narrow');
    const wide = await draw('wide');
    files.push(narrow, wide);
    chapters.push({
      chapter: index,
      alt: stillAlt(project),
      narrow: `/${narrow.file}`,
      wide: `/${wide.file}`,
    });
  }
  const tallest = (width: number) =>
    Math.max(
      ...files.filter(({ file }) => file.endsWith(`-${width}.svg`)).map(({ height }) => height),
    );
  return {
    chapters,
    files,
    tallest: { narrow: tallest(STILL_WIDTHS.narrow), wide: tallest(STILL_WIDTHS.wide) },
  };
}

/** Writes `files` under `outDir`, creating their folders. @throws When a file can't be written. */
export async function writeStillFiles(files: readonly StillFile[], outDir: string): Promise<void> {
  for (const { file, svg } of files) {
    const target = path.join(outDir, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, svg);
  }
}
