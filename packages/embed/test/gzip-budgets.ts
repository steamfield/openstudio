/**
 * Gzip budgets for the embed folder's files. OpenStudio does not optimize size yet (a
 * performance pass comes before public launch), so these only catch an accidental large jump.
 */

/**
 * Gzip bytes measured per file, keyed by the file's path without its content hash.
 * Measured on OpenChart 9.7.1: embed 770, chart 770, chart-export-gif 412, dist 20112,
 * export-gif 2031, map 406, openchart-vanilla 136, CSS 10256, simulation-worker 6466,
 * table 692, table-export 4237. Re-measured the shared renderer chunk and runtime on OpenChart 10.0.0-rc.1,
 * including validation and migration of legacy inline documents.
 */
export const MEASURED_GZIP_BYTES: Record<string, number> = {
  'embed.js': 770,
  'runtime/chart.js': 770,
  'runtime/chart-export-gif.js': 412,
  'runtime/chunk.js': 126690,
  'runtime/dist.js': 20112,
  'runtime/export-gif.js': 2031,
  'runtime/map.js': 406,
  'runtime/openchart-vanilla.js': 136,
  'runtime/openchart.css': 10256,
  // OpenChart 9.18.0 includes headless sequence preparation in the shared engine.
  // The player and controls are separate chunks in sequence downloads only.
  'runtime/runtime.js': 323725,
  'runtime/sequence.js': 10092,
  'runtime/controls.js': 960,
  'runtime/simulation-worker.js': 6466,
  'runtime/table.js': 692,
  'runtime/table-export.js': 4237,
};

const SMALL_FILE_BYTES = 10_000;
const SMALL_FILE_HEADROOM_BYTES = 2_000;
const LARGE_FILE_HEADROOM_RATIO = 0.1;

/** Drops the content hash Vite adds to a chunk name, so a changed file keeps its budget. */
export function budgetName(path: string): string {
  return path.replace(/(?:-[A-Za-z0-9_-]{8})+(?=\.js$)/, '');
}

/**
 * The most gzip bytes a file may take: its measured size plus 10%, or plus 2 kB when it is
 * under 10 kB.
 * @param measured - The file's gzip bytes when the budget was last set.
 */
export function allowedGzipBytes(measured: number): number {
  if (measured < SMALL_FILE_BYTES) return measured + SMALL_FILE_HEADROOM_BYTES;
  return measured + Math.ceil(measured * LARGE_FILE_HEADROOM_RATIO);
}
