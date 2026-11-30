/** Exercises the dev/Vitest middleware through the editor's actual document base. */

import type { EmbedManifest } from '@openstudio/core/embed-folder';
import loaderUrl from '@openstudio/embed/loader?url';
import { expect, onTestFinished, test } from 'vitest';

test('serves the standalone manifest and every listed asset at editor and nested embed URLs', async () => {
  const url = new URL('embed/files.json', document.baseURI);
  const response = await fetch(url);
  expect(response.status).toBe(200);
  const manifest: EmbedManifest = await response.json();
  expect(manifest).toEqual({
    runtime: expect.stringMatching(/^[a-f0-9]{64}$/),
    loader: 'embed.js',
    entry: 'runtime/runtime.js',
    styles: 'runtime/openchart.css',
    files: expect.any(Array),
  });
  expect(manifest.files.map((file) => file.path)).toEqual(
    expect.arrayContaining([manifest.entry, manifest.styles, manifest.loader]),
  );
  expect(
    manifest.files.every(({ path }) => path === manifest.loader || path.startsWith('runtime/')),
  ).toBe(true);
  const files = await Promise.all(
    manifest.files.map(async (file) => {
      const asset = await fetch(new URL(file.path, url));
      return {
        path: file.path,
        status: asset.status,
        bytes: (await asset.arrayBuffer()).byteLength,
      };
    }),
  );
  expect(files).toEqual(manifest.files.map(({ path, bytes }) => ({ path, status: 200, bytes })));
  const nested = await fetch(new URL('a/subpath/embed/files.json', document.baseURI));
  expect(nested.status).toBe(200);
  expect(await nested.json()).toEqual(manifest);
  const fallback = await (await fetch(new URL('index.html', document.baseURI))).text();
  for (const candidate of ['embed/missing.js', 'embed/runtime/']) {
    const response = await fetch(new URL(candidate, document.baseURI));
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toBe(fallback);
  }
});

test('leaves a Vite module URL containing embed to Vite and rejects encoded traversal', async () => {
  const host = document.createElement('div');
  host.dataset.openstudio = '/chart/';
  host.title = 'Module import does not mount';
  document.body.append(host);
  onTestFinished(() => host.remove());
  const module = await fetch(loaderUrl);
  expect(loaderUrl).toContain('/@fs/');
  expect(loaderUrl).toContain('/embed/');
  expect(module.status).toBe(200);
  const api = await import(/* @vite-ignore */ loaderUrl);
  expect(Object.keys(api).sort()).toEqual(['MAX_EMBED_HEIGHT', 'loadEmbeds']);
  expect(host.outerHTML).toBe(
    '<div data-openstudio="/chart/" title="Module import does not mount"></div>',
  );
  const escaped = await fetch(
    new URL(
      'embed/..%2f..%2f..%2f..%2f..%2f..%2fpackages%2fembed%2fsrc%2floader.ts',
      document.baseURI,
    ),
  );
  const fallback = await fetch(new URL('index.html', document.baseURI));
  expect(escaped.headers.get('content-type')).toContain('text/html');
  expect(await escaped.text()).toBe(await fallback.text());
});
