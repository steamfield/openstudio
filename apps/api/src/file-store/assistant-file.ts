/** Reads and atomically replaces private assistant sidecars without touching chart files. */

import { join } from 'node:path';
import {
  type AssistantRecord,
  AssistantRecordError,
  parseAssistantRecord,
} from '@openstudio/library/assistant-record';
import type { FileStoreFs } from './file-store';
import { atomicWrite, hasCode, readProjectText, remove } from './io';

const assistantPath = (folder: string, id: string) =>
  join(folder, '.openstudio/assistant', `${id}.json`);

/**
 * Reads assistant state, treating a missing, linked or malformed sidecar as absent.
 * @throws {Error} When the filesystem cannot read the sidecar for another reason.
 */
export async function readAssistant(
  folder: string,
  id: string,
  fs: FileStoreFs,
): Promise<AssistantRecord | undefined> {
  try {
    const contents = await readProjectText(assistantPath(folder, id), fs);
    return contents === null ? undefined : parseAssistantRecord(JSON.parse(contents));
  } catch (error) {
    if (
      hasCode(error, 'ENOENT') ||
      error instanceof SyntaxError ||
      error instanceof AssistantRecordError
    )
      return undefined;
    throw error;
  }
}

/**
 * Atomically replaces assistant state, or removes its sidecar when cleared.
 * @throws {AssistantRecordError} When the record is malformed.
 * @throws {StoreFullError} When the folder has no space for the sidecar.
 * @throws {Error} When the filesystem cannot write or remove the sidecar.
 */
export async function writeAssistant(
  folder: string,
  id: string,
  assistant: AssistantRecord | null,
  fs: FileStoreFs,
): Promise<void> {
  const path = assistantPath(folder, id);
  if (assistant === null) return remove(path, fs);
  const record = parseAssistantRecord(assistant);
  await fs.mkdir(join(folder, '.openstudio/assistant'), { recursive: true });
  await atomicWrite(folder, path, JSON.stringify(record), fs);
}
