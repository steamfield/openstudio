/** Declares the administrator's System status endpoint. */
import { createRoute, z } from '@hono/zod-openapi';
import { ForbiddenError } from '@openstudio/library/errors';
import type { AccountsDeps } from '../accounts/deps';
import type { OperationsDeps } from '../app';
import { lastBackup } from '../backup-format';
import { schemaVersion } from '../db/migrate';
import type { SqlDatabase } from '../db/sqlite';
import { errorResponse } from '../errors';
import type { Site } from '../public-url';
import { createRouter } from '../router';
import { SystemStatus } from '../schemas/system';
import { folderBytes, storageWarning } from '../system';

const status = createRoute({
  method: 'get',
  path: '/admin/system',
  operationId: 'systemStatus',
  request: { query: z.strictObject({}) },
  responses: {
    200: {
      description: 'Server operational status',
      content: { 'application/json': { schema: SystemStatus } },
    },
    400: errorResponse('Invalid query'),
    401: errorResponse('Sign in again'),
    403: errorResponse('Only admins can read server status'),
    500: errorResponse('Unexpected system failure'),
    503: errorResponse('Complete server setup'),
  },
});

/** Dependencies for the administrator's operational facts. */
type SystemRouteDeps = {
  accounts: AccountsDeps;
  operations: OperationsDeps;
  folder: string;
  folderLabel?: string;
  version: string;
};

/** Builds the System route.
 * @throws {ForbiddenError} When the current member is not an administrator.
 * @throws Filesystem and database errors when operational facts cannot be read.
 */
export function systemRoutes(deps: SystemRouteDeps) {
  const router = createRouter();
  router.openapi(status, async (c) => {
    if (c.get('member')?.role !== 'admin')
      throw new ForbiddenError('Your role does not allow this.');
    return c.json(await readStatus(deps, currentUrl(deps.accounts.site, c.req.raw)), 200);
  });
  return router;
}

/** Derives the address the request used, trusting forwarded transport only when configured. */
function currentUrl(site: Site, request: Request): string {
  const forwarded = request.headers.get('x-forwarded-proto');
  const proto =
    site.trustProxy && (forwarded === 'http' || forwarded === 'https')
      ? forwarded
      : new URL(request.url).protocol.slice(0, -1);
  return `${proto}://${request.headers.get('host') ?? ''}`;
}

/** Reads the database's schema and allocated page bytes.
 * @throws Database errors when SQLite cannot report its page statistics.
 */
function databaseStatus(db: SqlDatabase): SystemStatus['database'] {
  const pages = db.prepare<{ page_count: number }>('PRAGMA page_count').get();
  const pageSize = db.prepare<{ page_size: number }>('PRAGMA page_size').get();
  if (!pages || !pageSize) throw new Error('SQLite did not report database page statistics.');
  return { schema: schemaVersion(db), bytes: pages.page_count * pageSize.page_size };
}

/** Reads the facts shown on the administrator's System board.
 * @throws Filesystem and database errors when operational facts cannot be read.
 */
async function readStatus(deps: SystemRouteDeps, current: string): Promise<SystemStatus> {
  const { accounts, operations, folder, folderLabel, version } = deps;
  const { system, backupDirectory, docker } = operations;
  const disk = await system.diskSpace(folder);
  return {
    version,
    url: { configured: accounts.site.origin, current },
    storage: {
      folder: folderLabel ?? folder,
      usedBytes: await folderBytes(folder, [backupDirectory]),
      disk,
      warning: storageWarning(disk),
    },
    backups: {
      directory: backupDirectory,
      command: docker
        ? 'docker compose exec openstudio bun /app/main.js backup /data'
        : `openstudio backup ${shellArgument(folder)}`,
      last: await lastBackup(backupDirectory),
    },
    database: databaseStatus(accounts.db),
    process: { startedAt: system.startedAt, rssBytes: system.rssBytes() },
  };
}

/** Quotes a folder as one POSIX shell argument when it contains shell syntax. */
function shellArgument(folder: string): string {
  return /^[A-Za-z0-9_./-]+$/.test(folder) ? folder : `'${folder.replaceAll("'", "'\\''")}'`;
}
