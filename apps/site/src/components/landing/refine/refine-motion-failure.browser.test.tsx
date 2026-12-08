/** Checks the shared playbar through the real refine island when GSAP cannot load. */
import { expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { REFINE_AXIS_TITLE } from '../../../landing/refine';
import { holdMotionChunk } from '../../../test/motion-failure';
import { RefineDemo } from './RefineDemo';
import '../../../styles/global.css';

it('removes the shared Play shell after motion fails and keeps the still and end-state fields', async () => {
  await page.viewport(375, 812);
  onTestFinished(() => page.viewport(1280, 900));
  document.documentElement.setAttribute('data-motion-ready', '');
  onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
  const errors = vi.spyOn(console, 'error');
  onTestFinished(() => errors.mockRestore());
  const chunk = await holdMotionChunk();
  await render(
    <section aria-label="Refine without motion" data-reveal>
      <RefineDemo>
        <svg role="img" aria-label="The refine still" viewBox="0 0 340 400" />
      </RefineDemo>
    </section>,
  );
  // Found without the shared demo helpers, which load GSAP themselves and would leave no request to hold.
  const island = page.getByRole('region', { name: 'Refine without motion', exact: true });
  const play = island.getByRole('button', { name: 'Play', exact: true, includeHidden: true });
  const still = island.getByRole('img', { name: 'The refine still' });
  const title = island.getByRole('textbox', { name: 'Y axis title', exact: true });
  await expect.poll(chunk.held).toBe(true);
  await expect.element(play).toBeVisible();
  await expect.element(play).toBeDisabled();
  await expect.element(still).toBeVisible();
  await expect.element(title).toHaveValue(REFINE_AXIS_TITLE);
  expect(errors.mock.calls).toEqual([]);

  await chunk.fail();
  await expect.element(play).not.toBeInTheDocument();
  await expect
    .element(island.getByRole('group', { name: 'Demo controls', includeHidden: true }))
    .not.toBeInTheDocument();
  await expect.element(still).toBeVisible();
  await expect.element(title).toHaveValue(REFINE_AXIS_TITLE);
  expect(
    errors.mock.calls.map((args) =>
      args.map((value) => (value instanceof Error ? `${value.name}: ${value.message}` : value)),
    ),
  ).toEqual([
    [
      'withMotion: GSAP failed to load, so the refine demo shows its final state without motion.',
      `TypeError: Failed to fetch dynamically imported module: ${chunk.url()}`,
    ],
  ]);
});
