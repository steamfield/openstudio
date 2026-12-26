import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOOK = join(import.meta.dir, 'prefer-rr.mjs');
const REPO = join(import.meta.dir, '../..');
const node = Bun.which('node');
if (!node) throw new Error('This test runs the hook with node, which is not on PATH.');

let root: string;

/** A PATH with node and, when given, an `rr` made of this shell script. */
function pathWith(name: string, rr?: string): string {
  const bin = mkdtempSync(join(root, `${name}-`));
  symlinkSync(node as string, join(bin, 'node'));
  if (rr) {
    writeFileSync(join(bin, 'rr'), `#!/bin/sh\n${rr}\n`);
    chmodSync(join(bin, 'rr'), 0o755);
  }
  return bin;
}
/** An `rr` that lists these hosts. */
const listing = (...hosts: string[]) =>
  `echo '${JSON.stringify({ data: { hosts: hosts.map((name) => ({ name })) } })}'`;

let ready: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'prefer-rr-'));
  ready = pathWith('ready', listing('m4-mini', 'mbp', 'prod', 'm1-mini', 'another'));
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
const payload = (command: string, cwd = REPO) => JSON.stringify({ cwd, tool_input: { command } });
const ALLOWED = { status: 0, stdout: '', stderr: '' };

describe('a full suite is sent to rr', () => {
  const vitest = ['rr gate', 'bun run test -- <path>'];
  const playwright = ['rr gate', 'bunx playwright test <path>'];
  const server = ['rr test-server', 'bun test <path>'];
  test.each([
    ['bun run gate', 'bun run gate', vitest],
    ['bun gate', 'bun gate', vitest],
    ['npm run test', 'npm run test', vitest],
    ['git status && bunx vitest run --project web-browser 2>&1 | tail -20', 'bunx vitest run --project web-browser', vitest],
    ['bunx --bun vitest run --bail 1 apps/web/', 'bunx --bun vitest run --bail 1 apps/web/', vitest],
    ['timeout -k 5 900 bun run test:e2e', 'bun run test:e2e', playwright],
    ['bunx playwright test --project=studio-desktop --workers 2 &', 'bunx playwright test --project=studio-desktop --workers 2', playwright],
    ['echo a & nohup npx playwright test e2e \\\n  --retries 0 --max-failures 1 > log', 'npx playwright test e2e --retries 0 --max-failures 1', playwright],
    ["bash -lc 'cd apps && cd .. && bun run test:e2e'", 'bun run test:e2e', playwright],
    ['bun run test:site', 'bun run test:site', ['rr site', 'bun test <path>']],
    ['bun run test:server', 'bun run test:server', server],
    ['bun test apps/api', 'bun test apps/api', server],
    ['cd apps/api && bun test', 'bun test', server],
    ['(cd apps/web && ls) && bun run gate', 'bun run gate', vitest],
    ['cd e2e && bun run gate', 'bun run gate', vitest],
    ['cd apps/web && bunx vitest run src', 'bunx vitest run src', vitest],
    ['cd "$(git rev-parse --show-toplevel)" && bun run gate', 'bun run gate', vitest],
    ['cd $CLAUDE_PROJECT_DIR/apps/api && bun test tests', 'bun test tests', server],
    ['bash scripts/vitest-ci-shards.sh', 'bash scripts/vitest-ci-shards.sh', ['rr vitest-ci', 'bun run test -- <path>']],
  ])('%s', (command, typed, [use, file]) => {
    expect(run(payload(command), { PATH: ready })).toEqual({
      status: 2,
      stdout: '',
      stderr: `"${typed}" is a full suite; run it on the rr hosts, not on this machine: ${use}. One test file may run here: ${file}. For a deliberate local run, prefix the command with OPENSTUDIO_LOCAL=1.\n`,
    });
  });
});

describe('anything else runs here', () => {
  test.each([
    ['a test file', 'bun run test -- apps/web/src/store/capacity.test.ts'],
    ['a test file after an option with a value', 'bunx vitest run --project web-node apps/web/src/store/capacity.test.ts'],
    ['one Playwright file', 'bunx playwright test e2e/data-grid.spec.ts'],
    ['one server test file', 'bun test apps/api/tests/routes/health.test.ts'],
    ['a test file named from its package', 'cd apps/web && bunx vitest run src/store/capacity.test.ts'],
    ['tests picked by name', "bunx vitest run --project web-browser -t 'keeps the title'"],
    ['a small project', 'bunx vitest run --project core --project=geography'],
    ['the routes suite', 'bunx playwright test -c apps/site/playwright.routes.config.ts'],
    ['a listing', 'bunx playwright test --list'],
    ['the tests that failed last', 'bunx playwright test --last-failed'],
    ['help', 'bunx vitest --help'],
    ['a run already on rr', "rr run 'bun install && bun run test && ls'"],
    ['a deliberate local run', 'OPENSTUDIO_LOCAL=1 bun run gate'],
    ['checks that are not suites', 'bun run typecheck && bun run lint'],
    ['a commit message with a suite on its own line', 'git commit -m "Speed up the gate\n\nbun run gate\n"'],
    ['a heredoc that names a suite', "cat > notes.md <<'EOF'\nbun run test\nEOF"],
    ['a comment that names a suite', 'ls # then; bun run gate'],
    ['a suite in another repository', 'cd / && bun run gate'],
    ['a suite in a directory only the shell knows', 'cd "$OTHER" && bun run gate'],
  ])('%s', (_, command) => {
    expect(run(payload(command), { PATH: ready })).toEqual(ALLOWED);
  });

  test('a suite when the session is in another repository', () => {
    expect(run(payload('bun run gate', root), { PATH: ready })).toEqual(ALLOWED);
  });
});

describe('a full suite runs here when rr cannot take it', () => {
  test('rr is not installed', () => {
    expect(run(payload('bun run gate'), { PATH: pathWith('no-rr') })).toEqual(ALLOWED);
  });

  test('rr lacks one of the hosts', () => {
    expect(run(payload('bun run gate'), { PATH: pathWith('other', listing('m4-mini')) })).toEqual(ALLOWED);
  });

  test('CI', () => {
    expect(run(payload('bun run gate'), { PATH: ready, CI: 'true' })).toEqual(ALLOWED);
  });
});

test('a suite is allowed with a note when rr is installed but fails', () => {
  const broken = pathWith('broken', 'echo "bad config" >&2; exit 1');
  expect(run(payload('bun run gate'), { PATH: broken })).toEqual({
    status: 0,
    stdout: '',
    stderr: 'prefer-rr.mjs could not run; allowing this call. Error: rr host list exited with 1: bad config\n',
  });
});

test('a payload it cannot read is allowed with a note', () => {
  const result = run('not json', { PATH: ready });
  expect(result.status).toBe(0);
  expect(result.stderr).toStartWith('prefer-rr.mjs could not run; allowing this call. SyntaxError');
});
