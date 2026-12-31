/** Checks reset and Replay against a real table whose renderer response is still pending. */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY } from '../../../demo';
import { whenInViewport } from '../../../demo/test/demo-pointer.test-support';
import {
  browserMatches,
  holdClock,
  holdRendererChunk,
  recordBarCaptions,
  region,
  rowsOf,
} from '../../../demo/test/landing-demo';
import { TablesDemo } from './TablesDemo';

it('Replay waits for the latest reset while the cold table renderer is loading', async () => {
  await page.viewport(375, 812);
  onTestFinished(() => page.viewport(1280, 900));
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  const chunk = await holdRendererChunk();
  await render(
    <section aria-label="Pending replay">
      <TablesDemo>
        <svg role="img" aria-label="The tables still" />
      </TablesDemo>
    </section>,
  );
  const island = region('Pending replay');
  await expect
    .poll(chunk.held, { message: 'The renderer was already loaded in this file.' })
    .toBe(true);
  await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  // Pause also shows before the demo is seen in view. Resizing then would start its first play instead of ending it.
  await whenInViewport(island.element(), true);
  await vi.advanceTimersByTimeAsync(1000);
  await expect.element(island.getByRole('img', { name: 'The tables still' })).toBeVisible();
  // Disposing the playing controller asks for the end state while its start draw is pending.
  await page.viewport(1280, 900);
  await expect.element(island.getByRole('button', { name: 'Replay demo' })).toBeVisible();
  island.getByRole('button', { name: 'Replay demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  await page.viewport(375, 812);
  await expect.element(island.getByRole('button', { name: 'Replay demo' })).toBeVisible();
  island.getByRole('button', { name: 'Replay demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  const recording = recordBarCaptions(island.getByRole('group', { name: 'Demo controls' }));
  onTestFinished(() => recording.stop());
  await vi.advanceTimersByTimeAsync(1000);
  expect(recording.captions()).toEqual(['']);
  expect(island.getByRole('searchbox', { name: 'Search table' }).query()).toBeNull();
  expect(island.getByRole('button', { name: 'Pause demo' }).query()).not.toBeNull();
  await chunk.release();
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(25);
      return island.getByRole('button', { name: 'Replay demo' }).query() !== null;
    })
    .toBe(true);
  expect(rowsOf(island)).toEqual([
    ['Oil', 'Fossil', '33.9', '31.5', '−2.4'],
    ['Coal', 'Fossil', '28.9', '26.2', '−2.7'],
    ['Gas', 'Fossil', '23.0', '23.6', '+0.6'],
  ]);
  await expect
    .element(island.getByRole('searchbox', { name: 'Search table' }))
    .toHaveValue('fossil');
  await expect
    .element(island.getByRole('columnheader', { name: /^2024/ }))
    .toHaveAttribute('aria-sort', 'descending');
  expect(recording.captions()).toEqual([
    '',
    'Search',
    'Search f',
    'Search fo',
    'Search fos',
    'Search foss',
    'Search fossi',
    'Search fossil',
    'Sort by 2024',
    '',
  ]);
  await expect
    .element(island.getByRole('img', { name: 'The tables still' }))
    .not.toBeInTheDocument();
});
