/**
 * The text a project is saved as: the format version its saved shape needs, the compact text
 * every writer stores, and the file text local mode writes into a chart folder.
 */

import { ImportRefusedError } from '../errors';
import { withoutBundledGeometry } from '../geography/reference';
import { mapOf } from '../spec-kind';
import type { StudioProjectV2 } from './types';
import { APP_VERSION } from './version';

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

/** A saved project body and the UTF-8 byte count used for its size limit and metadata. */
export interface SerializedProject {
  body: string;
  bytes: number;
}

function measuredBody(body: string): SerializedProject {
  return { body, bytes: new TextEncoder().encode(body).length };
}

function compactBody(envelope: Record<string, unknown>, refusal: string): SerializedProject {
  const compact = measuredBody(JSON.stringify(envelope));
  if (compact.bytes > MAX_PROJECT_BYTES) throw new ImportRefusedError(refusal);
  return compact;
}

/**
 * The compact project as written by this build, with its measured size.
 * @throws ImportRefusedError when the text is over `MAX_PROJECT_BYTES`.
 * @throws TypeError when a project value cannot be serialized as JSON.
 */
export function serializeProjectWithSize(project: StudioProjectV2): SerializedProject {
  return compactBody(
    savedEnvelope({ ...project, writtenBy: APP_VERSION }),
    'This project exceeds 20 MB. Reduce the source data before saving.',
  );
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
export function projectFileWithSize(project: StudioProjectV2): SerializedProject {
  const envelope = savedEnvelope(project);
  const compact = compactBody(envelope, 'Choose a Studio project smaller than 20 MB.');
  const indented = measuredBody(indentedText(envelope, compact.body));
  return indented.bytes > MAX_PROJECT_BYTES ? compact : indented;
}

/**
 * The local-mode file text from {@link projectFileWithSize}.
 * @throws ImportRefusedError when the compact text exceeds the size limit.
 * @throws TypeError when a project value cannot be serialized as JSON.
 */
export function projectFileText(project: StudioProjectV2): string {
  return projectFileWithSize(project).body;
}
