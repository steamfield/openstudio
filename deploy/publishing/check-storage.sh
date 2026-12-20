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
    const test = spawn('bun', ['test', process.env.STUDIO_ROOT + '/deploy/publishing/bucket.test.ts'], {
      cwd: process.env.STUDIO_ROOT, stdio: 'inherit', env: { ...process.env, TEST_PORT: String(port) },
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
STUDIO_ROOT="$root" node start.cjs
