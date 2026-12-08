/**
 * The embed-compare figure in Chromium, with the real chart drawn into both
 * frames: the slider sets both frames' width, the fixed-height frame keeps the
 * height it was measured at (480 px wide) while the chart inside takes the
 * height it needs, and says what that crops, and the resized frame follows the
 * chart.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { sampleProject } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import { LINE_TITLE, lineSpec } from '../../../test/blog-figure-specs';
import { EmbedCompare } from './EmbedCompare';

const PROJECT = sampleProject(lineSpec);

/** The figure with a stand-in still block. */
function Figure() {
  return (
    <EmbedCompare project={PROJECT}>
      <svg role="img" aria-label="Static fallback" />
    </EmbedCompare>
  );
}

/** One side of the figure: its height note, the fit sentence under it, and the frame's and drawing's boxes. */
function side(name: string) {
  const region = page.getByRole('region', { name, exact: true });
  const frame = region.getByRole('group', { name: /^Frame, \d+ px wide$/ });
  return {
    height: () => region.getByText(/^Height (set once|follows)/).element().textContent ?? '',
    fit: () => region.getByRole('status').query()?.textContent ?? null,
    frame: () => frame.element().getBoundingClientRect(),
    drawing: region.getByRole('img', { name: new RegExp(LINE_TITLE) }),
  };
}

/** Moves the slider to its least or greatest width from the keyboard. */
async function setWidth(key: '{Home}' | '{End}'): Promise<void> {
  (page.getByRole('slider', { name: 'Page width' }).element() as HTMLElement).focus();
  await userEvent.keyboard(key);
}

const FIXED = 'Fixed-height iframe';
const RESIZED = 'Iframe resized by the host page';

/** The pixel count in a sentence such as "Height set once, at 480 px wide: 516 px.". */
function lastPx(text: string | undefined): number {
  return Number(/(\d+) px\.$/.exec(text ?? '')?.[1]);
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(() => {
  window.scrollTo(0, 0);
});

describe('the embed-compare figure', () => {
  it('starts both frames at 480 px with the fixed one measured from its first draw', async () => {
    await render(<Figure />);
    const fixed = side(FIXED);
    const resized = side(RESIZED);
    await expect.element(fixed.drawing).toBeVisible();
    await expect.element(resized.drawing).toBeVisible();
    await expect.element(page.getByRole('slider', { name: 'Page width' })).toHaveValue('480');
    await expect.poll(() => lastPx(fixed.height())).toBeGreaterThan(0);
    const measured = lastPx(fixed.height());
    expect(fixed.height()).toBe(`Height set once, at 480 px wide: ${measured} px.`);
    expect(fixed.fit()).toBe('The chart fits.');
    expect(resized.height()).toBe(`Height follows the chart: ${measured} px.`);
    // Each frame is its width and the drawn height, inside a 1 px rule on each side.
    expect(Math.round(fixed.frame().width)).toBe(482);
    expect(Math.round(fixed.frame().height)).toBe(measured + 2);
    expect(Math.round(resized.frame().width)).toBe(482);
    expect(Math.round(resized.frame().height)).toBe(measured + 2);
  });

  it('keeps the fixed frame at its first height while the chart narrows, and says what it cuts off', async () => {
    await render(<Figure />);
    const fixed = side(FIXED);
    const resized = side(RESIZED);
    await expect.element(fixed.drawing).toBeVisible();
    await expect.poll(() => lastPx(fixed.height())).toBeGreaterThan(0);
    const measured = lastPx(fixed.height());

    await setWidth('{Home}');
    await expect.poll(() => Math.round(fixed.frame().width)).toBe(282);
    expect(Math.round(resized.frame().width)).toBe(282);
    // Narrower, the title wraps and the chart needs more height than the frame has.
    await expect.poll(() => lastPx(resized.height())).toBeGreaterThan(measured);
    const needed = lastPx(resized.height());
    expect(Math.round(resized.frame().height)).toBe(needed + 2);
    expect(Math.round(fixed.frame().height)).toBe(measured + 2);
    expect(fixed.height()).toBe(`Height set once, at 480 px wide: ${measured} px.`);
    expect(fixed.fit()).toBe(`The bottom ${needed - measured} px of the chart is cut off.`);
  });

  it('says how much empty space the fixed frame leaves where the chart needs less height', async () => {
    await render(<Figure />);
    const fixed = side(FIXED);
    const resized = side(RESIZED);
    await expect.element(fixed.drawing).toBeVisible();
    await expect.poll(() => lastPx(fixed.height())).toBeGreaterThan(0);
    const measured = lastPx(fixed.height());

    // A step or two narrower than the measured width the chart is shorter, not yet wrapping more.
    (page.getByRole('slider', { name: 'Page width' }).element() as HTMLElement).focus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await expect.poll(() => Math.round(fixed.frame().width)).toBe(462);
    await expect.poll(() => lastPx(resized.height())).toBeLessThan(measured);
    const needed = lastPx(resized.height());
    expect(fixed.height()).toBe(`Height set once, at 480 px wide: ${measured} px.`);
    expect(fixed.fit()).toBe(`${measured - needed} px of empty space under the chart.`);
  });
});
