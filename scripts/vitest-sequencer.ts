/**
 * Shards Vitest by recorded duration instead of by file count.
 *
 * CI runs twelve shards as independent jobs, each calling `shard()` with every project's files.
 * Each job sorts its input by project name and path before packing, so all jobs compute the
 * same partition. Files are packed longest first into the lightest shard, using the times in
 * `vitest-durations.json` (refreshed by `refresh-vitest-durations.ts`). Ordering within a
 * shard, and every run without `--shard`, stay Vitest's own.
 */
import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestSpecification } from 'vitest/node';
import { BaseSequencer } from 'vitest/node';

/** Recorded per-file test time in milliseconds, by project name, then repo-relative path. */
export type RecordedDurations = Record<string, Record<string, number>>;

/** The parts of a `TestSpecification` that decide its shard. */
export interface ShardableSpec {
  readonly project: { readonly name: string };
  readonly moduleId: string;
  readonly pool: string;
}

/** Vitest's `--shard=index/count`, with `index` counted from 1. */
export interface ShardSelection {
  readonly index: number;
  readonly count: number;
}

/** The time given to a file when its project has no recorded file to take a median from. */
export const DEFAULT_DURATION_MS = 1_000;

/** Where the checked-in durations live, beside this file. */
export const DURATIONS_PATH = fileURLToPath(new URL('./vitest-durations.json', import.meta.url));

/** A spec with the stable key it is ordered by and the time it is expected to take. */
interface WeightedSpec<S> {
  readonly spec: S;
  readonly project: string;
  readonly path: string;
  readonly durationMs: number;
}

/**
 * Reads the durations file. A missing file means no records, so every file gets the same
 * default time and the shards come out even by count.
 *
 * @throws {Error} When the file exists but can't be read or isn't valid durations JSON.
 */
export function loadDurations(path: string): RecordedDurations {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error(`Couldn't read the Vitest durations file ${path}.`, { cause: error });
  }
  return parseDurations(text, path);
}

/**
 * Parses durations JSON, checking it is `{ project: { path: milliseconds } }`.
 *
 * @throws {Error} When the text isn't JSON of that shape, naming `source` and the bad entry.
 */
export function parseDurations(text: string, source: string): RecordedDurations {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} isn't valid JSON. Rebuild it with refresh-vitest-durations.ts.`, {
      cause: error,
    });
  }
  if (!isPlainObject(parsed)) throw new Error(`${source} must map project names to files.`);
  for (const [project, files] of Object.entries(parsed)) {
    if (!isPlainObject(files)) throw new Error(`${source}: "${project}" must map paths to ms.`);
    for (const [path, ms] of Object.entries(files)) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) {
        throw new Error(`${source}: "${project}" ${path} is ${JSON.stringify(ms)}, not ms.`);
      }
    }
  }
  return parsed as RecordedDurations;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Splits `specs` into `count` shards of about equal recorded time. The result depends only on
 * the set of specs, not the order they arrive in. A file with no record takes the median of
 * its project's recorded files; records for files not in `specs` are ignored.
 *
 * @param root - The directory paths in `durations` are relative to.
 * @returns `count` shards, each in project-then-path order; some are empty when there are
 *   fewer specs than shards.
 */
export function partitionByDuration<S extends ShardableSpec>(
  specs: readonly S[],
  durations: RecordedDurations,
  root: string,
  count: number,
): S[][] {
  const weighted = weighSpecs(specs, durations, root).sort(compareStableKey);
  const longestFirst = [...weighted].sort((a, b) => b.durationMs - a.durationMs);
  const shards: WeightedSpec<S>[][] = Array.from({ length: count }, () => []);
  const totals = new Array<number>(count).fill(0);
  for (const item of longestFirst) {
    const lightest = totals.indexOf(Math.min(...totals));
    shards[lightest].push(item);
    // Only shard 1 of 12 runs the editor on development React. Its browser files took
    // 16% more than their previous weights in the closeout run. All jobs must apply
    // the same estimate, even those without VITEST_REACT_DEV.
    const development = count === 12 && lightest === 0 && item.project === 'web-browser (chromium)';
    totals[lightest] += item.durationMs * (development ? 1.15 : 1);
  }
  return shards.map((shard) => shard.sort(compareStableKey).map((item) => item.spec));
}

/** Pairs each spec with its stable key and its recorded or estimated duration. */
function weighSpecs<S extends ShardableSpec>(
  specs: readonly S[],
  durations: RecordedDurations,
  root: string,
): WeightedSpec<S>[] {
  const keyed = specs.map((spec) => ({
    spec,
    project: spec.project.name,
    path: relative(root, spec.moduleId).split(sep).join('/'),
  }));
  const recorded = (project: string, path: string) => durations[project]?.[path];
  const medians = medianByProject(
    keyed.flatMap(({ project, path }) => {
      const ms = recorded(project, path);
      return ms === undefined ? [] : [{ project, ms }];
    }),
  );
  return keyed.map((item) => ({
    ...item,
    durationMs:
      recorded(item.project, item.path) ?? medians.get(item.project) ?? DEFAULT_DURATION_MS,
  }));
}

/** The median recorded time of each project that has at least one record. */
function medianByProject(records: readonly { project: string; ms: number }[]): Map<string, number> {
  const byProject = Map.groupBy(records, (record) => record.project);
  return new Map(
    [...byProject].map(([project, entries]) => {
      const sorted = entries.map((entry) => entry.ms).sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
      return [project, median];
    }),
  );
}

// Plain code-unit comparison: `localeCompare` depends on the host's locale, and every CI job
// must order the files identically.
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareStableKey<S extends ShardableSpec>(a: WeightedSpec<S>, b: WeightedSpec<S>): number {
  return (
    compareText(a.project, b.project) ||
    compareText(a.path, b.path) ||
    compareText(a.spec.pool, b.spec.pool)
  );
}

/**
 * Selects one process's files after the CI split, so the two passes reproduce the same shard.
 * @throws {Error} When the runner requests an unknown pass.
 */
export function filesForPass<S extends ShardableSpec>(files: S[], pass: string | undefined): S[] {
  if (pass === undefined) return files;
  if (pass !== 'editor' && pass !== 'rest') throw new Error(`Unknown Vitest pass: ${pass}`);
  const editor = pass === 'editor';
  return files.filter((file) => (file.project.name === 'web-browser (chromium)') === editor);
}

/**
 * Vitest's sequencer with duration-balanced shards. Set it as `test.sequence.sequencer` in the
 * root config; `sort()` is `BaseSequencer`'s.
 *
 * @throws {Error} From `shard()` for unreadable or malformed durations or an unknown runner pass.
 */
export class DurationSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { shard, root } = this.ctx.config;
    // Vitest calls shard() only with --shard set; without it every file runs.
    if (!shard) return files;
    const shards = partitionByDuration(files, loadDurations(DURATIONS_PATH), root, shard.count);
    return filesForPass(shards[shard.index - 1], process.env.OPENSTUDIO_VITEST_PASS);
  }
}
