/**
 * The embed-compare figure in Chromium, with the real chart drawn into both
 * frames: the edge sets both frames' width, the fixed-height frame keeps the
 * height it was measured at (720 px wide) while the chart inside takes the
 * height it needs, and says what that crops or leaves empty, and the resized
 * frame follows the chart.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { sampleProject } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import { EMBED_TITLE, embedSpec } from '../../../test/blog-figure-specs';
import { EmbedCompare } from './EmbedCompare';

const PROJECT = sampleProject(embedSpec);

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
    drawing: region.getByRole('img', { name: new RegExp(EMBED_TITLE) }),
    // The note's last word: it is on the drawing's bottom line however the note wraps, which
    // varies with the host's fonts, so a longer phrase can split across two lines.
    footer: () =>
      region
        .getByText(/inflation\.$/)
        .element()
        .getBoundingClientRect(),
  };
}

/** Moves the frames' edge to its least or greatest width from the keyboard. */
async function setWidth(key: '{Home}' | '{End}'): Promise<void> {
  (page.getByRole('slider', { name: 'Page width' }).element() as HTMLElement).focus();
  await userEvent.keyboard(key);
}

const FIXED = 'Fixed-height iframe';
const RESIZED = 'Iframe resized by the host page';

/** The pixel count in a sentence such as "Height set once, at 720 px wide: 516 px.". */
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
  it('starts both frames at 720 px with the fixed one measured from its first draw', async () => {
    await render(<Figure />);
    const fixed = side(FIXED);
    const resized = side(RESIZED);
    await expect.element(fixed.drawing).toBeVisible();
    await expect.element(resized.drawing).toBeVisible();
    await expect
      .element(page.getByRole('slider', { name: 'Page width' }))
      .toHaveAttribute('aria-valuenow', '720');
    await expect.poll(() => lastPx(fixed.height())).toBeGreaterThan(0);
    const measured = lastPx(fixed.height());
    expect(fixed.height()).toBe(`Height set once, at 720 px wide: ${measured} px.`);
    expect(fixed.fit()).toBe('The chart fits.');
    expect(resized.height()).toBe(`Height follows the chart: ${measured} px.`);
    // Each frame is its width and the drawn height, inside a 1 px rule on each side.
    expect(Math.round(fixed.frame().width)).toBe(722);
    expect(Math.round(fixed.frame().height)).toBe(measured + 2);
    expect(Math.round(resized.frame().width)).toBe(722);
    expect(Math.round(resized.frame().height)).toBe(measured + 2);
  });

  it('crops the bottom of the chart in the fixed frame on a narrow page, footer included', async () => {
    await render(<Figure />);
    const fixed = side(FIXED);
    const resized = side(RESIZED);
    await expect.element(fixed.drawing).toBeVisible();
    await expect.poll(() => lastPx(fixed.height())).toBeGreaterThan(0);
    const measured = lastPx(fixed.height());

    await setWidth('{Home}');
    await expect.poll(() => Math.round(fixed.frame().width)).toBe(242);
    expect(Math.round(resized.frame().width)).toBe(242);
    // Narrower, the text wraps onto more lines and the chart needs more height than the frame has.
    await expect.poll(() => lastPx(resized.height())).toBeGreaterThan(measured);
    const needed = lastPx(resized.height());
    expect(Math.round(resized.frame().height)).toBe(needed + 2);
    expect(Math.round(fixed.frame().height)).toBe(measured + 2);
    expect(fixed.height()).toBe(`Height set once, at 720 px wide: ${measured} px.`);
    expect(fixed.fit()).toBe(`The bottom ${needed - measured} px of the chart is cut off.`);
    // The cut is content: the footer runs past the frame's bottom rule in the fixed frame, and sits inside the resized one.
    expect(fixed.footer().bottom).toBeGreaterThan(fixed.frame().bottom);
    expect(resized.footer().bottom).toBeLessThan(resized.frame().bottom);
  });

  it('leaves empty space under the chart in the fixed frame on a wide page', async () => {
    await render(<Figure />);
    const fixed = side(FIXED);
    const resized = side(RESIZED);
    await expect.element(fixed.drawing).toBeVisible();
    await expect.poll(() => lastPx(fixed.height())).toBeGreaterThan(0);
    const measured = lastPx(fixed.height());
    // Room between the footer, the chart's last line, and the frame's bottom rule at the measured width.
    const slack = () => fixed.frame().bottom - fixed.footer().bottom;
    const slackAtMeasured = slack();

    await setWidth('{End}');
    await expect.poll(() => Math.round(fixed.frame().width)).toBe(962);
    await expect.poll(() => lastPx(resized.height())).toBeLessThan(measured);
    const needed = lastPx(resized.height());
    expect(fixed.height()).toBe(`Height set once, at 720 px wide: ${measured} px.`);
    expect(fixed.fit()).toBe(`${measured - needed} px of empty space under the chart.`);
    // The gap is visible: the footer ends that much further above the frame's bottom rule.
    expect(Math.round(slack() - slackAtMeasured)).toBe(measured - needed);
  });

  it('moves the edge from the keyboard, ten pixels an arrow press and fifty with Shift', async () => {
    await render(<Figure />);
    await expect.element(side(FIXED).drawing).toBeVisible();
    const edge = page.getByRole('slider', { name: 'Page width' });
    (edge.element() as HTMLElement).focus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await expect.element(edge).toHaveAttribute('aria-valuenow', '700');
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await expect.element(edge).toHaveAttribute('aria-valuenow', '750');
    await expect.poll(() => Math.round(side(FIXED).frame().width)).toBe(752);
    await expect.element(page.getByText('Page width, 750 px')).toBeVisible();
  });

  it('follows the pointer when the edge is dragged', async () => {
    await render(<Figure />);
    const fixed = side(FIXED);
    await expect.element(fixed.drawing).toBeVisible();
    const edge = page.getByRole('slider', { name: 'Page width' });
    const frame = fixed.frame();
    const edgeBox = edge.element().getBoundingClientRect();
    // The edge's centre starts 730 px from the frames' left (720 wide, two rules, half the 16 px grip); dropping it
    // at 300 px moves it 430 px left, so the page is 290 px wide.
    await userEvent.dragAndDrop(edge, page.getByRole('region', { name: FIXED, exact: true }), {
      targetPosition: { x: 300, y: edgeBox.top - frame.top },
    });
    await expect.element(edge).toHaveAttribute('aria-valuenow', '290');
    await expect.poll(() => Math.round(fixed.frame().width)).toBe(292);
  });
});
