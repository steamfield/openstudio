/**
 * The annotate note: dropping a draft, a failed measurement, invalid drag frames and the drop timing.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in annotate.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, PRESSED_ATTRIBUTE } from '../../../demo';
import {
  browserMatches,
  currentCaption,
  finishDockedRun,
  holdClock,
  playUntil,
  preferReducedMotion,
  region,
} from '../../../demo/test/landing-demo';
import { annotateTargetName, NOTE_FIRST_TEXT, NOTE_TEXT } from '../../../landing/annotate';
import { chartSvg } from '../../../test/chart-svg';
import {
  END_STEPS,
  highlightOptions,
  Island,
  liveChart,
  MOVE_LABEL,
  notePlace,
  undoAll,
  undoButton,
} from './annotate.test-support';
import { MEASURE_NOTE_DROP, NOTE_DROP_ATTRIBUTES } from './note-drop';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the stacked annotate desk', () => {
  it('keeps the drag caption through the moving note and lands at the established offset', async () => {
    await page.viewport(375, 812);
    const originalMedia = window.matchMedia.bind(window);
    let reduced = false;
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      if (query === COARSE_POINTER_QUERY) return originalMedia('all');
      if (query === '(prefers-reduced-motion: no-preference)')
        return originalMedia(reduced ? 'not all' : 'all');
      return originalMedia(query);
    });
    onTestFinished(() => media.mockRestore());
    holdClock();
    await render(<Island label="Drop" />);
    const island = region('Drop');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await playUntil(bar.getByText('Drag the note to open space', { exact: true }), { stepMs: 55 });
    const before = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(55);
        await new Promise(requestAnimationFrame);
        const after = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
        return Math.abs(after.left - before.left) > 10 || Math.abs(after.top - before.top) > 10;
      })
      .toBe(true);
    expect(currentCaption(bar)).toBe('Drag the note to open space');
    await finishDockedRun(island);
    const actual = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
    // A live rendering of the authored end state avoids the static renderer's text estimates.
    reduced = true;
    await render(<Island label="Established drop" />);
    const reference = region('Established drop');
    await expect
      .element(reference.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const expected = liveChart(reference);
    await expect.element(expected).toBeInTheDocument();
    await expect.poll(() => notePlace(chartSvg(expected.element()), NOTE_TEXT)).toEqual(actual);
    expect(currentCaption(bar)).toBe('');
    expect(await undoAll(island)).toEqual(END_STEPS);
  });
});

it('Pressing the highlighted chart line drops an open note draft', async () => {
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  await render(<Island label="No-op draft" />);
  const island = region('No-op draft');
  const field = island.getByRole('textbox', { name: 'Text', exact: true });
  await expect
    .poll(
      async () => {
        await vi.advanceTimersByTimeAsync(55);
        const input = field.query();
        return (
          input instanceof HTMLInputElement &&
          input.value.length > NOTE_FIRST_TEXT.length &&
          input.value.length < NOTE_TEXT.length
        );
      },
      { interval: 0 },
    )
    .toBe(true);
  const target = island.getByRole('button', { name: 'Highlight Amazon', exact: true });
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(field).toHaveValue(NOTE_FIRST_TEXT);
  expect({
    highlighted: highlightOptions(island)
      .getByRole('radio', { checked: true })
      .elements()
      .map((element) => (element instanceof HTMLInputElement ? element.value : null)),
    undo: island.getByRole('button', { name: /^Undo:/ }).element().textContent,
  }).toEqual({
    highlighted: ['Amazon'],
    undo: `Undo: Add the note “${NOTE_FIRST_TEXT}”`,
  });
});

it('A failed note measurement logs once and leaves Annotate usable', async () => {
  preferReducedMotion();
  const nativeRect = Element.prototype.getBoundingClientRect;
  const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    if (this.classList.contains('oc-annotation-label')) return new DOMRect(Number.NaN, 0, 20, 20);
    return nativeRect.call(this);
  });
  const errors: unknown[][] = [];
  const consoleError = vi
    .spyOn(console, 'error')
    .mockImplementation((...args: unknown[]) => errors.push(args));
  onTestFinished(() => {
    rect.mockRestore();
    consoleError.mockRestore();
  });
  await render(<Island label="Failed measurement" />);
  const island = region('Failed measurement');
  const move = island.getByRole('button', { name: annotateTargetName.note });
  await expect.element(move).toBeVisible();
  move.element().focus();
  await userEvent.keyboard('{Enter}');
  await expect
    .poll(() =>
      errors.filter((entry) => entry[0] === 'The annotate demo could not preview its note drag.'),
    )
    .toEqual([
      [
        'The annotate demo could not preview its note drag.',
        'The note drawing has no finite position.',
      ],
    ]);
  await highlightOptions(island).getByText('Apple', { exact: true }).click();
  await expect.element(island.getByRole('button', { name: 'Undo: Highlight Apple' })).toBeVisible();
  await expect.element(liveChart(island).getByText(NOTE_TEXT, { exact: true })).toBeVisible();
  await expect
    .poll(() => chartSvg(liveChart(island).element()).classList.contains('oc-transitioning'))
    .toBe(false);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(
    errors.filter((entry) => entry[0] === 'The annotate demo could not preview its note drag.'),
  ).toEqual([
    [
      'The annotate demo could not preview its note drag.',
      'The note drawing has no finite position.',
    ],
  ]);
});

it('Invalid drag frames leave the note and Undo history unchanged', async () => {
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  const nativeRect = SVGSVGElement.prototype.getBoundingClientRect;
  const rect = vi
    .spyOn(SVGSVGElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: SVGSVGElement) {
      const box = nativeRect.call(this);
      return new DOMRect(box.x, box.y, 1e-300, box.height);
    });
  const errors: unknown[][] = [];
  const consoleError = vi
    .spyOn(console, 'error')
    .mockImplementation((...args: unknown[]) => errors.push(args));
  onTestFinished(() => {
    rect.mockRestore();
    consoleError.mockRestore();
  });
  await render(<Island label="Failed preview" />);
  const island = region('Failed preview');
  await expect
    .poll(
      async () => {
        await vi.advanceTimersByTimeAsync(55);
        return (
          island
            .getByRole('button', { name: `Undo: Edit the note “${NOTE_FIRST_TEXT}”` })
            .query() !== null
        );
      },
      { interval: 0 },
    )
    .toBe(true);
  island.getByRole('button', { name: 'Pause demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  const host = island.element().querySelector<HTMLElement>('.demo-live');
  if (!host) throw new Error('Missing measured chart host');
  const corruptMeasurement = () =>
    host.setAttribute(NOTE_DROP_ATTRIBUTES.x, String(Number.MAX_VALUE));
  host.addEventListener(MEASURE_NOTE_DROP, corruptMeasurement);
  onTestFinished(() => host.removeEventListener(MEASURE_NOTE_DROP, corruptMeasurement));
  island.getByRole('button', { name: 'Play demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  await finishDockedRun(island);
  expect(errors).toEqual([
    [
      'The annotate demo could not preview its note drag.',
      'The drag frame has no finite note offset.',
    ],
  ]);
  await expect.element(liveChart(island).getByText(NOTE_TEXT, { exact: true })).toBeVisible();
  await expect
    .element(island.getByRole('button', { name: `Undo: Edit the note “${NOTE_FIRST_TEXT}”` }))
    .toBeVisible();
});

it('The note reaches its drop after 1400ms of dragging', async () => {
  await page.viewport(375, 812);
  const originalMedia = window.matchMedia.bind(window);
  let reduced = false;
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    if (query === COARSE_POINTER_QUERY) return originalMedia('all');
    if (query === '(prefers-reduced-motion: no-preference)')
      return originalMedia(reduced ? 'not all' : 'all');
    return originalMedia(query);
  });
  onTestFinished(() => media.mockRestore());
  const position = (drawing: Element) => {
    const origin = drawing.getBoundingClientRect();
    const box = page
      .elementLocator(drawing)
      .getByText(NOTE_TEXT, { exact: true })
      .element()
      .getBoundingClientRect();
    return { left: box.left - origin.left, top: box.top - origin.top };
  };
  holdClock();
  const { gsap } = await import('gsap');
  const timeline = gsap.globalTimeline;
  const paused = timeline.paused();
  timeline.pause();
  onTestFinished(() => {
    timeline.paused(paused);
  });
  let pressed = false;
  const observer = new MutationObserver((records) => {
    for (const { target } of records) {
      if (
        target instanceof HTMLElement &&
        target.getAttribute('aria-label') === annotateTargetName.note &&
        target.hasAttribute(PRESSED_ATTRIBUTE)
      )
        pressed = true;
    }
  });
  observer.observe(document.body, {
    attributes: true,
    subtree: true,
    attributeFilter: [PRESSED_ATTRIBUTE],
  });
  onTestFinished(() => observer.disconnect());
  await render(<Island label="Timed drag" />);
  const island = region('Timed drag');
  await expect
    .poll(
      async () => {
        await vi.advanceTimersByTimeAsync(55);
        timeline.totalTime(timeline.totalTime() + 0.055);
        await new Promise(requestAnimationFrame);
        return pressed;
      },
      { interval: 0 },
    )
    .toBe(true);
  // Finish the arrow's press-down while the script clock is still held.
  timeline.totalTime(timeline.totalTime() + 1);
  await vi.advanceTimersByTimeAsync(0);
  // Observe the drawing on both sides of the 1400ms drag boundary.
  await vi.advanceTimersByTimeAsync(1366);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(undoButton(island).element().textContent).toBe(`Undo: Edit the note “${NOTE_FIRST_TEXT}”`);
  const before = position(chartSvg(liveChart(island).element()));
  await vi.advanceTimersByTimeAsync(33);
  expect(undoButton(island).element().textContent).toBe(`Undo: Edit the note “${NOTE_FIRST_TEXT}”`);
  await vi.advanceTimersByTimeAsync(1);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(position(chartSvg(liveChart(island).element()))).not.toEqual(before);
  expect(undoButton(island).element().textContent).toBe(MOVE_LABEL);
  const drop = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);

  // Read the authored position from a live end-state chart after measuring the
  // timed drop, so a cold font draw cannot become the reference position.
  reduced = true;
  await render(<Island label="Timed drop reference" />);
  const reference = region('Timed drop reference');
  await expect
    .element(reference.getByRole('group', { name: 'Parts of the chart' }))
    .toBeInTheDocument();
  await document.fonts.ready;
  await expect
    .poll(() => notePlace(chartSvg(liveChart(reference).element()), NOTE_TEXT))
    .toEqual(drop);
});
