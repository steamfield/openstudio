/** Checks the real tables island's still and player when its renderer chunk fails to load. */
import { expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { browserMatches, holdClock, playUntil, region } from '../../../test/landing-demo';
import { COARSE_POINTER_QUERY } from '../../shared/demo-pointer';
import { TablesDemo } from './TablesDemo';

it('a failed renderer releases settle and leaves the still and failure note', async () => {
  await page.viewport(375, 812);
  onTestFinished(() => page.viewport(1280, 900));
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  const errors = vi.spyOn(console, 'error');
  onTestFinished(() => errors.mockRestore());
  const session = cdp();
  let request = '';
  let url = '';
  session.on('Fetch.requestPaused', (event) => {
    request = event.requestId;
    url = event.request.url;
  });
  await session.send('Fetch.enable', {
    patterns: [{ urlPattern: '*/packages/mount/src/table.ts*', requestStage: 'Response' }],
  });
  onTestFinished(async () => {
    await session.send('Fetch.disable');
  });
  await render(
    <section aria-label="Failed renderer">
      <TablesDemo>
        <svg role="img" aria-label="The tables still" />
      </TablesDemo>
    </section>,
  );
  const island = region('Failed renderer');
  await expect.poll(() => request !== '').toBe(true);
  await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await expect.element(island.getByRole('img', { name: 'The tables still' })).toBeVisible();
  await session.send('Fetch.failRequest', { requestId: request, errorReason: 'Failed' });
  await playUntil(island.getByRole('button', { name: 'Replay demo' }));
  await expect
    .element(
      island.getByText('The live chart did not load, so this is a still. Reload to try again.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(island.getByRole('img', { name: 'The tables still' })).toBeVisible();
  expect(island.getByRole('grid').query()).toBeNull();
  expect(
    errors.mock.calls.map((args) =>
      args.map((value) => (value instanceof Error ? `${value.name}: ${value.message}` : value)),
    ),
  ).toEqual([
    [`The tables chart did not draw: Failed to fetch dynamically imported module: ${url}`],
    [
      'The tables demo stopped before its end, so it shows its end state.',
      'DemoTargetError: The demo script points at searchbox "Search table", but the island has no such control. Rename the step\'s target to match the control\'s role and accessible name.',
    ],
  ]);
});
