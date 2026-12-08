import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { describe, expect, it } from 'vitest';
import { chartFixture } from '../test/chart-fixtures';
import { AssistantRecordError } from './assistant-record';
import {
  ChartNotFoundError,
  ForbiddenError,
  StaleWriteError,
  StoreFullError,
  StoreStoppedError,
  StoreUnavailableError,
} from './errors';
import { createHttpStore, type StoreToken } from './http-store';
import { errorFor, statusFor } from './wire';

function tokenHolder(value: string, reload: () => Promise<string | null>): StoreToken {
  return {
    currentToken: () => value,
    async refreshToken() {
      const next = await reload();
      if (next !== null) value = next;
      return next;
    },
  };
}

describe('store failures on the wire', () => {
  const current = chartFixture().meta;
  it.each([
    [
      new AssistantRecordError('The assistant "sendRows" field must be true or false.'),
      false,
      { status: 400, code: 'invalid_assistant' },
    ],
    [
      new ForbiddenError('Only admins can purge deleted charts.'),
      false,
      { status: 403, code: 'forbidden' },
    ],
    [
      new ChartNotFoundError('missing'),
      false,
      { status: 404, code: 'not_found', id: 'missing', message: 'There is no chart missing.' },
    ],
    [
      new StaleWriteError('Changed outside the editor.', current),
      false,
      { status: 409, code: 'conflict', current },
    ],
    [
      new StaleWriteError('Changed outside the editor.', current),
      true,
      { status: 412, code: 'precondition_failed', current },
    ],
    [
      new StaleWriteError('Already removed.', null),
      true,
      { status: 412, code: 'precondition_failed', current: null },
    ],
    [
      new ImportRefusedError('Choose a Studio project smaller than 20 MB.'),
      false,
      { status: 413, code: 'payload_too_large' },
    ],
    [
      new ProjectFormatError('The project source data is invalid.'),
      false,
      { status: 422, code: 'unprocessable' },
    ],
    [new StoreFullError('Disk is full.'), false, { status: 507, code: 'insufficient_storage' }],
  ])('maps %s with conditional=%s', (error, conditional, expected) => {
    const wire = statusFor(error, { conditional });
    expect(wire).toEqual({ message: error.message, ...expected });
    if (!wire) throw new Error('Expected wire mapping');
    const { status, ...failure } = wire;
    const body = { error: { ...failure, requestId: 'round-trip' } };
    const rebuilt = errorFor(status, body);
    expect(rebuilt.cause).toEqual({ status, body });
    expect(rebuilt).toBeInstanceOf(error.constructor);
    expect(rebuilt.message).toBe(error.message);
    if (error instanceof StaleWriteError) expect(rebuilt).toMatchObject({ current: error.current });
    if (error instanceof ChartNotFoundError) expect(rebuilt).toMatchObject({ id: error.id });
  });

  it.each([
    new Error('Unexpected'),
    null,
    'not_found',
    { code: 'conflict' },
  ])('leaves unknown failure %j to the app', (error) => {
    expect(statusFor(error, { conditional: false })).toBeNull();
  });
});

it('rebuilds a 404 from the id rather than the server message', () => {
  const error = errorFor(404, {
    error: {
      code: 'not_found',
      id: 'missing',
      message: 'Server sentence differs.',
      requestId: 'request',
    },
  });
  expect(error).toBeInstanceOf(ChartNotFoundError);
  expect(error).toMatchObject({
    id: 'missing',
    message: 'There is no chart missing.',
  });
});

it.each([
  [400, { error: { code: 'bad_request', message: 'Invalid request.' } }],
  [500, null],
  [500, 'failure'],
  [403, { error: { code: 'forbidden' } }],
  [403, { error: { code: 'csrf', message: 'Stale page.' } }],
  [404, {}],
  [404, { error: null }],
  [404, { error: { code: 'not_found', message: 'No id' } }],
  [404, { error: { code: 'not_found', id: 1, message: 'Wrong id' } }],
  [404, { error: { code: 'not_found', id: 'x', message: null } }],
  [412, { error: { code: 'precondition_failed', message: 'Missing current' } }],
  [412, { error: { code: 'precondition_failed', message: 'Wrong current', current: {} } }],
  [
    412,
    {
      error: {
        code: 'precondition_failed',
        message: 'Wrong current',
        current: { ...chartFixture().meta, status: 'unknown' },
      },
    },
  ],
  [422, { error: { code: 'unknown', message: 'Unknown code' } }],
  [507, { error: { code: 'unprocessable', message: 'Mismatched status' } }],
])('HTTP %s with malformed or unknown envelope %j is unavailable', (status, body) => {
  const error = errorFor(status, body);
  expect(error.constructor).toBe(StoreUnavailableError);
  expect(error.cause).toEqual({ status, body });
  expect(error.message).toBe(
    'OpenStudio could not complete the request. Try again, or reload the page.',
  );
});

it('a rejecting transport is stopped with the refusal as cause', async () => {
  const cause = new TypeError('Connection refused');
  const store = createHttpStore('http://127.0.0.1', {
    fetch: async () => {
      throw cause;
    },
    token: tokenHolder('token', async () => null),
  });
  const error: unknown = await store.list().catch((error: unknown) => error);
  if (!(error instanceof Error)) throw new Error('Expected an Error from the refused transport.');
  expect(error.constructor).toBe(StoreStoppedError);
  expect(error).toBeInstanceOf(StoreUnavailableError);
  expect(error.message).toBe('OpenStudio on this computer stopped. Start it again to save.');
  expect(error.cause).toBe(cause);
});

it('sends the chosen not-found sentence on the wire', () => {
  const error = new ChartNotFoundError('missing');
  error.message = 'This chart was moved. Refresh the list.';
  expect(statusFor(error, { conditional: false })).toEqual({
    status: 404,
    code: 'not_found',
    id: 'missing',
    message: 'This chart was moved. Refresh the list.',
  });
});
