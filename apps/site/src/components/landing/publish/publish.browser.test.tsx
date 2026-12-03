/**
 * The publish frame in Chromium, with the real chart drawn through
 * `mountVisualization` and the real GSAP scroll link: the width toggle redraws
 * the chart at each preset, the scroll narrows the frame until the reader
 * presses a width, and under reduced motion the frame stays at Desktop.
 * The island sits between two screens of space so the page can scroll it
 * through the viewport. Reduced motion is the browser's own setting, emulated
 * through the DevTools protocol.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { cdp, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PUBLISH_SAMPLE } from '../../../landing/publish';
import { sampleProject } from '../../../lib/studio-demo';
import { type FrameWidth, PublishFrame } from './PublishFrame';

/** What Publish.astro passes: core's presets, as studio-export's previewWidths reads them. */
const WIDTHS: FrameWidth[] = [
  { id: 'phone', label: 'Phone', width: 320 },
  { id: 'tablet', label: 'Tablet', width: 768 },
  { id: 'desktop', label: 'Desktop', width: 1280 },
];

const CHART_NAME = /Longer lives, persistent gaps/;

async function renderFrame() {
  const screen = await render(
    <div>
      <div style={{ height: '100vh' }} />
      <PublishFrame
        project={sampleProject(PUBLISH_SAMPLE)}
        widths={WIDTHS}
        groupLabel="Preview width"
      >
        <svg role="img" aria-label="Static fallback" />
      </PublishFrame>
      <div style={{ height: '200vh' }} />
    </div>,
  );
  const widths = screen.getByRole('group', { name: 'Preview width' });
  return {
    screen,
    widthButton: (label: string) => widths.getByRole('button', { name: label, exact: true }),
    readout: screen.getByText(/px wide$/),
    chart: screen.getByRole('img', { name: CHART_NAME }),
  };
}

/** The width the live chart was laid out at, from its viewBox. */
async function chartWidth(
  chart: Awaited<ReturnType<typeof renderFrame>>['chart'],
): Promise<number> {
  const viewBox = (await chart.findElement()).getAttribute('viewBox') ?? '';
  return Number(viewBox.split(' ')[2]);
}

/** Scrolls so the frame's top sits at `fraction` of the viewport's height. */
function scrollFrameTo(fraction: number) {
  const frame = document.querySelector('.publish-frame');
  if (!frame) throw new Error('The publish frame is not on the page.');
  const top = frame.getBoundingClientRect().top + window.scrollY;
  window.scrollTo(0, top - fraction * window.innerHeight);
}

/** Pressed state of Phone, Tablet and Desktop, in that order. */
async function pressed(widthButton: (label: string) => ReturnType<typeof page.getByRole>) {
  return Promise.all(
    WIDTHS.map(async ({ label }) =>
      (await widthButton(label).findElement()).getAttribute('aria-pressed'),
    ),
  );
}

beforeEach(async () => {
  await page.viewport(1280, 900);
  window.scrollTo(0, 0);
});

afterEach(() => {
  window.scrollTo(0, 0);
});

describe('the publish frame', () => {
  it('redraws the chart at 320, 768 and 1280 pixels as the reader presses each width', async () => {
    const { widthButton, readout, chart } = await renderFrame();
    await expect.element(chart).toBeInTheDocument();
    await expect.poll(() => chartWidth(chart)).toBe(1280);

    for (const { label, width } of WIDTHS) {
      await widthButton(label).click();
      await expect.element(readout).toHaveTextContent(`${label}, ${width} px wide`);
      await expect.poll(() => chartWidth(chart)).toBe(width);
      expect(await pressed(widthButton)).toEqual(
        WIDTHS.map((option) => String(option.label === label)),
      );
    }
    await expect
      .element(page.getByRole('img', { name: 'Static fallback' }))
      .not.toBeInTheDocument();
  });

  it('narrows from Desktop through Tablet to Phone as it scrolls, until the reader presses a width', async () => {
    const { widthButton, readout, chart } = await renderFrame();
    await expect.poll(() => chartWidth(chart)).toBe(1280);
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');

    scrollFrameTo(0.4);
    await expect.element(readout).toHaveTextContent('Tablet, 768 px wide');
    await expect.poll(() => chartWidth(chart)).toBe(768);
    scrollFrameTo(0.05);
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    await expect.poll(() => chartWidth(chart)).toBe(320);

    await widthButton('Desktop').click();
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');
    // Where the scroll would give Tablet, and then Phone, the reader's Desktop holds.
    scrollFrameTo(0.4);
    await new Promise(requestAnimationFrame);
    scrollFrameTo(0.05);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');
    await expect.poll(() => chartWidth(chart)).toBe(1280);
    expect(await pressed(widthButton)).toEqual(['false', 'false', 'true']);
  });

  it('stays at Desktop under reduced motion while the section scrolls past, with the toggle working', async () => {
    const browser = cdp();
    await browser.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    onTestFinished(async () => {
      await browser.send('Emulation.setEmulatedMedia', { features: [] });
    });
    const { widthButton, readout, chart } = await renderFrame();
    await expect.poll(() => chartWidth(chart)).toBe(1280);

    scrollFrameTo(0.05);
    // Give the scroll link the frames it would need to move the frame, had motion been allowed.
    await import('../../../scripts/motion/register').then(({ loadMotionTools }) =>
      loadMotionTools(),
    );
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');
    expect(await chartWidth(chart)).toBe(1280);

    await widthButton('Phone').click();
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    await expect.poll(() => chartWidth(chart)).toBe(320);
  });
});
