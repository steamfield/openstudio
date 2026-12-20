#!/usr/bin/env bash
# Exercise the real storage contract against a disposable S3 server on loopback.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
printf '%s\n' '{"private":true}' > package.json
bun add --ignore-scripts --exact s3rver@3.7.1
cat > start.cjs <<'SERVER'
const { spawn } = require('node:child_process');
const S3rver = require('s3rver');
const server = new S3rver({
  address: '127.0.0.1', port: 0, directory: './objects', silent: true,
  configureBuckets: [{ name: 'reader' }],
});
async function check() {
  const { port } = await server.run();
  try {
    const test = spawn('bun', ['test', 'bucket.test.ts'], {
      stdio: 'inherit', env: { ...process.env, TEST_PORT: String(port) },
    });
    process.exitCode = await new Promise((resolve, reject) => {
      test.on('error', reject);
      test.on('exit', code => resolve(code ?? 1));
    });
  } finally {
    await server.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
SERVER
cat > bucket.test.ts <<'TEST'
const { describePublishStorage } = await import(process.env.STUDIO_ROOT + '/apps/api/tests/accounts/publish-storage-contract.ts');
const { s3Publications } = await import(process.env.STUDIO_ROOT + '/apps/api/src/publish/s3.ts');
describePublishStorage(async () => s3Publications({
  endpoint: 'http://127.0.0.1:' + process.env.TEST_PORT, region: 'us-east-1',
  bucket: 'reader', accessKeyId: 'S3RVER', secretAccessKey: 'S3RVER',
}));
TEST
STUDIO_ROOT="$root" node start.cjs
