/**
 * Chapter and analytics helpers for the demo pointer player's browser tests: the checkpoint and chapter fixtures,
 * the status and connection readers, and the fake analytics SDK the chaptered demos report to.
 */

import { expect, vi } from 'vitest';
import type { Locator } from 'vitest/browser';
import { initAnalytics } from '../../lib/analytics';
import { fakeSdk } from '../../lib/analytics.test-support';
import { loadMotionTools } from '../../scripts/motion/register';
import { chapter, click, type DemoCheckpoint, type DemoPlayer, type DemoStatus, paste } from '..';
import { type IslandState, START } from './demo-pointer.test-support';

export const MIDDLE: IslandState = {
  ...START,
  chartType: 'Grouped column',
  title: 'Middle',
  draft: 'Middle',
};

export const FINAL: IslandState = {
  ...MIDDLE,
  title: 'Final',
  draft: 'Final',
  saved: 'Saved demo.png',
};

export const CHECKPOINTS: DemoCheckpoint[] = [
  START,
  { ...START, chartType: 'Grouped column' },
  MIDDLE,
].map((ui) => ({ calls: [], ui }));

export const CHAPTERS = [
  chapter('Choose the chart', [click({ role: 'button', name: 'Grouped column' })], CHECKPOINTS[0]),
  chapter('Paste the title', [paste({ role: 'textbox', name: 'Title' }, 'Middle')], CHECKPOINTS[1]),
  chapter(
    'Finish the chart',
    [
      paste({ role: 'textbox', name: 'Title' }, 'Final'),
      click({ role: 'button', name: 'Download PNG' }),
    ],
    CHECKPOINTS[2],
  ),
];

export function status(region: Locator, value: DemoStatus) {
  return expect.element(region.getByText(`Status: ${value}`, { exact: true })).toBeVisible();
}

/** Exposes the hook's public controls to tests. */
export function connection() {
  let current: DemoPlayer | undefined;
  return {
    connect(player: DemoPlayer) {
      current = player;
    },
    get player() {
      if (!current) throw new Error('The fixture has not rendered');
      return current;
    },
  };
}

export async function motionReady(region: Locator) {
  await loadMotionTools();
  await status(region, 'ready');
}

let sdkForDemos: ReturnType<typeof fakeSdk> | undefined;

export async function captureDemos() {
  if (!sdkForDemos) {
    sdkForDemos = fakeSdk();
    await initAnalytics({ key: 'phc_demo_test', site: 'openstudio' }, sdkForDemos.load);
    sdkForDemos.fireLoaded();
  }
  sdkForDemos.calls.length = 0;
  return sdkForDemos;
}

export function captured(id: string, actions: (string | { seek: number })[]) {
  return actions.map((action) => [
    'capture',
    'demo_interacted',
    {
      demo: id,
      page: location.pathname,
      action: typeof action === 'string' ? action : 'seek',
      ...(typeof action === 'string' ? {} : { chapter: action.seek }),
    },
  ]);
}

export async function advanceTimersAndFrame(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await new Promise(requestAnimationFrame);
}
