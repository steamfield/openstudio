import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { ChartNotFoundError, StaleWriteError, StoreFullError } from './errors';
import type { ChartMeta } from './types';

export type WireCode =
  | 'not_found'
  | 'conflict'
  | 'precondition_failed'
  | 'payload_too_large'
  | 'unprocessable'
  | 'insufficient_storage';

export type WireError = {
  status: 404 | 409 | 412 | 413 | 422 | 507;
  code: WireCode;
  message: string;
  current?: ChartMeta | null;
  id?: string;
};

/** Maps expected store failures to the shared HTTP error envelope. */
export function statusFor(error: unknown, request: { conditional: boolean }): WireError | null {
  if (error instanceof ChartNotFoundError)
    // The error's own message says "in this browser"; the wire names only the id.
    return {
      status: 404,
      code: 'not_found',
      message: `There is no chart ${error.id}.`,
      id: error.id,
    };
  if (error instanceof StaleWriteError)
    return {
      status: request.conditional ? 412 : 409,
      code: request.conditional ? 'precondition_failed' : 'conflict',
      message: error.message,
      current: error.current,
    };
  if (error instanceof ImportRefusedError)
    return { status: 413, code: 'payload_too_large', message: error.message };
  if (error instanceof ProjectFormatError)
    return { status: 422, code: 'unprocessable', message: error.message };
  if (error instanceof StoreFullError)
    return { status: 507, code: 'insufficient_storage', message: error.message };
  return null;
}

export function errorFor(_status: number, _body: unknown): Error {
  throw new Error('errorFor lands in phase 2 lane b');
}
