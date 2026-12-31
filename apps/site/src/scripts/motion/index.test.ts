/**
 * `withMotion` under each motion preference, and when GSAP fails to load. The
 * preference is a browser global, so `matchMedia` is faked with a query list
 * whose `matches` can flip; GSAP runs for real unless a test makes its module fail to load.
 */
import { afterAll, afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { withMotion } from './index';
import { loadMotionTools } from './register';

type Listener = (event: { matches: boolean; media: string }) => void;

/** A fake media preference: every query list it hands out follows `reduce`, and `flip` notifies them. */
function fakeMotionPreference(reduce: boolean) {
  const lists: { media: string; listeners: Set<Listener> }[] = [];
  let reduced = reduce;
  const matchesFor = (query: string) =>
    query.includes('no-preference') ? !reduced : query.includes('reduce') ? reduced : false;
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => {
      const entry = { media: query, listeners: new Set<Listener>() };
      lists.push(entry);
      return {
        get matches() {
          return matchesFor(query);
        },
        media: query,
        addEventListener: (_: string, listener: Listener) => entry.listeners.add(listener),
        removeEventListener: (_: string, listener: Listener) => entry.listeners.delete(listener),
        addListener: (listener: Listener) => entry.listeners.add(listener),
        removeListener: (listener: Listener) => entry.listeners.delete(listener),
      };
    }),
  );
  return {
    flip(toReduce: boolean) {
      reduced = toReduce;
      for (const { media, listeners } of lists) {
        for (const listener of [...listeners]) listener({ matches: matchesFor(media), media });
      }
    },
  };
}

/** A fresh `withMotion` that hasn't loaded GSAP, with GSAP's own module replaced by `gsap`. */
async function withMotionOver(gsap: Parameters<typeof vi.doMock>[1]) {
  vi.resetModules();
  vi.doMock('gsap', gsap);
  onTestFinished(() => {
    vi.doUnmock('gsap');
  });
  return (await import('./index')).withMotion;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ScrollTrigger keeps a 250ms interval that calls requestAnimationFrame; left running it can
// fire after the test environment is torn down and fail the whole run.
afterAll(async () => {
  const { ScrollTrigger } = await import('gsap/ScrollTrigger');
  ScrollTrigger.disable();
});

describe('withMotion', () => {
  it('never loads GSAP or runs setup when the reader prefers reduced motion', async () => {
    let loads = 0;
    const freshWithMotion = await withMotionOver(async (importOriginal) => {
      loads += 1;
      return importOriginal<typeof import('gsap')>();
    });
    fakeMotionPreference(true);
    const setup = vi.fn();
    const teardown = freshWithMotion('the test section', setup);
    await vi.dynamicImportSettled();
    expect(loads).toBe(0);
    expect(setup).not.toHaveBeenCalled();
    expect(teardown).not.toThrow();

    // The same call loads it for everyone else, so the count above could have moved.
    fakeMotionPreference(false);
    freshWithMotion('the test section', setup);
    await expect.poll(() => setup).toHaveBeenCalledTimes(1);
    expect(loads).toBe(1);
  });

  it('hands setup registered GSAP tools, and the teardown reverts what setup made', async () => {
    fakeMotionPreference(false);
    const target = document.createElement('div');
    let cleaned = false;
    const teardown = withMotion('the test section', ({ gsap, ScrollTrigger, Flip, Draggable }) => {
      expect([ScrollTrigger, Flip, Draggable].every(Boolean)).toBe(true);
      gsap.set(target, { x: 40 });
      return () => {
        cleaned = true;
      };
    });
    await expect.poll(() => target.style.transform).toContain('40px');
    teardown();
    expect(cleaned).toBe(true);
    expect(target.style.transform).not.toContain('40px');
  });

  it('never runs setup when torn down before GSAP has loaded', async () => {
    fakeMotionPreference(false);
    const setup = vi.fn();
    withMotion('the test section', setup)();
    // Every caller shares one load, so this waits for the one above.
    await loadMotionTools();
    await Promise.resolve();
    expect(setup).not.toHaveBeenCalled();
  });

  it("reverts setup's work when the reader turns on reduced motion later", async () => {
    const preference = fakeMotionPreference(false);
    const target = document.createElement('div');
    let cleaned = false;
    withMotion('the test section', ({ gsap }) => {
      gsap.set(target, { x: 40 });
      return () => {
        cleaned = true;
      };
    });
    await expect.poll(() => target.style.transform).toContain('40px');
    preference.flip(true);
    await expect.poll(() => cleaned).toBe(true);
    expect(target.style.transform).not.toContain('40px');
  });

  it('logs one error naming the section when GSAP fails to load, and a later call tries again', async () => {
    fakeMotionPreference(false);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const freshWithMotion = await withMotionOver(() => {
      throw new Error('chunk failed to load');
    });
    const setup = vi.fn();
    freshWithMotion('the hero desk', setup);
    await expect.poll(() => error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toBe(
      'withMotion: GSAP failed to load, so the hero desk shows its final state without motion.',
    );
    expect(setup).not.toHaveBeenCalled();

    vi.doUnmock('gsap');
    const retried = vi.fn();
    freshWithMotion('the hero desk', retried);
    await expect.poll(() => retried).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
  });
});
