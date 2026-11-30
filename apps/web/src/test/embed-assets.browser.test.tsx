/** Exercises the dev/Vitest middleware through the editor's actual document base. */
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { expect, test } from 'vitest';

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
  const missing = await fetch(new URL('embed/missing.js', document.baseURI));
  expect(missing.status).toBe(404);
});
