/** Covers the warning for a server whose published charts were stored somewhere else. */
import { afterEach, expect, test } from 'bun:test';
import { createLogger } from '../../src/logging';
import { noteStorageLocation, storageLocation } from '../../src/publish/location';
import { accountsDeps } from '../helpers/accounts';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

const BUCKET = {
  endpoint: 'https://s3.eu-west-1.amazonaws.com',
  region: 'eu-west-1',
  bucket: 'desk',
  credentials: 'aws' as const,
};

/** A server's database and what each start at a location logs. */
function server() {
  const { db } = accountsDeps();
  cleanups.push(() => db.close());
  const lines: Record<string, unknown>[] = [];
  const logger = createLogger('info', {
    write: (line) => {
      const { time: _time, ...record } = JSON.parse(line);
      lines.push(record);
    },
  });
  return {
    store: (key: string, cache: string) =>
      db
        .prepare('INSERT INTO publish_object(key, bytes, contentType, cache) VALUES (?, 1, ?, ?)')
        .run(key, 'text/html', cache),
    start(location: string) {
      noteStorageLocation(db, location, logger);
      return lines.splice(0);
    },
  };
}

test('a location is the disk, or the endpoint, bucket and prefix', () => {
  expect([
    storageLocation(),
    storageLocation(BUCKET),
    storageLocation({ ...BUCKET, prefix: 'team/charts' }),
  ]).toEqual([
    'disk',
    'https://s3.eu-west-1.amazonaws.com/desk',
    'https://s3.eu-west-1.amazonaws.com/desk/team/charts',
  ]);
});

test('moving off the disk warns once, and says charts there are still served', () => {
  const { store, start } = server();
  expect(start('disk')).toEqual([]);
  store('c/123456789A/index.html', 'stable');
  expect(start('disk')).toEqual([]);
  expect(start(storageLocation(BUCKET))).toEqual([
    {
      level: 'warn',
      previous: 'disk',
      location: 'https://s3.eu-west-1.amazonaws.com/desk',
      msg: 'publication storage changed; charts published earlier are still served from this server under /p/ until they are published again',
    },
  ]);
  expect(start(storageLocation(BUCKET))).toEqual([]);
});

test('moving to another bucket warns that charts stay in the first one', () => {
  const { store, start } = server();
  start(storageLocation(BUCKET));
  store('c/123456789A/index.html', 'stable');
  expect(start(storageLocation({ ...BUCKET, prefix: 'new' }))).toEqual([
    {
      level: 'warn',
      previous: 'https://s3.eu-west-1.amazonaws.com/desk',
      location: 'https://s3.eu-west-1.amazonaws.com/desk/new',
      msg: 'publication storage changed; charts published earlier stay in the previous location, and unpublishing no longer reaches them there',
    },
  ]);
});

test('moving storage while nothing is published stays quiet', () => {
  const { store, start } = server();
  start('disk');
  store('fonts/shared.woff2', 'shared');
  expect(start(storageLocation(BUCKET))).toEqual([]);
});

test('an install that published before locations were recorded starts quietly', () => {
  const { store, start } = server();
  store('c/123456789A/index.html', 'stable');
  expect(start(storageLocation(BUCKET))).toEqual([]);
});
