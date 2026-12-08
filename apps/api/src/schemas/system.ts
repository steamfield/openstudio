/** Defines the backup and System response schemas. */
import { z } from '@hono/zod-openapi';
import { BackupManifest, SNAPSHOT_NAME } from '../backup-format';

/** A completed snapshot with its destination. */
export const Backup = BackupManifest.extend({
  name: z.string().regex(SNAPSHOT_NAME),
  path: z.string(),
}).openapi('Backup');
/** A completed snapshot response. */
export type Backup = z.infer<typeof Backup>;
/** The operational facts exposed to an administrator. */
export const SystemStatus = z
  .strictObject({
    version: z.string(),
    url: z.strictObject({ configured: z.string(), current: z.string() }),
    storage: z.strictObject({
      folder: z.string(),
      usedBytes: z.number(),
      disk: z.strictObject({ totalBytes: z.number(), freeBytes: z.number() }).nullable(),
      warning: z.literal('low').nullable(),
    }),
    backups: z.strictObject({
      directory: z.string(),
      command: z.string(),
      last: Backup.nullable(),
    }),
    database: z.strictObject({ schema: z.number(), bytes: z.number() }),
    process: z.strictObject({ startedAt: z.number(), rssBytes: z.number() }),
  })
  .openapi('SystemStatus');
/** A validated System response. */
export type SystemStatus = z.infer<typeof SystemStatus>;
