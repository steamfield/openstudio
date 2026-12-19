/**
 * The seam between the landing demos and the editor's packages. Islands build a
 * sample project here, change it only through `runOperation` (core's real
 * operations, with the same validation the editor's commit runs), and draw it
 * with `specFor` through `@openstudio/mount`. `staticSvg` draws the same spec at
 * build time, so the server render and the island's end state come from one
 * project. Nothing else in the site imports `@openstudio/*` (see
 * site-boundary.test.ts); `@openstudio/mount` is re-exported for the islands.
 */
import type { ChartSpec, VizSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG, type StaticRenderOptions } from '@opendata-ai/openchart-vanilla/static';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { newProject } from '@openstudio/core/project-format/new-project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import type { SupportedSpec } from '@openstudio/core/spec-kind';

export {
  type MountedVisualization,
  type MountOptions,
  mountVisualization,
} from '@openstudio/mount';
export { type DemoResult, demoContext, runOperation } from './studio-demo-operations';
export type { OperationCall, StudioProject, SupportedSpec };

/** The ids of core's reference samples: line, ranking, composition, distribution, change, map, table, narrative, relationship, small-multiples, record. */
export type SampleId = (typeof referencePatterns)[number]['id'];

/** Thrown at build time when a section asks for a sample core does not have. */
export class UnknownSampleError extends Error {
  override name = 'UnknownSampleError';
}

/**
 * A new project around core's sample `id`, or around `spec` when a section
 * brings its own data.
 * @throws {UnknownSampleError} When `id` is not a sample.
 * @throws {ProjectFormatError} When `spec` is not a chart, table or map.
 */
export function sampleProject(id: SampleId | VizSpec): StudioProject {
  if (typeof id !== 'string') return newProject(structuredClone(id));
  const pattern = referencePatterns.find((candidate) => candidate.id === id);
  if (!pattern) {
    const known = referencePatterns.map((candidate) => candidate.id).join(', ');
    throw new UnknownSampleError(`There is no sample named "${id}". Use one of ${known}.`);
  }
  return newProject(structuredClone(pattern.spec));
}

/**
 * The spec an island hands to `mountVisualization`: core's `imageSpec` on the
 * project's spec (the theme already lives in `spec.theme`), at `width` when
 * given, or at the host's width otherwise.
 */
export function specFor(
  project: StudioProject,
  options: { width?: number; chromeLayout?: ChartSpec['chromeLayout'] } = {},
): SupportedSpec {
  const spec = project.spec as SupportedSpec;
  const sized = imageSpec(spec, {
    ...DEFAULT_IMAGE_OPTIONS,
    size:
      options.width === undefined
        ? { preset: 'chart' }
        : { preset: 'custom', width: options.width },
  });
  if (options.chromeLayout !== undefined && !('type' in sized))
    sized.chromeLayout = options.chromeLayout;
  return sized;
}

/** Options for a build-time render. */
export interface StaticSvgOptions {
  width: number;
  height?: number;
  /** Whether the chart's chrome fits inside the requested height. */
  chromeLayout?: ChartSpec['chromeLayout'];
  /** 'page' is for inline previews that inherit the site's theme. Downloads keep fixed colors. */
  darkMode?: StaticRenderOptions['darkMode'] | 'page';
  /** A unique XML id prefix when several figures share a page. */
  idPrefix?: string;
  measureText?: StaticRenderOptions['measureText'];
}

/**
 * The project drawn as standalone SVG, for the server render and the no-JS
 * fallback. Build time only: it runs OpenChart's static renderer.
 * @throws {Error} When OpenChart cannot draw the spec.
 */
export function staticSvg(project: StudioProject, options: StaticSvgOptions): string {
  const spec = specFor(project, { width: options.width, chromeLayout: options.chromeLayout });
  return staticSpecSvg(spec, options);
}

/**
 * A spec drawn as standalone SVG, for a still whose spec an island adjusts
 * before drawing. Build time only.
 * @throws {Error} When OpenChart cannot draw the spec.
 */
export function staticSpecSvg(
  spec: SupportedSpec,
  options: Omit<StaticSvgOptions, 'chromeLayout'>,
): string {
  const { darkMode = 'off', ...size } = options;
  if (darkMode !== 'page') return renderStaticSVG(spec, { ...size, darkMode });
  const light = renderStaticSVG(spec, { ...size, darkMode: 'off' });
  const dark = renderStaticSVG(spec, { ...size, darkMode: 'force' });
  return pageColors(light, dark, options.idPrefix);
}

/**
 * Keep one drawing (especially one set of map boundaries) and one accessible name.
 * OpenChart changes colors and table bar opacity in place. Compare all intervening
 * markup so a layout change in a future renderer can't silently mispair paints.
 * The page supplies the two switches in global.css before the first paint.
 */
function pageColors(light: string, dark: string, id?: string): string {
  const paints = /(#[\da-f]{6}\b|rgba?\([^)]+\)|(?<=fill-opacity=")[\d.]+)/gi;
  const parts = (svg: string) =>
    svg
      .replace(/ data-theme="(?:light|dark)"/, '')
      .replace('class="oc-map oc-dark"', 'class="oc-map"')
      .split(paints);
  const day = parts(light);
  const night = parts(dark);
  if (day.length !== night.length || day.some((part, i) => i % 2 === 0 && part !== night[i])) {
    throw new Error(`The light and dark drawings of ${id ?? 'the preview'} differ beyond paint.`);
  }
  return day
    .map((part, i) =>
      part === night[i] ? part : `var(--still-light, ${part}) var(--still-dark, ${night[i]})`,
    )
    .join('');
}
