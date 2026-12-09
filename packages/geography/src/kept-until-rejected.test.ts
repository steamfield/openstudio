/**
 * The names index keeps each set's index once built, but forgets one whose build failed (the
 * counties table's chunk did not load), so the next call builds it again. The build here is a
 * plain function that fails once, in place of the chunk.
 */
import { describe, expect, it } from 'vitest';
import { keptUntilRejected } from './kept-until-rejected';

describe('keptUntilRejected', () => {
  it('gives every call for a key the same promise once it is built', async () => {
    let builds = 0;
    const cached = keptUntilRejected(async (key: string) => `${key} ${++builds}`);

    const first = cached('counties');
    expect(cached('counties')).toBe(first);
    expect(await first).toBe('counties 1');
    expect(await cached('states')).toBe('states 2');
    expect(builds).toBe(2);
  });

  it('does not keep a rejected build, so the next call builds again', async () => {
    let builds = 0;
    const cached = keptUntilRejected(async (key: string) => {
      builds += 1;
      if (builds === 1) throw new Error('Failed to fetch dynamically imported module.');
      return key;
    });

    const first = cached('counties');
    await expect(first).rejects.toThrow('Failed to fetch dynamically imported module.');
    const second = cached('counties');

    expect(second).not.toBe(first);
    expect(await second).toBe('counties');
    expect(cached('counties')).toBe(second);
  });
});
