/** Tests how the OpenData client reports failures: refusals, unsafe sign-up URLs, broken bodies, rejected fetches and aborts. */

import { describe, expect, it } from 'vitest';
import { createOpenDataClient, OpenDataError } from './client';
import { answerOpenData, BASE, json } from './client.test-support';

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the call to reject.');
}

describe('failures', () => {
  const cases: [string, () => Response, Partial<OpenDataError>][] = [
    [
      'a 429 asking for sign-up',
      () =>
        json(
          {
            detail: 'Free searches are used up.',
            reason: 'signup_required',
            signup_url: 'https://tryopendata.ai/sign-up?from=x',
          },
          { status: 429, headers: { 'Retry-After': '1800' } },
        ),
      {
        kind: 'signupRequired',
        message: 'Free searches are used up.',
        status: 429,
        signupUrl: 'https://tryopendata.ai/sign-up?from=x',
        retryAfterSeconds: 1800,
      },
    ],
    [
      'a 429 asking for sign-up without a URL',
      () => json({ reason: 'signup_required' }, { status: 429 }),
      {
        kind: 'signupRequired',
        message: 'OpenData asks for a free account to keep searching.',
        status: 429,
        signupUrl: 'https://tryopendata.ai/sign-up',
      },
    ],
    [
      'another 429',
      () => json({ detail: 'Slow down.' }, { status: 429, headers: { 'Retry-After': '20' } }),
      { kind: 'rateLimit', message: 'Slow down.', status: 429, retryAfterSeconds: 20 },
    ],
    [
      'a 401',
      () => json({ detail: 'This API key has expired.' }, { status: 401 }),
      { kind: 'auth', message: 'This API key has expired.', status: 401 },
    ],
    [
      'a 403 without detail',
      () => new Response('', { status: 403 }),
      {
        kind: 'auth',
        message: 'OpenData didn’t accept the key. Connect OpenData again.',
        status: 403,
      },
    ],
    [
      'a 400 with a SQL error',
      () => json({ detail: 'Binder Error: column "rent" not found' }, { status: 400 }),
      { kind: 'refused', message: 'Binder Error: column "rent" not found', status: 400 },
    ],
    [
      'a 422 validation list',
      () =>
        json(
          { detail: [{ msg: 'row_limit too large' }, { msg: 'sql required' }] },
          { status: 422 },
        ),
      { kind: 'refused', message: 'row_limit too large sql required', status: 422 },
    ],
    [
      'a 400 with object SQL execution detail',
      () =>
        json(
          {
            detail: {
              message: '  Binder Error: column "rent" not found  ',
              code: 'SQL_EXECUTION_ERROR',
              hint: ' Check column names. ',
            },
          },
          { status: 400 },
        ),
      {
        kind: 'refused',
        message: 'Binder Error: column "rent" not found. Check column names.',
        status: 400,
      },
    ],
    [
      'a 400 with object SQL validation detail',
      () =>
        json(
          {
            detail: {
              message: ' SQL validation failed: ',
              code: 'SQL_VALIDATION_ERROR',
              errors: [' Function foo is not allowed. ', null, 12, '', '  ', 'No writes;'],
              hint: 'Only read-only SELECT queries with allowed functions are supported. See /docs/sql-query',
            },
          },
          { status: 400 },
        ),
      {
        kind: 'refused',
        message:
          'SQL validation failed. Function foo is not allowed. No writes. Only read-only SELECT queries with allowed functions are supported. See /docs/sql-query.',
        status: 400,
      },
    ],
    [
      'a 400 with object parameter count detail',
      () =>
        json(
          {
            detail: {
              message: 'Parameter count mismatch: expected 1, got 0.',
              code: 'PARAM_COUNT_MISMATCH',
              hint: 'Each ? in the SQL requires exactly one parameter in the params array.',
            },
          },
          { status: 400 },
        ),
      {
        kind: 'refused',
        message:
          'Parameter count mismatch: expected 1, got 0. Each ? in the SQL requires exactly one parameter in the params array.',
        status: 400,
      },
    ],
    [
      'a 401 with object detail',
      () =>
        json(
          { detail: { message: ' This API key has expired. ', hint: 'Connect OpenData again' } },
          { status: 401 },
        ),
      {
        kind: 'auth',
        message: 'This API key has expired. Connect OpenData again.',
        status: 401,
      },
    ],
    [
      'a 429 with object detail and only a hint',
      () =>
        json(
          { detail: { message: null, errors: 'not a list', hint: ' Try later! ' } },
          { status: 429 },
        ),
      { kind: 'rateLimit', message: 'Try later!', status: 429 },
    ],
    [
      'a signup 429 with object detail and only errors',
      () =>
        json(
          {
            detail: { errors: [' Free searches used? ', false], hint: {} },
            reason: 'signup_required',
          },
          { status: 429 },
        ),
      {
        kind: 'signupRequired',
        message: 'Free searches used?',
        status: 429,
        signupUrl: 'https://tryopendata.ai/sign-up',
      },
    ],
    [
      'a 400 with object detail but no usable strings',
      () =>
        json(
          {
            detail: {
              message: 42,
              errors: [null, false, {}, '', '  '],
              hint: ' ',
              code: 'SQL_EXECUTION_ERROR',
            },
          },
          { status: 400 },
        ),
      { kind: 'refused', message: 'OpenData refused the request.', status: 400 },
    ],
    [
      'a 500 with a stack detail',
      () => json({ detail: 'Traceback ...' }, { status: 500 }),
      { kind: 'unavailable', message: 'OpenData had a problem answering. Try again.', status: 500 },
    ],
    [
      'a 200 that is not JSON',
      () => new Response('<html>', { status: 200 }),
      { kind: 'unavailable', message: 'OpenData had a problem answering. Try again.', status: 200 },
    ],
  ];

  for (const [name, respond, expected] of cases) {
    it(`turns ${name} into a typed error`, async () => {
      answerOpenData(respond);
      const client = createOpenDataClient({ baseUrl: BASE });

      const error = await rejection(client.discover(['x'], {}));

      expect(error).toBeInstanceOf(OpenDataError);
      expect({ ...(error as OpenDataError), message: (error as Error).message }).toEqual({
        name: 'OpenDataError',
        ...expected,
      });
    });
  }

  it.each(['javascript:alert(1)', '/sign-up', 'not a URL'])(
    'uses the sign-up page instead of an unsafe URL: %s',
    async (signup_url) => {
      answerOpenData(() => json({ reason: 'signup_required', signup_url }, { status: 429 }));
      const client = createOpenDataClient({ baseUrl: BASE });

      const error = await rejection(client.discover(['x'], {}));

      expect(error).toBeInstanceOf(OpenDataError);
      expect({ ...(error as OpenDataError), message: (error as Error).message }).toEqual({
        name: 'OpenDataError',
        kind: 'signupRequired',
        status: 429,
        message: 'OpenData asks for a free account to keep searching.',
        signupUrl: 'https://tryopendata.ai/sign-up',
      });
    },
  );

  it('reports a broken response body as unreachable, keeping the cause', async () => {
    const cause = new TypeError('Connection closed while reading the body');
    // MSW can't break a body after the headers in Node: it sends a mocked response over a
    // socket, and a stream error part way through ends the body early instead of failing the
    // read. So this case hands the client a fetch whose response body fails to read.
    const client = createOpenDataClient({
      baseUrl: BASE,
      fetch: async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(cause);
            },
          }),
        ),
    });

    const error = await rejection(
      client.query('SELECT 1', [], { key: 'od_live_abc', rowLimit: 50 }),
    );

    expect(error).toBeInstanceOf(OpenDataError);
    expect({ ...(error as OpenDataError), message: (error as Error).message }).toEqual({
      name: 'OpenDataError',
      kind: 'network',
      message: 'Couldn’t reach OpenData.',
    });
    expect((error as Error).cause).toBe(cause);
  });

  it('preserves aborts that happen while reading a response body', async () => {
    const controller = new AbortController();
    const reason = new DOMException('Stopped while reading', 'AbortError');
    // As above, MSW can't fail a body read in Node, so the client gets a fetch whose body does.
    const client = createOpenDataClient({
      baseUrl: BASE,
      fetch: async () =>
        new Response(
          new ReadableStream({
            start(stream) {
              controller.abort(reason);
              stream.error(reason);
            },
          }),
        ),
    });

    await expect(
      client.query('SELECT 1', [], {
        key: 'od_live_abc',
        rowLimit: 50,
        signal: controller.signal,
      }),
    ).rejects.toBe(reason);
  });

  it('reports a rejected fetch as unreachable, keeping the cause', async () => {
    const transportCause = new TypeError('fetch failed');
    // MSW creates its own network error. This case needs the exact transport object to
    // prove that the client preserves it, so supply this one exceptional fetch directly.
    const client = createOpenDataClient({
      baseUrl: BASE,
      fetch: async () => {
        throw transportCause;
      },
    });

    const error = await rejection(client.discover(['x'], {}));

    expect(error).toBeInstanceOf(OpenDataError);
    expect((error as OpenDataError).kind).toBe('network');
    expect((error as Error).message).toBe('Couldn’t reach OpenData.');
    const cause = (error as Error).cause;
    expect(cause).toBe(transportCause);
    expect(cause).toBeInstanceOf(TypeError);
    expect((cause as Error).message).toBe('fetch failed');
  });

  it('rethrows an abort untouched', async () => {
    const controller = new AbortController();
    const reason = new DOMException('Stopped', 'AbortError');
    controller.abort(reason);
    answerOpenData(() => json({ datasets: [] }));
    const client = createOpenDataClient({ baseUrl: BASE });

    expect(await rejection(client.discover(['x'], { signal: controller.signal }))).toBe(reason);
  });
});
