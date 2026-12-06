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
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall, OperationContext } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { newProject } from '@openstudio/core/project-format/new-project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import type { SupportedSpec } from '@openstudio/core/spec-kind';

export {
  type MountedVisualization,
  type MountOptions,
  mountVisualization,
} from '@openstudio/mount';
export type { OperationCall, StudioProject, SupportedSpec };

/** The ids of core's reference samples: line, ranking, composition, distribution, change, map, table, narrative. */
export type SampleId = (typeof referencePatterns)[number]['id'];

/** Thrown at build time when a section asks for a sample core does not have. */
export class UnknownSampleError extends Error {
  override name = 'UnknownSampleError';
}

/** What `runOperation` returns: the next project and its Undo label, or the refusal's own message. */
export type DemoResult =
  | { ok: true; project: StudioProject; label: string }
  | { ok: false; message: string };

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
 * A fixed operation context for one island: `now` reads `clock` (the page
 * clock by default) and `newId` counts up from `seed`, so a script that adds an
 * annotation gets the same ids every time it plays.
 */
export function demoContext(seed: string, clock: () => number = Date.now): OperationContext {
  let next = 0;
  return {
    now: clock,
    newId: () => {
      next += 1;
      return `${seed}-${next}`;
    },
  };
}

/**
 * The project after `call`, with the label the editor's Undo button would
 * show, or the operation's refusal message unchanged.
 * @throws Never.
 */
export function runOperation(
  project: StudioProject,
  call: OperationCall,
  context: OperationContext,
): DemoResult {
  const result = applyOperation(project, call, context);
  return result.ok
    ? { ok: true, project: result.project, label: result.label }
    : { ok: false, message: result.message };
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
  darkMode?: StaticRenderOptions['darkMode'];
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
  return renderStaticSVG(spec, {
    width: options.width,
    height: options.height,
    darkMode: options.darkMode ?? 'off',
    idPrefix: options.idPrefix,
    measureText: options.measureText,
  });
}
