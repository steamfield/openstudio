/**
 * Rebuilds `scripts/vitest-durations.json` from Vitest JSON reports, one per shard as CI
 * uploads them (the `vitest-report-*` artifacts):
 *
 *   bun scripts/refresh-vitest-durations.ts reports/vitest-shard-*.json
 *
 * A JSON report names files by absolute path on the machine that ran it, and not by project,
 * so the script lists this checkout's test files with `vitest list` and matches each reported
 * file to a listed one by its repo-relative path. Report entries for files the suite no
 * longer has are dropped.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { DURATIONS_PATH, type RecordedDurations } from './vitest-sequencer';

/** One file's entry in a Vitest JSON report: its absolute path and when its tests ran. */
export interface ReportedFile {
  readonly name: string;
  readonly startTime: number;
  readonly endTime: number;
}

/**
 * Per-file durations from the reports, keyed as the sequencer reads them. When a file is in
 * more than one report, the last one wins. A file whose report spans no time (it failed to
 * import, or every test was skipped) is left out, so the sequencer times it at its project's
 * median instead of treating it as free.
 *
 * @param projectByPath - Each of the suite's test files, by repo-relative path, to its project.
 */
export function durationsFromReports(
  reports: readonly (readonly ReportedFile[])[],
  projectByPath: ReadonlyMap<string, string>,
): RecordedDurations {
  const durations: RecordedDurations = {};
  for (const file of reports.flat()) {
    const path = suitePathOf(file.name, projectByPath);
    if (path === undefined) continue;
    const ms = Math.round(file.endTime - file.startTime);
    if (ms <= 0) continue;
    const project = projectByPath.get(path)!;
    durations[project] ??= {};
    durations[project][path] = ms;
  }
  return sortedDurations(durations);
}

/** The longest trailing part of an absolute path that is one of the suite's repo paths. */
function suitePathOf(absolutePath: string, suitePaths: ReadonlyMap<string, string>) {
  const segments = absolutePath.split(/[\\/]/);
  for (let start = 0; start < segments.length; start++) {
    const candidate = segments.slice(start).join('/');
    if (suitePaths.has(candidate)) return candidate;
  }
  return undefined;
}

/** The same durations with projects and paths in sorted order, so refreshes diff cleanly. */
function sortedDurations(durations: RecordedDurations): RecordedDurations {
  return Object.fromEntries(
    Object.keys(durations)
      .sort()
      .map((project) => [
        project,
        Object.fromEntries(Object.entries(durations[project]).sort(([a], [b]) => (a < b ? -1 : 1))),
      ]),
  );
}

/**
 * The file entries of one Vitest JSON report.
 *
 * @throws {Error} When the text isn't a Vitest JSON report, naming `source`.
 */
export function parseReport(text: string, source: string): ReportedFile[] {
  let report: unknown;
  try {
    report = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} isn't valid JSON.`, { cause: error });
  }
  const results = (report as { testResults?: unknown })?.testResults;
  if (!Array.isArray(results) || !results.every(isReportedFile)) {
    throw new Error(`${source} isn't a Vitest JSON report (run Vitest with --reporter=json).`);
  }
  return results;
}

function isReportedFile(value: unknown): value is ReportedFile {
  const file = value as Partial<ReportedFile> | null;
  return (
    typeof file?.name === 'string' &&
    typeof file.startTime === 'number' &&
    typeof file.endTime === 'number'
  );
}

/**
 * Each of the suite's test files by repo-relative path, to its project, from `vitest list`.
 *
 * @throws {Error} When `vitest list` fails; its output is on the console.
 */
function listProjects(root: string): Map<string, string> {
  const scratch = mkdtempSync(join(tmpdir(), 'vitest-list-'));
  try {
    const listing = join(scratch, 'files.json');
    execFileSync('bunx', ['vitest', 'list', '--filesOnly', `--json=${listing}`], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    const files = JSON.parse(readFileSync(listing, 'utf8')) as {
      file: string;
      projectName: string;
    }[];
    return new Map(
      files.map((entry) => [relative(root, entry.file).split(sep).join('/'), entry.projectName]),
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * Rewrites the durations file from the reports named on the command line.
 *
 * @returns The process exit status: 1 when no report is named or none of its files are in
 *   the suite, so the old durations are kept.
 */
function refreshDurations(reportPaths: readonly string[]): number {
  if (reportPaths.length === 0) {
    console.error('Usage: bun scripts/refresh-vitest-durations.ts <vitest-report.json>...');
    return 1;
  }
  const root = resolve(import.meta.dirname, '..');
  const reports = reportPaths.map((path) => parseReport(readFileSync(path, 'utf8'), path));
  const durations = durationsFromReports(reports, listProjects(root));
  const fileCount = Object.values(durations).reduce(
    (sum, files) => sum + Object.keys(files).length,
    0,
  );
  // Writing an empty file would silently turn balancing off, so refuse instead.
  if (fileCount === 0) {
    console.error(
      `None of the files in ${reportPaths.join(', ')} are in this suite; kept the old durations.`,
    );
    return 1;
  }
  writeFileSync(DURATIONS_PATH, `${JSON.stringify(durations, null, 2)}\n`);
  console.log(`Wrote ${fileCount} file durations to ${relative(root, DURATIONS_PATH)}.`);
  return 0;
}

if (import.meta.main) {
  process.exitCode = refreshDurations(process.argv.slice(2));
}
