/** Built landing demos with real scrolling and the real stage observer. */
import { expect, type Locator, type Page } from '@playwright/test';
import { PINNED_KEYBOARD_SETTLE_MS } from '../src/demo/react/pinned-chart/pinned-focus';
import { titleTurn } from '../src/landing/agents';
import { NOTE_TEXT } from '../src/landing/annotate';
import { landingCopy } from '../src/landing/copy';
import { DATA_EXAMPLE_SEARCHES, DATA_TITLE, dataCopy } from '../src/landing/data';
import { DESK_TITLE } from '../src/landing/desk';
import { REFINE_TITLE } from '../src/landing/refine';
import { sidewaysOverflow } from './layout';
import { test } from './test';

/** Scrolls a section's chart to a viewport position. */
async function scrollChartTo(section: Locator, offset = 400) {
  const chart = section
    .getByRole('img', { name: /chart showing|table:|range plot showing/i })
    .first();
  // Hydration can replace the still between resolving the locator and reading
  // the SVG. A detached graphic measures at zero, leaving the demo offstage.
  await expect
    .poll(() =>
      chart.evaluate((element, top) => {
        const box = (element.closest('svg') ?? element).getBoundingClientRect();
        if (!element.isConnected || !box.height) return false;
        window.scrollTo({ top: window.scrollY + box.top - top, behavior: 'instant' });
        return true;
      }, offset),
    )
    .toBe(true);
}

/** Each 16 ms step returns to the browser, so React commits between frames. */
async function advanceFrames(page: Page, frames: number) {
  for (let frame = 0; frame < frames; frame += 1) await page.clock.runFor(16);
}

/**
 * Plays the demo on the page clock, half a second of frames per poll, until `target` shows.
 * Opens the page with the clock installed, as `support/landing-shift.ts` does, so a run takes
 * as long as the steps the test asks for rather than the demo's real-time pacing.
 */
async function playUntilVisible(page: Page, target: Locator) {
  await expect
    .poll(
      async () => {
        await advanceFrames(page, 32);
        return target.isVisible();
      },
      { timeout: PLAY_TIMEOUT_MS, intervals: [0] },
    )
    .toBe(true);
}

/** Opens the landing page with the clock installed, so `playUntilVisible` can step it. */
async function openLanding(page: Page) {
  await page.clock.install();
  await page.goto('/');
}

/** Scrolls the chart into view and checks the docked run through its end. */
async function expectDockedRun(section: Locator, caption: string) {
  const page = section.page();
  await scrollChartTo(section, 0);
  const chart = section
    .getByRole('img', { name: /chart showing|table:|range plot showing/i })
    .first();
  const bar = section.getByRole('group', { name: 'Demo controls' });
  await expect(bar).toBeVisible();
  await playUntilVisible(page, bar.getByText(caption, { exact: true }));
  await expect(bar.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await scrollChartTo(section, 0);
  const chartBox = await chart.evaluate((element) =>
    (element.closest('svg') ?? element).getBoundingClientRect().toJSON(),
  );
  const barBox = await bar.boundingBox();
  expect(chartBox?.y).toBeGreaterThanOrEqual(0);
  expect(chartBox && barBox && barBox.y >= chartBox.y + chartBox.height).toBe(true);
  expect(barBox && barBox.y + barBox.height).toBeLessThanOrEqual(667);
  await playUntilVisible(page, bar.getByRole('button', { name: 'Replay demo' }));
}

/** Checks that a known section exists and contains no docked control. */
async function expectNoPlaybar(section: Locator) {
  await expect(section).toHaveCount(1);
  await expect(section.getByRole('group', { name: 'Demo controls' })).toHaveCount(0);
}

// A frame past the pinned chart's keyboard settle.
const SETTLED_MS = PINNED_KEYBOARD_SETTLE_MS + 16;

// Real seconds for a stepped run to reach a state; the steps, not this, set the demo's pace.
const PLAY_TIMEOUT_MS = 30_000;

test.describe('phone landing demos', () => {
  test.setTimeout(60_000);
  test.use({ viewport: { width: 375, height: 667 }, reducedMotion: 'no-preference' });

  // Boundary: the built, hydrated page with real scrolling and the real stage observer.
  test('the hero starts with its controls visible and docks its caption until Replay', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'mobile', 'the built page at phone widths');
    await openLanding(page);
    const hero = page.getByRole('region', { name: landingCopy.headline });
    await expect(hero.getByRole('group', { name: 'Demo controls' })).toBeVisible();
    await expectDockedRun(hero, 'Grouped column');
  });

  // Boundary: the built, hydrated page with real scrolling and the real stage observer.
  test('refine starts with its controls visible and docks its caption until Replay', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'mobile', 'the built page at phone widths');
    await openLanding(page);
    await expectDockedRun(page.getByRole('region', { name: landingCopy.headings.refine }), 'Title');
  });

  for (const width of [360, 390]) {
    // Boundary: the built, hydrated page with real scrolling and the real stage observer.
    test(`the hero does not scroll sideways mid-run at ${width}px`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobile', 'the built page at phone widths');
      await page.setViewportSize({ width, height: 812 });
      await openLanding(page);
      const hero = page.getByRole('region', { name: landingCopy.headline });
      await expect(hero.getByRole('group', { name: 'Demo controls' })).toBeVisible();
      await scrollChartTo(hero, 0);
      await playUntilVisible(
        page,
        hero
          .getByRole('group', { name: 'Demo controls' })
          .getByText('Grouped column', { exact: true }),
      );
      const overflow = await sidewaysOverflow(page);
      expect(overflow.scroll).toBeLessThanOrEqual(0);
      expect(overflow.past).toBeLessThanOrEqual(0);
    });
  }

  // Boundary: the built, hydrated page with real scrolling, the real stage observer and a pinch-scaled viewport.
  test('the pinned chart follows Title edits and pinch zoom leaves the page in place', async ({
    page,
    context,
  }, info) => {
    test.skip(info.project.name !== 'mobile', 'the built page at phone widths');
    await openLanding(page);
    const hero = page.getByRole('region', { name: landingCopy.headline });
    const bar = hero.getByRole('group', { name: 'Demo controls' });
    await expect(bar).toBeVisible();
    await scrollChartTo(hero, 0);
    await playUntilVisible(page, bar.getByRole('button', { name: 'Replay demo' }));
    const title = hero.getByRole('textbox', { name: 'Title' });
    await title.evaluate((element) =>
      window.scrollTo({
        top: window.scrollY + element.getBoundingClientRect().top - 330,
        behavior: 'instant',
      }),
    );
    const pin = page.getByRole('region', { name: 'Pinned chart', includeHidden: true });
    const drawing = pin.getByRole('img', { name: /chart showing/i, includeHidden: true });
    await expect(pin).toBeVisible();
    await expect(drawing).toBeVisible();
    const pinBox = await pin.boundingBox();
    const titleBox = await title.boundingBox();
    expect(pinBox?.y).toBe(0);
    expect(titleBox && pinBox && titleBox.y >= pinBox.y + pinBox.height && titleBox.y < 667).toBe(
      true,
    );
    await expect(drawing).toHaveAttribute(
      'aria-label',
      `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
    );
    await title.tap();
    const selection = await title.evaluate((element: HTMLInputElement) => ({
      start: element.selectionStart,
      end: element.selectionEnd,
    }));
    if (selection.start === null || selection.end === null)
      throw new Error('Title has no text selection');
    const editedTitle = `${DESK_TITLE.slice(0, selection.start)}!${DESK_TITLE.slice(selection.end)}`;
    await page.keyboard.type('!');
    await expect(title).toHaveValue(editedTitle);
    await expect(drawing).toHaveAttribute(
      'aria-label',
      `Line chart showing ${editedTitle} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
    );
    const drawnTitle = new RegExp(
      editedTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '\\s*'),
    );
    await expect(drawing.getByText(drawnTitle)).toBeVisible();
    await expect(title).toBeFocused();
    // Past the keyboard settle the tap started, so the field has stopped moving.
    await page.clock.runFor(SETTLED_MS);
    const initialScroll = await page.evaluate(() => {
      const initial = window.scrollY;
      const root = document.documentElement;
      root.dataset.pinchMoved = '';
      window.addEventListener('scroll', () => {
        if (window.scrollY !== initial) root.dataset.pinchMoved = String(window.scrollY);
      });
      // Added after the page's own listener, so this runs once that one has started its settle.
      window.visualViewport?.addEventListener('resize', () => {
        root.dataset.pinchResized = 'true';
      });
      return initial;
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    await expect.poll(() => page.evaluate(() => window.visualViewport?.scale)).toBe(2);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.pinchResized))
      .toBe('true');
    // Past the settle the pinch's resize started: any realignment it makes has scrolled by now.
    await page.clock.runFor(SETTLED_MS);
    expect(await page.evaluate(() => document.documentElement.dataset.pinchMoved)).toBe('');
    expect(await page.evaluate(() => window.scrollY)).toBe(initialScroll);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    await title.blur();
    await scrollChartTo(hero, 30);
    await expect(pin).toBeHidden();
  });

  // Boundary: the built, hydrated page with real scrolling and the real stage observer.
  test('reduced motion leaves each demo in its end state without a playbar', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'mobile', 'the built page at phone widths');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const hero = page.getByRole('region', { name: landingCopy.headline });
    await scrollChartTo(hero, 0);
    await expect(hero.getByRole('button', { name: 'Undo: Highlight Amazon' })).toBeEnabled();
    await expect(hero.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
    await expectNoPlaybar(hero);

    const data = page.getByRole('region', { name: landingCopy.headings.data });
    await scrollChartTo(data, 0);
    // The server's tabs are attached before this client:visible island hydrates.
    await expect(data.locator('astro-island[component-export="DataDemo"]')).not.toHaveAttribute(
      'ssr',
      '',
    );
    await data.getByRole('tab', { name: 'Search public data' }).click();
    await expect(data.getByRole('tab', { name: 'Search public data' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await data.getByRole('tab', { name: 'Paste a table' }).click();
    await expect(data.getByRole('tab', { name: 'Paste a table' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(data.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(DATA_TITLE);
    await expectNoPlaybar(data);

    const refine = page.getByRole('region', { name: landingCopy.headings.refine });
    await scrollChartTo(refine, 0);
    await expect(refine.getByRole('button', { name: 'Select the title' })).toBeAttached();
    await expect(refine.getByRole('img', { name: new RegExp(REFINE_TITLE) })).toBeVisible();
    await expectNoPlaybar(refine);

    const annotate = page.getByRole('region', { name: landingCopy.headings.annotate });
    await scrollChartTo(annotate, 0);
    await expect(
      annotate.getByRole('button', { name: 'Move the note to open space' }),
    ).toBeAttached();
    await expect(annotate.getByRole('textbox', { name: 'Text' })).toHaveValue(NOTE_TEXT);
    await expectNoPlaybar(annotate);

    const tables = page.getByRole('region', { name: landingCopy.headings.tables });
    await scrollChartTo(tables, 0);
    await expect(tables.getByRole('searchbox', { name: 'Search table' })).toHaveValue('');
    await expect(tables.getByRole('row')).toHaveText([
      'SourceKind20152024Change',
      'OilFossil33.931.5−2.4',
      'CoalFossil28.926.2−2.7',
      'GasFossil23.023.6+0.6',
      'RenewablesLow-carbon10.014.8+4.8',
      'NuclearLow-carbon4.33.9−0.4',
    ]);
    await expectNoPlaybar(tables);

    const agents = page.getByRole('region', { name: landingCopy.headings.agents });
    const agentStill = await agents
      .getByRole('img', { name: /chart showing|table:|range plot showing/i })
      .first()
      .elementHandle();
    await scrollChartTo(agents, 0);
    await expect.poll(() => agentStill?.evaluate((element) => element.isConnected)).toBe(false);
    await expect(agents.getByText(titleTurn.reply)).toBeVisible();
    await expectNoPlaybar(agents);

    const publish = page.getByRole('region', { name: landingCopy.headings.publish });
    await scrollChartTo(publish, 0);
    await expect(publish.getByRole('radio', { name: 'Phone' })).toBeChecked();
    await expectNoPlaybar(publish);
    for (const name of [
      landingCopy.headings.themes,
      landingCopy.headings.run,
      landingCopy.headings.start,
    ]) {
      await expectNoPlaybar(page.getByRole('region', { name }));
    }
  });
});

// Boundary: the built, hydrated page in a wide window whose hero column is narrow enough to stack.
test('a 1440px window with a classic scrollbar keeps the hydrated hero undocked', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'wide window with a narrow hero container');
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  // Reserve a classic scrollbar's 15px without changing the window's media queries.
  await page.evaluate(() => {
    document.documentElement.style.width = 'calc(100% - 15px)';
  });
  const hero = page.getByRole('region', { name: landingCopy.headline });
  const control = hero.getByRole('button', { name: 'Pause demo' });
  await expect(control).toBeVisible();
  const tabs = await hero.getByRole('tablist', { name: 'Inspector' }).boundingBox();
  const button = await control.boundingBox();
  expect(
    button && tabs && button.x >= tabs.x && button.x + button.width <= tabs.x + tabs.width,
  ).toBe(true);
  await expect(hero.getByRole('group', { name: 'Demo controls' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Pinned chart', includeHidden: true })).toHaveCount(
    0,
  );
});

// Boundary: the built, hydrated page with real scrolling and the real stage observer.
test('the fine pointer keeps the hero control in its inspector without playbars', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'the 1280px fine-pointer layout');
  await page.goto('/');
  const hero = page.getByRole('region', { name: landingCopy.headline });
  await scrollChartTo(hero);
  await expect(page.getByRole('region', { name: 'Pinned chart', includeHidden: true })).toHaveCount(
    0,
  );
  const control = hero.getByRole('button', { name: 'Pause demo' });
  await expect(control).toBeVisible();
  const tabs = await hero.getByRole('tablist', { name: 'Inspector' }).boundingBox();
  const button = await control.boundingBox();
  expect(
    button && tabs && button.x >= tabs.x && button.x + button.width <= tabs.x + tabs.width,
  ).toBe(true);
  for (const name of [
    landingCopy.headings.data,
    landingCopy.headings.refine,
    landingCopy.headings.annotate,
    landingCopy.headings.tables,
    landingCopy.headings.publish,
  ]) {
    await page.getByRole('heading', { name }).scrollIntoViewIfNeeded();
    await expect(
      page
        .getByRole('region', { name })
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ }),
    ).toBeVisible();
    await expect(page.getByRole('group', { name: 'Demo controls' })).toHaveCount(0);
  }
});

// Boundary: built-page press-target measurements with real fine and coarse pointers, at both widths.
test('landing controls use pointer size independently of viewport width', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(
    info.project.name !== 'desktop',
    'the case creates its own fine and coarse pointer contexts',
  );
  for (const width of [1280, 360]) {
    for (const hasTouch of [false, true]) {
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: width === 360 ? 640 : 800 },
        hasTouch,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      await page.goto('/');
      const expected = hasTouch ? 44 : 28;
      const cases = [
        { name: landingCopy.headline, role: 'tab' as const, control: 'Refine' },
        { name: landingCopy.headline, role: 'textbox' as const, control: 'Title' },
        { name: landingCopy.headings.data, role: 'tab' as const, control: 'Paste a table' },
        {
          name: landingCopy.headings.data,
          role: 'button' as const,
          control: 'Use the sample table',
        },
        { name: landingCopy.headings.refine, role: 'textbox' as const, control: 'Y axis title' },
        { name: landingCopy.headings.annotate, role: 'radio' as const, control: 'Amazon' },
        { name: landingCopy.headings.publish, role: 'radio' as const, control: 'Phone' },
        { name: landingCopy.headings.themes, role: 'button' as const, control: 'Broadsheet' },
      ];
      for (const item of cases) {
        const section = page.getByRole('region', { name: item.name, exact: true });
        await section.scrollIntoViewIfNeeded();
        const control = section.getByRole(item.role, { name: item.control, exact: true });
        await expect(control).toBeAttached();
        await expect
          .poll(
            () =>
              control.evaluate((el) => {
                const target =
                  el instanceof HTMLInputElement && ['radio', 'checkbox'].includes(el.type)
                    ? el.closest('label')
                    : el;
                return target?.getBoundingClientRect().height;
              }),
            { message: `${width}px ${hasTouch ? 'coarse' : 'fine'} ${item.name}: ${item.control}` },
          )
          .toBe(!hasTouch && item.name === landingCopy.headings.themes ? 32 : expected);
      }
      const data = page.getByRole('region', { name: landingCopy.headings.data, exact: true });
      await data.getByRole('tab', { name: 'Search public data', exact: true }).click();
      const searchControls = [
        data.getByRole('textbox', { name: dataCopy.searchLabel, exact: true }),
        data.getByRole('link', { name: dataCopy.searchAction, exact: true }),
        ...DATA_EXAMPLE_SEARCHES.map((name) => data.getByRole('link', { name, exact: true })),
      ];
      const edge = page
        .getByRole('region', { name: landingCopy.headings.publish, exact: true })
        .getByRole('slider');
      await expect
        .poll(async () => ({
          search: await Promise.all(
            searchControls.map((control) =>
              control.evaluate((el) => el.getBoundingClientRect().height),
            ),
          ),
          edge:
            width === 1280 ? await edge.evaluate((el) => el.getBoundingClientRect().height) : null,
        }))
        .toEqual({
          search: Array(searchControls.length).fill(expected),
          edge: width === 1280 ? expected : null,
        });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const agents = page.getByRole('region', { name: landingCopy.headings.agents, exact: true });
      await agents.scrollIntoViewIfNeeded();
      const controls = agents.getByRole('button', {
        name: /^(Play|Pause|Replay|Next|Playback speed 1x|[1-5])$/,
      });
      await expect(agents.getByRole('button', { name: 'Next', exact: true })).toBeAttached();
      await expect
        .poll(() =>
          controls.evaluateAll((elements) =>
            elements.map((el) => el.getBoundingClientRect().height),
          ),
        )
        .toEqual(Array(8).fill(hasTouch ? 44 : 32));
      await context.close();
    }
  }
});
