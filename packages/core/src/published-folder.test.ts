/** Published addresses outlive versions. Neither page should expose internal project data. */
import { expect, it } from 'vitest';
import { tableSpec } from '../test/generate/tables-custom';
import { newProject } from './project';
import { publishedFingerprint, publishedVersion, type VersionInput } from './published-folder';

const project = newProject(tableSpec([{ Year: 2025, Rate: 2 }], { chrome: { title: 'Rates' } }));
const input: VersionInput = {
  publicId: 'ABCD1234ab',
  version: 2,
  base: 'https://studio.example.org/p/',
  manifest: {
    runtime: 'b'.repeat(64),
    loader: 'embed.js',
    entry: 'runtime/runtime.js',
    styles: 'runtime/openchart.css',
    files: [],
  },
  assets: ['embed.js', 'runtime/runtime.js', 'runtime/openchart.css'].map((path) => ({
    path,
    bytes: new Uint8Array([1]),
  })),
  fonts: [],
  fallback: { width: 640, height: 397, bytes: new Uint8Array([6]) },
  noindex: true,
  csv: () => {
    throw new Error('Unexpected CSV');
  },
};
it('preserves the public address and references the numbered fallback, pinned runtime and noindex policy', () => {
  const { url, files, snippets } = publishedVersion(project, input);
  expect(url).toBe('https://studio.example.org/p/c/ABCD1234ab/');
  for (const code of Object.values(snippets)) {
    expect(code).toContain(url);
    expect(code).not.toContain('/v/');
  }
  const stable = files.find((file) => file.key === 'c/ABCD1234ab/index.html');
  expect(stable?.cache).toBe('stable');
  expect(stable?.contents).toContain('noindex');
  expect(stable?.contents).toContain(`${url}v/2/fallback.png`);
  expect(stable?.contents).toContain(`runtime/${input.manifest.runtime}/runtime.js`);
  expect(files.find((file) => file.key === 'c/ABCD1234ab/v/2/fallback.png')?.contents).toEqual(
    input.fallback.bytes,
  );
  expect(files.map((file) => file.key)).not.toContain('c/ABCD1234ab/v/2/data.csv');
});
it('ignores saved writer version and catches reader-visible changes', () => {
  const stamp = publishedFingerprint(project);
  expect(publishedFingerprint({ ...project, writtenBy: 'another version' })).toBe(stamp);
  expect(
    publishedFingerprint(
      newProject(tableSpec([{ Year: 2025, Rate: 3 }], { chrome: { title: 'Rates' } })),
    ),
  ).not.toBe(stamp);
});
