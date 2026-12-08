/**
 * Creates the API's pino logger and request-log middleware. The app uses them to record
 * request metadata with secret-key redaction and without raw URLs or bodies.
 */

import type { MiddlewareHandler } from 'hono';
import { routePath } from 'hono/route';
import { type DestinationStream, type Logger, type LoggerOptions, pino } from 'pino';
import { type ErrorCode, ErrorEnvelope } from './errors';

/** The structured logger accepted by the server. */
export type { Logger } from 'pino';

/** Supported logging thresholds, from most detailed to disabled. */
export const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'] as const;
/** One supported logging threshold. */
export type LogLevel = (typeof LOG_LEVELS)[number];

// A backstop for keys that must never be written, wherever they appear one level down. Request
// records don't need it: they carry only the allowlisted fields below.
const REDACT = [
  'authorization',
  'cookie',
  'password',
  'token',
  'secret',
  '*.authorization',
  '*.cookie',
  '*.password',
  '*.token',
  '*.secret',
];

/**
 * JSON lines with an ISO time and a text level. Pass `destination` to capture records (tests);
 * by default pino writes to stdout.
 */
export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  const options: LoggerOptions = {
    level,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    redact: { paths: REDACT, censor: '[redacted]' },
  };
  return destination ? pino(options, destination) : pino(options);
}

/**
 * One record per request after the response is ready: method, route pattern (never the raw URL,
 * whose query may hold secrets), status, duration and request id. Health probes log at debug.
 */
export function requestLogger(logger: Logger): MiddlewareHandler<{
  Variables: { requestId: string };
}> {
  return async (c, next) => {
    const started = performance.now();
    await next();
    let code: ErrorCode | undefined;
    if (c.res.status === 421 || c.res.status === 403) {
      const body = await c.res.clone().text();
      if (body === '') return;
      code = refusalCode(body);
    }
    const route = routePath(c);
    const record = {
      requestId: c.get('requestId'),
      method: c.req.method,
      route: route === '/*' ? '(unmatched)' : route,
      status: c.res.status,
      ...(code ? { code } : {}),
      durationMs: Math.round((performance.now() - started) * 10) / 10,
      ...(c.req.path === '/mcp' || c.req.path.startsWith('/mcp/')
        ? {
            mcpProtocolVersion: c.req.header('MCP-Protocol-Version'),
            mcpMethod: c.req.header('Mcp-Method'),
            mcpName: c.req.header('Mcp-Name'),
          }
        : {}),
    };
    const level = route === '/_studio/v1/health' ? 'debug' : 'info';
    logger[level](record, 'request');
  };
}

/** Reads only validated envelope codes without logging arbitrary refusal bodies.
 * @throws Unexpected errors from JSON parsing.
 */
function refusalCode(body: string): ErrorCode | undefined {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
  const result = ErrorEnvelope.safeParse(value);
  return result.success ? result.data.error.code : undefined;
}

/** Logs diagnostic classes and frames without secret error messages.
 * @throws {Error} Propagates failures writing to the logger destination.
 */
export function logUnhandledError(logger: Logger, error: unknown, requestId: string): void {
  // Error and cause messages may hold secrets; log only their classes, the cause code and stack frames.
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : undefined;
  const causeCode =
    cause && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined;
  logger.error(
    {
      requestId,
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
      causeClass: cause?.constructor.name,
      causeCode,
      stack:
        error instanceof Error
          ? error.stack
              ?.split('\n')
              .filter((line) => /^\s+at\s/.test(line))
              .join('\n')
          : undefined,
    },
    'unhandled error',
  );
}
