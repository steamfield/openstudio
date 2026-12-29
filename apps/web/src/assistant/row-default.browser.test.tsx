/** Checks the device preference across libraries, members and browser storage failures. */
import { expect, it, onTestFinished, vi } from 'vitest';
import { openingDefault, rowDefaults, rowOwner } from './row-default';

it('isolates new charts by library and member and rechecks a second tab’s revocation', () => {
  const server = { kind: 'server' as const, host: 'example.test' };
  const owner = rowOwner(server, 'alice');
  if (!owner) throw Error('Expected a member.');
  const settings = openingDefault(owner);
  onTestFinished(() => settings.write());
  const other = rowDefaults(owner);
  settings.write('OpenAI');
  const saved = settings.read();
  expect(saved).toEqual({ id: expect.any(String), destination: 'OpenAI', temporary: false });
  expect(other.read()).toEqual(saved);
  expect(rowOwner(server)).toBeUndefined();
  expect([
    rowOwner(server, 'bob'),
    rowOwner({ ...server, host: 'other.test' }, 'alice'),
    rowOwner({ kind: 'folder', path: '/one' }),
    rowOwner({ kind: 'folder', path: '/two' }),
  ]).toEqual([
    '["server","example.test","bob"]',
    '["server","other.test","alice"]',
    '["folder","/one"]',
    '["folder","/two"]',
  ]);
  settings.created('chart');
  expect([settings.take('chart'), settings.take('chart')]).toEqual([saved.id, undefined]);
  other.write();
  expect(settings.read()).toEqual({ temporary: false });
});

it('refuses malformed storage and explains the page lifetime when storage is denied', () => {
  const owner = crypto.randomUUID();
  const settings = rowDefaults(owner);
  const key = `openstudio:public-rows:v1:${owner}`;
  onTestFinished(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(key);
  });
  for (const text of ['{', 'true', '[1,"OpenAI"]', '["","OpenAI"]']) {
    localStorage.setItem(key, text);
    expect(settings.read()).toEqual({ temporary: false });
  }
  const denied = () => {
    throw new DOMException('Storage denied', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
  expect(settings.read()).toEqual({ temporary: true });
  settings.write('OpenAI');
  expect(rowDefaults(owner).read()).toEqual({
    temporary: true,
    id: expect.any(String),
    destination: 'OpenAI',
  });
});
