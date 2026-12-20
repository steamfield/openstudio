/** Checks typed refusal round trips and malformed HTTP envelopes. */

import { EmbedRefusedError } from '@openstudio/core/embed-document';
import {
  GeographyLoadError,
  ImportRefusedError,
  ProjectFormatError,
} from '@openstudio/core/errors';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { describe, expect, it } from 'vitest';
import { chartFixture, pendingChartFixture } from '../test/chart-fixtures';
import { tokenHolder } from '../test/store-token';
import { AssistantRecordError } from './assistant-record';
import {
  ChartNotFoundError,
  ForbiddenError,
  StaleWriteError,
  StoreFullError,
  StoreStoppedError,
  StoreUnavailableError,
} from './errors';
import { createHttpStore } from './http-store';
import { ProjectError } from './projects';
import { PublishRefusedError, StaleVersionError } from './publishing';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from './theme-errors';
import type { ThemeMeta } from './theme-types';
import { errorFor, statusFor } from './wire';

describe('store failures on the wire', () => {
  const current = chartFixture().meta;
  const theme: ThemeMeta = {
    id: 'herald',
    name: 'Herald',
    revision: 2,
    updatedAt: 100,
    status: 'ok',
    assetIds: ['font'],
    editable: true,
  };
  it.each([
    [
      new StaleThemeError('Changed theme.', theme),
      false,
      { status: 412, code: 'stale_theme', current: theme },
    ],
    [
      new StaleThemeError('Changed theme.', theme),
      true,
      { status: 412, code: 'stale_theme', current: theme },
    ],
    [
      new StaleThemeError('Removed theme.', null),
      true,
      { status: 412, code: 'stale_theme', current: null },
    ],
    [
      new ThemeNotFoundError('missing'),
      false,
      {
        status: 404,
        code: 'theme_not_found',
        id: 'missing',
        message: 'There is no theme missing.',
      },
    ],
    [
      new ThemeAssetMissingError(['font-a', 'font-b']),
      false,
      { status: 404, code: 'theme_asset_missing', assetIds: ['font-a', 'font-b'] },
    ],
    [new PublishRefusedError('publish_quota'), false, { status: 429, code: 'publish_quota' }],
    [new PublishRefusedError('publish_off'), true, { status: 403, code: 'publish_off' }],
    [new PublishRefusedError('publish_storage'), false, { status: 507, code: 'publish_storage' }],
    [new PublishRefusedError('publish_size'), false, { status: 413, code: 'publish_size' }],
    [new PublishRefusedError('publish_live'), false, { status: 409, code: 'publish_live' }],
    [new PublishRefusedError('publish_failed'), false, { status: 503, code: 'publish_failed' }],
    [new PublishRefusedError('publish_render'), false, { status: 422, code: 'publish_render' }],
    [new PublishRefusedError('publish_writes'), false, { status: 429, code: 'publish_writes' }],
    [new StaleVersionError(4), true, { status: 409, code: 'stale_version', version: 4 }],
    [new EmbedRefusedError('City'), false, { status: 422, code: 'embed_refused', column: 'City' }],
    [
      new GeographyLoadError('US states'),
      false,
      { status: 503, code: 'geography_load', setName: 'US states' },
    ],
    [new ProjectError('Enter a project name.'), false, { status: 422, code: 'invalid_project' }],
    [new ThemeNotAllowedError(), false, { status: 409, code: 'theme_not_allowed' }],
    [new ThemeFormatError('The theme is invalid.'), false, { status: 422, code: 'invalid_theme' }],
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
    if (error instanceof StaleThemeError) expect(rebuilt).toMatchObject({ current: error.current });
    if (error instanceof ThemeNotFoundError) expect(rebuilt).toMatchObject({ id: error.id });
    if (error instanceof ThemeAssetMissingError)
      expect(rebuilt).toMatchObject({ assetIds: error.assetIds });
    if (error instanceof StaleWriteError) expect(rebuilt).toMatchObject({ current: error.current });
    if (error instanceof ChartNotFoundError) expect(rebuilt).toMatchObject({ id: error.id });
  });

  it.each([new Error('Unexpected'), null, 'not_found', { code: 'conflict' }])(
    'leaves unknown failure %j to the app',
    (error) => {
      expect(statusFor(error, { conditional: false })).toBeNull();
    },
  );
});

it('rebuilds a stale write whose current chart is waiting for data, keeping the flag', () => {
  const current = pendingChartFixture().meta;
  const wire = statusFor(new StaleWriteError('Changed outside the editor.', current), {
    conditional: true,
  });
  if (!wire) throw new Error('Expected wire mapping');
  const { status, ...failure } = wire;
  const rebuilt = errorFor(status, { error: { ...failure, requestId: 'pending' } });
  expect(rebuilt).toBeInstanceOf(StaleWriteError);
  expect(rebuilt).toMatchObject({ current });
  expect(current.pendingData).toBe(true);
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
  [
    412,
    {
      error: {
        code: 'precondition_failed',
        message: 'Wrong current',
        current: { ...pendingChartFixture().meta, pendingData: 'yes' },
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
    // MSW creates its own transport error; this case proves the exact cause survives.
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

const validTheme: ThemeMeta = {
  id: 'herald',
  name: 'Herald',
  revision: 1,
  updatedAt: 100,
  status: 'ok',
  assetIds: [],
  editable: true,
};

it.each([
  undefined,
  {},
  chartFixture().meta,
  { ...validTheme, id: 1 },
  { ...validTheme, name: null },
  { ...validTheme, revision: '1' },
  { ...validTheme, revision: Number.POSITIVE_INFINITY },
  { ...validTheme, updatedAt: Number.NaN },
  { ...validTheme, status: 'unknown' },
  { ...validTheme, assetIds: 'font' },
  { ...validTheme, assetIds: [1] },
  { ...validTheme, editable: 'true' },
])('refuses a stale-theme envelope with invalid current metadata %j', (current) => {
  const body = { error: { code: 'stale_theme', message: 'Changed.', current } };
  const error = errorFor(412, body);
  expect(error).toBeInstanceOf(StoreUnavailableError);
  expect(error.cause).toEqual({ status: 412, body });
});

it.each([
  [412, { code: 'stale_theme', message: 'Missing current.' }],
  [409, { code: 'stale_theme', message: 'Wrong status.', current: null }],
  [404, { code: 'theme_not_found', message: 'Missing id.' }],
  [404, { code: 'theme_not_found', message: 'Wrong id.', id: 1 }],
  [404, { code: 'theme_asset_missing', message: 'Missing ids.' }],
  [404, { code: 'theme_asset_missing', message: 'Wrong ids.', assetIds: 'font' }],
  [404, { code: 'theme_asset_missing', message: 'Wrong ids.', assetIds: ['font', null] }],
  [403, { code: 'theme_not_allowed', message: 'Wrong status.' }],
  [422, { code: 'invalid_theme', message: null }],
])('refuses malformed theme failure HTTP %s: %j', (status, failure) => {
  const body = { error: failure };
  const error = errorFor(status, body);
  expect(error).toBeInstanceOf(StoreUnavailableError);
  expect(error.cause).toEqual({ status, body });
});

it('rebuilds a theme 404 from its id instead of the server sentence', () => {
  const error = errorFor(404, {
    error: { code: 'theme_not_found', id: 'missing', message: 'Server sentence differs.' },
  });
  expect(error).toBeInstanceOf(ThemeNotFoundError);
  expect(error).toMatchObject({ id: 'missing', message: 'There is no theme missing.' });
});

it('rebuilds a 412 with the creator and last editor on its current chart', () => {
  const current = {
    ...chartFixture().meta,
    createdBy: { id: 'ada', name: 'Ada' },
    updatedBy: { id: 'bea', name: null },
  };
  const body = { error: { code: 'precondition_failed', message: 'Changed.', current } };
  const error = errorFor(412, body);
  expect(error).toBeInstanceOf(StaleWriteError);
  if (!(error instanceof StaleWriteError)) throw new Error('Expected a stale chart refusal.');
  expect({ message: error.message, current: error.current, cause: error.cause }).toEqual({
    message: 'Changed.',
    current,
    cause: { status: 412, body },
  });
});

it('refuses a conflict whose revision cannot be used for the next save', () => {
  const current = { ...chartFixture().meta, revision: 1.5 };
  const body = { error: { code: 'precondition_failed', message: 'Changed.', current } };
  expect(errorFor(412, body)).toMatchObject({
    name: 'StoreUnavailableError',
    message: 'OpenStudio could not complete the request. Try again, or reload the page.',
    cause: { status: 412, body },
  });
});

const search = chartFixture().meta.search;
it.each([
  ['null', null],
  ['missing fields', {}],
  ['description', { ...search, description: 2 }],
  ['notes', { ...search, notes: null }],
  ['source', { ...search, source: false }],
  ['byline', { ...search, byline: [] }],
  ['column name', { ...search, columns: ['Year', 42] }],
])('refuses a conflict with malformed chart search data: %s', (_, search) => {
  const current = { ...chartFixture().meta, search };
  const body = { error: { code: 'precondition_failed', message: 'Changed.', current } };
  const error = errorFor(412, body);
  expect(error).toBeInstanceOf(StoreUnavailableError);
  expect({ message: error.message, cause: error.cause }).toEqual({
    message: 'OpenStudio could not complete the request. Try again, or reload the page.',
    cause: { status: 412, body },
  });
});

it.each(
  ['createdBy', 'updatedBy'].flatMap((field) =>
    [null, [], {}, { id: 1 }, { id: 'ada' }, { id: 'ada', name: 1 }].map((person) => ({
      field,
      person,
    })),
  ),
)('refuses malformed chart attribution $field=$person', ({ field, person }) => {
  const current = { ...chartFixture().meta, [field]: person };
  const body = { error: { code: 'precondition_failed', message: 'Changed.', current } };
  const error = errorFor(412, body);
  expect(error).toBeInstanceOf(StoreUnavailableError);
  expect({ message: error.message, cause: error.cause }).toEqual({
    message: 'OpenStudio could not complete the request. Try again, or reload the page.',
    cause: { status: 412, body },
  });
});
