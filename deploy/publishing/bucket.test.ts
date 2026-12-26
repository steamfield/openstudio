/** Run via check-storage.sh. All files and credentials belong to its loopback fixture. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { s3Publications } from '../../apps/api/src/publish/s3';
import { describePublishStorage } from '../../apps/api/tests/accounts/publish-storage-contract';
import { startLocalServer } from '../../apps/web/src/test/local-server-process';
import buildLocalAssets from '../../e2e/support/local-assets';
import { chartFixture } from '../../packages/library/test/chart-fixtures';

const port = process.env.TEST_PORT;
if (!port || !/^[1-9]\d{0,4}$/.test(port))
  throw new Error('Run bash deploy/publishing/check-storage.sh');
const bucket = {
  endpoint: `http://127.0.0.1:${port}`,
  region: 'us-east-1',
  bucket: 'reader',
  credentials: { accessKeyId: 'S3RVER', secretAccessKey: 'S3RVER' },
};
const id = 'offsite';

/** One way to configure publishing: where objects go, where readers find them, and who signs. */
interface Installation {
  prefix?: string;
  reader: string;
  env: Record<string, string>;
}

let disposeAssets: (() => Promise<void>) | undefined;
let role: ReturnType<typeof Bun.serve> | undefined;
beforeAll(async () => {
  disposeAssets = await buildLocalAssets();
}, 120000);
afterAll(async () => {
  role?.stop(true);
  await disposeAssets?.();
});

/** A container credentials endpoint that hands out the bucket's key with a session token. */
function roleEndpoint(): string {
  role = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: () =>
      Response.json({
        AccessKeyId: bucket.credentials.accessKeyId,
        SecretAccessKey: bucket.credentials.secretAccessKey,
        Token: 'temporary-session',
        Expiration: new Date(Date.now() + 3_600_000).toISOString(),
      }),
  });
  return `${role.url.origin}/role`;
}

describePublishStorage(async () => s3Publications(bucket));
describePublishStorage(async () => s3Publications({ ...bucket, prefix: 'contract/charts' }));

const FIXED_KEYS = {
  OPENSTUDIO_S3_ACCESS_KEY_ID: bucket.credentials.accessKeyId,
  OPENSTUDIO_S3_SECRET_ACCESS_KEY: bucket.credentials.secretAccessKey,
};

test('a plain S3 publication survives an offline editor, restart, correction and takedown', async () => {
  await publishFrom({ reader: 'https://charts.example.org/', env: FIXED_KEYS });
}, 120000);

test('a publication in a folder of the bucket is read under a reader address with a path', async () => {
  await publishFrom({
    prefix: 'team/charts',
    reader: 'https://cdn.example.org/desk/',
    env: { ...FIXED_KEYS, OPENSTUDIO_S3_PREFIX: 'team/charts' },
  });
}, 120000);

test("the built server publishes with the platform's role credentials", async () => {
  await publishFrom({
    reader: 'https://charts.example.org/',
    env: {
      OPENSTUDIO_S3_AUTH: 'aws',
      OPENSTUDIO_S3_REGION: bucket.region,
      AWS_CONTAINER_CREDENTIALS_FULL_URI: roleEndpoint(),
    },
  });
}, 120000);

async function publishFrom(installation: Installation) {
  const server = await startLocalServer(undefined, {
    accounts: true,
    assets: process.env.OPENSTUDIO_TEST_ASSETS,
    entry: process.env.OPENSTUDIO_TEST_SERVER,
    env: {
      OPENSTUDIO_S3_ENDPOINT: bucket.endpoint,
      OPENSTUDIO_S3_BUCKET: bucket.bucket,
      OPENSTUDIO_PUBLISH_URL: installation.reader,
      ...installation.env,
    },
  });
  try {
    await exercise(server, installation);
  } finally {
    await server.dispose();
  }
}

/** The addresses a page loads its runtime, styles and image from. */
function loadedBy(page: string): string[] {
  const loads = /<(?:link rel="stylesheet" href|script type="module" src|img src)="([^"]+)"/g;
  return [...page.matchAll(loads)].map(([, url]) => url);
}

async function exercise(
  server: Awaited<ReturnType<typeof startLocalServer>>,
  { prefix, reader }: Installation,
) {
  if (!server.accounts) throw new Error('Expected an accounts server');
  const email = server.accounts.admin.email;
  let session = await server.signIn(email);
  async function call(method: string, suffix: string, headers = {}, body?: string) {
    const response = await fetch(`${server.origin}/_studio/v1/charts/${id}${suffix}`, {
      method,
      body,
      headers: {
        Origin: server.origin,
        Cookie: session.cookie,
        'X-OpenStudio-Token': session.csrf,
        'Content-Type': 'application/json',
        ...headers,
      },
    });
    expect(response.status).toBe(200);
    return response.json();
  }
  const draft = await call(
    'PUT',
    '',
    { 'If-None-Match': '*', 'Content-Type': 'text/plain' },
    chartFixture(id, { title: 'Independent host' }).body,
  );
  const publish = (expectedVersion: number) =>
    call(
      'POST',
      '/publish',
      { 'If-Match': `"${draft.revision}"` },
      JSON.stringify({ expectedVersion }),
    );
  const first = await publish(0);
  expect(first.url).toStartWith(`${reader}c/`);
  const chart = first.url.slice(reader.length);
  expect((await fetch(`${server.origin}/p/${chart}`)).status).toBe(404);

  const objects = s3Publications({ ...bucket, prefix });
  const page = async (suffix = '') =>
    new TextDecoder().decode((await objects.read(`${chart}${suffix}index.html`)) ?? undefined);
  await server.stop();
  const original = await page();
  expect(original).toContain('Independent host');
  expect(original).toContain('/v/1/');
  expect(await page('v/1/')).toBe(original);
  const loaded = loadedBy(original);
  expect(loaded).toContainEqual(expect.stringMatching(/\/runtime\/[a-f0-9]{64}\/runtime\.js$/));
  expect(loaded).toContain(`${first.url}v/1/fonts/fonts.css`);
  for (const url of loaded) {
    expect(url).toStartWith(reader);
    expect(await objects.read(url.slice(reader.length))).not.toBeNull();
  }
  if (prefix) expect(await s3Publications(bucket).read(`${chart}index.html`)).toBeNull();

  await server.restart();
  session = await server.signIn(email);
  expect(await publish(1)).toMatchObject({ url: first.url, version: 2 });
  expect(await page()).toContain('/v/2/');
  expect(await page('v/1/')).toBe(original);
  await call('DELETE', '/publish?expectedVersion=2');
  expect(await page()).toContain('no longer available');
  expect(await objects.read(`${chart}v/1/index.html`)).toBeNull();
  expect(await objects.read(`${chart}v/2/index.html`)).toBeNull();
}
