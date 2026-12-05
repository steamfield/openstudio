/**
 * The publish frame in Chromium, with the real chart drawn through
 * `mountVisualization` and the real GSAP scroll link: the width radios redraw
 * the chart at each preset, the scroll narrows the frame until the reader picks
 * a width, and where the scroll does not drive it (reduced motion, a narrow
 * window) the frame rests at the widest width that fits. The live chart waits
 * for the section's reveal entrance, with the static fallback shown until then.
 *
 * The islands sit between two screens of space so the page can scroll them
 * through the viewport. Reduced motion is the browser's own setting, emulated
 * through the DevTools protocol. Each scroll waits on a ScrollTrigger of the
 * test's own, or on a second frame that still follows, so a check that nothing
 * changed runs after the scroll was processed.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { cdp, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PUBLISH_SAMPLE, publishCopy } from '../../../landing/publish';
import { sampleProject } from '../../../lib/studio-demo';
import { loadMotionTools } from '../../../scripts/motion/register';
import { chartSvg } from '../../../test/chart-svg';
import { LIVE_UNAVAILABLE_TEXT } from '../../shared/StillNote';
import { type FrameWidth, PublishFrame } from './PublishFrame';

/** What Publish.astro passes: core's presets, with stand-in heights for the reserved space. */
const WIDTHS: FrameWidth[] = [
  { id: 'phone', label: 'Phone', width: 320, height: 620 },
  { id: 'tablet', label: 'Tablet', width: 768, height: 520 },
  { id: 'desktop', label: 'Desktop', width: 1280, height: 560 },
];

const PROJECT = sampleProject(PUBLISH_SAMPLE);
const CHART_NAME = /Longer lives, persistent gaps/;
const MAIN = 'Chart preview';

/** One publish frame, named `label`, with a stand-in static fallback. */
function Frame({ label = MAIN, project = PROJECT }: { label?: string; project?: typeof PROJECT }) {
  return (
    <PublishFrame
      project={project}
      widths={WIDTHS}
      groupLabel={publishCopy.widthGroup}
      frameLabel={label}
      followHint={publishCopy.followHint}
    >
      <svg role="img" aria-label="Static fallback" />
    </PublishFrame>
  );
}

/** A screen of space above and two below, so the frame can travel up the viewport. */
function Scrollable({ children }: { children: ReactNode }) {
  return (
    <div>
      <div style={{ height: '100vh' }} />
      {children}
      <div style={{ height: '200vh' }} />
    </div>
  );
}

/** The parts of the frame named `label`, found by role, name and text. */
function frame(label = MAIN) {
  const region = page.getByRole('region', { name: label });
  return {
    region,
    pick: (width: string) =>
      region
        .getByRole('radiogroup', { name: publishCopy.widthGroup })
        .getByText(width, { exact: true }),
    radios: region.getByRole('radio'),
    readout: region.getByText(/px wide/),
    hint: region.getByText(publishCopy.followHint),
    chart: region.getByRole('img', { name: CHART_NAME }),
    fallback: region.getByRole('img', { name: 'Static fallback' }),
  };
}

/** The width the live chart was laid out at, from its viewBox. */
async function chartWidth(label = MAIN): Promise<number> {
  const viewBox = chartSvg(frame(label).chart.element()).getAttribute('viewBox') ?? '';
  return Number(viewBox.split(' ')[2]);
}

/** Checked state of Phone, Tablet and Desktop, in that order. */
function checked(label = MAIN): boolean[] {
  return frame(label)
    .radios.elements()
    .map((radio) => (radio as HTMLInputElement).checked);
}

/** Scrolls so the frame's top sits at `fraction` of the viewport's height. */
function scrollFrameTo(fraction: number, label = MAIN) {
  const top = frame(label).region.element().getBoundingClientRect().top + window.scrollY;
  window.scrollTo(0, top - fraction * window.innerHeight);
}

/**
 * Scrolls as `scrollFrameTo` does and resolves once GSAP's ScrollTrigger has
 * processed the scroll: a trigger of the test's own, spanning the frame's whole
 * trip up the viewport, reaches the progress that scroll gives it.
 */
async function scrollFrameAndSettle(fraction: number) {
  const { ScrollTrigger } = await loadMotionTools();
  const probe = ScrollTrigger.create({
    trigger: frame().region.element(),
    start: 'top bottom',
    end: 'top top',
  });
  onTestFinished(() => probe.kill());
  scrollFrameTo(fraction);
  await expect.poll(() => probe.progress).toBeCloseTo(1 - fraction, 2);
}

/** Emulates the reader's reduced-motion setting for the rest of the test. */
async function preferReducedMotion() {
  const browser = cdp();
  await browser.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  onTestFinished(async () => {
    await browser.send('Emulation.setEmulatedMedia', { features: [] });
  });
}

beforeEach(async () => {
  await page.viewport(1280, 900);
  window.scrollTo(0, 0);
});

afterEach(() => {
  window.scrollTo(0, 0);
});

describe('the publish frame', () => {
  it('redraws the chart at 320, 768 and 1280 pixels as the reader picks each width', async () => {
    await render(
      <Scrollable>
        <Frame />
      </Scrollable>,
    );
    const { pick, readout, chart, fallback } = frame();
    await expect.element(chart).toBeInTheDocument();
    await expect.poll(() => chartWidth()).toBe(1280);

    for (const { label, width } of WIDTHS) {
      await pick(label).click();
      await expect.element(readout).toHaveTextContent(`${label}, ${width} px wide`);
      await expect.poll(() => chartWidth()).toBe(width);
      expect(checked()).toEqual(WIDTHS.map((option) => option.label === label));
    }
    await expect.element(fallback).not.toBeInTheDocument();
  });

  it('narrows from Desktop through Tablet to Phone as it scrolls, until the reader picks a width', async () => {
    // A second frame beside the first keeps following, to show when a scroll has been processed.
    await render(
      <Scrollable>
        <div style={{ display: 'flex', gap: 16 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Frame />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Frame label="Control preview" />
          </div>
        </div>
      </Scrollable>,
    );
    const main = frame();
    const control = frame('Control preview');
    await expect.poll(() => chartWidth()).toBe(1280);
    await expect.element(main.readout).toHaveTextContent('Desktop, 1280 px wide');
    await expect.element(main.hint).toBeVisible();

    scrollFrameTo(0.4);
    await expect.element(main.readout).toHaveTextContent('Tablet, 768 px wide');
    await expect.poll(() => chartWidth()).toBe(768);
    scrollFrameTo(0.05);
    await expect.element(main.readout).toHaveTextContent('Phone, 320 px wide');
    await expect.poll(() => chartWidth()).toBe(320);

    await main.pick('Desktop').click();
    await expect.element(main.readout).toHaveTextContent('Desktop, 1280 px wide');
    await expect.element(main.hint).not.toBeInTheDocument();
    // Where the scroll gives Tablet, and then Phone, the reader's Desktop holds.
    scrollFrameTo(0.4);
    await expect.element(control.readout).toHaveTextContent('Tablet, 768 px wide');
    scrollFrameTo(0.05);
    await expect.element(control.readout).toHaveTextContent('Phone, 320 px wide');
    await expect.element(main.readout).toHaveTextContent('Desktop, 1280 px wide');
    expect(await chartWidth()).toBe(1280);
    expect(checked()).toEqual([false, false, true]);
  });

  it('rests at Desktop under reduced motion while the section scrolls past, with the radios working', async () => {
    await page.viewport(1440, 900);
    await preferReducedMotion();
    await render(
      <Scrollable>
        <Frame />
      </Scrollable>,
    );
    const { pick, readout, hint } = frame();
    await expect.poll(() => chartWidth()).toBe(1280);

    await scrollFrameAndSettle(0.05);
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');
    expect(await chartWidth()).toBe(1280);
    await expect.element(hint).not.toBeInTheDocument();

    await pick('Phone').click();
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    await expect.poll(() => chartWidth()).toBe(320);
  });

  it('rests at Phone, unscaled, in a phone-width window, whatever the scroll', async () => {
    await page.viewport(390, 844);
    await render(
      <Scrollable>
        <Frame />
      </Scrollable>,
    );
    const { readout, chart, hint } = frame();
    await expect.poll(() => chartWidth()).toBe(320);
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    expect(checked()).toEqual([true, false, false]);

    await scrollFrameAndSettle(0.05);
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    await expect.element(hint).not.toBeInTheDocument();
    // Drawn at zoom 1: the chart takes the 320 px it was laid out at.
    expect(chartSvg(chart.element()).getBoundingClientRect().width).toBe(320);
  });

  it('shows the static fallback until the section’s entrance ends, then draws the chart', async () => {
    document.documentElement.setAttribute('data-motion-ready', '');
    onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
    // The control frame sits outside any reveal, so it draws at once.
    await render(
      <Scrollable>
        <section data-reveal="" aria-label="Publish section">
          <Frame />
        </section>
        <Frame label="Control preview" />
      </Scrollable>,
    );
    const main = frame();
    await expect.element(frame('Control preview').chart).toBeInTheDocument();
    await expect.element(main.fallback).toBeInTheDocument();
    await expect.element(main.chart).not.toBeInTheDocument();

    page
      .getByRole('region', { name: 'Publish section' })
      .element()
      .setAttribute('data-revealed', '');
    await expect.element(main.chart).toBeInTheDocument();
    await expect.element(main.fallback).not.toBeInTheDocument();
  });

  it('keeps the still and drops the width radios when the chart fails to draw', async () => {
    const broken = { ...PROJECT, spec: { ...PROJECT.spec, mark: 'no-such-mark' } };
    await render(
      <Scrollable>
        <Frame project={broken as typeof PROJECT} />
      </Scrollable>,
    );
    const { region, fallback } = frame();
    await expect.element(region.getByText(LIVE_UNAVAILABLE_TEXT)).toBeInTheDocument();
    await expect.element(fallback).toBeInTheDocument();
    await expect
      .element(region.getByRole('radiogroup', { name: publishCopy.widthGroup }))
      .not.toBeInTheDocument();
    await expect.element(region.getByText(/px wide/)).not.toBeInTheDocument();
  });
});
