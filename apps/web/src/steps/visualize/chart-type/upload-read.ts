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

/** Each set's field matches, by the set's key ("" for GeoJSON), as `[field, match]` pairs. */
export type SetMatches = Record<string, [string, FieldMatch][]>;

/** What reading a file came to. `failed` is a bug, already logged where it happened. */
export type UploadReadResult =
  | { kind: 'read'; boundaries: UploadedBoundaries; matches: SetMatches }
  | { kind: 'refused'; text: UploadRefusalText }
  | { kind: 'failed' };

/** A set's key in the dialog's choice: its TopoJSON object's name, or "" for a GeoJSON file. */
export function setKey(objectKey: string | undefined): string {
  return objectKey ?? '';
}

/**
 * Reads `request.file` and counts each field's matches.
 * @throws {Error} When the file cannot be read or the reader or matcher fails unexpectedly.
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
    if (result.cause instanceof UploadRefusedError)
      return { kind: 'refused', text: result.cause.text };
    throw result.cause;
  }
  const boundaries = result.value;
  const matches: SetMatches = {};
  for (const set of boundaries.sets)
    matches[setKey(set.objectKey)] = [...fieldMatches({ project, type, boundaries }, set)];
  return { kind: 'read', boundaries, matches };
}
