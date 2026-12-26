/**
 * Probes the Biome boundary plugin with temporary source files. Rejected and permitted cases
 * check the API's runtime, process, console and schema-import boundaries.
 */

import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tempFolder } from '../helpers/temp-folder';

const ROOT = join(import.meta.dirname, '../..');

/** The plugin's messages for `source` written at `path` (relative to a src/-shaped fixture). */
function pluginMessages(path: string, source: string): string[] {
  const dir = tempFolder('.boundary-fixture-', ROOT);
  const file = join(dir, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
  const biome = join(ROOT, '../../node_modules/.bin/biome');
  const result = spawnSync(biome, ['lint', '--reporter=json', file], {
    encoding: 'utf8',
  });
  if (!result.stdout) throw new Error(result.stderr);
  const report = JSON.parse(result.stdout) as {
    diagnostics?: { category?: string; message?: string }[];
  };
  return (report.diagnostics ?? [])
    .filter((diagnostic) => diagnostic.category === 'plugin')
    .map((diagnostic) => diagnostic.message ?? '');
}

test.each([
  ['src/app.ts', 'import { readFileSync } from "node:fs";', 'src/server.ts'],
  ['src/token.ts', 'export const version = Bun.version;', 'src/server.ts'],
  ['src/assets.ts', 'import { serve } from "bun";', 'src/server.ts'],
  ['src/routes/x.ts', 'import { readFile } from "node:fs/promises";', 'src/server.ts'],
  ['src/routes/x.ts', 'import { serve } from "@hono/node-server";', 'src/server.ts'],
  ['src/schemas/x.ts', 'import { z } from "zod";', '@hono/zod-openapi'],
  ['src/config.ts', 'export const port = process.env.PORT;', 'src/main.ts'],
  ['src/app.ts', 'export const version = Bun.version;', 'src/server.ts'],
  ['src/app.ts', 'export const runtime = globalThis.Bun;', 'src/server.ts'],
  ['src/routes/x.ts', 'console.log("hello");', 'pino'],
  ['src/routes/x.ts', 'export const r = new OpenAPIHono();', 'createRouter()'],
  ['src/routes/x.ts', 'app.get("/v1/things", (c) => c.json([]));', 'createRoute()'],
  ['src/routes/x.ts', 'export const h = async (c) => c.req.json();', 'c.req.valid()'],
  ['src/routes/x.ts', 'export const h = async (c) => c.req.text();', 'c.req.valid()'],
  ['src/routes/charts.ts', 'export const h = async (c) => c.req.json();', 'c.req.valid()'],
  [
    'src/mcp/x.ts',
    'import { loadGeography } from "@openstudio/geography/load";',
    'src/geography.ts',
  ],
  [
    'src/app.ts',
    'export const load = () => import("@openstudio/geography/load");',
    'src/geography.ts',
  ],
])('%s: %s is rejected', (path, source, pointer) => {
  const messages = pluginMessages(path, source);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain(pointer);
});

test.each([
  ['src/folder-settings/read.ts', 'import { realpath } from "node:fs/promises";'],
  ['src/background/ensure.ts', 'import { realpath } from "node:fs/promises";'],
  ['src/stdio/command.ts', 'import { createReadStream } from "node:fs";'],
  ['src/backup.ts', 'import { copyFile } from "node:fs/promises";'],
  ['src/backup-format.ts', 'import { readFile } from "node:fs/promises";'],
  ['src/backup-command.ts', 'import { readFile } from "node:fs/promises";'],
  ['src/system.ts', 'import { statfs } from "node:fs/promises";'],
  ['src/log-files.ts', 'import { openSync } from "node:fs";'],
  ['src/token.ts', 'import { readFile } from "node:fs/promises";'],
  ['src/assets.ts', 'import { realpath } from "node:fs/promises";'],
  ['src/guards.ts', 'import { timingSafeEqual } from "node:crypto";'],
  ['src/theme-store/file-theme-store.ts', 'import { readFile } from "node:fs/promises";'],
  ['src/file-store/files.ts', 'import { readFile } from "node:fs/promises";'],
  ['src/server.ts', 'import { serve } from "@hono/node-server";'],
  ['src/main.ts', 'export const env = process.env;'],
  ['src/server.ts', 'export const version = Bun.version;'],
  ['src/main.ts', 'export const runtime = globalThis.Bun;'],
  ['src/router.ts', 'export const r = new OpenAPIHono();'],
  ['src/routes/x.ts', 'export const note = await store.get(id);'],
  ['src/routes/x.ts', 'export const h = (c) => c.req.valid("json");'],
  ['src/routes/charts.ts', 'export const h = async (c) => c.req.text();'],
  ['scripts/x.ts', 'console.log("outside src");'],
  ['src/config.test.ts', 'import { expect } from "bun:test";'],
  ['src/geography.ts', 'import { loadGeography } from "@openstudio/geography/load";'],
  ['tests/mcp/x.ts', 'import { loadGeography } from "@openstudio/geography/load";'],
])('%s: %s is allowed', (path, source) => {
  expect(pluginMessages(path, source)).toEqual([]);
});
