/** Role credentials in the built server, whose bundle could pick AWS's browser code instead. */
import { afterEach, expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { bundleServer, compileServer } from '../../scripts/bundle';
import { processHarness } from '../helpers/process';

const harness = processHarness();
const servers: { stop(force: boolean): void }[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) server.stop(true);
  await harness.cleanup();
});

const S3 = resolve(import.meta.dirname, '../../src/publish/s3.ts');

/** An entry that removes one object with the platform's credentials. */
async function entryIn(folder: string, endpoint: string): Promise<string> {
  const entry = join(folder, 'entry.ts');
  const settings = { endpoint, region: 'eu-west-1', bucket: 'publications', credentials: 'aws' };
  await writeFile(
    entry,
    `import { s3Publications } from ${JSON.stringify(S3)};
await s3Publications(${JSON.stringify(settings)}).remove('c/123456789A/index.html');`,
  );
  return entry;
}

test.each([
  [
    'bundle',
    async (entry: string, folder: string) => {
      await bundleServer(entry, folder, 'main');
      return [process.execPath, join(folder, 'main.js')];
    },
  ],
  [
    'executable',
    async (entry: string, folder: string) => {
      const target = `bun-${process.platform}-${process.arch}` as Bun.Build.CompileTarget;
      await compileServer(entry, join(folder, 'server'), target);
      return [join(folder, 'server')];
    },
  ],
] as const)(
  'a built %s signs with the credentials its container hands out',
  async (_kind, build) => {
    const tokens: (string | null)[] = [];
    const platform = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch(request) {
        if (new URL(request.url).pathname === '/role')
          return Response.json({
            AccessKeyId: 'ROLE',
            SecretAccessKey: 'role-secret-value',
            Token: 'role-session',
            Expiration: new Date(Date.now() + 3_600_000).toISOString(),
          });
        tokens.push(request.headers.get('x-amz-security-token'));
        return new Response(null, { status: 204 });
      },
    });
    servers.push(platform);
    const folder = await harness.temp();
    const command = await build(await entryIn(folder, platform.url.origin), folder);
    const result = await harness.command(command, folder, {
      PATH: process.env.PATH,
      HOME: folder,
      AWS_EC2_METADATA_DISABLED: 'true',
      AWS_CONTAINER_CREDENTIALS_FULL_URI: `${platform.url.origin}/role`,
    });
    expect(result).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(tokens).toEqual(['role-session']);
  },
  60_000,
);
