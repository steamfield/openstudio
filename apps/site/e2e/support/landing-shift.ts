/** Shared recorders for the landing layout specs: the server layout read before hydration, the height sampler, and the section
 * finisher that plays each section to its end. */

import { expect, type Locator, type Page } from '@playwright/test';
import { LANDING_SECTION_IDS, landingCopy } from '../../src/landing/copy';

export const SECTION_IDS = ['top', ...LANDING_SECTION_IDS] as const;

export const NAMES = [
  landingCopy.headline,
  ...LANDING_SECTION_IDS.map((id) => landingCopy.headings[id]),
];

/** Holds bundled scripts until the server layout and scroll destinations have been recorded. */
export async function serverLayout(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_astro/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  const sections = NAMES.map((name) => page.getByRole('region', { name, exact: true }));
  for (const section of sections) await expect(section).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  const stacked = await page.evaluate(() => matchMedia('(width < 64rem)').matches);
  const destinations = await Promise.all(
    sections.map(async (section, index) => {
      const image =
        SECTION_IDS[index] === 'agents'
          ? section
              .getByRole('figure', { name: 'Chart the assistant is changing' })
              .getByRole('img')
          : section.getByRole('img').first();
      const target = (await image.count()) ? image : section;
      const wholeIsland =
        stacked && ['top', 'refine', 'annotate'].includes(SECTION_IDS[index] ?? '');
      return target.evaluate((element, wholeIsland) => {
        const box = element.getBoundingClientRect();
        if (wholeIsland) return window.scrollY + box.top;
        return window.scrollY + box.y + box.height / 2 - window.innerHeight / 2;
      }, wholeIsland);
    }),
  );
  return { sections, destinations, release };
}

/** Waits for the island's visible live result while the height sampler keeps running. */
export async function finishSection(page: Page, section: Locator, id: string, reduced: boolean) {
  if (id === 'run' || id === 'start') return;
  if (id === 'maps') {
    // The map has no script: it is done once the live map, whose regions take focus, has
    // replaced the still, whose regions don't.
    const alabama = section.getByRole('listitem', { name: 'Alabama: 3.5' });
    await expect
      .poll(
        async () => {
          await advanceFrames(page, 4);
          return alabama.getAttribute('tabindex');
        },
        { intervals: [0] },
      )
      .toBe('0');
    return;
  }
  if (id === 'themes') {
    const names = ['Broadsheet', 'Quarterly', 'Loud'];
    if (reduced) {
      // The server's buttons are attached before this client:visible island hydrates.
      await expect(
        section.locator('astro-island[component-export="ThemesCarousel"]'),
      ).not.toHaveAttribute('ssr', '');
      const loud = section.getByRole('button', { name: 'Loud', exact: true });
      await loud.evaluate((button) => {
        if (button instanceof HTMLElement) button.focus({ preventScroll: true });
      });
      await page.keyboard.press('Enter');
      await expect(loud).toHaveAttribute('aria-pressed', 'true');
    } else {
      await expect(section.getByRole('button', { name: 'Pause the themes' })).toBeVisible();
      for (const name of names.slice(1).concat(names.slice(0, 1))) {
        await expect
          .poll(
            async () => {
              await advanceFrames(page, 32);
              return section
                .getByRole('button', { name, exact: true })
                .getAttribute('aria-pressed');
            },
            { timeout: 15_000, intervals: [0] },
          )
          .toBe('true');
      }
    }
    return;
  }
  if (!reduced) {
    const name = id === 'agents' ? 'Replay' : 'Replay demo';
    await expect
      .poll(
        async () => {
          // The agents session is the longest run by far: stepping it a frame at a time took a
          // CI runner over five minutes (2026-12-06). It runs half a second per step instead, so
          // its heights are sampled after each of those steps and not on every frame between.
          if (id === 'agents') await page.clock.runFor(512);
          else await advanceFrames(page, 32);
          return section.getByRole('button', { name, exact: true }).isVisible();
        },
        { timeout: 300_000, intervals: [0] },
      )
      .toBe(true);
    return;
  }
  switch (id) {
    case 'top':
      await expect(section.getByRole('textbox', { name: 'Title', exact: true })).toBeEnabled();
      break;
    case 'data':
      await expect(
        section.getByRole('textbox', { name: 'Paste a table', exact: true }),
      ).toBeEditable();
      break;
    case 'refine':
      await expect(
        section.getByRole('textbox', { name: 'Y axis title', exact: true }),
      ).toBeEnabled();
      break;
    case 'annotate':
      await expect(section.getByRole('textbox', { name: 'Text', exact: true })).toBeEnabled();
      break;
    case 'tables':
      await expect(section.getByRole('searchbox', { name: 'Search table' })).toBeVisible();
      break;
    case 'agents':
      await expect
        .poll(() =>
          section
            .getByRole('figure', { name: 'Chart the assistant is changing' })
            .getByRole('img')
            .evaluate((image) => {
              const svg = image.closest('svg');
              return (
                svg !== null &&
                Math.abs(svg.viewBox.baseVal.width - svg.getBoundingClientRect().width) < 1
              );
            }),
        )
        .toBe(true);
      break;
    case 'publish':
      await expect(section.getByRole('radio', { name: 'Phone', exact: true })).toBeAttached();
      break;
  }
}

/** Each 16ms protocol step returns to the browser so React can commit between frames. */
export async function advanceFrames(page: Page, frames = 1) {
  for (let frame = 0; frame < frames; frame += 1) await page.clock.runFor(16);
}

// Motion cases measure 27–29 seconds on a Mac and up to a minute on a Linux host, including
// the native carousel transitions. CI's runners are slower again: one spent over two minutes
// stepping the agents session alone (2026-12-06), so a section gets five minutes and the page ten.
export const RUN_TIMEOUT = 600_000;
