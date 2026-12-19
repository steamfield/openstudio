import { expect, test } from 'vitest';
import type { LibraryPlace } from './query';
import { readView, saveView } from './view-preferences';

/** A Storage that holds strings the way a browser's does. */
function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

const places: LibraryPlace[] = [
  'all',
  'mine',
  'examples',
  'trash',
  { projectId: 'p1' },
  { projectId: 'p2' },
];

test('Each place keeps its own view', () => {
  const storage = memoryStorage();
  for (const [index, place] of places.entries())
    saveView(
      place,
      { grid: index % 2 === 0, sort: place === 'trash' ? 'title' : 'created' },
      storage,
    );
  expect(places.map((place) => readView(place, storage))).toEqual([
    { grid: true, sort: 'created' },
    { grid: false, sort: 'created' },
    { grid: true, sort: 'created' },
    { grid: false, sort: 'title' },
    { grid: true, sort: 'created' },
    { grid: false, sort: 'created' },
  ]);
  expect(storage.items.size).toBe(places.length);
});

test('A place with nothing saved is a list in the default order', () => {
  expect(readView('all', memoryStorage())).toEqual({ grid: false });
});

test.each([
  ['text that is not JSON', 'not json{'],
  ['a JSON string', '"grid"'],
  ['a JSON array', '[true]'],
  ['null', 'null'],
])('Storage holding %s falls back to the default view', (_name, raw) => {
  const storage = memoryStorage({ 'openstudio.library.view.all': raw });
  expect(readView('all', storage)).toEqual({ grid: false });
});

test('A field of the wrong type is dropped without losing the field that is valid', () => {
  const stored = (value: object) =>
    memoryStorage({ 'openstudio.library.view.all': JSON.stringify(value) });
  expect(readView('all', stored({ grid: 'yes', sort: 'title' }))).toEqual({
    grid: false,
    sort: 'title',
  });
  expect(readView('all', stored({ grid: true, sort: 7 }))).toEqual({ grid: true });
  expect(readView('all', stored({ grid: true, sort: 'oldest' }))).toEqual({ grid: true });
});

test('A sort that does not exist in the place is not restored', () => {
  const stored = (place: string, sort: string) =>
    memoryStorage({ [`openstudio.library.view.${place}`]: JSON.stringify({ grid: true, sort }) });
  // Best match follows a search and Recently deleted belongs to Trash.
  expect(readView('all', stored('all', 'best'))).toEqual({ grid: true });
  expect(readView('all', stored('all', 'deleted'))).toEqual({ grid: true });
  expect(readView('trash', stored('trash', 'edited'))).toEqual({ grid: true });
  expect(readView('trash', stored('trash', 'deleted'))).toEqual({ grid: true, sort: 'deleted' });
});

test('Best match is never saved', () => {
  const storage = memoryStorage();
  saveView('all', { grid: false, sort: 'best' }, storage);
  expect(readView('all', storage)).toEqual({ grid: false });
});

test('Storage that refuses reads and writes leaves the default and does not throw', () => {
  const refusing = {
    getItem: () => {
      throw new DOMException('Denied', 'SecurityError');
    },
    setItem: () => {
      throw new DOMException('Quota', 'QuotaExceededError');
    },
  };
  expect(() => saveView('all', { grid: true }, refusing)).not.toThrow();
  expect(readView('all', refusing)).toEqual({ grid: false });
});

test('Without any storage the default view is used', () => {
  // Node has no localStorage; the browser tests cover the real one.
  expect(readView('trash')).toEqual({ grid: false });
  expect(() => saveView('trash', { grid: true })).not.toThrow();
});
