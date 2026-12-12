/** Shared app fixture, asset sources and request helpers for the local mode tests. */
import { expect } from 'bun:test';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { type AppOptions, createApp } from '../../src/app';
import type { AssetSource } from '../../src/assets';
import { createLogger } from '../../src/logging';
import type { RunningServer } from '../../src/server';

export const folders: string[] = [];

export const servers: RunningServer[] = [];

export async function fixture(overrides: Partial<AppOptions> = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-http-'));
  folders.push(folder);
  const assets = join(folder, 'assets');
  await mkdir(assets);
  await writeFile(
    join(assets, 'index.html'),
    '<html><head><title>Editor</title></head><body>Editor</body></html>',
  );
  await writeFile(join(assets, 'app.js'), 'export const editor = true;');
  const warnings: unknown[] = [];
  const logger = createLogger('warn', {
    write: (line: string) => {
      warnings.push(JSON.parse(line));
    },
  });
  const options: AppOptions = {
    mode: 'local',
    folder,
    token: 'folder-token',
    version: '1.2.3',
    assets: { dir: assets },
    store: createMemoryStore(),
    logger,
    ...overrides,
  };
  return { folder, assets, warnings, options, app: createApp(options) };
}

export async function assetSource(dir: string, source: 'dir' | 'embedded'): Promise<AssetSource> {
  if (source === 'dir') return { dir };
  const embedded = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isFile()) embedded.set(`/${entry.name}`, await readFile(join(dir, entry.name)));
  }
  return { embedded };
}

export function request(
  app: ReturnType<typeof createApp>,
  path: string,
  init: RequestInit = {},
  host: string | null = '127.0.0.1:6170',
) {
  const headers = new Headers(init.headers);
  if (host !== null) headers.set('host', host);
  return app.request(`http://127.0.0.1:6170${path}`, { ...init, headers });
}

export function readTag(html: string) {
  const matches = [...html.matchAll(/<meta name="openstudio-server" content="([^"]*)">/g)];
  expect(matches.map((match) => match[0])).toHaveLength(1);
  const content = matches[0]?.[1] ?? '';
  const entities: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
  };
  return JSON.parse(
    content.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => entities[entity] ?? entity),
  );
}
