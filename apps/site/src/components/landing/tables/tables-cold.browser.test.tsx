/** Checks a cold tables demo before any test in this file can load its renderer. */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY } from '../../../demo';
import {
  browserMatches,
  holdClock,
  holdRendererChunk,
  recordBarCaptions,
  region,
  rowsOf,
} from '../../../demo/test/landing-demo';
import { TablesDemo } from './TablesDemo';

it('waits for a cold renderer response before playing the table script', async () => {
  await page.viewport(375, 812);
  onTestFinished(() => page.viewport(1280, 900));
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  const chunk = await holdRendererChunk();
  await render(
    <section aria-label="Cold renderer">
      <TablesDemo>
        <svg role="img" aria-label="The tables still" />
      </TablesDemo>
    </section>,
  );
  const island = region('Cold renderer');
  await expect
    .poll(chunk.held, { message: 'The renderer was already loaded in this file.' })
    .toBe(true);
  await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  const recording = recordBarCaptions(island.getByRole('group', { name: 'Demo controls' }));
  onTestFinished(() => recording.stop());
  await vi.advanceTimersByTimeAsync(1500);
  expect(recording.captions()).toEqual(['']);
  expect(rowsOf(island)).toEqual([]);
  expect(island.getByRole('button', { name: 'Replay demo' }).query()).toBeNull();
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
    .element(island.getByRole('columnheader', { name: /^2024/ }))
    .toHaveAttribute('aria-sort', 'descending');
  await expect
    .element(island.getByRole('searchbox', { name: 'Search table' }))
    .toHaveValue('fossil');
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
});
