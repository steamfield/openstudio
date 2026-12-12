import { readFileSync } from 'node:fs';

/** Historical rows pin evaluation pointers, revenue totals and native before/after context. */
export function historicalProjectText(file: string): string {
  return readFileSync(
    new URL(`../../core/src/evaluation/fixtures/${file}`, import.meta.url),
    'utf8',
  );
}
