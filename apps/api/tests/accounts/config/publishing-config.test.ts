import { expect, test } from 'bun:test';
import { parseLocalArgs, UsageError } from '../../../src/cli/args';

const base = {
  OPENSTUDIO_ACCOUNTS: '1',
  OPENSTUDIO_SECRET: 'example-secret-for-demo-server-tests',
  OPENSTUDIO_PUBLIC_URL: 'https://desk.example.org',
};
const bucket = {
  OPENSTUDIO_R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
  OPENSTUDIO_R2_BUCKET: 'reader',
  OPENSTUDIO_R2_ACCESS_KEY_ID: 'access',
  OPENSTUDIO_R2_SECRET_ACCESS_KEY: 'secret',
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
      endpoint: bucket.OPENSTUDIO_R2_ENDPOINT,
      region: 'auto',
      bucket: 'reader',
      accessKeyId: 'access',
      secretAccessKey: 'secret',
      base: 'https://charts.example.org/',
    },
    limits: { daily: 2, bytes: 50000, writes: 80 },
  });
});
test.each([
  ['OPENSTUDIO_R2_BUCKET', '../other'],
  ['OPENSTUDIO_R2_ACCESS_KEY_ID', ''],
  ['OPENSTUDIO_PUBLISH_URL', base.OPENSTUDIO_PUBLIC_URL],
  ['OPENSTUDIO_R2_ENDPOINT', 'http://other.net'],
  ['OPENSTUDIO_R2_ENDPOINT', 'https://a:b@example.org'],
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
