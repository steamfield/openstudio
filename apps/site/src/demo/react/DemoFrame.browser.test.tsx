import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { initAnalytics } from '../../lib/analytics';
import { fakeSdk } from '../../lib/analytics.test-support';
import { FixtureDemo } from '../test/fixture/FixtureDemo';
import { CAPTIONS, ENTRY } from '../test/fixture/meta';
import { holdClock } from '../test/landing-demo';
import { FAST_TIMING } from '../test/timing';

it('footer navigation spans the desk grid and seeks during play without a takeover', async () => {
  // Exercise the desktop 12-column grid, as the landing browser tests do.
  await page.viewport(1280, 900);
  const sdk = fakeSdk();
  await initAnalytics({ key: 'phc_demo_frame_test', site: 'openstudio' }, sdk.load);
  sdk.fireLoaded();
  holdClock();
  await render(<FixtureDemo label="Frame" timing={{ ...FAST_TIMING, perCharacterMs: 200 }} />);
  const root = page.getByRole('region', { name: 'Frame', exact: true });
  const navigation = root.getByRole('navigation', { name: 'Frame chapters' }).element();
  const footer = navigation.parentElement;
  if (!footer) throw new Error('Missing footer');
  expect({
    start: getComputedStyle(footer).gridColumnStart,
    end: getComputedStyle(footer).gridColumnEnd,
  }).toEqual({ start: 'span 12', end: 'span 12' });
  await expect.element(root.getByRole('button', { name: 'Play demo' })).toBeVisible();
  const play = root.getByRole('button', { name: 'Play demo' }).element();
  if (!(play instanceof HTMLElement)) throw new Error('Missing play button');
  play.focus();
  sdk.calls.length = 0;
  await userEvent.keyboard('{Enter}');
  await root.getByRole('button', { name: CAPTIONS[1], exact: true }).click();
  await expect
    .poll(() => sdk.calls)
    .toEqual([
      ['capture', 'demo_interacted', { demo: ENTRY.id, page: location.pathname, action: 'play' }],
      [
        'capture',
        'demo_interacted',
        { demo: ENTRY.id, page: location.pathname, action: 'seek', chapter: 1 },
      ],
    ]);
});
