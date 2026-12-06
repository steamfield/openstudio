import type { DemoTiming } from '../player/script';

/** Fast playback, with room for real redraws even under a held timeout clock. */
export const FAST_TIMING: DemoTiming = {
  moveMs: 30,
  pressMs: 10,
  perCharacterMs: 5,
  chapterHoldMs: 30,
  settleTimeoutMs: 600_000,
};
