/**
 * A docs walkthrough whose motion tools load late: a reader who picks a step
 * before GSAP arrives stays on that step when it does. In its own file because
 * the GSAP request can be held only before anything in the file loads GSAP.
 */
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { fixtureStills, WalkthroughFixture } from './fixture/WalkthroughFixture';
import { WALKTHROUGH_CAPTIONS, WALKTHROUGH_TITLE } from './fixture/walkthrough-fixture';
import { holdMotionUntilReleased } from './hold-motion';

it('a step picked before the motion tools load stays current, with the panel and chart on its result', async () => {
  await page.viewport(1280, 900);
  const motion = await holdMotionUntilReleased();
  await render(<WalkthroughFixture stills={fixtureStills()} />);
  const island = page.getByRole('group', { name: `Walkthrough: ${WALKTHROUGH_TITLE}` });
  const steps = island.getByRole('list', { name: 'Steps' }).getByRole('button');
  const read = () => ({
    title: (island.getByRole('textbox', { name: 'Title' }).element() as HTMLInputElement).value,
    subtitle: (island.getByRole('textbox', { name: 'Subtitle' }).element() as HTMLInputElement)
      .value,
    undo: island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ }).element().textContent,
    current: steps.elements().findIndex((step) => step.getAttribute('aria-current') === 'step'),
    count: island.getByText(/^\d of 3$/).element().textContent,
    chart: island.getByText('Park visits peak in July', { exact: true }).elements().length > 0,
  });
  await expect.poll(motion.held).toBe(true);
  await island.getByRole('button', { name: WALKTHROUGH_CAPTIONS[1], exact: true }).click();
  const chosen = {
    title: 'Park visits peak in July',
    subtitle: 'Monthly visitors, 2025',
    undo: 'Undo: Set the description to “Monthly visitors, 2025”',
    current: 1,
    count: '2 of 3',
    chart: true,
  };
  await expect.poll(read).toEqual(chosen);
  expect(island.getByRole('button', { name: 'Play demo' }).query()).toBeNull();

  await motion.release();
  await expect.element(island.getByRole('button', { name: 'Play demo' })).toBeVisible();
  await expect.poll(read).toEqual(chosen);
});
