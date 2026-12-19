/** Exercises Vite's real development and build transforms for the script policy. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build, createServer } from 'vite';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';

const web = path.resolve(import.meta.dirname, '../..');
const configFile = path.join(web, 'vite.config.ts');

// Each case runs a real production build: 2 to 3.4 s apiece on a CI shard, more for the first.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => vi.stubEnv('STUDIO_CSP_SCRIPT_SRC', undefined));
afterEach(() => vi.unstubAllEnvs());

/** Reads every policy from Vite's emitted meta tags, including malformed content. */
function policies(html: string) {
  return [...html.matchAll(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/g)].map(
    ([tag]) => tag.match(/content="([^"]*)"/)?.[1]?.replaceAll('&#39;', "'"),
  );
}

/** Builds the requested HTML entry in memory without touching a deployment artifact. */
async function builtHTML(fileName = 'index.html') {
  const bundle = await build({ configFile, logLevel: 'silent', build: { write: false } });
  if (Array.isArray(bundle) || !('output' in bundle)) throw new Error('Expected one Vite build.');
  const index = bundle.output.find((entry) => entry.fileName === fileName);
  if (index?.type !== 'asset' || typeof index.source !== 'string')
    throw new Error(`The Vite build did not emit ${fileName} as text.`);
  return index.source;
}

it("The dev server's HTML has no script policy", async () => {
  const server = await createServer({
    configFile,
    logLevel: 'silent',
    server: { middlewareMode: true },
  });
  onTestFinished(() => server.close());
  const source = await readFile(path.join(web, 'index.html'), 'utf8');
  expect(policies(await server.transformIndexHtml('/', source))).toEqual([]);
  expect(policies(await builtHTML())).toEqual([
    "script-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'",
  ]);
});

it.each(["'self'", 'https://example.test/studio/', 'http://localhost:6008/studio/'])(
  'The build accepts the script source %s',
  async (source) => {
    vi.stubEnv('STUDIO_CSP_SCRIPT_SRC', source);
    expect(policies(await builtHTML())).toEqual([
      `script-src ${source}; worker-src ${source} blob:; object-src 'none'; base-uri 'self'; form-action 'none'`,
    ]);
  },
);

it.each([
  '',
  '/',
  'https://example.test/studio',
  'https://example.test/studio/;script-src/',
  'https://example.test/studio /',
  'ftp://example.test/studio/',
])('The build refuses the script source %j', async (source) => {
  vi.stubEnv('STUDIO_CSP_SCRIPT_SRC', source);
  await expect(builtHTML()).rejects.toThrow(
    new Error(
      `STUDIO_CSP_SCRIPT_SRC must be 'self' or an absolute URL ending in "/" (got "${source}")`,
    ),
  );
});

it.each(
  ['openrouter-callback.html', 'opendata-callback.html'].flatMap((entry) =>
    ["'self'", 'https://example.test/studio/'].map((source) => ({ entry, source })),
  ),
)('The $entry callback build receives the script source $source', async ({ entry, source }) => {
  vi.stubEnv('STUDIO_CSP_SCRIPT_SRC', source);
  expect(policies(await builtHTML(entry))).toEqual([
    `script-src ${source}; worker-src ${source} blob:; object-src 'none'; base-uri 'self'; form-action 'none'`,
  ]);
});
