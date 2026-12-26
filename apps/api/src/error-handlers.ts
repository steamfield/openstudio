/** Installs the API's shared refusal envelopes and unexpected-failure logging. */
import type { OpenAPIHono } from '@hono/zod-openapi';
import { PublishRefusedError } from '@openstudio/library/publishing';
import { statusFor } from '@openstudio/library/wire';
import { accountFailure } from './accounts/http-errors';
import { assistantFailure } from './assistant-proxy/errors';
import { AppError, envelope, toAppError } from './errors';
import { type Logger, logUnhandledError } from './logging';
import { PublicationStorageError } from './publish/s3';
import type { AppEnv } from './router';

/** Renders typed refusals and logs unexpected failures. */
export function installErrorHandlers(app: OpenAPIHono<AppEnv>, logger: Logger): void {
  // A wrong method on a declared path is a miss too: Hono answers both with the 404 envelope.
  app.notFound((c) => c.json(envelope(new AppError('not_found'), c.get('requestId')), 404));

  app.onError((error, c) => {
    const wire = statusFor(error, {
      conditional:
        c.req.header('If-Match') !== undefined || c.req.header('If-None-Match') !== undefined,
    });
    if (wire) {
      if (error instanceof PublishRefusedError && error.cause)
        logger.error(
          {
            requestId: c.get('requestId'),
            reason: error.reason,
            ...storageFailure(error.cause),
          },
          'Publication failed',
        );
      const { status, ...failure } = wire;
      return c.json({ error: { ...failure, requestId: c.get('requestId') } }, status);
    }
    const appError = assistantFailure(error) ?? accountFailure(error) ?? toAppError(error);
    if (appError.code === 'internal' || appError.code === 'backup_failed')
      logUnhandledError(logger, error, c.get('requestId'));
    return c.json(envelope(appError, c.get('requestId')), appError.status);
  });
}

/**
 * What a bucket failure may say in the log, so an operator can tell a missing role from a refused
 * write. Its message and cause never hold credentials; any other failure's might, and is left out.
 */
function storageFailure(cause: unknown) {
  if (!(cause instanceof PublicationStorageError)) return {};
  const origin = cause.cause instanceof Error ? cause.cause : undefined;
  return {
    storage: cause.message,
    causeName: origin?.name,
    causeCode: origin && 'code' in origin ? origin.code : undefined,
  };
}
