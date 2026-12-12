/** Shared record normalizer and folder cleanup state for the log file tests. */
import { expect } from 'bun:test';
import { processHarness } from '../helpers/process';

export function normalizeRecord(record: Record<string, unknown>): Record<string, unknown> {
  const normalized = { ...record };
  for (const key of ['time', 'pid', 'hostname', 'durationMs', 'requestId']) {
    if (key in normalized) {
      expect(typeof normalized[key]).toBe(
        key === 'pid' || key === 'durationMs' ? 'number' : 'string',
      );
      normalized[key] = `<${key}>`;
    }
  }
  return normalized;
}

export const folders: string[] = [];

export const processes = processHarness();
