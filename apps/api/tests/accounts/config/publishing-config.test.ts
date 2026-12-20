import { expect, test } from 'bun:test';
import { parseLocalArgs, UsageError } from '../../../src/cli/args';

const base = {
  OPENSTUDIO_ACCOUNTS: '1',
  OPENSTUDIO_SECRET: 'example-secret-for-demo-server-tests',
  OPENSTUDIO_PUBLIC_URL: 'https://desk.example.org',
};
const bucket = {
  OPENSTUDIO_S3_ENDPOINT: 'https://objects.example.org',
  OPENSTUDIO_S3_BUCKET: 'reader',
  OPENSTUDIO_S3_ACCESS_KEY_ID: 'access',
  OPENSTUDIO_S3_SECRET_ACCESS_KEY: 'secret',
  OPENSTUDIO_PUBLISH_URL: 'https://charts.example.org',
};
const settings = (env: Record<string, string>) =>
  parseLocalArgs(['local'], { ...base, ...env }).accounts?.publishing;
test('accounts default to disk and allow explicit upload and usage limits', () => {
  expect(settings({})).toBeUndefined();
  expect(
    settings({
      ...bucket,
      OPENSTUDIO_PUBLISH_DAILY: '2',
      OPENSTUDIO_PUBLISH_BYTES: '50000',
      OPENSTUDIO_PUBLISH_WRITES: '80',
    }),
  ).toEqual({
    bucket: {
      endpoint: bucket.OPENSTUDIO_S3_ENDPOINT,
      region: 'us-east-1',
      bucket: 'reader',
      accessKeyId: 'access',
      secretAccessKey: 'secret',
      base: 'https://charts.example.org/',
    },
    limits: { daily: 2, bytes: 50000, writes: 80 },
  });
});
test.each([
  ['OPENSTUDIO_S3_BUCKET', '../other'],
  ['OPENSTUDIO_S3_ACCESS_KEY_ID', ''],
  ['OPENSTUDIO_PUBLISH_URL', base.OPENSTUDIO_PUBLIC_URL],
  ['OPENSTUDIO_S3_ENDPOINT', 'http://other.net'],
  ['OPENSTUDIO_S3_ENDPOINT', 'https://a:b@example.org'],
  ['OPENSTUDIO_PUBLISH_URL', 'https://example.org/a'],
  ['OPENSTUDIO_PUBLISH_DAILY', '2.5'],
  ['OPENSTUDIO_PUBLISH_BYTES', '0'],
  ['OPENSTUDIO_PUBLISH_WRITES', '-1'],
  ['OPENSTUDIO_CF_PURGE_TOKEN', 'only-token'],
  ['OPENSTUDIO_EDITOR_PATH', '//other.org'],
  ['OPENSTUDIO_ORIGIN_SECRET', 'short'],
])('rejects unsafe publishing settings %s = %s', (name, value) => {
  expect(() => settings({ ...bucket, [name]: value })).toThrow(UsageError);
});

test('R2 can be selected by account alone without requiring a zone token', () => {
  const account = '1'.repeat(32);
  const explicit = settings({
    ...bucket,
    OPENSTUDIO_S3_ENDPOINT: `https://${account}.r2.cloudflarestorage.com`,
    OPENSTUDIO_S3_REGION: 'auto',
  });
  const simple = settings({
    ...bucket,
    OPENSTUDIO_S3_ENDPOINT: '',
    OPENSTUDIO_R2_ACCOUNT_ID: account,
  });
  expect(simple).toEqual(explicit);
  expect(simple?.bucket).toEqual({
    bucket: 'reader',
    accessKeyId: 'access',
    secretAccessKey: 'secret',
    base: 'https://charts.example.org/',
    region: 'auto',
    endpoint: `https://${account}.r2.cloudflarestorage.com`,
  });
  expect(simple?.purge).toBeUndefined();
  expect(() => settings({ ...bucket, OPENSTUDIO_R2_ACCOUNT_ID: account })).toThrow(UsageError);
  expect(() =>
    settings({ ...bucket, OPENSTUDIO_S3_ENDPOINT: '', OPENSTUDIO_R2_ACCOUNT_ID: 'private@host' }),
  ).toThrow(UsageError);
});

test('cache purge is independent of the storage backend', () => {
  const zoneId = '2'.repeat(32);
  const purge = { OPENSTUDIO_CF_ZONE_ID: zoneId, OPENSTUDIO_CF_PURGE_TOKEN: 'purge-token' };
  expect(settings(purge)).toEqual({
    limits: { daily: 50, bytes: 8000000000, writes: 800000 },
    purge: { zoneId, token: 'purge-token' },
  });
  expect(settings({ ...bucket, ...purge, OPENSTUDIO_S3_REGION: 'us-west-2' })).toEqual({
    limits: { daily: 50, bytes: 8000000000, writes: 800000 },
    bucket: {
      endpoint: 'https://objects.example.org',
      bucket: 'reader',
      accessKeyId: 'access',
      secretAccessKey: 'secret',
      base: 'https://charts.example.org/',
      region: 'us-west-2',
    },
    purge: { zoneId, token: 'purge-token' },
  });
});
