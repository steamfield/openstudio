/**
 * Checks the embed folder `build-embed.mjs` writes: its manifest lists every built file, the
 * sizes and runtime hash match the bytes, and each file stays within its gzip budget. The
 * folder is built once into a temp directory, so the test needs no root build or browser.
 * Run with `bun run test:embed-build` (Bun runs the Vitest imports).
 */

import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildEmbed } from '../scripts/build-embed.mjs';
import { allowedGzipBytes, budgetName, MEASURED_GZIP_BYTES } from './gzip-budgets';

// A full Vite build of the runtime and loader; about 3x its loaded duration.
const BUILD_TIMEOUT_MS = 120_000;

let outDir: string;
let manifest: EmbedManifest;

/** Every file under `dir` except the manifest, as sorted forward-slash paths relative to it. */
async function builtFilePaths(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name !== 'files.json')
    .map((entry) =>
      path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
    )
    .sort();
}

/** The sha256 of every runtime file's path and bytes, in path order. */
async function runtimeHash(files: EmbedManifest['files']): Promise<string> {
  const hash = createHash('sha256');
  const runtimeFiles = files.filter((file) => file.path.startsWith('runtime/'));
  for (const file of [...runtimeFiles].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    hash
      .update(file.path)
      .update('\0')
      .update(await readFile(path.join(outDir, file.path)));
  }
  return hash.digest('hex');
}

beforeAll(async () => {
  outDir = await mkdtemp(path.join(tmpdir(), 'embed-build-'));
  await buildEmbed(outDir);
  manifest = JSON.parse(await readFile(path.join(outDir, 'files.json'), 'utf8'));
}, BUILD_TIMEOUT_MS);

afterAll(async () => {
  await rm(outDir, { recursive: true, force: true });
});

describe('the embed folder manifest', () => {
  test('lists every built file and names the loader, entry and stylesheet among them', async () => {
    expect(manifest).toMatchObject({
      loader: 'embed.js',
      entry: 'runtime/runtime.js',
      styles: 'runtime/openchart.css',
    });
    const listed = manifest.files.map(({ path: file }) => file).sort();
    expect(listed).toEqual(await builtFilePaths(outDir));
    expect(listed).toEqual(
      expect.arrayContaining([manifest.loader, manifest.entry, manifest.styles]),
    );
  });

  test('records the size and gzip size of each file as built', async () => {
    const recorded = manifest.files.map(({ path: file, bytes, gzip }) => ({ file, bytes, gzip }));
    const onDisk = await Promise.all(
      manifest.files.map(async ({ path: file }) => {
        const content = await readFile(path.join(outDir, file));
        return { file, bytes: content.length, gzip: gzipSync(content, { level: 9 }).length };
      }),
    );
    expect(recorded).toEqual(onDisk);
  });

  test('hashes the runtime folder so a changed file changes the version', async () => {
    expect(manifest.runtime).toMatch(/^[a-f0-9]{64}$/);
    expect(manifest.runtime).toBe(await runtimeHash(manifest.files));
  });
});

describe('the embed folder gzip budgets', () => {
  /** Gzip bytes added up per budget name, since several chunks can share one. */
  function builtGzip(): Map<string, number> {
    const totals = new Map<string, number>();
    for (const { path: file, gzip } of manifest.files) {
      const name = budgetName(file);
      totals.set(name, (totals.get(name) ?? 0) + gzip);
    }
    return totals;
  }

  test('every built file has a budget and every budget has a built file', () => {
    expect([...builtGzip().keys()].sort()).toEqual(Object.keys(MEASURED_GZIP_BYTES).sort());
  });

  test('no file is over its budget', () => {
    const overBudget = [...builtGzip()]
      .map(([name, gzip]) => ({
        name,
        gzip,
        allowed: allowedGzipBytes(MEASURED_GZIP_BYTES[name] ?? 0),
      }))
      .filter(({ gzip, allowed }) => gzip > allowed);
    expect(overBudget).toEqual([]);
  });
});
