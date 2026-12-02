/** Run the frozen requirements on an isolated folder and pin individual failed checks. */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { createApp } from '../src/app';
import { createFileStore } from '../src/file-store/file-store';
import { createLogger } from '../src/logging';
import { startServer } from '../src/server';

const api = resolve(import.meta.dirname, '..');
const baselinePath = join(api, 'tests/mcp/conformance-baseline.yml');
const revisions = ['2026-07-28', '2025-11-25'];

async function command(url: string, revision: string, output: string): Promise<number> {
  const child = spawn(
    join(api, 'node_modules/.bin/conformance'),
    ['server', '--url', url, '--requirements', revision, '--output-dir', output],
    { stdio: 'inherit' },
  );
  return new Promise((done, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`Conformance ${revision} stopped with ${signal}.`));
      else done(code ?? 1);
    });
  });
}

async function failedChecks(dir: string): Promise<string[]> {
  const failures = new Set<string>();
  const scenarios = await readdir(dir, { withFileTypes: true });
  if (!scenarios.length) throw new Error(`Conformance wrote no results to ${dir}.`);
  for (const entry of scenarios) {
    if (!entry.isDirectory()) continue;
    const scenario = entry.name.replace(/^server-/, '').replace(/-\d{4}-\d{2}-\d{2}T.*$/, '');
    const checks: unknown = JSON.parse(
      await readFile(join(dir, entry.name, 'checks.json'), 'utf8'),
    );
    if (!Array.isArray(checks)) throw new Error(`Invalid conformance checks in ${entry.name}.`);
    for (const check of checks) {
      if (!isPlainObject(check) || typeof check.id !== 'string' || typeof check.status !== 'string')
        throw new Error(`Invalid conformance check in ${entry.name}.`);
      if (check.status === 'FAILURE') failures.add(`${scenario}:${check.id}`);
    }
  }
  return [...failures].sort();
}

async function readBaseline(): Promise<Record<string, string[]> | undefined> {
  let source: string;
  try {
    source = await readFile(baselinePath, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
  // JSON is a YAML subset; use the standard parser and keep the baseline dependency-free.
  const value: unknown = JSON.parse(source);
  if (!isPlainObject(value)) throw new Error('Invalid conformance baseline: expected an object.');
  const baseline: Record<string, string[]> = {};
  for (const revision of revisions) {
    const entries = value[revision];
    if (
      !Array.isArray(entries) ||
      !entries.every((entry): entry is string => typeof entry === 'string')
    )
      throw new Error(`Invalid conformance baseline for ${revision}.`);
    baseline[revision] = entries;
  }
  return baseline;
}

async function main(): Promise<void> {
  const baseline = await readBaseline();
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-conformance-'));
  const store = await createFileStore(folder, { now: Date.now });
  const app = createApp({
    mode: 'local',
    folder,
    token: randomUUID(),
    version: 'conformance',
    store,
    assets: { dir: join(api, 'tests/fixtures/assets') },
    logger: createLogger('silent'),
    mcp: {
      now: Date.now,
      newId: randomUUID,
      origin: 'http://127.0.0.1',
      openChart: () => null,
      requestOpen: () => false,
      render: null,
    },
  });
  const server = await startServer(app, 0);
  const observed: Record<string, string[]> = {};
  let regression = false;
  try {
    for (const revision of revisions) {
      const output = join(folder, revision);
      process.stdout.write(`\nConformance requirements ${revision}\n`);
      const code = await command(`http://127.0.0.1:${server.port}/mcp`, revision, output);
      const failures = await failedChecks(output);
      if (code !== 0 && !failures.length)
        throw new Error(`Conformance ${revision} exited ${code} without failed checks.`);
      observed[revision] = failures;
      const expected = baseline?.[revision];
      if (expected && JSON.stringify(expected) !== JSON.stringify(failures)) {
        regression = true;
        process.stderr.write(
          `${revision}: baseline changed.\nNew: ${failures.filter((item) => !expected.includes(item)).join(', ') || '(none)'}\nResolved: ${expected.filter((item) => !failures.includes(item)).join(', ') || '(none)'}\n`,
        );
      }
      process.stdout.write(
        `${revision}: ${failures.length} failed checks${baseline ? ' compared with baseline' : ' recorded for first baseline'}.\n`,
      );
    }
    if (!baseline) {
      await writeFile(baselinePath, `${JSON.stringify(observed, null, 2)}\n`, { flag: 'wx' });
      process.stdout.write(`Baseline written to ${baselinePath}\n`);
    }
    if (regression) process.exitCode = 1;
    else process.stdout.write('Conformance baseline matched.\n');
  } finally {
    await server.close();
    await store.close();
    await rm(folder, { recursive: true, force: true });
  }
}

try {
  await main();
} catch (error) {
  process.stderr.write(
    `MCP conformance: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
