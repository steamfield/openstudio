/**
 * Defines the API's error codes, HTTP statuses and safe response envelope. The app and route
 * declarations share this policy for runtime responses and OpenAPI documentation.
 */

import { z } from '@hono/zod-openapi';
import { publishRefusals } from '@openstudio/library/publishing';
import { HTTPException } from 'hono/http-exception';
import { ChartMetaSchema } from './schemas/charts';
import { ThemeMetaSchema } from './schemas/themes';

/**
 * The one status table. Every error response comes from a row here, so a code always means the
 * same status. Messages here are fallbacks; store failures carry their own safe sentence.
 */
export const errorTable = {
  ...publishRefusals,
  stale_version: { status: 409, message: 'The published version has changed.' },
  embed_refused: { status: 422, message: 'Check the published columns.' },
  geography_load: { status: 503, message: 'The map boundaries could not be loaded.' },
  assistant_off: {
    status: 409,
    message: 'The assistant is turned off for this workspace. Ask an admin to turn it on.',
  },
  model_not_allowed: { status: 400, message: 'Choose a model offered by this server.' },
  over_limit: {
    status: 429,
    message: "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
  },
  too_many_turns: {
    status: 429,
    message: 'You have two answers running. Wait for one to finish.',
  },
  key_unreadable: { status: 503, message: 'The server cannot read its provider key.' },
  provider_unavailable: {
    status: 502,
    message: 'The provider did not answer. Try again in a minute.',
  },
  bad_request: { status: 400, message: 'Invalid request.' },
  invalid_assistant: { status: 400, message: 'Invalid assistant record.' },
  invalid_input: { status: 400, message: 'Check the highlighted field.' },
  signed_out: { status: 401, message: 'Signed out. Sign in again to save.' },
  forbidden: { status: 403, message: 'Your role does not allow this.' },
  csrf: { status: 403, message: 'This page is out of date. Reload it and try again.' },
  theme_not_found: { status: 404, message: 'Theme not found.' },
  theme_asset_missing: { status: 404, message: 'Theme font asset not found.' },
  theme_not_allowed: { status: 409, message: 'This theme cannot be changed.' },
  stale_theme: { status: 412, message: 'This theme has changed.' },
  invalid_project: { status: 422, message: 'Check the project details.' },
  invalid_theme: { status: 422, message: 'This theme cannot be read.' },
  not_found: { status: 404, message: 'Resource not found.' },
  backup_running: { status: 409, message: 'A backup is already running. Wait for it to finish.' },
  backup_failed: { status: 500, message: 'The backup could not be written.' },
  conflict: { status: 409, message: 'This chart has changed.' },
  last_admin: {
    status: 409,
    message: 'Make another member an admin first. A server needs at least one admin.',
  },
  email_taken: { status: 409, message: 'Someone on this server already uses that email.' },
  setup_done: { status: 409, message: 'This server is already set up.' },
  link_unusable: { status: 410, message: "This link can't be used." },
  precondition_failed: { status: 412, message: 'This chart has changed.' },
  payload_too_large: { status: 413, message: 'Request body is too large.' },
  unsupported_media_type: { status: 415, message: 'Expected a JSON body.' },
  unprocessable: { status: 422, message: 'This project cannot be read.' },
  too_many_requests: {
    status: 429,
    message: 'Too many attempts. Wait a few minutes and try again.',
  },
  insufficient_storage: { status: 507, message: 'There is not enough space to save this chart.' },
  internal: { status: 500, message: 'Internal server error.' },
  setup_required: { status: 503, message: 'This server needs setting up. Open it in a browser.' },
} as const;

export type ErrorCode = keyof typeof errorTable;
export type ErrorStatus = (typeof errorTable)[ErrorCode]['status'];

/** One field the validator rejected: where it is and why, never the value sent. */
export type Issue = { path: string; message: string };

/** A failure the API reports on purpose. Throw a subclass; app.onError renders it. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly issues: Issue[] | undefined;

  /** `message` replaces the row's fallback with a typed refusal's own sentence. */
  constructor(code: ErrorCode, issues?: Issue[], message?: string) {
    super(message ?? errorTable[code].message);
    this.name = new.target.name;
    this.code = code;
    this.issues = issues;
  }

  get status(): ErrorStatus {
    return errorTable[this.code].status;
  }
}

export class NotFoundError extends AppError {
  constructor() {
    super('not_found');
  }
}

export class BadRequestError extends AppError {
  constructor(issues?: Issue[]) {
    super('bad_request', issues);
  }
}

export const IssueSchema = z.object({ path: z.string(), message: z.string() });

/** The safe refusal envelope, including chart or theme conflict metadata and missing assets. */
export const ErrorEnvelope = z
  .object({
    error: z.object({
      code: z.enum(Object.keys(errorTable) as [ErrorCode, ...ErrorCode[]]),
      message: z.string(),
      requestId: z.string(),
      issues: z.array(IssueSchema).optional(),
      setName: z.string().optional(),
      column: z.string().optional(),
      version: z.number().int().nonnegative().optional(),
      current: z.union([ChartMetaSchema, ThemeMetaSchema]).nullable().optional(),
      assetIds: z.array(z.string()).optional(),
      id: z.string().optional(),
    }),
  })
  .openapi('Error');

export type ErrorEnvelope = z.infer<typeof ErrorEnvelope>;

/** The OpenAPI response entry for an error status, so every route documents the same body. */
export function errorResponse(description: string) {
  return {
    description,
    content: { 'application/json': { schema: ErrorEnvelope } },
  };
}

/** The statuses Hono itself raises, by explicit code, so a new row that shares a status can't change them. */
const honoStatusCodes: Partial<Record<number, ErrorCode>> = {
  400: 'bad_request',
  404: 'not_found',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
};

function codeForStatus(status: number): ErrorCode {
  return honoStatusCodes[status] ?? 'internal';
}

/**
 * Maps anything thrown to an AppError. Hono's own HTTPExceptions (malformed JSON, a missing
 * content type, the body limit) keep their status when the table has a row for it; anything else
 * is an internal error whose message never reaches the client.
 */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof HTTPException) return new AppError(codeForStatus(error.status));
  return new AppError('internal');
}

export function envelope(error: AppError, requestId: string): ErrorEnvelope {
  return {
    error: {
      code: error.code,
      message: error.message,
      requestId,
      ...(error.issues ? { issues: error.issues } : {}),
    },
  };
}
