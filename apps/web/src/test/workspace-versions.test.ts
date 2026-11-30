import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../../..');

it('gives every app and package the root version', () => {
  const { version } = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const manifests = ['apps', 'packages'].flatMap((folder) =>
    readdirSync(path.join(ROOT, folder), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(folder, entry.name, 'package.json'))
      .filter((file) => existsSync(path.join(ROOT, file))),
  );
  expect(manifests.length).toBeGreaterThan(0);
  expect(
    manifests.flatMap((file) => {
      const manifest = JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'));
      return manifest.version === version
        ? []
        : [`${file}: ${manifest.version} differs from ${version}`];
    }),
  ).toEqual([]);
});
