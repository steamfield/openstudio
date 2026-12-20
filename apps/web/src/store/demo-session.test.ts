/** How the static demo reads `GET /me`, and how its library's coordination names are scoped. */
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { describe, expect, test } from 'vitest';
import {
  readDemoSession,
  SERVER_BUSY,
  SERVER_NOT_ANSWERING,
  SERVER_UNREADABLE,
  versionMismatch,
} from './demo-session';
import { libraryScope } from './library-scope';

const HOST = 'studio.example.org';
const ANSWER = {
  id: 'member-1',
  name: 'Ada',
  email: 'ada@example.org',
  role: 'admin',
  workspace: 'Newsroom',
  csrf: 'csrf-value',
  version: APP_VERSION,
};

describe('readDemoSession', () => {
  test('a confirmed member opens the same accounts library a direct install names', () => {
    expect(readDemoSession(200, ANSWER, HOST)).toEqual({
      status: 'member',
      member: {
        id: 'member-1',
        name: 'Ada',
        email: 'ada@example.org',
        role: 'admin',
        workspace: 'Newsroom',
      },
      tag: { token: 'csrf-value', folder: HOST, version: APP_VERSION, mode: 'accounts' },
    });
  });

  test('a workspace without a name still counts as a member', () => {
    expect(readDemoSession(200, { ...ANSWER, workspace: null }, HOST)).toMatchObject({
      status: 'member',
      member: { workspace: null },
    });
  });

  test('401 means signed out', () => {
    expect(readDemoSession(401, null, HOST)).toEqual({ status: 'signed-out' });
  });

  test.each([
    [429, SERVER_BUSY],
    [500, SERVER_NOT_ANSWERING],
    [502, SERVER_NOT_ANSWERING],
    [403, SERVER_NOT_ANSWERING],
  ])('status %i stops with its reason', (status, reason) => {
    expect(readDemoSession(status, null, HOST)).toEqual({ status: 'unavailable', reason });
  });

  test.each([
    ['not an object', 'member'],
    ['no id', { ...ANSWER, id: undefined }],
    ['an empty id', { ...ANSWER, id: '' }],
    ['no name', { ...ANSWER, name: undefined }],
    ['no email', { ...ANSWER, email: 42 }],
    ['an unknown role', { ...ANSWER, role: 'owner' }],
    ['no workspace', { ...ANSWER, workspace: undefined }],
    ['no csrf', { ...ANSWER, csrf: undefined }],
    ['an empty csrf', { ...ANSWER, csrf: '' }],
    ['no version', { ...ANSWER, version: undefined }],
  ])('an answer with %s is unreadable', (_case, body) => {
    expect(readDemoSession(200, body, HOST)).toEqual({
      status: 'unavailable',
      reason: SERVER_UNREADABLE,
    });
  });

  test('a server on another release stops and names both versions', () => {
    expect(readDemoSession(200, { ...ANSWER, version: '0.0.1-older' }, HOST)).toEqual({
      status: 'unavailable',
      reason: versionMismatch('0.0.1-older'),
    });
    expect(versionMismatch('0.0.1-older')).toBe(
      `This editor is version ${APP_VERSION} and the server is version 0.0.1-older, so they cannot work together until the server is updated.`,
    );
  });
});

describe('libraryScope', () => {
  test.each([
    ['the demo server library', { kind: 'server', host: HOST }, true, `@${HOST}`],
    ['the demo browser library', { kind: 'browser' }, true, ''],
    ['a direct accounts install', { kind: 'server', host: HOST }, false, ''],
    ['a local folder', { kind: 'folder', path: '/charts' }, false, ''],
  ] as const)('%s', (_case, location, demo, suffix) => {
    expect(libraryScope(location, demo)).toBe(suffix);
  });
});
