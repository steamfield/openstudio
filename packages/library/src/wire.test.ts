import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { describe, expect, it } from 'vitest';
import { chartFixture } from '../test/chart-fixtures';
import { ChartNotFoundError, StaleWriteError, StoreFullError } from './errors';
import { statusFor } from './wire';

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
    expect(statusFor(error, { conditional })).toEqual({ message: error.message, ...expected });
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
