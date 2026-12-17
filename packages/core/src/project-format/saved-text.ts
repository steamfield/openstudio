/**
 * The text a project is saved as: the format version its saved shape needs, the compact text
 * every writer stores, and the file text local mode writes into a chart folder.
 */

import { ImportRefusedError } from '../errors';
import { withoutBundledGeometry } from '../geography/reference';
import { mapOf } from '../spec-kind';
import type { StudioProjectV2 } from './types';

/** The maximum serialized project size in bytes, measured on the compact text. */
export const MAX_PROJECT_BYTES = 20_000_000;

/** The newest format version this build writes and reads. */
export const LATEST_FORMAT_VERSION = 5;

/**
 * The format version a project is saved at. A map's saved shape is one builds before maps cannot
 * read (placeholder boundaries, no `Region id` values, `points.data: []` meaning the map's own
 * rows), so a project with a `geography` is version 3 and an older build refuses it as newer
 * instead of misdrawing it. Sequences need v4. Size layouts need v5, so an older build cannot
 * keep them while it edits the notes they name. Every other project stays version 2, which older
 * builds still read.
 */
export function savedFormatVersion(project: StudioProjectV2): 2 | 3 | 4 | 5 {
  if (project.socialLayouts !== undefined) return 5;
  if (project.sequence !== undefined) return 4;
  return project.geography === undefined ? 2 : 3;
}

/** The envelope as saved: bundled boundaries stripped and the version its shape needs. */
function savedEnvelope(project: StudioProjectV2): Record<string, unknown> {
  // Overwriting the existing `version` key keeps its place, so a version 2 file's bytes are unchanged.
  return { ...withoutBundledGeometry(project), version: savedFormatVersion(project) };
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * The compact saved text of `project`, as every store keeps it.
 * @throws ImportRefusedError with `refusal` when the text is over `MAX_PROJECT_BYTES`.
 * @throws TypeError when a project value cannot be serialized as JSON.
 */
export function compactProjectText(project: StudioProjectV2, refusal: string): string {
  const text = JSON.stringify(savedEnvelope(project));
  if (byteLength(text) > MAX_PROJECT_BYTES) throw new ImportRefusedError(refusal);
  return text;
}

/** A string that appears nowhere in `text`, to stand in for a value while the rest is indented. */
function absentToken(text: string): string {
  let n = 0;
  while (text.includes(`openstudio-geometry-${n}`)) n += 1;
  return `openstudio-geometry-${n}`;
}

/**
 * `envelope` indented by two spaces for a person to read and edit, with a map's
 * `spec.geo.features` kept on one line: indenting coordinates makes them about four times larger
 * and no one edits them by hand. The same envelope always gives the same text.
 */
function indentedText(envelope: Record<string, unknown>, compact: string): string {
  const spec = envelope.spec as StudioProjectV2['spec'];
  const map = mapOf(spec);
  if (!map || map.geo.features === undefined) return JSON.stringify(envelope, null, 2);
  const token = absentToken(compact);
  const marked = { ...envelope, spec: { ...map, geo: { ...map.geo, features: token } } };
  return JSON.stringify(marked, null, 2).replace(JSON.stringify(token), () =>
    JSON.stringify(map.geo.features),
  );
}

/**
 * The text of a chart file in a local-mode folder: indented for hand editing, with a map's
 * boundaries on one line. The limit is measured on the compact text, as `serializeProject` does;
 * when the indented text would be over it, the file is written compact, so every file the store
 * writes can be read back.
 * @throws ImportRefusedError with "Choose a Studio project smaller than 20 MB." when the compact
 * text is over the limit.
 * @throws TypeError when a project value cannot be serialized as JSON.
 */
export function projectFileText(project: StudioProjectV2): string {
  const envelope = savedEnvelope(project);
  const compact = JSON.stringify(envelope);
  if (byteLength(compact) > MAX_PROJECT_BYTES)
    throw new ImportRefusedError('Choose a Studio project smaller than 20 MB.');
  const indented = indentedText(envelope, compact);
  return byteLength(indented) > MAX_PROJECT_BYTES ? compact : indented;
}
