/** Verifies workspace defaults against a real migrated SQLite setting table. */
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { defaultThemeId, setDefaultThemeId } from '../../src/accounts/workspace-settings';
import { migrate } from '../../src/db/migrate';
import { MIGRATIONS } from '../../src/db/migrations';

test('stores and clears only theme.default while preserving workspace.name', () => {
  const db = new Database(':memory:', { strict: true });
  try {
    migrate(db, MIGRATIONS);
    db.prepare('INSERT INTO setting (key, value) VALUES (?, ?)').run('workspace.name', 'Newsroom');
    const table = () => db.prepare('SELECT key, value FROM setting ORDER BY key').all();
    expect(defaultThemeId(db)).toBeNull();
    expect(table()).toEqual([{ key: 'workspace.name', value: 'Newsroom' }]);
    setDefaultThemeId(db, 'broadsheet');
    expect(defaultThemeId(db)).toBe('broadsheet');
    expect(table()).toEqual([
      { key: 'theme.default', value: 'broadsheet' },
      { key: 'workspace.name', value: 'Newsroom' },
    ]);
    setDefaultThemeId(db, 'missing-theme');
    expect(defaultThemeId(db)).toBe('missing-theme');
    expect(table()).toEqual([
      { key: 'theme.default', value: 'missing-theme' },
      { key: 'workspace.name', value: 'Newsroom' },
    ]);
    setDefaultThemeId(db, null);
    expect(defaultThemeId(db)).toBeNull();
    expect(table()).toEqual([{ key: 'workspace.name', value: 'Newsroom' }]);
  } finally {
    db.close();
  }
});
