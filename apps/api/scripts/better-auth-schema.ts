/**
 * Prints the SQL Better Auth would create for our options. Migration 1 in
 * `src/db/migrations.ts` holds this text; `tests/db/better-auth-schema.test.ts` fails when an
 * upgrade changes it, and the change then becomes a new migration.
 */
import { Database } from 'bun:sqlite';
import { getMigrations } from 'better-auth/db/migration';
import { createAuth } from '../src/accounts/auth';

/** The SQL Better Auth's own migrator would run on an empty database. */
export async function betterAuthSchema(): Promise<string> {
  const database = new Database(':memory:');
  try {
    const auth = createAuth({
      database,
      secret: 'schema-generation-only-0123456789abcdef',
      origin: 'https://studio.example.org',
      secure: true,
      passwords: { hash: async () => '', verify: async () => false },
    });
    return await (await getMigrations(auth.options)).compileMigrations();
  } finally {
    database.close();
  }
}

if (import.meta.main) console.log(await betterAuthSchema());
