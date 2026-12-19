/**
 * Checks conversion of application, Hono and unexpected errors into the shared API error
 * policy. Envelope assertions keep optional validation issues and safe messages consistent.
 */

import { describe, expect, it } from 'bun:test';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';
import type { ThemeMeta } from '@openstudio/library/theme-types';
import { statusFor, type WireError } from '@openstudio/library/wire';
import { HTTPException } from 'hono/http-exception';
import {
  AssistantInputError,
  AssistantOffError,
  assistantFailure,
  KeyUnreadableError,
  ModelNotAllowedError,
  OverLimitError,
  ProviderUnavailableError,
  TooManyTurnsError,
} from './assistant-proxy/errors';
import {
  AppError,
  BadRequestError,
  type ErrorCode,
  ErrorEnvelope,
  type ErrorStatus,
  envelope,
  errorTable,
  NotFoundError,
  toAppError,
} from './errors';
import {
  ThemeAssetIdParam,
  ThemeDefaultSchema,
  ThemeIdParam,
  ThemeMetaSchema,
  ThemePutSchema,
  ThemeRecordSchema,
} from './schemas/themes';

describe('toAppError', () => {
  it('keeps an AppError as it is', () => {
    const error = new NotFoundError();
    expect(toAppError(error)).toBe(error);
    expect(error.status).toBe(404);
  });

  it.each([
    [400, 'bad_request'],
    [413, 'payload_too_large'],
    [415, 'unsupported_media_type'],
    [404, 'not_found'],
    [401, 'internal'],
    [403, 'internal'],
    [409, 'internal'],
  ] as const)("maps Hono's HTTPException %i to %s", (status, code) => {
    expect(toAppError(new HTTPException(status)).code).toBe(code);
  });

  it('hides anything else behind the internal row', () => {
    const error = toAppError(new Error('secret detail'));
    expect(error.code).toBe('internal');
    expect(error.message).toBe('Internal server error.');
  });
});

describe('envelope', () => {
  it('carries issues only when there are some', () => {
    expect(envelope(new AppError('not_found'), 'r1')).toEqual({
      error: {
        code: 'not_found',
        message: 'Resource not found.',
        requestId: 'r1',
      },
    });
    const issues = [{ path: 'json.title', message: 'Required' }];
    expect(envelope(new BadRequestError(issues), 'r2').error.issues).toEqual(issues);
  });
});

const theme: ThemeMeta = {
  id: 'herald',
  name: 'Herald',
  revision: 1,
  updatedAt: 100,
  status: 'ok',
  assetIds: ['font-a'],
  editable: true,
};

it.each([
  [new ThemeNotFoundError('missing'), { status: 404, code: 'theme_not_found', id: 'missing' }],
  [
    new ThemeAssetMissingError(['font-a', 'font-b']),
    { status: 404, code: 'theme_asset_missing', assetIds: ['font-a', 'font-b'] },
  ],
  [new ThemeNotAllowedError(), { status: 409, code: 'theme_not_allowed' }],
  [new StaleThemeError('Changed.', theme), { status: 412, code: 'stale_theme', current: theme }],
  [new StaleThemeError('Removed.', null), { status: 412, code: 'stale_theme', current: null }],
  [new ThemeFormatError('Invalid theme.'), { status: 422, code: 'invalid_theme' }],
] satisfies [Error, Omit<WireError, 'message'>][])(
  'declares and preserves the theme refusal %s',
  (error, expected) => {
    const wire = statusFor(error, { conditional: false });
    expect(wire).toEqual({ ...expected, message: error.message });
    if (!wire) throw new Error('Expected a theme wire refusal.');
    expect(errorTable[wire.code].status).toBe(wire.status);
    const { status, ...failure } = wire;
    expect(new AppError(wire.code).status).toBe(status);
    const body = { error: { ...failure, requestId: 'theme-request' } };
    expect(ErrorEnvelope.parse(body)).toEqual(body);
  },
);

it('preserves theme records and strict write and default inputs', () => {
  expect(ThemeMetaSchema.parse(theme)).toEqual(theme);
  expect(ThemeRecordSchema.parse({ meta: theme, body: '{}' })).toEqual({ meta: theme, body: '{}' });
  expect(ThemePutSchema.parse({ body: '{}', updatedAt: 100 })).toEqual({
    body: '{}',
    updatedAt: 100,
  });
  for (const id of [null, 'broadsheet', 'a'.repeat(100)]) {
    expect(ThemeDefaultSchema.parse({ id })).toEqual({ id });
  }
  expect(ThemeIdParam.parse({ id: 'herald' })).toEqual({ id: 'herald' });
  expect(ThemeAssetIdParam.parse({ id: 'a'.repeat(64) })).toEqual({ id: 'a'.repeat(64) });
});

it.each([
  undefined,
  {},
  { body: '{}' },
  { body: 1, updatedAt: 1 },
  { body: '{}', updatedAt: '1' },
  { body: '{}', updatedAt: Number.NaN },
  { body: '{}', updatedAt: Number.POSITIVE_INFINITY },
  { body: '{}', updatedAt: 1, extra: true },
])('refuses an invalid theme write %j', (input) => {
  expect(ThemePutSchema.safeParse(input).success).toBe(false);
});

it.each(['', 'CLARITY', 'a b', '..', 'a'.repeat(101), 1, null])(
  'refuses an invalid theme path and default id %j',
  (id) => {
    expect(ThemeIdParam.safeParse({ id }).success).toBe(false);
    if (id !== null) expect(ThemeDefaultSchema.safeParse({ id }).success).toBe(false);
  },
);

it.each([undefined, {}, { id: 'herald', extra: true }])(
  'refuses an invalid default body %j',
  (input) => {
    expect(ThemeDefaultSchema.safeParse(input).success).toBe(false);
  },
);

it.each(['abc', 'g'.repeat(64), 'A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), null, 1])(
  'refuses an invalid theme asset path id %j',
  (id) => {
    expect(ThemeAssetIdParam.safeParse({ id }).success).toBe(false);
  },
);

it.each([
  [
    new AssistantOffError(),
    {
      code: 'assistant_off',
      field: undefined,
      status: 409,
      message: 'The assistant is turned off for this workspace. Ask an admin to turn it on.',
    },
  ],
  [
    new ModelNotAllowedError('example/model'),
    {
      code: 'model_not_allowed',
      status: 400,
      field: 'json.request.model',
      message: "This server doesn't offer example/model. Choose another model.",
    },
  ],
  [
    new OverLimitError(25_500_000, 604_800_000),
    {
      code: 'over_limit',
      field: undefined,
      status: 429,
      message: "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
    },
  ],
  [
    new TooManyTurnsError(),
    {
      code: 'too_many_turns',
      field: undefined,
      status: 429,
      message: 'You have two answers running. Wait for one to finish.',
    },
  ],
  [
    new KeyUnreadableError('openrouter'),
    {
      code: 'key_unreadable',
      field: undefined,
      status: 503,
      message: "The server can't read its OpenRouter key. Ask an admin to enter it again.",
    },
  ],
  [
    new ProviderUnavailableError('openai', 'The provider refused this request.'),
    {
      code: 'provider_unavailable',
      field: undefined,
      status: 502,
      message: 'The provider refused this request.',
    },
  ],
  [
    new AssistantInputError('weeklyUsd', 'Enter a whole-cent dollar limit.'),
    {
      code: 'invalid_input',
      status: 400,
      message: 'Enter a whole-cent dollar limit.',
      field: 'weeklyUsd',
    },
  ],
] satisfies [Error, { code: ErrorCode; status: ErrorStatus; message: string; field?: string }][])(
  'preserves the assistant refusal %s',
  (error, { code, status, message, field }) => {
    const failure = assistantFailure(error);
    expect(failure).toBeInstanceOf(AppError);
    if (!failure) throw new Error('Expected an assistant refusal.');
    expect(failure.status).toBe(status);
    const body = {
      error: {
        code,
        message,
        requestId: 'assistant-request',
        ...(field ? { issues: [{ path: field, message }] } : {}),
      },
    };
    expect(envelope(failure, 'assistant-request')).toEqual(body);
    expect(ErrorEnvelope.parse(body)).toEqual(body);
  },
);

it('uses workspace off and weekly budget sentences in fallback envelopes', () => {
  expect([
    envelope(new AppError('assistant_off'), 'off'),
    envelope(new AppError('over_limit'), 'limit'),
  ]).toEqual([
    {
      error: {
        code: 'assistant_off',
        message: 'The assistant is turned off for this workspace. Ask an admin to turn it on.',
        requestId: 'off',
      },
    },
    {
      error: {
        code: 'over_limit',
        message: "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
        requestId: 'limit',
      },
    },
  ]);
});
