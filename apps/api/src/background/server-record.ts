/** The files a local server leaves in its folder, so other commands can find it and its port. */
import { rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { hasCode } from '../file-store/io';

/** What `.openstudio/server.json` says about the server that owns the folder. */
export interface ServerRecord {
  /** The address it listens on, such as `http://127.0.0.1:6170`. */
  url: string;
  pid: number;
  /** The folder's real path. */
  folder: string;
  version: string;
  /** Tells two builds of the same version apart. */
  build: string;
  /** Only a server an agent started stops itself when idle. */
  startedBy: 'person' | 'agent';
}

/**
 * The last server that took the folder, in `.openstudio/last-server.json`. It is written before the
 * server listens and stays after it stops. A server from before records existed never writes it.
 */
export interface LastServer {
  pid: number;
  /** The last port a server of this folder listened on, or null when none has. */
  port: number | null;
}

const Pid = z.number().int().positive();

const RecordFile = z.object({
  // A cloned repository can carry a record, and callers send the folder's token to this address.
  url: z.string().regex(/^http:\/\/127\.0\.0\.1:\d{1,5}$/),
  pid: Pid,
  folder: z.string(),
  version: z.string(),
  build: z.string(),
  startedBy: z.enum(['person', 'agent']),
});

const LastServerFile = z.object({ pid: Pid, port: z.number().int().min(1).max(65_535).nullable() });

/** Where a folder's running server leaves its record. */
export function serverRecordPath(folder: string): string {
  return join(folder, '.openstudio/server.json');
}

function lastServerPath(folder: string): string {
  return join(folder, '.openstudio/last-server.json');
}

/**
 * Reads the folder's record without checking that its server still runs.
 * @returns Null when there is no record or it can't be read as one.
 * @throws Filesystem errors other than a missing file.
 */
export async function readServerRecord(folder: string): Promise<ServerRecord | null> {
  const parsed = RecordFile.safeParse(await readJson(serverRecordPath(folder)));
  return parsed.success ? parsed.data : null;
}

/**
 * Replaces the folder's record with one only this user can read. Synchronous so that a stop can't
 * remove the record while it is half written, and leave it behind.
 * @throws Filesystem errors when the record can't be written.
 */
export function writeServerRecord(record: ServerRecord): void {
  replacePrivately(serverRecordPath(record.folder), record);
}

/**
 * Reads which server last took the folder.
 * @returns Null when no server has said so, or the file is damaged.
 * @throws Filesystem errors other than a missing file.
 */
export async function readLastServer(folder: string): Promise<LastServer | null> {
  const parsed = LastServerFile.safeParse(await readJson(lastServerPath(folder)));
  return parsed.success ? parsed.data : null;
}

/**
 * Says which server has the folder now, and its port once it has one.
 * @throws Filesystem errors when the file can't be written.
 */
export function writeLastServer(folder: string, last: LastServer): void {
  replacePrivately(lastServerPath(folder), last);
}

/** The file's JSON value, or undefined when it is missing or isn't complete JSON. */
async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (hasCode(error, 'ENOENT') || error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/** Removing first keeps an existing file's looser mode, or a link in its place, from being used. */
function replacePrivately(path: string, value: unknown): void {
  rmSync(path, { force: true });
  writeFileSync(path, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
}
