/** Maps typed library refusals to HTTP envelopes and reconstructs them on the client. */

import { EmbedRefusedError } from '@openstudio/core/embed-document';
import {
  GeographyLoadError,
  ImportRefusedError,
  ProjectFormatError,
} from '@openstudio/core/errors';
import { isPlainObject, isStringList } from '@openstudio/core/project-format/fields';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { AssistantRecordError } from './assistant-record';
import { isChartPerson } from './chart-person';
import {
  ChartNotFoundError,
  ForbiddenError,
  StaleWriteError,
  StoreFullError,
  StoreUnavailableError,
} from './errors';
import { ProjectError } from './projects';
import {
  type PublishReason,
  PublishRefusedError,
  publishRefusals,
  StaleVersionError,
} from './publishing';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from './theme-errors';
import type { ThemeMeta } from './theme-types';
import type { ChartMeta } from './types';

/** Codes shared by the server and browser store for expected refusals. */
export type WireCode =
  | PublishReason
  | 'stale_version'
  | 'embed_refused'
  | 'geography_load'
  | 'theme_not_found'
  | 'stale_theme'
  | 'theme_not_allowed'
  | 'theme_asset_missing'
  | 'invalid_project'
  | 'invalid_theme'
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
  status: 400 | 403 | 404 | 409 | 412 | 413 | 422 | 429 | 503 | 507;
  version?: number;
  column?: string;
  setName?: string;
  code: WireCode;
  message: string;
  current?: ChartMeta | ThemeMeta | null;
  assetIds?: string[];
  id?: string;
};

/** Maps expected store failures to the shared HTTP error envelope. */
export function statusFor(error: unknown, request: { conditional: boolean }): WireError | null {
  if (error instanceof PublishRefusedError)
    return {
      status: publishRefusals[error.reason].status,
      code: error.reason,
      message: error.message,
    };
  if (error instanceof StaleVersionError)
    return { status: 409, code: 'stale_version', message: error.message, version: error.version };
  if (error instanceof EmbedRefusedError)
    return { status: 422, code: 'embed_refused', message: error.message, column: error.column };
  if (error instanceof GeographyLoadError)
    return { status: 503, code: 'geography_load', message: error.message, setName: error.setName };
  if (error instanceof ProjectError)
    return { status: 422, code: 'invalid_project', message: error.message };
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
  if (error instanceof StaleThemeError)
    return { status: 412, code: 'stale_theme', message: error.message, current: error.current };
  if (error instanceof ThemeNotFoundError)
    return { status: 404, code: 'theme_not_found', message: error.message, id: error.id };
  if (error instanceof ThemeAssetMissingError)
    return {
      status: 404,
      code: 'theme_asset_missing',
      message: error.message,
      assetIds: error.assetIds,
    };
  if (error instanceof ThemeNotAllowedError)
    return { status: 409, code: 'theme_not_allowed', message: error.message };
  if (error instanceof ThemeFormatError)
    return { status: 422, code: 'invalid_theme', message: error.message };
  if (error instanceof ProjectFormatError)
    return { status: 422, code: 'unprocessable', message: error.message };
  if (error instanceof StoreFullError)
    return { status: 507, code: 'insufficient_storage', message: error.message };
  return null;
}

function validTimestamp(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(new Date(value).getTime());
}

function validSearch(value: unknown): boolean {
  return (
    isPlainObject(value) &&
    typeof value.description === 'string' &&
    typeof value.notes === 'string' &&
    typeof value.source === 'string' &&
    typeof value.byline === 'string' &&
    isStringList(value.columns)
  );
}

/** Checks chart metadata on both successful responses and stale-write refusals. */
export function isChartMeta(value: unknown): value is ChartMeta {
  if (!isPlainObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.typeLabel === 'string' &&
    validTimestamp(value.createdAt) &&
    validTimestamp(value.updatedAt) &&
    typeof value.revision === 'number' &&
    Number.isSafeInteger(value.revision) &&
    value.revision >= 0 &&
    typeof value.bytes === 'number' &&
    Number.isFinite(value.bytes) &&
    (value.formatVersion === null || typeof value.formatVersion === 'number') &&
    (value.status === 'ok' || value.status === 'damaged' || value.status === 'newer') &&
    ['statusReason', 'thumbnail', 'themeId', 'projectId'].every(
      (key) => value[key] === undefined || typeof value[key] === 'string',
    ) &&
    (value.search === undefined || validSearch(value.search)) &&
    (value.pendingData === undefined || typeof value.pendingData === 'boolean') &&
    (value.deletedAt === undefined || validTimestamp(value.deletedAt)) &&
    (value.createdBy === undefined || isChartPerson(value.createdBy)) &&
    (value.updatedBy === undefined || isChartPerson(value.updatedBy))
  );
}

/** Checks theme metadata carried by success responses and stale-write refusals. */
export function isThemeMeta(value: unknown): value is ThemeMeta {
  if (!isPlainObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    ['updatedAt', 'revision'].every(
      (key) => typeof value[key] === 'number' && Number.isFinite(value[key]),
    ) &&
    (value.status === 'ok' || value.status === 'damaged' || value.status === 'newer') &&
    Array.isArray(value.assetIds) &&
    value.assetIds.every((id) => typeof id === 'string') &&
    typeof value.editable === 'boolean'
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
  const publication = publicationFailure(status, error, options);
  if (publication) return publication;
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
  if (
    status === 412 &&
    error.code === 'stale_theme' &&
    (error.current === null || isThemeMeta(error.current))
  )
    return new StaleThemeError(error.message, error.current, options);
  if (status === 404 && error.code === 'theme_not_found' && typeof error.id === 'string')
    return new ThemeNotFoundError(error.id, options);
  if (
    status === 404 &&
    error.code === 'theme_asset_missing' &&
    Array.isArray(error.assetIds) &&
    error.assetIds.every((id) => typeof id === 'string')
  )
    return new ThemeAssetMissingError(error.assetIds, options);
  if (status === 409 && error.code === 'theme_not_allowed')
    return new ThemeNotAllowedError(error.message, options);
  if (status === 422 && error.code === 'invalid_project')
    return new ProjectError(error.message, options);
  if (status === 422 && error.code === 'invalid_theme')
    return new ThemeFormatError(error.message, options);
  if (status === 413 && error.code === 'payload_too_large')
    return new ImportRefusedError(error.message, options);
  if (status === 422 && error.code === 'unprocessable')
    return new ProjectFormatError(error.message, options);
  if (status === 507 && error.code === 'insufficient_storage')
    return new StoreFullError(error.message, options);
  return unavailable();
}

/** Only reconstruct recognized codes with the documented status and fields. */
function publicationFailure(status: number, error: Record<string, unknown>, options: ErrorOptions) {
  if (
    typeof error.code === 'string' &&
    Object.hasOwn(publishRefusals, error.code) &&
    typeof error.message === 'string'
  ) {
    const reason = error.code as PublishReason;
    if (status === publishRefusals[reason].status)
      return new PublishRefusedError(reason, error.message, options);
  }
  if (
    status === 409 &&
    error.code === 'stale_version' &&
    typeof error.version === 'number' &&
    Number.isSafeInteger(error.version) &&
    error.version >= 0
  )
    return new StaleVersionError(error.version, options);
  if (status === 422 && error.code === 'embed_refused' && typeof error.column === 'string')
    return new EmbedRefusedError(error.column, options);
  if (status === 503 && error.code === 'geography_load' && typeof error.setName === 'string')
    return new GeographyLoadError(error.setName, options);
  return null;
}
