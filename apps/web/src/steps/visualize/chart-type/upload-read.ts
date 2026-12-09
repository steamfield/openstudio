/**
 * Reads a chosen boundary file into what the upload dialog shows: its boundaries and how many of
 * the table's places each field of each set matches, or why it cannot be used. A file over the
 * size limit is refused from its size alone, before its text is read. Runs in the upload worker
 * (`upload-reader.worker.ts`), since reading a 10 MB file and counting matches for every field
 * blocks for longer than a frame budget allows; pure apart from reading the file.
 */
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { StudioProject } from '@openstudio/core/project';
import {
  MAX_UPLOAD_BYTES,
  readUploadedBoundaries,
  UPLOAD_REFUSALS,
  type UploadedBoundaries,
  type UploadRefusalText,
  UploadRefusedError,
} from '@openstudio/geography/uploaded';
import { type FieldMatch, fieldMatches } from './upload-matches';

/** What the dialog asks the worker to read. */
export interface UploadReadRequest {
  file: File;
  project: StudioProject;
  type: UploadMapType;
}

/**
 * Each set's field matches, by the set's key ("" for GeoJSON), as `[field, match]` pairs. A Map,
 * since a set's key is the file's own object name and may be "__proto__".
 */
export type SetMatches = Map<string, [string, FieldMatch][]>;

/** What reading a file came to. `failed` is a bug, already logged where it happened. */
export type UploadReadResult =
  | { kind: 'read'; boundaries: UploadedBoundaries; matches: SetMatches }
  | { kind: 'refused'; text: UploadRefusalText }
  | { kind: 'failed' };

/** A set's key in the dialog's choice: its TopoJSON object's name, or "" for a GeoJSON file. */
export function setKey(objectKey: string | undefined): string {
  return objectKey ?? '';
}

/** The `unreadable` refusal for `fileName`, with what was thrown logged once here. */
function unreadable(fileName: string, cause: unknown): UploadReadResult {
  console.error(`Reading the boundary file ${fileName} failed unexpectedly.`, cause);
  return { kind: 'refused', text: UPLOAD_REFUSALS.unreadable(fileName) };
}

/** Each set's field matches for the chart `project` of `type`. */
function setMatches(
  project: StudioProject,
  type: UploadMapType,
  boundaries: UploadedBoundaries,
): SetMatches {
  return new Map(
    boundaries.sets.map((set) => [
      setKey(set.objectKey),
      [...fieldMatches({ project, type, boundaries }, set)],
    ]),
  );
}

/**
 * Reads `request.file` and counts each field's matches. Whatever reading or matching the file
 * throws becomes the `unreadable` refusal naming it, logged once.
 * @throws {Error} When the file's text cannot be read.
 */
export async function readUpload({
  file,
  project,
  type,
}: UploadReadRequest): Promise<UploadReadResult> {
  if (file.size > MAX_UPLOAD_BYTES)
    return { kind: 'refused', text: UPLOAD_REFUSALS['too-large'](file.name, file.size) };
  const result = readUploadedBoundaries(await file.text(), file.name);
  if (!result.ok) {
    const { cause } = result;
    if (!(cause instanceof UploadRefusedError)) return unreadable(file.name, cause);
    if (cause.kind === 'unreadable') return unreadable(file.name, cause.cause);
    return { kind: 'refused', text: cause.text };
  }
  try {
    return {
      kind: 'read',
      boundaries: result.value,
      matches: setMatches(project, type, result.value),
    };
  } catch (cause) {
    return unreadable(file.name, cause);
  }
}
