/** Reads a saved OpenStudio project for a site build using the embed's publication rules. */
import { readFileSync } from 'node:fs';
import { embedDocument } from '@openstudio/core/embed-document';
import { ProjectFormatError } from '@openstudio/core/errors';
import { attachGeography } from '@openstudio/core/geography/attach';
import { drawnMap } from '@openstudio/core/geography/drawn-map';
import { needsGeography, withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { altTextOf } from '@openstudio/core/operations/alt-text';
import { MAX_PROJECT_BYTES, parseProject, type StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import type { DataOrigin } from '@openstudio/core/project-format/types';
import { mapOf } from '@openstudio/core/spec-kind';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
import { loadGeography } from '@openstudio/geography/load';
import type { ReadChart } from '../public';

/** A required column is withheld. */
export { EmbedRefusedError } from '@openstudio/core/embed-document';
/** Failures loading bundled boundaries, importing rows or reading the project. */
export {
  GeographyLoadError,
  ImportRefusedError,
  ProjectFormatError,
} from '@openstudio/core/errors';
/** The project requires a newer reader. */
export { NewerProjectError } from '@openstudio/core/project-format/version';
/** A chart as a site draws it. */
export type { ReadChart } from '../public';

declare const __OPENCHART_VERSION__: string;

/** The OpenChart version this package was built with. Draw its specs with the same one. */
export const OPENCHART_VERSION: string =
  typeof __OPENCHART_VERSION__ === 'string'
    ? __OPENCHART_VERSION__
    : JSON.parse(
        readFileSync(
          new URL('../package.json', import.meta.resolve('@opendata-ai/openchart-core')),
          'utf8',
        ),
      ).version;

const NOT_SAVED = 'This is not a chart saved by OpenStudio.';

// parseProject also imports plain specs for the editor. A site needs a saved publication policy.
function checkEnvelope(text: string): void {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new ProjectFormatError(NOT_SAVED, { cause });
    throw cause;
  }
  if (!isPlainObject(value) || value.format !== 'openchart-studio')
    throw new ProjectFormatError(NOT_SAVED);
}

/** Keeps only declared query fields, so nothing a newer file adds is published unseen. */
function declaredOrigin(origin: DataOrigin): DataOrigin {
  const { kind, title, datasets, sql, params, retrievedAt, url } = origin;
  return { kind, title, datasets, sql, params, retrievedAt, url };
}

/**
 * Attaches the named set even if the file carries geometry from a different map.
 * @throws GeographyLoadError When the named set cannot load.
 * @throws ProjectFormatError When the recipe cannot prepare the map rows.
 */
async function withBoundaries(project: StudioProject): Promise<StudioProject> {
  const saved = withoutBundledGeometry(project);
  const id = needsGeography(saved);
  if (id === undefined) return project;
  return attachGeography(saved, await loadGeography(id));
}

/**
 * Reads the text of a saved .studio.json file.
 * @throws NewerProjectError When the file requires a newer reader.
 * @throws ProjectFormatError When the file is invalid, its geography is unknown or the recipe fails.
 * @throws GeographyLoadError When the map's bundled boundaries cannot load.
 * @throws EmbedRefusedError When a required column is withheld.
 * @throws ImportRefusedError When the file exceeds an import limit.
 */
export async function readChart(text: string): Promise<ReadChart> {
  // Leave oversized files to the parser's size refusal before attempting to decode them.
  if (Buffer.byteLength(text) <= MAX_PROJECT_BYTES) checkEnvelope(text);
  const project = await withBoundaries(parseProject(text));
  const { spec, alt, darkMode, sequence } = embedDocument(project, { runtime: '', width: 0 });
  const map = mapOf(spec);
  const theme = chartTheme(project).ref;
  return {
    spec: map ? drawnMap(map) : spec,
    alt,
    altWritten: Boolean(altTextOf(project.spec)),
    darkMode,
    ...(theme && { theme: { id: theme.id, name: theme.name } }),
    ...(project.dataOrigin && { origin: declaredOrigin(project.dataOrigin) }),
    ...(sequence && { sequence }),
  };
}
