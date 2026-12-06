/** The built landing page keeps each section's server height through hydration and playback. */
import { writeFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { LANDING_SECTION_IDS, landingCopy } from '../src/landing/copy';
import { test } from './test';

const SECTION_IDS = ['top', ...LANDING_SECTION_IDS] as const;
const NAMES = [landingCopy.headline, ...LANDING_SECTION_IDS.map((id) => landingCopy.headings[id])];

/** Holds bundled scripts until the server layout and scroll destinations have been recorded. */
async function serverLayout(page: Page) {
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
  const destinations = await Promise.all(
    sections.map(async (section, index) => {
      const image =
        SECTION_IDS[index] === 'agents'
          ? section
              .getByRole('figure', { name: 'Chart the assistant is changing' })
              .getByRole('img')
          : section.getByRole('img').first();
      const target = (await image.count()) ? image : section;
      return target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return window.scrollY + box.y + box.height / 2 - window.innerHeight / 2;
      });
    }),
  );
  return { sections, destinations, release };
}

/** Samples every section on every frame, including frames between Playwright's polling reads. */
async function sampleHeights(page: Page) {
  return page.getByRole('main').evaluateHandle((main) => {
    const entries = Array.from(main.querySelectorAll('section[aria-labelledby]')).map((element) => {
      const height = element.getBoundingClientRect().height;
      return { element, id: element.id, load: height, min: height, max: height };
    });
    let running = true;
    const sample = () => {
      for (const entry of entries) {
        const height = entry.element.getBoundingClientRect().height;
        entry.min = Math.min(entry.min, height);
        entry.max = Math.max(entry.max, height);
      }
      if (running) requestAnimationFrame(sample);
    };
    sample();
    return {
      read: () =>
        entries.map(({ id, load, min, max, element }) => ({
          id,
          load,
          min,
          max,
          rest: element.getBoundingClientRect().height,
        })),
      stop: () => {
        running = false;
        sample();
      },
    };
  });
}

/** Waits for the island's visible live result while the height sampler keeps running. */
async function finishSection(page: Page, section: Locator, id: string, reduced: boolean) {
  if (id === 'run' || id === 'start') return;
  if (id === 'themes') {
    const names = ['Broadsheet', 'Quarterly', 'Loud'];
    if (reduced) {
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
          await advanceFrames(page, 32);
          return section.getByRole('button', { name, exact: true }).isVisible();
        },
        { timeout: 60_000, intervals: [0] },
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
async function advanceFrames(page: Page, frames = 1) {
  for (let frame = 0; frame < frames; frame += 1) await page.clock.runFor(16);
}

/** One section's server height, frame extrema and current height. */
type SectionHeight = { id: string; load: number; min: number; max: number; rest: number };

/** Records the full timeline and preserves it when a per-section comparison fails. */
async function recordPage(
  page: Page,
  reduced: boolean,
  onSection?: (after: string, heights: SectionHeight[]) => void,
) {
  await page.clock.install();
  const { sections, destinations, release } = await serverLayout(page);
  const sampler = await sampleHeights(page);
  const timeline = [
    { after: 'server', heights: await sampler.evaluate((sample) => sample.read()) },
  ];
  try {
    release();
    await page.waitForLoadState('domcontentloaded');
    for (const [index, section] of sections.entries()) {
      const id = SECTION_IDS[index] ?? '';
      await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), destinations[index]);
      await finishSection(page, section, id, reduced);
      await advanceFrames(page);
      const heights = await sampler.evaluate((sample) => sample.read());
      timeline.push({ after: id, heights });
      onSection?.(id, heights);
    }
  } finally {
    await sampler.evaluate((sample) => sample.stop());
    const path = test.info().outputPath('section-heights.json');
    await writeFile(path, JSON.stringify(timeline, null, 2));
    await test.info().attach('section-heights', { path, contentType: 'application/json' });
  }
  return timeline;
}

/** Checks the whole phone list after each run before a shift can invalidate the next scroll. */
async function expectStablePage(page: Page, reduced: boolean) {
  const timeline = await recordPage(page, reduced, (after, heights) => {
    expect(
      heights.flatMap(({ id, load, min, max }) =>
        Math.abs(min - load) > 1 || Math.abs(max - load) > 1
          ? [{ section: id, shrink: min - load, grow: max - load }]
          : [],
      ),
      `Section height changes after ${after}`,
    ).toEqual([]);
  });
  expect(timeline[0]?.heights.map(({ id }) => id)).toEqual(SECTION_IDS);
}

/** The recorded base page at 1280px, including its existing hydration changes. */
const DESKTOP_1280 = [
  {
    id: 'top',
    load: 1201.25,
    min: 1201.25,
    max: 1201.25,
    rest: 1201.25,
  },
  {
    id: 'data',
    load: 1237.28125,
    min: 877.265625,
    max: 1237.28125,
    rest: 1237.28125,
  },
  {
    id: 'refine',
    load: 821.875,
    min: 821.875,
    max: 821.875,
    rest: 821.875,
  },
  {
    id: 'annotate',
    load: 953.875,
    min: 953.671875,
    max: 953.875,
    rest: 953.671875,
  },
  {
    id: 'tables',
    load: 831.875,
    min: 798.453125,
    max: 896.875,
    rest: 798.453125,
  },
  {
    id: 'agents',
    load: 914.390625,
    min: 914.390625,
    max: 1008.390625,
    rest: 1008.390625,
  },
  {
    id: 'themes',
    load: 840.296875,
    min: 840.296875,
    max: 896.296875,
    rest: 896.296875,
  },
  {
    id: 'publish',
    load: 1297.9375,
    min: 1297.9375,
    max: 1468.59375,
    rest: 1367.59375,
  },
  {
    id: 'run',
    load: 451.875,
    min: 451.875,
    max: 451.875,
    rest: 451.875,
  },
  {
    id: 'start',
    load: 529.34375,
    min: 529.34375,
    max: 529.34375,
    rest: 529.34375,
  },
];

/** The recorded base page at 1024px, including its existing hydration changes. */
const DESKTOP_1024 = [
  {
    id: 'top',
    load: 1201.25,
    min: 1201.25,
    max: 1201.25,
    rest: 1201.25,
  },
  {
    id: 'data',
    load: 1490.109375,
    min: 945.140625,
    max: 1490.109375,
    rest: 1330.53125,
  },
  {
    id: 'refine',
    load: 821.875,
    min: 821.875,
    max: 821.875,
    rest: 821.875,
  },
  {
    id: 'annotate',
    load: 979.875,
    min: 979.671875,
    max: 979.875,
    rest: 979.671875,
  },
  {
    id: 'tables',
    load: 857.875,
    min: 824.453125,
    max: 922.875,
    rest: 824.453125,
  },
  {
    id: 'agents',
    load: 966.390625,
    min: 966.390625,
    max: 1060.390625,
    rest: 1060.390625,
  },
  {
    id: 'themes',
    load: 771.34375,
    min: 771.34375,
    max: 827.34375,
    rest: 827.34375,
  },
  {
    id: 'publish',
    load: 1239.9375,
    min: 1239.9375,
    max: 1494.59375,
    rest: 1393.59375,
  },
  {
    id: 'run',
    load: 477.875,
    min: 477.875,
    max: 477.875,
    rest: 477.875,
  },
  {
    id: 'start',
    load: 588.140625,
    min: 588.140625,
    max: 588.140625,
    rest: 588.140625,
  },
];

/** Checks the whole desktop list against recorded values, rather than against its own load. */
async function expectDesktopPage(page: Page, baseline: typeof DESKTOP_1280) {
  const timeline = await recordPage(page, false);
  const heights = timeline.at(-1)?.heights;
  expect(heights?.map(({ id }) => id)).toEqual(baseline.map(({ id }) => id));
  expect(
    heights?.flatMap((actual, index) => {
      const expected = baseline[index];
      if (!expected) throw new Error(`No desktop baseline for ${actual.id}.`);
      return (['load', 'min', 'max', 'rest'] as const).flatMap((point) =>
        Math.abs(actual[point] - expected[point]) > 1
          ? [{ section: actual.id, point, expected: expected[point], actual: actual[point] }]
          : [],
      );
    }),
    'Desktop matches every recorded base height within 1px',
  ).toEqual([]);
}

// Motion cases measure 27–29 seconds, including the native carousel transitions.
const RUN_TIMEOUT = 60_000;
const REDUCED_TIMEOUT = 15_000;

for (const viewport of [
  { width: 412, height: 839 },
  { width: 375, height: 812 },
  { width: 360, height: 640 },
]) {
  for (const reduced of [false, true]) {
    test(`S${reduced ? 2 : 1}: ${viewport.width}px sections keep their server heights${reduced ? ' with reduced motion' : ' through each run'}`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'mobile', 'phone layout and coarse pointer');
      test.setTimeout(reduced ? REDUCED_TIMEOUT : RUN_TIMEOUT);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await expectStablePage(page, reduced);
    });
  }
}

test('S1: 900px fine-pointer stacked sections keep their server heights', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'fine pointer');
  test.setTimeout(RUN_TIMEOUT);
  await page.setViewportSize({ width: 900, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectStablePage(page, false);
});

test('S3: 1280px sections match the complete base timeline', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'wide fine-pointer layout');
  test.setTimeout(RUN_TIMEOUT);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectDesktopPage(page, DESKTOP_1280);
});

test('S3: 1024px sections match the complete base timeline', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'wide fine-pointer layout');
  test.setTimeout(RUN_TIMEOUT);
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectDesktopPage(page, DESKTOP_1024);
});

for (const width of [1440, 1448]) {
  test(`S3: ${width}px desktop keeps the narrow hero's server shell hidden`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'wide window with a narrow hero container');
    test.setTimeout(REDUCED_TIMEOUT);
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const { sections, release } = await serverLayout(page);
    try {
      // Reserve a classic scrollbar's 15px without changing the window's media queries.
      await page.evaluate(() => {
        document.documentElement.style.width = 'calc(100% - 15px)';
      });
      const hero = sections[0];
      if (!hero) throw new Error('The server page has no hero section.');
      const shell = hero.getByRole('button', { name: 'Play', exact: true, includeHidden: true });
      await expect(shell).toBeAttached();
      await expect(shell).toBeHidden();
    } finally {
      release();
    }
  });
}

// gap-8 is the largest spacing between adjacent boxes in a stacked demo.
const MAX_DEMO_GAP_PX = 32;
const DEMO_IDS = ['top', 'data', 'refine', 'annotate', 'tables', 'agents', 'themes', 'publish'];

/** Waits for finite native entrances while leaving paused and looping clocks alone. */
async function waitForEntrances(root: Locator) {
  await expect
    .poll(() =>
      root.evaluate(
        (element) =>
          element
            .getAnimations({ subtree: true })
            .filter(
              (animation) =>
                animation.playState === 'running' &&
                (animation instanceof CSSTransition ||
                  (animation.timeline === document.timeline &&
                    Number.isFinite(animation.effect?.getComputedTiming().endTime))),
            ).length,
      ),
    )
    .toBe(0);
}

/** Reads exposed paper, controls, text lines and rules, clipped to their scrolling panels. */
async function demoGaps(section: Locator) {
  const anchors = [
    'img',
    'button',
    'textbox',
    'searchbox',
    'tab',
    'checkbox',
    'radio',
    'log',
    'group',
  ] as const;
  let controls = section.getByRole(anchors[0], { includeHidden: true });
  for (const role of anchors.slice(1))
    controls = controls.or(section.getByRole(role, { includeHidden: true }));
  return controls.filter({ visible: true }).evaluateAll((elements) => {
    let root: Element | undefined = elements[0];
    while (root && !elements.every((element) => root?.contains(element)))
      root = root.parentElement ?? undefined;
    if (root?.matches('svg,img')) root = root.parentElement ?? undefined;
    while (root && getComputedStyle(root).display === 'contents')
      root = root.parentElement ?? undefined;
    if (!root) throw new Error('The demo has no common frame for its visible chart and controls.');
    const frame = root.getBoundingClientRect();
    const boxes: { top: number; bottom: number; name: string }[] = [];
    const add = (element: Element, rect: DOMRect, name: string) => {
      if (rect.width < 2 || rect.height < 1) return;
      let top = rect.top;
      let bottom = rect.bottom;
      for (let parent: Element | null = element; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        if (parent !== element && /hidden|clip|auto|scroll/.test(style.overflowY)) {
          const clip = parent.getBoundingClientRect();
          top = Math.max(top, clip.top);
          bottom = Math.min(bottom, clip.bottom);
        }
        if (parent === root) break;
      }
      if (bottom > top) boxes.push({ top, bottom, name });
    };
    for (const element of root.querySelectorAll('*')) {
      if (element.closest('svg') !== element && element.closest('svg')) continue;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const name =
        element.getAttribute('aria-label') ??
        element.textContent?.trim().slice(0, 50) ??
        element.tagName;
      if (
        element.matches('svg,img,input,textarea,button,select') ||
        element.getAttribute('aria-label') === 'Demo controls' ||
        (style.position === 'sticky' && style.backgroundColor !== 'rgba(0, 0, 0, 0)')
      ) {
        add(element, rect, name);
        continue;
      }
      if (rect.width > frame.width / 2) {
        if (rect.height <= 2 && style.backgroundColor !== 'rgba(0, 0, 0, 0)')
          add(element, rect, 'progress rule');
        if (Number.parseFloat(style.borderTopWidth) > 0)
          add(element, new DOMRect(rect.x, rect.top, rect.width, 1), `${element.tagName} top rule`);
        if (Number.parseFloat(style.borderBottomWidth) > 0)
          add(
            element,
            new DOMRect(rect.x, rect.bottom - 1, rect.width, 1),
            `${element.tagName} bottom rule`,
          );
      }
      for (const node of element.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
        if (element.closest('button,svg')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const lineHeight = Number.parseFloat(style.lineHeight);
        for (const line of range.getClientRects()) {
          const height = Number.isFinite(lineHeight) ? lineHeight : line.height;
          add(
            element,
            new DOMRect(line.x, line.y - (height - line.height) / 2, line.width, height),
            name,
          );
        }
      }
    }
    boxes.push({ top: frame.top, bottom: frame.top, name: 'demo start' });
    boxes.push({ top: frame.bottom, bottom: frame.bottom, name: 'demo end' });
    boxes.sort((a, b) => a.top - b.top || b.bottom - a.bottom);
    const gaps: { after: string; before: string; pixels: number }[] = [];
    let previous = boxes[0];
    for (const box of boxes.slice(1)) {
      if (!previous) break;
      const gap = box.top - previous.bottom;
      if (gap > 24)
        gaps.push({ after: previous.name, before: box.name, pixels: Math.round(gap * 100) / 100 });
      if (box.bottom > previous.bottom) previous = box;
    }
    return gaps;
  });
}

test('S4: 375px resting demos fit their visible boxes without reserved gaps', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'mobile', 'stacked phone layout');
  test.setTimeout(RUN_TIMEOUT);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  const { sections, destinations, release } = await serverLayout(page);
  const report = [];
  await expect
    .poll(
      async () => {
        await advanceFrames(page);
        return page.locator('html').getAttribute('data-motion-ready');
      },
      { intervals: [0] },
    )
    .toBeNull();
  await waitForEntrances(page.getByRole('main'));
  for (const [index, section] of sections.entries()) {
    const id = SECTION_IDS[index];
    if (!id || !DEMO_IDS.includes(id)) continue;
    await page.evaluate(
      (top) => window.scrollTo({ top, behavior: 'instant' }),
      destinations[index],
    );
    report.push({ section: id, state: 'server', gaps: await demoGaps(section) });
  }
  release();
  await page.waitForLoadState('domcontentloaded');
  for (const [index, section] of sections.entries()) {
    const id = SECTION_IDS[index];
    if (!id || !DEMO_IDS.includes(id)) continue;
    await page.evaluate(
      (top) => window.scrollTo({ top, behavior: 'instant' }),
      destinations[index],
    );
    await finishSection(page, section, id, false);
    if (id === 'themes') {
      await section.getByRole('button', { name: 'Pause the themes' }).evaluate((button) => {
        if (button instanceof HTMLElement) button.focus({ preventScroll: true });
      });
      await page.keyboard.press('Enter');
      await expect(section.getByRole('button', { name: 'Play the themes' })).toBeVisible();
    }
    await waitForEntrances(section);
    report.push({ section: id, state: 'end', gaps: await demoGaps(section) });
  }
  const path = test.info().outputPath('resting-gaps.json');
  await writeFile(path, JSON.stringify(report, null, 2));
  await test.info().attach('resting-gaps', { path, contentType: 'application/json' });
  expect(
    report.flatMap(({ section, state, gaps }) =>
      gaps
        .filter(({ pixels }) => pixels > MAX_DEMO_GAP_PX)
        .map((gap) => ({ section, state, ...gap })),
    ),
    `Maximum demo gap: ${MAX_DEMO_GAP_PX}px (gap-8)`,
  ).toEqual([]);
});

/** The built touch layout includes the table footer without a vertical scroll range. */
test('S5: 412px table result includes its whole footer without scrolling', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'mobile', 'touch layout');
  test.setTimeout(15_000);
  await page.setViewportSize({ width: 412, height: 839 });
  await page.clock.install();
  const { sections, destinations, release } = await serverLayout(page);
  release();
  await page.waitForLoadState('domcontentloaded');
  const section = sections[4];
  if (!section) throw new Error('The landing page has no tables section.');
  await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), destinations[4]);
  await finishSection(page, section, 'tables', false);
  const rows = await section.getByRole('grid').getByRole('row').all();
  expect(
    await Promise.all(rows.slice(1).map((row) => row.getByRole('gridcell').allTextContents())),
  ).toEqual([
    ['Oil', 'Fossil', '33.9', '31.5', '−2.4'],
    ['Coal', 'Fossil', '28.9', '26.2', '−2.7'],
    ['Gas', 'Fossil', '23.0', '23.6', '+0.6'],
  ]);
  const barTop = await section
    .getByRole('group', { name: 'Demo controls' })
    .evaluate((el) => el.getBoundingClientRect().top);
  expect(
    await section.getByRole('grid').evaluate((grid, barTop) => {
      for (let box = grid.parentElement; box; box = box.parentElement) {
        if (Math.abs(box.getBoundingClientRect().bottom - barTop) < 1)
          return Math.max(0, box.scrollHeight - box.clientHeight);
      }
      throw new Error('The result has no viewport above its bar.');
    }, barTop),
  ).toBe(0);
  expect(
    await section.getByRole('link', { name: 'OpenChart', exact: true }).evaluate((el) => {
      const footer = el.closest('svg');
      if (!footer) throw new Error('The table credit has no footer.');
      return footer.getBoundingClientRect().bottom;
    }),
  ).toBeLessThanOrEqual(barTop);
});
