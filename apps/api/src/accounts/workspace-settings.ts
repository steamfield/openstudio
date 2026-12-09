/** Stores the workspace's default theme separately from its theme files. */
import type { SqlDatabase } from '../db/sqlite';

/** Reads the workspace default, or null before one is chosen.
 * @throws Database errors when the setting cannot be read. */
export function defaultThemeId(db: SqlDatabase): string | null {
  return (
    db.prepare<{ value: string }>('SELECT value FROM setting WHERE key = ?').get('theme.default')
      ?.value ?? null
  );
}

/** Stores a default theme id, or removes the setting when cleared.
 * @throws Database errors when the setting cannot be written. */
export function setDefaultThemeId(db: SqlDatabase, id: string | null): void {
  if (id === null) db.prepare('DELETE FROM setting WHERE key = ?').run('theme.default');
  else
    db.prepare(
      'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ).run('theme.default', id);
}
