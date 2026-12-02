/** Keep the author's local server and the source MCP dev instance on separate ports/folders. */
import { spawn } from 'node:child_process';
import { hostname } from 'node:os';
import { resolve } from 'node:path';
import { newProject, serializeProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { createFileStore } from '../src/file-store/file-store';
import { takeFolderLock } from '../src/file-store/folder-lock';

const root = resolve(import.meta.dirname, '../../..');
const folder = resolve(root, '.openstudio-dev');

async function seed(): Promise<void> {
  const lock = await takeFolderLock(folder, {
    pid: process.pid,
    hostname: hostname(),
    isRunning(pid) {
      try {
        process.kill(pid, 0);
        return true;
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return false;
        throw error;
      }
    },
  });
  try {
    const store = await createFileStore(folder, {
      now: Date.now,
      seed: async (store) => {
        for (const pattern of referencePatterns) {
          const project = newProject(structuredClone(pattern.spec));
          await store.put(
            { meta: recordFor(project, null, Date.now()), body: serializeProject(project) },
            { expectedRevision: null },
          );
        }
      },
    });
    await store.close();
  } finally {
    await lock.release();
  }
}

try {
  await seed();
} catch (error) {
  process.stderr.write(
    `Could not prepare the MCP dev folder: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
}
process.stdout.write(
  'Dev instance: register it as openstudio-dev so it does not replace your own local server:\n' +
    '  claude mcp add --transport http openstudio-dev http://127.0.0.1:6171/mcp\n',
);
const child = spawn(
  process.execPath,
  [
    '--watch',
    resolve(root, 'apps/api/src/main.ts'),
    'local',
    folder,
    '--port',
    '6171',
    '--no-open',
    '--dev-proxy',
    'http://127.0.0.1:6007',
    ...process.argv.slice(2),
  ],
  { cwd: root, stdio: 'inherit' },
);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => child.kill(signal));
}
child.once('error', (error) => {
  process.stderr.write(`Could not start the MCP dev server: ${error.message}\n`);
  process.exitCode = 1;
});
child.once('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' || signal === 'SIGTERM' ? 0 : 1);
});
