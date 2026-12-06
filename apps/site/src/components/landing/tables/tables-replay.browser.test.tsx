/** Checks reset and Replay against a real table whose renderer response is still pending. */
import { expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { browserMatches, holdClock, recordBarCaptions, region } from '../../../test/landing-demo';
import { COARSE_POINTER_QUERY } from '../../shared/demo-pointer';
import { TablesDemo } from './TablesDemo';

it('Replay waits for the latest reset while the cold table renderer is loading', async () => {
  await page.viewport(375, 812);
  onTestFinished(() => page.viewport(1280, 900));
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  const session = cdp();
  let request = '';
  session.on('Fetch.requestPaused', (event) => {
    request = event.requestId;
  });
  await session.send('Fetch.enable', {
    patterns: [{ urlPattern: '*/packages/mount/src/table.ts*', requestStage: 'Response' }],
  });
  onTestFinished(async () => {
    await session.send('Fetch.disable');
  });
  await render(
    <section aria-label="Pending replay">
      <TablesDemo>
        <svg role="img" aria-label="The tables still" />
      </TablesDemo>
    </section>,
  );
  const island = region('Pending replay');
  await expect.poll(() => request !== '').toBe(true);
  await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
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
  await session.send('Fetch.continueRequest', { requestId: request });
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(25);
      return island.getByRole('button', { name: 'Replay demo' }).query() !== null;
    })
    .toBe(true);
  expect(
    island
      .getByRole('row')
      .elements()
      .map((row) =>
        page
          .elementLocator(row)
          .getByRole('gridcell')
          .elements()
          .map((cell) => cell.textContent),
      )
      .filter((cells) => cells.length > 0),
  ).toEqual([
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
    'Search: ',
    'Search: f',
    'Search: fo',
    'Search: fos',
    'Search: foss',
    'Search: fossi',
    'Search: fossil',
    'Sort by 2024',
    '',
  ]);
  await expect
    .element(island.getByRole('img', { name: 'The tables still' }))
    .not.toBeInTheDocument();
});
