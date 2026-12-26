/** Starts the shipped server with provider HTTP redirected to a Node fake.
 * The disk plugin swaps only system.ts's filesystem import for the OS-result shim.
 * Product routes, storage arithmetic and warnings run unchanged.
 * @throws Error when provider redirection is requested without a URL or the disk import changes.
 */
import { readFile } from 'node:fs/promises';
import { PROVIDERS } from '@openstudio/assistant/providers';
import { ORGANIZATION_PROVIDERS } from '@openstudio/assistant/proxy-wire';
import { plugin } from 'bun';

const providerUrl = process.env.OPENSTUDIO_TEST_PROVIDER_URL;
const diskUsed = process.env.OPENSTUDIO_TEST_DISK_USED;
if (!providerUrl && diskUsed === undefined)
  throw new Error('OPENSTUDIO_TEST_PROVIDER_URL is not set.');

if (diskUsed !== undefined) {
  if (
    !diskUsed.trim() ||
    !Number.isFinite(Number(diskUsed)) ||
    Number(diskUsed) < 0 ||
    Number(diskUsed) > 1
  )
    throw new Error('OPENSTUDIO_TEST_DISK_USED must be a number from 0 to 1.');
  plugin({
    name: 'test-system-disk',
    setup(build) {
      build.onLoad({ filter: /\/apps\/api\/src\/system\.ts$/ }, async ({ path }) => {
        const source = await readFile(path, 'utf8');
        const specifier = "from 'node:fs/promises'";
        if (source.split(specifier).length !== 2)
          throw new Error('system.ts no longer imports node:fs/promises; update the test entry.');
        return {
          contents: source.replace(specifier, `from '${import.meta.dir}/disk-shim.ts'`),
          loader: 'ts',
        };
      });
    },
  });
}

if (providerUrl) {
  const realFetch = globalThis.fetch;
  const hosts = new Set(ORGANIZATION_PROVIDERS.map((id) => new URL(PROVIDERS[id].baseUrl).host));
  globalThis.fetch = Object.assign(
    (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      return realFetch(
        hosts.has(url.host)
          ? new Request(`${providerUrl}/${url.host}${url.pathname}${url.search}`, request)
          : request,
      );
    },
    { preconnect: realFetch.preconnect },
  );
}
const { run } = await import('../../src/main');
// The disk shim has read its setting. Keep it out of the CLI's unknown-setting warnings.
delete process.env.OPENSTUDIO_TEST_DISK_USED;
await run();
