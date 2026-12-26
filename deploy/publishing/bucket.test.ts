/** Run via check-storage.sh. All files and credentials belong to its loopback fixture. */
import { expect, test } from 'bun:test';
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
const reader = 'https://charts.example.org';
const id = 'offsite';

describePublishStorage(async () => s3Publications(bucket));

test('a plain S3 publication survives an offline editor, restart, correction and takedown', async () => {
  const dispose = await buildLocalAssets();
  try {
    const server = await startLocalServer(undefined, {
      accounts: true,
      assets: process.env.OPENSTUDIO_TEST_ASSETS,
      entry: process.env.OPENSTUDIO_TEST_SERVER,
      env: {
        OPENSTUDIO_S3_ENDPOINT: bucket.endpoint,
        OPENSTUDIO_S3_BUCKET: bucket.bucket,
        OPENSTUDIO_S3_ACCESS_KEY_ID: bucket.credentials.accessKeyId,
        OPENSTUDIO_S3_SECRET_ACCESS_KEY: bucket.credentials.secretAccessKey,
        OPENSTUDIO_PUBLISH_URL: reader,
      },
    });
    try {
      await exercise(server);
    } finally {
      await server.dispose();
    }
  } finally {
    await dispose();
  }
}, 120000);

async function exercise(server: Awaited<ReturnType<typeof startLocalServer>>) {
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
  expect(new URL(first.url).origin).toBe(reader);
  const prefix = new URL(first.url).pathname.slice(1);
  expect((await fetch(`${server.origin}/p/${prefix}`)).status).toBe(404);

  const objects = s3Publications(bucket);
  const page = async (suffix = '') =>
    new TextDecoder().decode((await objects.read(`${prefix}${suffix}index.html`)) ?? undefined);
  await server.stop();
  const original = await page();
  expect(original).toContain('Independent host');
  expect(original).toContain('/v/1/');
  expect(await page('v/1/')).toBe(original);

  await server.restart();
  session = await server.signIn(email);
  expect(await publish(1)).toMatchObject({ url: first.url, version: 2 });
  expect(await page()).toContain('/v/2/');
  expect(await page('v/1/')).toBe(original);
  await call('DELETE', '/publish?expectedVersion=2');
  expect(await page()).toContain('no longer available');
  expect(await objects.read(`${prefix}v/1/index.html`)).toBeNull();
  expect(await objects.read(`${prefix}v/2/index.html`)).toBeNull();
}
