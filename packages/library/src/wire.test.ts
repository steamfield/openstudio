import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { describe, expect, it } from 'vitest';
import { chartFixture } from '../test/chart-fixtures';
import {
  ChartNotFoundError,
  StaleWriteError,
  StoreFullError,
  StoreStoppedError,
  StoreUnavailableError,
} from './errors';
import { createHttpStore } from './http-store';
import { errorFor, statusFor } from './wire';

describe('store failures on the wire', () => {
  const current = chartFixture().meta;
  it.each([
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
    const rebuilt = errorFor(status, { error: { ...failure, requestId: 'round-trip' } });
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
    message: 'There is no chart missing in this browser.',
  });
});

it.each([
  [500, null],
  [500, 'failure'],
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
  expect(error.message).toBe(`OpenStudio could not complete the request (HTTP ${status}).`);
});

it('a rejecting transport is stopped with the refusal as cause', async () => {
  const cause = new TypeError('Connection refused');
  const store = createHttpStore('http://127.0.0.1', {
    fetch: async () => {
      throw cause;
    },
    token: 'token',
    reloadToken: async () => null,
  });
  const error: unknown = await store.list().catch((error: unknown) => error);
  if (!(error instanceof Error)) throw new Error('Expected an Error from the refused transport.');
  expect(error.constructor).toBe(StoreStoppedError);
  expect(error).toBeInstanceOf(StoreUnavailableError);
  expect(error.message).toBe('OpenStudio on this computer stopped. Start it again to save.');
  expect(error.cause).toBe(cause);
});
