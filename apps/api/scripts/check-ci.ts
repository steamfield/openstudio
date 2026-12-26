/**
 * Refuse to release a commit that CI hasn't passed on main. The release job is one machine, and
 * the whole suite takes CI a dozen. Reads the repository, commit and token GitHub Actions sets.
 */

interface Run {
  status: string;
  conclusion: string | null;
  html_url: string;
}

async function checkCi(): Promise<void> {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_TOKEN } = process.env;
  if (!GITHUB_API_URL || !GITHUB_REPOSITORY || !GITHUB_SHA || !GITHUB_TOKEN)
    throw new Error('Set GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_SHA and GITHUB_TOKEN.');
  const query = new URLSearchParams({ head_sha: GITHUB_SHA, branch: 'main', event: 'push' });
  const response = await fetch(
    `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?${query}`,
    { headers: { authorization: `Bearer ${GITHUB_TOKEN}` } },
  );
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for the CI runs.`);
  const { workflow_runs: runs }: { workflow_runs: Run[] } = await response.json();
  if (runs.some((run) => run.conclusion === 'success')) return;
  const found = runs.map((run) => `${run.html_url} is ${run.conclusion ?? run.status}`).join(', ');
  throw new Error(
    `CI hasn't passed on main for ${GITHUB_SHA} (${found || 'no run'}). Rerun this job once it has.`,
  );
}

await checkCi().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});

export {};
