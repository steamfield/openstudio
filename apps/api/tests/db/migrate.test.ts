import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Migration, migrate, NewerDatabaseError, schemaVersion } from '../../src/db/migrate';
import { inTransaction } from '../../src/db/sqlite';

const folders: string[] = [];
const handles: Database[] = [];
afterEach(async () => {
  for (const db of handles.splice(0)) db.close();
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

async function fileDatabase() {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-db-'));
  folders.push(folder);
  const path = join(folder, 'server.db');
  const open = () => {
    const db = new Database(path, { create: true, strict: true });
    handles.push(db);
    return db;
  };
  return { open };
}

const tables = (db: Database) =>
  db
    .prepare<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .all()
    .map((row) => row.name);

const first: Migration = { name: 'notes', up: (db) => db.run('CREATE TABLE note (id TEXT)') };
const second: Migration = { name: 'tags', up: (db) => db.run('CREATE TABLE tag (id TEXT)') };

test('a new database gets every migration and the last version', async () => {
  const db = (await fileDatabase()).open();
  expect(migrate(db, [first, second])).toEqual([1, 2]);
  expect([schemaVersion(db), tables(db)]).toEqual([2, ['note', 'tag']]);
});

test('an earlier schema gets only the migrations past it, and a current one gets none', async () => {
  const file = await fileDatabase();
  migrate(file.open(), [first]);
  const reopened = file.open();
  expect(migrate(reopened, [first, second])).toEqual([2]);
  expect(migrate(reopened, [first, second])).toEqual([]);
  expect([schemaVersion(reopened), tables(reopened)]).toEqual([2, ['note', 'tag']]);
});

test('a database from a newer build is refused and left untouched', async () => {
  const file = await fileDatabase();
  migrate(file.open(), [first, second]);
  const older = file.open();
  const refusal = (() => {
    try {
      migrate(older, [first]);
    } catch (error) {
      return error;
    }
  })();
  expect(refusal).toBeInstanceOf(NewerDatabaseError);
  expect(refusal).toMatchObject({
    found: 2,
    known: 1,
    message: 'This data folder was written by a newer OpenStudio. Update this install.',
  });
  expect([schemaVersion(older), tables(older)]).toEqual([2, ['note', 'tag']]);
});

test('a failing migration rolls back every step of the run, including the version', async () => {
  const db = (await fileDatabase()).open();
  const broken: Migration = { name: 'broken', up: (handle) => handle.run('CREATE TABLE note (') };
  expect(() => migrate(db, [first, second, broken])).toThrow();
  expect([schemaVersion(db), tables(db)]).toEqual([0, []]);
});

test('inTransaction commits on success and rolls back on a throw', async () => {
  const db = (await fileDatabase()).open();
  db.run('CREATE TABLE note (id TEXT)');
  expect(inTransaction(db, () => db.run("INSERT INTO note VALUES ('kept')").changes)).toBe(1);
  expect(() =>
    inTransaction(db, () => {
      db.run("INSERT INTO note VALUES ('dropped')");
      throw new Error('stop');
    }),
  ).toThrow('stop');
  expect(db.prepare('SELECT id FROM note').all()).toEqual([{ id: 'kept' }]);
});
