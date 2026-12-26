/**
 * Bucket requests signed with role credentials. AWS is faked at its HTTP boundary: a loopback
 * container endpoint or STS hands credentials to the real provider chain.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createLogger } from '../../src/logging';
import { PublicationStorageError, s3Publications } from '../../src/publish/s3';
import { tempFolder } from '../helpers/temp-folder';

const PAGE = 'c/123456789A/index.html';
const SECRET = 'role-secret-value';
const HOUR = 60;

const servers: { stop(force: boolean): void }[] = [];
let ownSettings: [string, string | undefined][] = [];

const awsSettings = () => Object.entries(process.env).filter(([name]) => name.startsWith('AWS_'));

/** Hides the developer's own AWS setup, and stops the chain from asking a real metadata service. */
beforeEach(() => {
  ownSettings = awsSettings();
  for (const [name] of ownSettings) delete process.env[name];
  const folder = tempFolder('openstudio-aws-');
  Object.assign(process.env, {
    AWS_EC2_METADATA_DISABLED: 'true',
    AWS_CONFIG_FILE: join(folder, 'config'),
    AWS_SHARED_CREDENTIALS_FILE: join(folder, 'credentials'),
  });
});

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
  for (const [name] of awsSettings()) delete process.env[name];
  Object.assign(process.env, Object.fromEntries(ownSettings));
});

function listen(answer: (request: Request) => Response | Promise<Response>): string {
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: answer });
  servers.push(server);
  return server.url.origin;
}

/** A bucket that accepts every request and records whose credentials signed it. */
function roleBucket(timeoutMs?: number) {
  const signedWith: unknown[] = [];
  const endpoint = listen((request) => {
    const authorization = request.headers.get('authorization') ?? '';
    signedWith.push({
      keyId: /Credential=([^/]+)/.exec(authorization)?.[1],
      token: request.headers.get('x-amz-security-token'),
      tokenSigned: /SignedHeaders=[^,]*x-amz-security-token/.test(authorization),
    });
    return new Response(null, { status: 204 });
  });
  const storage = s3Publications({
    endpoint,
    region: 'eu-west-1',
    bucket: 'publications',
    credentials: 'aws',
    timeoutMs,
  });
  return { storage, signedWith };
}

/** The nth credentials the platform hands out, valid for this many minutes. */
function issued(n: number, minutes: number): Response {
  return Response.json({
    AccessKeyId: `ROLE${n}`,
    SecretAccessKey: SECRET,
    Token: `session-${n}`,
    Expiration: new Date(Date.now() + minutes * 60_000).toISOString(),
  });
}

const signedBy = (n: number) => ({ keyId: `ROLE${n}`, token: `session-${n}`, tokenSigned: true });

/** Runs a container credentials endpoint whose nth answer is `answer(n)`, and counts its requests. */
function containerCredentials(answer: (n: number) => Response | Promise<Response>) {
  const endpoint = { fetches: 0 };
  process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI = `${listen(() => {
    endpoint.fetches += 1;
    return answer(endpoint.fetches);
  })}/role`;
  return endpoint;
}

test('role credentials sign each request with their session token and are fetched once', async () => {
  const endpoint = containerCredentials((n) => issued(n, HOUR));
  const { storage, signedWith } = roleBucket();
  await storage.remove(PAGE);
  await storage.remove(PAGE);
  expect(signedWith).toEqual([signedBy(1), signedBy(1)]);
  expect(endpoint.fetches).toBe(1);
});

test('credentials within five minutes of expiring are replaced before the next request', async () => {
  const endpoint = containerCredentials((n) => issued(n, n === 1 ? 4 : HOUR));
  const { storage, signedWith } = roleBucket();
  await storage.remove(PAGE);
  await storage.remove(PAGE);
  await storage.remove(PAGE);
  expect(signedWith).toEqual([signedBy(1), signedBy(2), signedBy(2)]);
  expect(endpoint.fetches).toBe(2);
});

test('credentials that still work outlast a failed renewal, and the next request renews again', async () => {
  containerCredentials((n) => issued(n, n === 1 ? 4 : HOUR));
  const { storage, signedWith } = roleBucket();
  await storage.remove(PAGE);
  const endpoint = process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI;
  // With no provider to ask, the renewal fails at once.
  delete process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI;
  await storage.remove(PAGE);
  process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI = endpoint;
  await storage.remove(PAGE);
  expect(signedWith).toEqual([signedBy(1), signedBy(1), signedBy(2)]);
});

test('two publishes at once fetch credentials once', async () => {
  const endpoint = containerCredentials((n) => issued(n, HOUR));
  const { storage, signedWith } = roleBucket();
  await Promise.all([storage.remove(PAGE), storage.remove('c/123456789B/index.html')]);
  expect(signedWith).toEqual([signedBy(1), signedBy(1)]);
  expect(endpoint.fetches).toBe(1);
});

test('credentials without an expiration are kept', async () => {
  Object.assign(process.env, { AWS_ACCESS_KEY_ID: 'FIXED1', AWS_SECRET_ACCESS_KEY: SECRET });
  const { storage, signedWith } = roleBucket();
  await storage.remove(PAGE);
  process.env.AWS_ACCESS_KEY_ID = 'FIXED2';
  await storage.remove(PAGE);
  const fixed = { keyId: 'FIXED1', token: null, tokenSigned: false };
  expect(signedWith).toEqual([fixed, fixed]);
});

test('a platform without credentials fails the publish, and the next one asks again', async () => {
  const { storage, signedWith } = roleBucket();
  const failure = await storage.remove(PAGE).catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(PublicationStorageError);
  expect(failure).toMatchObject({
    message: `Publication storage found no credentials for the remove of ${PAGE}`,
    cause: { name: 'CredentialsProviderError' },
  });
  expect(signedWith).toEqual([]);
  containerCredentials((n) => issued(n, HOUR));
  await storage.remove(PAGE);
  expect(signedWith).toEqual([signedBy(1)]);
});

test('a provider that hangs is given up at the request timeout, and the next publish asks again', async () => {
  const held = Promise.withResolvers<Response>();
  containerCredentials((n) => (n === 1 ? held.promise : issued(n, HOUR)));
  // Under the two seconds after which the SDK itself gives up on an answer and asks again.
  const { storage, signedWith } = roleBucket(1000);
  try {
    await expect(storage.remove(PAGE)).rejects.toMatchObject({
      name: 'PublicationStorageError',
      message: `Publication storage found no credentials for the remove of ${PAGE}`,
      cause: { name: 'TimeoutError' },
    });
    expect(signedWith).toEqual([]);
    await storage.remove(PAGE);
    expect(signedWith).toEqual([signedBy(2)]);
  } finally {
    held.resolve(new Response(null, { status: 503 }));
  }
});

/** Everything the server's logger writes for an error, under the field names loggers treat specially. */
function logged(error: unknown): string {
  let lines = '';
  const logger = createLogger('info', {
    write: (line) => {
      lines += line;
    },
  });
  logger.error({ err: error, error, cause: (error as Error).cause }, 'Publication failed');
  logger.error(error);
  return lines;
}

test('a web identity refusal that quotes a credential leaves it out of every logged field', async () => {
  const tokenFile = join(tempFolder('openstudio-identity-'), 'token');
  await writeFile(tokenFile, 'pod-identity');
  const refusal = `<ErrorResponse><Error><Type>Sender</Type><Code>AccessDenied</Code><Message>Refused ${SECRET}</Message></Error></ErrorResponse>`;
  Object.assign(process.env, {
    AWS_REGION: 'eu-west-1',
    AWS_ROLE_ARN: 'arn:aws:iam::123456789012:role/studio',
    AWS_WEB_IDENTITY_TOKEN_FILE: tokenFile,
    AWS_ENDPOINT_URL_STS: listen(
      () => new Response(refusal, { status: 403, headers: { 'Content-Type': 'text/xml' } }),
    ),
  });
  const failure = await roleBucket()
    .storage.remove(PAGE)
    .catch((error: unknown) => error);
  const lines = logged(failure);
  expect(lines).toContain(`Publication storage found no credentials for the remove of ${PAGE}`);
  expect(lines).toContain('AccessDenied');
  expect(lines).not.toContain(SECRET);
});

test('a session token that cannot be sent is left out of every logged field', async () => {
  containerCredentials(() =>
    Response.json({
      AccessKeyId: 'ROLE1',
      SecretAccessKey: SECRET,
      Token: 'session\nvalue-in-token',
      Expiration: new Date(Date.now() + HOUR * 60_000).toISOString(),
    }),
  );
  const { storage, signedWith } = roleBucket();
  const failure = await storage.remove(PAGE).catch((error: unknown) => error);
  const lines = logged(failure);
  expect(lines).toContain(`Publication storage did not answer the remove of ${PAGE}`);
  expect(lines).not.toContain('value-in-token');
  expect(signedWith).toEqual([]);
});
