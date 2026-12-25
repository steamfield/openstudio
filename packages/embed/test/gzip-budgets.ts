/**
 * Gzip budgets for the embed folder's files. OpenStudio does not optimize size yet (a
 * performance pass comes before public launch), so these only catch an accidental large jump.
 */

/**
 * Gzip bytes measured per name, keyed by the file's path without its content hash. OpenChart's
 * shared code builds to several `chunk-*.js` files whose number changes between its releases,
 * so files that share a name share one budget.
 * Measured on OpenChart 10.0.0-rc.4, which moved the chart, map and table renderers out of one
 * shared chunk and into their own files. The folder is 554 kB, against 530 kB on rc.3.
 */
export const MEASURED_GZIP_BYTES: Record<string, number> = {
  'embed.js': 774,
  'runtime/chart.js': 65894,
  'runtime/chart-export-gif.js': 421,
  'runtime/chunk.js': 41899,
  'runtime/dist.js': 8602,
  'runtime/export-gif.js': 2275,
  'runtime/map.js': 28602,
  'runtime/openchart-vanilla.js': 136,
  'runtime/openchart.css': 11044,
  'runtime/rolldown-runtime.js': 197,
  'runtime/runtime.js': 355579,
  // The player and controls are separate chunks in sequence downloads only.
  'runtime/sequence.js': 10529,
  'runtime/controls.js': 1860,
  'runtime/simulation-worker.js': 6479,
  'runtime/table.js': 11486,
  'runtime/table-export.js': 8402,
};

const SMALL_FILE_BYTES = 10_000;
const SMALL_FILE_HEADROOM_BYTES = 2_000;
const LARGE_FILE_HEADROOM_RATIO = 0.1;

/** Drops the content hash Vite adds to a chunk name, so a changed file keeps its budget. */
export function budgetName(path: string): string {
  return path.replace(/(?:-[A-Za-z0-9_-]{8})+(?=\.js$)/, '');
}

/**
 * The most gzip bytes the files under one name may take: their measured size plus 10%, or plus
 * 2 kB when it is under 10 kB.
 * @param measured - Their gzip bytes when the budget was last set.
 */
export function allowedGzipBytes(measured: number): number {
  if (measured < SMALL_FILE_BYTES) return measured + SMALL_FILE_HEADROOM_BYTES;
  return measured + Math.ceil(measured * LARGE_FILE_HEADROOM_RATIO);
}
