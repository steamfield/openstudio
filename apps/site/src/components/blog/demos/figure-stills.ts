/**
 * Build-time drawings for blog figures, for `.astro` frontmatter only: the
 * validation of a figure's data and the static SVGs that reserve a figure's
 * room and are its view without JavaScript. A switching figure's stage is as
 * tall as its tallest view at each viewport, so switching never moves the page.
 */
import { type StudioProject, sampleProject, staticSvg } from '../../../lib/studio-demo';
import type { FigureHeights } from './FigureStage';
import { CHART_HEIGHT, TABLE_CONTROLS_HEIGHT } from './figure-heights';
import type { BlogFigure } from './figure-types';

/** Thrown at build time when a post's figure data cannot make a figure; the message names what to fix. */
export class BlogFigureError extends Error {
  override name = 'BlogFigureError';
}

/** The width of the still shown on a phone, and from 40rem up (the blog's wide column at most). */
export const STILL_WIDTH = { narrow: 390, wide: 1024 } as const;

/** The wide still's width for a figure on the reading column (`measure: 'prose'`), the blog's 45rem. */
export const PROSE_WIDTH = 720;

/** The still widths for a figure on the figure line (the default) or the reading column. */
export function stillWidths(measure?: 'prose'): { narrow: number; wide: number } {
  return measure === 'prose' ? { ...STILL_WIDTH, wide: PROSE_WIDTH } : STILL_WIDTH;
}

/**
 * An XML id prefix that is stable between builds and differs between figures on a page: the
 * kind and a hash of the caption.
 */
export function idPrefixFor(figure: BlogFigure): string {
  let hash = 0;
  for (const char of figure.caption) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `blog-${figure.kind}-${hash.toString(36)}`;
}

/** One build-time drawing and which viewport shows it. */
export type Still = { id: 'narrow' | 'wide'; svg: string };

/**
 * A project around a figure's spec.
 * @throws {ProjectFormatError} When the spec is not a chart, table or map.
 */
export function figureProject(spec: BlogFigureSpec): StudioProject {
  return sampleProject(spec);
}

type BlogFigureSpec = Extract<BlogFigure, { kind: 'vision' }>['spec'];

/** True when the project draws as a table, which sizes its own height. */
function isTable(project: StudioProject): boolean {
  return 'type' in project.spec && project.spec.type === 'table';
}

/** The height the live table adds with its search box and pager, which the static drawing leaves out. */
function tableControlsHeight(project: StudioProject): number {
  const { search, pagination } = project.spec as { search?: unknown; pagination?: unknown };
  return (
    (search ? TABLE_CONTROLS_HEIGHT.search : 0) +
    (pagination ? TABLE_CONTROLS_HEIGHT.pagination : 0)
  );
}

/**
 * The height a chart's spec sets for itself (`height`), which a figure honors in its still and its
 * live drawing; undefined for a spec with none and for a table, which sizes its own height.
 */
export function ownHeight(project: StudioProject): number | undefined {
  const { height } = project.spec as { height?: unknown };
  return !isTable(project) && typeof height === 'number' && height > 0 ? height : undefined;
}

/** The height OpenChart draws `svg` at, from its viewBox. */
export function svgHeight(svg: string): number {
  const match = /viewBox="[\d.-]+ [\d.-]+ [\d.]+ ([\d.]+)"/.exec(svg);
  if (!match) throw new BlogFigureError('A figure drawing has no viewBox to read its height from.');
  return Math.ceil(Number(match[1]));
}

/**
 * The stage heights that hold every one of `projects`: the tallest of each chart's own `height`
 * (or the default chart height) and each table's natural height.
 */
export function stageHeights(
  projects: readonly StudioProject[],
  widths: { narrow: number; wide: number } = STILL_WIDTH,
): FigureHeights {
  const tallest = (id: 'narrow' | 'wide') =>
    Math.max(
      ...projects.map((project) =>
        isTable(project)
          ? svgHeight(staticSvg(project, { width: widths[id] })) + tableControlsHeight(project)
          : (ownHeight(project) ?? CHART_HEIGHT[id]),
      ),
      CHART_HEIGHT[id],
    );
  return { narrow: tallest('narrow'), wide: tallest('wide') };
}

/** `project` drawn for the phone and for wide viewports, its ids prefixed by `idPrefix`. */
export function stills(
  project: StudioProject,
  idPrefix: string,
  heights: FigureHeights,
  widths: { narrow: number; wide: number } = STILL_WIDTH,
): Still[] {
  return (['narrow', 'wide'] as const).map((id) => ({
    id,
    svg: staticSvg(project, {
      width: widths[id],
      height: isTable(project) ? undefined : heights[id],
      idPrefix: `${idPrefix}-${id}`,
    }),
  }));
}

/**
 * Checks what the contract's types cannot: a toggle needs two or more views with distinct,
 * non-empty labels, and a still needs a positive size and its alt text.
 * @throws {BlogFigureError} Naming the figure's caption and the rule it breaks.
 */
export function assertFigure(figure: BlogFigure): void {
  const name = `The ${figure.kind} figure "${figure.caption}"`;
  if (!figure.caption.trim()) throw new BlogFigureError(`A ${figure.kind} figure has no caption.`);
  if (figure.kind === 'toggle') {
    const labels = figure.views.map(({ label }) => label);
    if (!figure.groupLabel.trim()) throw new BlogFigureError(`${name} has no groupLabel.`);
    if (labels.length < 2) throw new BlogFigureError(`${name} needs at least two views.`);
    if (labels.some((label) => !label.trim()) || new Set(labels).size !== labels.length)
      throw new BlogFigureError(`${name} needs a distinct label on every view.`);
  }
  if (figure.kind === 'still') {
    if (!figure.alt.trim()) throw new BlogFigureError(`${name} needs alt text.`);
    if (!(figure.width > 0) || (figure.height !== undefined && !(figure.height > 0)))
      throw new BlogFigureError(`${name} needs a positive width and height.`);
  }
}
