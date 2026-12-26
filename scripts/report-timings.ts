/**
 * Reports the wall-clock numbers the tests used to assert, and never gates on them:
 *
 *   bun run report:timings
 *
 * The listing of 200 one-megabyte charts and the 20,000 by 30 data grid flick print a
 * `TIMING <id> <json>` line each when they run. This script runs those two tests, reads the
 * lines and prints a table, as the bundle size report does for the embed. A test that fails
 * its functional assertions still fails the script, since then nothing was measured.
 */
import { spawnSync } from 'node:child_process';

/** The numbers one measured test printed, by metric name (the unit is in the name). */
export interface TimingReport {
  readonly id: string;
  readonly metrics: Readonly<Record<string, number>>;
}

const TIMING_LINE = /^TIMING (\S+) (\{.*\})$/;

/**
 * Reads the `TIMING <id> <json>` lines out of a test run's output; other lines are ignored.
 * @throws {SyntaxError} When a timing line's JSON is malformed.
 */
export function parseTimings(output: string): TimingReport[] {
  return output.split('\n').flatMap((line) => {
    const match = TIMING_LINE.exec(line.trim());
    if (!match) return [];
    return [{ id: match[1], metrics: JSON.parse(match[2]) as Record<string, number> }];
  });
}

/** One row per metric, as `id  metric  value`, with the columns padded to line up. */
export function formatTimings(reports: readonly TimingReport[]): string {
  const rows = reports.flatMap(({ id, metrics }) =>
    Object.entries(metrics).map(([metric, value]) => [id, metric, value.toFixed(1)]),
  );
  const widths = [0, 1, 2].map((column) => Math.max(...rows.map((row) => row[column].length)));
  return rows.map((row) => row.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd()).join('\n');
}

/**
 * Checks that every expected id printed a timing line, so a renamed test or a quiet reporter
 * fails the report instead of printing an empty table.
 * @throws {Error} Naming the ids no line was found for.
 */
export function requireTimings(
  reports: readonly TimingReport[],
  expected: readonly string[],
): TimingReport[] {
  const missing = expected.filter((id) => !reports.some((report) => report.id === id));
  if (missing.length > 0) throw new Error(`No TIMING line for ${missing.join(', ')}`);
  return [...reports];
}

/**
 * Checks that the grid was measured at the size the report is for, since the test opens a
 * smaller one unless told otherwise and its frame rate would look like an improvement.
 * @throws {Error} Naming the size that was measured.
 */
export function requireGridRows(reports: readonly TimingReport[], rows: number): void {
  const measured = reports.find(({ id }) => id === 'data-grid-flick')?.metrics.rows;
  if (measured !== rows) throw new Error(`data-grid-flick measured ${measured} rows, not ${rows}`);
}

/** The ids the measured runs print, in report order. */
const EXPECTED_IDS = ['store-list-200-charts', 'data-grid-flick'] as const;

/** The data grid's size for the report; in the gate `e2e/data-grid.spec.ts` opens a smaller one. */
const GRID_ROWS = 20_000;

/** The commands that print timing lines. Playwright builds the app itself through its web server. */
const MEASURED_RUNS: readonly (readonly string[])[] = [
  // Vitest hides a passing test's console output unless told otherwise.
  [
    'bunx',
    'vitest',
    'run',
    '--project',
    'web-node',
    '--silent=false',
    'apps/web/src/store/capacity.test.ts',
  ],
  ['bunx', 'playwright', 'test', 'e2e/data-grid.spec.ts', '--project', 'studio-desktop'],
];

/** Runs one measured command and returns what it printed. @throws When it exits non-zero. */
function outputOf([command, ...args]: readonly string[]): string {
  const run = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, DATA_GRID_ROWS: String(GRID_ROWS) },
  });
  const output = `${run.stdout}${run.stderr}`;
  if (run.status !== 0) {
    throw new Error(`${[command, ...args].join(' ')} exited with ${run.status}:\n${output}`);
  }
  return output;
}

if (import.meta.main) {
  const reports = MEASURED_RUNS.flatMap((run) => parseTimings(outputOf(run)));
  requireTimings(reports, EXPECTED_IDS);
  requireGridRows(reports, GRID_ROWS);
  console.log(formatTimings(reports));
}
