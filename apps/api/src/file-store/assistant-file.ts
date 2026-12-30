/** Reads and atomically replaces private assistant sidecars without touching chart files. */

import { constants } from 'node:fs';
import { join } from 'node:path';
import {
  type AssistantRecord,
  AssistantRecordError,
  parseAssistantRecord,
} from '@openstudio/library/assistant-record';
import type { Logger } from '../logging';
import type { FileStoreFs } from './file-store';
import { atomicWrite, hasCode, remove } from './io';

const assistantPath = (folder: string, id: string) =>
  join(folder, '.openstudio/assistant', `${id}.json`);

/**
 * Reads assistant state, treating a missing, linked or malformed sidecar as absent.
 * Unreadable sidecars are omitted and logged without their contents.
 */
export async function readAssistant(
  folder: string,
  id: string,
  fs: FileStoreFs,
  logger: Logger,
): Promise<AssistantRecord | undefined> {
  try {
    const contents = await fs.readFile(assistantPath(folder, id), {
      encoding: 'utf8',
      flag: constants.O_RDONLY | constants.O_NOFOLLOW,
    });
    if (!(await fs.readdir(join(folder, '.openstudio/assistant'))).includes(`${id}.json`))
      return undefined;
    return parseAssistantRecord(JSON.parse(contents));
  } catch (error) {
    if (!hasCode(error, 'ENOENT'))
      logger.warn(
        { id, errorClass: error instanceof Error ? error.constructor.name : typeof error },
        'Could not read the chart assistant record.',
      );
    return undefined;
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
  const directory = join(folder, '.openstudio/assistant');
  if (assistant === null) {
    try {
      if ((await fs.readdir(directory)).includes(`${id}.json`)) await remove(path, fs);
    } catch (error) {
      if (!hasCode(error, 'ENOENT')) throw error;
    }
    return;
  }
  const record = parseAssistantRecord(assistant);
  await fs.mkdir(directory, { recursive: true });
  const names = await fs.readdir(directory);
  if (
    names.some((name) => name !== `${id}.json` && name.toLowerCase() === `${id}.json`.toLowerCase())
  )
    throw new AssistantRecordError(
      'A conversation exists for a chart with different capitalization. Choose another chart id.',
    );
  await atomicWrite(folder, path, JSON.stringify(record), fs);
}
