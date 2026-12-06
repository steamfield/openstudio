/** Checks the publish frame's inert Play shell when the real GSAP chunk fails to load. */
import { expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PUBLISH_SAMPLE, publishCopy } from '../../../landing/publish';
import { sampleProject } from '../../../lib/studio-demo';
import { holdMotionChunk } from '../../../test/motion-failure';
import { PublishFrame } from './PublishFrame';
import '../../../styles/global.css';
import './publish.css';

it('removes the publish Play shell after motion fails and keeps the still and width controls', async () => {
  await page.viewport(375, 812);
  onTestFinished(() => page.viewport(1280, 900));
  document.documentElement.setAttribute('data-motion-ready', '');
  onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
  const errors = vi.spyOn(console, 'error');
  onTestFinished(() => errors.mockRestore());
  const chunk = await holdMotionChunk();
  await render(
    <section data-reveal>
      <PublishFrame
        project={sampleProject(PUBLISH_SAMPLE)}
        widths={[
          { id: 'phone', label: 'Phone', width: 320, height: 620 },
          { id: 'tablet', label: 'Tablet', width: 768, height: 520 },
          { id: 'desktop', label: 'Desktop', width: 1280, height: 560 },
        ]}
        groupLabel={publishCopy.widthGroup}
        frameLabel="Publish without motion"
        resizeLabel={publishCopy.resizeLabel}
        customLabel={publishCopy.customLabel}
      >
        <svg role="img" aria-label="The publish still" viewBox="0 0 320 620" />
      </PublishFrame>
    </section>,
  );
  // Found without the shared demo helpers, which load GSAP themselves and would leave no request to hold.
  const island = page.getByRole('region', { name: 'Publish without motion', exact: true });
  const play = island.getByRole('button', { name: 'Play', exact: true, includeHidden: true });
  const still = island.getByRole('img', { name: 'The publish still' });
  const widths = () =>
    island
      .getByRole('radio')
      .elements()
      .map((radio) => ({
        name: radio.getAttribute('value'),
        checked: radio instanceof HTMLInputElement && radio.checked,
      }));
  const resting = [
    { name: 'phone', checked: true },
    { name: 'tablet', checked: false },
    { name: 'desktop', checked: false },
  ];
  await expect.poll(chunk.held).toBe(true);
  await expect.element(play).toBeVisible();
  await expect.element(play).toBeDisabled();
  await expect.element(still).toBeVisible();
  await expect.poll(widths).toEqual(resting);
  expect(errors.mock.calls).toEqual([]);

  await chunk.fail();
  await expect.element(play).not.toBeInTheDocument();
  await expect
    .element(island.getByRole('group', { name: 'Demo controls', includeHidden: true }))
    .not.toBeInTheDocument();
  await expect.element(still).toBeVisible();
  await expect.poll(widths).toEqual(resting);
  await expect.element(island.getByText('Phone, 320 px wide', { exact: true })).toBeVisible();
  expect(
    errors.mock.calls.map((args) =>
      args.map((value) => (value instanceof Error ? `${value.name}: ${value.message}` : value)),
    ),
  ).toEqual([
    [
      'withMotion: GSAP failed to load, so the publish demo shows its final state without motion.',
      `TypeError: Failed to fetch dynamically imported module: ${chunk.url()}`,
    ],
  ]);
});
