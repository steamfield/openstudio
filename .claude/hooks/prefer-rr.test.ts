import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOOK = join(import.meta.dir, 'prefer-rr.mjs');
const node = Bun.which('node');
if (!node) throw new Error('This test runs the hook with node, which is not on PATH.');

let root: string;

/** A PATH with node and, when given, an `rr` that prints these hosts. */
function pathWith(name: string, hosts?: readonly string[]): string {
  const bin = mkdtempSync(join(root, `${name}-`));
  symlinkSync(node as string, join(bin, 'node'));
  if (hosts) {
    const listing = JSON.stringify({ data: { hosts: hosts.map((host) => ({ name: host })) } });
    writeFileSync(join(bin, 'rr'), `#!/bin/sh\necho '${listing}'\n`);
    chmodSync(join(bin, 'rr'), 0o755);
  }
  return bin;
}

let ready: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'prefer-rr-'));
  ready = pathWith('ready', ['m4-mini', 'mbp', 'prod', 'm1-mini', 'another']);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Runs the hook on a payload; `status` 2 blocks the call and 0 allows it. */
function run(payload: string, env: Record<string, string>) {
  const hook = Bun.spawnSync([node as string, HOOK], {
    stdin: Buffer.from(payload),
    stdout: 'pipe',
    stderr: 'pipe',
    env,
  });
  return { status: hook.exitCode, stdout: hook.stdout.toString(), stderr: hook.stderr.toString() };
}
const payload = (command: string) => JSON.stringify({ tool_input: { command } });
const ALLOWED = { status: 0, stdout: '', stderr: '' };

describe('a full suite is sent to rr', () => {
  test.each([
    ['bun run gate', 'bun run gate', 'rr gate'],
    ['bun run test', 'bun run test', 'rr gate'],
    ['git status && bunx vitest run --project web-browser 2>&1 | tail -20', 'bunx vitest run --project web-browser', 'rr gate'],
    ['timeout 900 bun run test:e2e', 'bun run test:e2e', 'rr gate'],
    ['bunx playwright test --project=studio-desktop --workers 2 &', 'bunx playwright test --project=studio-desktop --workers 2', 'rr gate'],
    ['bun run test:site', 'bun run test:site', 'rr site'],
    ['bun run test:server', 'bun run test:server', 'rr test-server'],
    ['bash scripts/vitest-ci-shards.sh', 'bash scripts/vitest-ci-shards.sh', 'rr vitest-ci'],
  ])('%s', (command, typed, use) => {
    expect(run(payload(command), { PATH: ready })).toEqual({
      status: 2,
      stdout: '',
      stderr: `"${typed}" is a full suite; run it on the rr hosts, not on this machine: ${use}. For one test file, run rr run "bun install --frozen-lockfile && bun run test -- <path>", or name the file here. For a deliberate local run, prefix the command with OPENSTUDIO_LOCAL=1.\n`,
    });
  });
});

describe('anything else runs here', () => {
  test.each([
    ['a test file', 'bun run test -- apps/web/src/store/capacity.test.ts'],
    ['a test file after an option with a value', 'bunx vitest run --project web-node apps/web/src/store/capacity.test.ts'],
    ['one Playwright file', 'bunx playwright test e2e/data-grid.spec.ts'],
    ['tests picked by name', "bunx vitest run --project core -t 'keeps the title'"],
    ['a run already on rr', 'rr run "bun run test"'],
    ['a deliberate local run', 'OPENSTUDIO_LOCAL=1 bun run gate'],
    ['checks that are not suites', 'bun run typecheck && bun run lint'],
    ['a commit message that names a suite', 'git commit -m "Speed up bun run test"'],
    ['a heredoc that names a suite', "cat > notes.md <<'EOF'\nbun run test\nEOF"],
  ])('%s', (_, command) => {
    expect(run(payload(command), { PATH: ready })).toEqual(ALLOWED);
  });
});

describe('a full suite runs here when rr cannot take it', () => {
  test('rr is not installed', () => {
    expect(run(payload('bun run gate'), { PATH: pathWith('no-rr') })).toEqual(ALLOWED);
  });

  test('rr lacks one of the hosts', () => {
    expect(run(payload('bun run gate'), { PATH: pathWith('other', ['m4-mini']) })).toEqual(ALLOWED);
  });

  test('CI', () => {
    expect(run(payload('bun run gate'), { PATH: ready, CI: 'true' })).toEqual(ALLOWED);
  });
});

test('a payload it cannot read is allowed with a note', () => {
  const result = run('not json', { PATH: ready });
  expect(result.status).toBe(0);
  expect(result.stderr).toStartWith('prefer-rr.mjs could not run; allowing this call. SyntaxError');
});
