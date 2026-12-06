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
        await expect(section.getByRole('button', { name, exact: true })).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 15_000 },
        );
      }
    }
    return;
  }
  if (!reduced) {
    const name = id === 'agents' ? 'Replay' : 'Replay demo';
    await expect
      .poll(
        async () => {
          await page.clock.runFor(500);
          return section.getByRole('button', { name, exact: true }).isVisible();
        },
        { timeout: 120_000, intervals: [0] },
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

/**
 * Checks every phone section's frame samples against the server list after each single scroll.
 * Desktop checks the resting sections whose server and live heights already agree.
 */
async function expectStablePage(page: Page, reduced: boolean, desktop = false) {
  const restingIds = [
    'top',
    ...(page.viewportSize()?.width === 1280 ? ['data'] : []),
    'refine',
    'annotate',
    'run',
    'start',
  ];
  await page.clock.install();
  const { sections, destinations, release } = await serverLayout(page);
  const sampler = await sampleHeights(page);
  const load = await sampler.evaluate((sample) => sample.read());
  expect(load.map(({ id }) => id)).toEqual(SECTION_IDS);
  const timeline = [{ after: 'server', heights: load }];
  release();
  await page.waitForLoadState('domcontentloaded');
  for (const [index, section] of sections.entries()) {
    const id = SECTION_IDS[index];
    await page.evaluate(
      (top) => window.scrollTo({ top, behavior: 'instant' }),
      destinations[index],
    );
    await finishSection(page, section, id ?? '', reduced);
    timeline.push({ after: id ?? '', heights: await sampler.evaluate((sample) => sample.read()) });
    await expect
      .poll(
        async () => {
          const heights = await sampler.evaluate((sample) => sample.read());
          const checked = desktop ? heights.filter(({ id }) => restingIds.includes(id)) : heights;
          return checked.map(({ id, load, min, max, rest }) => {
            const shrink = desktop ? rest - load : min - load;
            const grow = desktop ? rest - load : max - load;
            return {
              section: id,
              shrink: shrink < -1 ? Math.round(shrink * 100) / 100 : 0,
              grow: grow > 1 ? Math.round(grow * 100) / 100 : 0,
            };
          });
        },
        { message: `Section height changes after ${id}` },
      )
      .toEqual(
        (desktop ? restingIds : SECTION_IDS).map((section) => ({ section, shrink: 0, grow: 0 })),
      );
  }
  await sampler.evaluate((sample) => sample.stop());
  const path = test.info().outputPath('section-heights.json');
  await writeFile(path, JSON.stringify(timeline, null, 2));
  await test.info().attach('section-heights', { path, contentType: 'application/json' });
}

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
      test.setTimeout(300_000);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await expectStablePage(page, reduced);
    });
  }
}

for (const width of [1280, 1024]) {
  test(`S3: ${width}px unchanged resting sections retain their server heights`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'fine pointer layout');
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expectStablePage(page, false, true);
  });
}

// gap-8 is the largest spacing between adjacent boxes in a stacked demo.
const MAX_DEMO_GAP_PX = 32;
const DEMO_IDS = ['top', 'data', 'refine', 'annotate', 'tables', 'agents', 'themes', 'publish'];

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
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  const { sections, destinations, release } = await serverLayout(page);
  const report = [];
  await page.clock.runFor(3100);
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
    await expect
      .poll(() =>
        section.evaluate(
          (element) =>
            element
              .getAnimations({ subtree: true })
              .filter(
                (animation) =>
                  animation instanceof CSSTransition && animation.playState === 'running',
              ).length,
        ),
      )
      .toBe(0);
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
