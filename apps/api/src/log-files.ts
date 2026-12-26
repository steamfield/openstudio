/** Synchronous pino destinations: rotation and writes stay ordered, including at shutdown. */
import * as nodeFs from 'node:fs';
import { join } from 'node:path';
import type { DestinationStream, StreamEntry } from 'pino';
import { createLogger, type LogLevel } from './logging';
import { MCP_TOOL_EVENT } from './mcp/run';

type LogFs = Pick<
  typeof nodeFs,
  | 'mkdirSync'
  | 'readdirSync'
  | 'renameSync'
  | 'unlinkSync'
  | 'openSync'
  | 'writeSync'
  | 'fsyncSync'
  | 'closeSync'
  | 'fstatSync'
>;

const generation = (name: string, index: number) => name.replace(/\.log$/, `.${index}.log`);

function rotate(dir: string, names: readonly string[], keep: number, fs: LogFs): void {
  const existing = new Set(fs.readdirSync(dir));
  for (const name of names) rotateFile(dir, name, { keep, existing, fs });
}

function rotateFile(
  dir: string,
  name: string,
  options: { keep: number; existing: Set<string>; fs: LogFs },
): void {
  const { keep, existing, fs } = options;
  const stem = name.replace(/\.log$/, '');
  for (const file of existing) {
    const suffix = file.slice(stem.length);
    if (
      file.startsWith(`${stem}.`) &&
      /^\.\d+\.log$/.test(suffix) &&
      Number(suffix.split('.')[1]) >= keep
    )
      fs.unlinkSync(join(dir, file));
  }
  for (let index = keep - 1; index >= 1; index--) {
    const from = generation(name, index);
    if (existing.has(from)) fs.renameSync(join(dir, from), join(dir, generation(name, index + 1)));
  }
  if (!existing.has(name)) return;
  if (keep > 0) fs.renameSync(join(dir, name), join(dir, generation(name, 1)));
  else fs.unlinkSync(join(dir, name));
}

/**
 * Opens the folder's log files. Each start begins new files except for the audit log, which only
 * rotates by size, so restarting a server can't push its history out.
 * @throws Filesystem errors when the log folder or a file cannot be opened.
 */
export async function openLogFiles(
  folder: string,
  options: {
    level: LogLevel;
    now(): number;
    fs?: LogFs;
    maxBytes?: number;
    /** Opens `audit.log` too; accounts mode has one. */
    audit?: boolean;
    onError?(error: unknown, name: string): void;
  },
): Promise<{
  streams: StreamEntry<string | number>[];
  audit?: DestinationStream;
  close(): Promise<void>;
}> {
  const fs = options.fs ?? nodeFs;
  const dir = join(folder, '.openstudio/logs');
  const names = ['server.log', 'errors.log', 'mcp.log'];
  fs.mkdirSync(dir, { recursive: true });
  rotate(dir, names, 5, fs);
  const maxBytes = options.maxBytes ?? 20 * 1024 * 1024;
  const report = options.onError ?? reportLogFailure;
  const files: { close(): void }[] = [];
  function destination(name: string, toolOnly = false): DestinationStream {
    let fd = fs.openSync(join(dir, name), 'a', 0o600);
    let bytes = fs.fstatSync(fd).size;
    let closed = false;
    let failed = false;
    files.push({
      close() {
        if (closed) return;
        closed = true;
        try {
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
      },
    });
    return {
      write(line: string) {
        if (failed || closed) return;
        if (toolOnly && JSON.parse(line).event !== MCP_TOOL_EVENT) return;
        try {
          write(line);
        } catch (error) {
          // Disable only this file; a landed edit must keep its result even on a full disk.
          failed = true;
          report(error, name);
        }
      },
    };
    function write(line: string): void {
      const data = Buffer.from(line);
      if (bytes > 0 && bytes + data.byteLength > maxBytes) {
        fs.closeSync(fd);
        closed = true;
        rotate(dir, [name], 5, fs);
        fd = fs.openSync(join(dir, name), 'a', 0o600);
        closed = false;
        bytes = 0;
      }
      let written = 0;
      while (written < data.byteLength) written += fs.writeSync(fd, data, written);
      bytes += data.byteLength;
    }
  }
  try {
    const streams: StreamEntry<string | number>[] = [
      {
        level: options.level === 'silent' ? Number.POSITIVE_INFINITY : options.level,
        stream: destination('server.log'),
      },
      { level: 'warn', stream: destination('errors.log') },
      { level: 'info', stream: destination('mcp.log', true) },
    ];
    const audit = options.audit ? destination('audit.log') : undefined;
    return {
      streams,
      ...(audit ? { audit } : {}),
      async close() {
        const results = await Promise.allSettled(files.map(async (file) => file.close()));
        const failures = results.filter((result) => result.status === 'rejected');
        if (failures.length)
          throw new AggregateError(
            failures.map((result) => result.reason),
            'Could not close log files.',
          );
      },
    };
  } catch (error) {
    for (const file of files) file.close();
    throw error;
  }
}

function reportLogFailure(error: unknown, name: string): void {
  // File destinations cannot report their own failure. Descriptor 2 is independent of them.
  const logger = createLogger('error', {
    write: (line) => {
      nodeFs.writeSync(2, line);
    },
  });
  logger.error(
    {
      file: name,
      errorClass: error instanceof Error ? error.name : typeof error,
      code: error instanceof Error && 'code' in error ? error.code : undefined,
    },
    'Log file disabled after a write failure',
  );
}
