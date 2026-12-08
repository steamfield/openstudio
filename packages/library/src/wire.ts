/** Maps typed library refusals to HTTP envelopes and reconstructs them on the client. */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { AssistantRecordError } from './assistant-record';
import {
  ChartNotFoundError,
  ForbiddenError,
  StaleWriteError,
  StoreFullError,
  StoreUnavailableError,
} from './errors';
import type { ChartMeta } from './types';

/** Codes shared by the server and browser store for expected refusals. */
export type WireCode =
  | 'invalid_assistant'
  | 'not_found'
  | 'forbidden'
  | 'conflict'
  | 'precondition_failed'
  | 'payload_too_large'
  | 'unprocessable'
  | 'insufficient_storage';

/** A safe expected refusal and its HTTP status. */
export type WireError = {
  status: 400 | 403 | 404 | 409 | 412 | 413 | 422 | 507;
  code: WireCode;
  message: string;
  current?: ChartMeta | null;
  id?: string;
};

/** Maps expected store failures to the shared HTTP error envelope. */
export function statusFor(error: unknown, request: { conditional: boolean }): WireError | null {
  if (error instanceof AssistantRecordError)
    return { status: 400, code: 'invalid_assistant', message: error.message };
  if (error instanceof ForbiddenError)
    return { status: 403, code: 'forbidden', message: error.message };
  if (error instanceof ChartNotFoundError)
    return {
      status: 404,
      code: 'not_found',
      message: error.message,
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

function isChartMeta(value: unknown): value is ChartMeta {
  if (!isPlainObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.typeLabel === 'string' &&
    ['createdAt', 'updatedAt', 'revision', 'bytes'].every(
      (key) => typeof value[key] === 'number' && Number.isFinite(value[key]),
    ) &&
    (value.formatVersion === null || typeof value.formatVersion === 'number') &&
    (value.status === 'ok' || value.status === 'damaged' || value.status === 'newer') &&
    ['statusReason', 'thumbnail', 'themeId'].every(
      (key) => value[key] === undefined || typeof value[key] === 'string',
    ) &&
    (value.deletedAt === undefined || typeof value.deletedAt === 'number')
  );
}

/** Rebuilds expected failures; an unknown or malformed response means the store is unavailable. */
export function errorFor(status: number, body: unknown): Error {
  const options = { cause: { status, body } };
  const unavailable = () =>
    new StoreUnavailableError(
      'OpenStudio could not complete the request. Try again, or reload the page.',
      options,
    );
  if (!isPlainObject(body) || !isPlainObject(body.error)) return unavailable();
  const error = body.error;
  if (typeof error.message !== 'string') return unavailable();
  if (status === 400 && error.code === 'invalid_assistant')
    return new AssistantRecordError(error.message, options);
  if (status === 403 && error.code === 'forbidden')
    return new ForbiddenError(error.message, options);
  if (status === 404 && error.code === 'not_found' && typeof error.id === 'string')
    return new ChartNotFoundError(error.id, options);
  if (
    ((status === 409 && error.code === 'conflict') ||
      (status === 412 && error.code === 'precondition_failed')) &&
    (error.current === null || isChartMeta(error.current))
  )
    return new StaleWriteError(error.message, error.current, options);
  if (status === 413 && error.code === 'payload_too_large')
    return new ImportRefusedError(error.message, options);
  if (status === 422 && error.code === 'unprocessable')
    return new ProjectFormatError(error.message, options);
  if (status === 507 && error.code === 'insufficient_storage')
    return new StoreFullError(error.message, options);
  return unavailable();
}
