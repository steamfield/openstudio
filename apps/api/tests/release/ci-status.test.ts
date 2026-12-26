/** The release job's check that CI passed, against a stub of GitHub's API. */
import { afterEach, expect, test } from 'bun:test';
import { resolve } from 'node:path';

const script = resolve(import.meta.dirname, '../../scripts/check-ci.ts');
const RUNS =
  '/repos/desk/studio/actions/workflows/ci.yml/runs?head_sha=abc123&branch=main&event=push';
let stop = () => {};
afterEach(() => stop());

/** Runs the script while GitHub lists these runs for the commit, and nothing for anything else. */
async function check(runs: { status: string; conclusion: string | null }[]) {
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      const { pathname, search } = new URL(request.url);
      if (request.headers.get('authorization') !== 'Bearer test-token')
        return new Response(null, { status: 401 });
      const listed = pathname + search === RUNS ? runs : [];
      return Response.json({
        workflow_runs: listed.map((run, index) => ({ ...run, html_url: `https://ci/${index}` })),
      });
    },
  });
  stop = () => server.stop(true);
  const child = Bun.spawn([process.execPath, script], {
    env: {
      GITHUB_API_URL: `http://127.0.0.1:${server.port}`,
      GITHUB_REPOSITORY: 'desk/studio',
      GITHUB_SHA: 'abc123',
      GITHUB_TOKEN: 'test-token',
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { status: await child.exited, stdout, stderr };
}

const refused = (found: string) => ({
  status: 1,
  stdout: '',
  stderr: `CI hasn't passed on main for abc123 (${found}). Rerun this job once it has.\n`,
});

test('a commit whose CI passed is released, even after an earlier failed run', async () => {
  const runs = [
    { status: 'completed', conclusion: 'failure' },
    { status: 'completed', conclusion: 'success' },
  ];
  expect(await check(runs)).toEqual({ status: 0, stdout: '', stderr: '' });
});

test('a commit whose CI is still running or failed is refused, naming each run', async () => {
  const runs = [
    { status: 'in_progress', conclusion: null },
    { status: 'completed', conclusion: 'failure' },
  ];
  expect(await check(runs)).toEqual(
    refused('https://ci/0 is in_progress, https://ci/1 is failure'),
  );
});

test('a commit CI never saw on main is refused', async () => {
  expect(await check([])).toEqual(refused('no run'));
});
