/** Exercises the declared network, including Bun's file-scoped hook/cache boundary. */
import { expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fakeProvider } from './fake-provider';
import { processHarness } from './process';
import { tempFolder } from './temp-folder';
import { upstream } from './upstream';
import { wireUpstreams } from './upstream.test-support';

wireUpstreams();

test('the upstream logs the complete sent request and serves only its declared response', async () => {
  const network = upstream({
    method: 'POST',
    url: 'https://provider.example/v1/messages',
    respond: () => Response.json({ answer: 'accepted' }),
  });
  const response = await network.fetch('https://provider.example/v1/messages', {
    method: 'POST',
    headers: { authorization: 'Bearer test-key', 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Hello' }),
  });
  expect({
    status: response.status,
    body: await response.json(),
    sent: await network.sent(),
  }).toEqual({
    status: 200,
    body: { answer: 'accepted' },
    sent: [
      {
        method: 'POST',
        url: 'https://provider.example/v1/messages',
        headers: { authorization: 'Bearer test-key', 'content-type': 'application/json' },
        body: { message: 'Hello' },
      },
    ],
  });
});

test.each(['injected', 'socket'])(
  'a cached upstream still fails swallowed unknown %s requests in a second file',
  async (transport) => {
    const folder = tempFolder('upstream-files-');
    const networkPath = join(import.meta.dirname, 'upstream.ts');
    const wiringPath = join(import.meta.dirname, 'upstream.test-support.ts');
    await writeFile(
      join(folder, 'first.test.ts'),
      `
    import { test } from 'bun:test';
    import { upstream } from ${JSON.stringify(networkPath)};
    import { wireUpstreams } from ${JSON.stringify(wiringPath)};
    wireUpstreams();
    test('first file caches the helper', () => { upstream(); });
  `,
    );
    await writeFile(
      join(folder, 'second.test.ts'),
      `
    import { test } from 'bun:test';
    import { upstream } from ${JSON.stringify(networkPath)};
    import { wireUpstreams } from ${JSON.stringify(wiringPath)};
    wireUpstreams();
    test('second file swallows the request failure', async () => {
      const network = upstream({ method: 'GET', url: ${transport === 'socket' ? "'/declared'" : "'https://provider.example/declared'"}, respond: () => new Response('declared') });
      const server = ${transport === 'socket' ? 'network.listen()' : 'undefined'};
      const url = server ? server.url.origin + '/undeclared' : 'https://provider.example/undeclared';
      process.stdout.write(url + '\\n');
      try { await (server ? fetch(url) : network.fetch(url)); } catch {}
      finally { await server?.stop(true); }
    });
  `,
    );
    const harness = processHarness();
    try {
      const result = await harness.command(
        [process.execPath, 'test', './first.test.ts', './second.test.ts'],
        folder,
      );
      expect({
        status: result.status,
        failures: result.stderr.match(/^GET (?:https?:\/\/[^\s]+)$/gm),
        summary: result.stderr.match(/\d+ (?:pass|fail)\b/g),
      }).toEqual({
        status: 1,
        failures: [`GET ${result.stdout.trim().split('\n').at(-1)}`],
        summary: ['1 pass', '1 fail'],
      });
    } finally {
      await harness.cleanup();
    }
  },
);

test('resetting a shared provider discards queued replies and previous requests', async () => {
  const provider = fakeProvider();
  try {
    const url = `${provider.baseUrl('openai')}/models`;
    provider.enqueue('/api/v1/models', { status: 200, json: { data: ['first'] } });
    provider.enqueue('/api/v1/models', { status: 200, json: { data: ['stale'] } });
    expect(await (await fetch(url)).json()).toEqual({ data: ['first'] });
    provider.reset();
    expect(provider.requests).toEqual([]);
    provider.enqueue('/api/v1/models', { status: 200, json: { data: ['second'] } });
    expect(await (await fetch(url)).json()).toEqual({ data: ['second'] });
  } finally {
    await provider.close();
  }
});

test('the provider helper runs in a plain Bun subprocess without test hooks', async () => {
  const folder = tempFolder('provider-main-');
  const script = join(folder, 'provider.ts');
  await writeFile(
    script,
    `
    import { fakeProvider } from ${JSON.stringify(join(import.meta.dirname, 'fake-provider.ts'))};
    const provider = fakeProvider();
    provider.enqueue('/api/v1/models', { status: 200, json: { data: [] } });
    const response = await fetch(provider.baseUrl('openai') + '/models');
    process.stdout.write(JSON.stringify({ status: response.status, body: await response.json() }));
    await provider.close();
  `,
  );
  const harness = processHarness();
  try {
    expect(await harness.command([process.execPath, script], folder)).toEqual({
      status: 0,
      stdout: '{"status":200,"body":{"data":[]}}',
      stderr: '',
    });
  } finally {
    await harness.cleanup();
  }
});

test.each([
  { name: 'method', method: 'DELETE', url: 'https://provider.example/declared' },
  { name: 'origin', method: 'GET', url: 'https://other.example/declared' },
  { name: 'query', method: 'GET', url: 'https://provider.example/declared?extra=1' },
])(
  'a declared route refuses a different $name and retains its sent request',
  async ({ method, url }) => {
    const network = upstream({
      method: 'GET',
      url: 'https://provider.example/declared',
      respond: () => new Response('declared'),
    });
    await expect(network.fetch(url, { method })).rejects.toThrow(
      `No upstream route answers ${method} ${url}`,
    );
    expect(() => network.assertAllHandled()).toThrow(
      `The test sent requests no upstream route answers:\n${method} ${url}`,
    );
    expect(await network.sent()).toEqual([{ method, url, headers: {}, body: undefined }]);
  },
);

test('a queued response answers once and refuses an extra request', async () => {
  const network = upstream({
    method: 'GET',
    url: 'https://provider.example/declared',
    once: true,
    respond: () => new Response('declared'),
  });
  const response = await network.fetch('https://provider.example/declared');
  expect([response.status, await response.text()]).toEqual([200, 'declared']);
  await expect(network.fetch('https://provider.example/declared')).rejects.toThrow(
    'No upstream route answers GET https://provider.example/declared',
  );
  expect(() => network.assertAllHandled()).toThrow(
    'The test sent requests no upstream route answers:\nGET https://provider.example/declared',
  );
});
