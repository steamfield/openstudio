/** The built landing page at phone widths: resting demos fit their visible boxes without reserved gaps, and the table result
 * includes its whole footer. Shared layout recorders are in support/landing-shift.ts. */

import { writeFile } from 'node:fs/promises';
import { expect, type Locator } from '@playwright/test';
import {
  advanceFrames,
  finishSection,
  RUN_TIMEOUT,
  SECTION_IDS,
  serverLayout,
} from './support/landing-shift';
import { test } from './test';

// gap-8 is the largest spacing between adjacent boxes in a stacked demo.
const MAX_DEMO_GAP_PX = 32;

const DEMO_IDS = [
  'top',
  'data',
  'refine',
  'annotate',
  'tables',
  'maps',
  'agents',
  'themes',
  'publish',
];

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
  await page.setViewportSize({ width: 375, height: 667 });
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
