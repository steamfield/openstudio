/**
 * The publish frame in Chromium, with the real chart drawn through
 * `mountVisualization`: the width radios redraw the chart at each preset, the
 * frame's edge drags (or steps from the keyboard) to any width between Phone
 * and the column, and the demo pointer's script walks Tablet, Phone, a drag of
 * the edge and back to Desktop. Reduced motion leaves the frame to the reader;
 * a coarse pointer autoplays the script's beats on a held clock. The
 * live chart waits for the section's reveal entrance, with the static fallback
 * shown until then.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PUBLISH_DRAG_PX, PUBLISH_SAMPLE, publishCopy } from '../../../landing/publish';
import { sampleProject } from '../../../lib/studio-demo';
import { chartSvg } from '../../../test/chart-svg';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
} from '../../../test/landing-demo';
import { COARSE_POINTER_QUERY } from '../../shared/demo-pointer';
import { LIVE_UNAVAILABLE_TEXT } from '../../shared/StillNote';
import { type FrameWidth, PublishFrame } from './PublishFrame';
import '../../../styles/global.css';
import './publish.css';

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
      resizeLabel={publishCopy.resizeLabel}
      customLabel={publishCopy.customLabel}
    >
      <svg role="img" aria-label="Static fallback" />
    </PublishFrame>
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
    edge: region.getByRole('slider', { name: publishCopy.resizeLabel }),
    readout: region.getByText(/px wide/),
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

/** The edge's slider values: its least, greatest and current width. */
function edgeValues(label = MAIN) {
  const edge = frame(label).edge.element();
  return {
    min: Number(edge.getAttribute('aria-valuemin')),
    max: Number(edge.getAttribute('aria-valuemax')),
    now: Number(edge.getAttribute('aria-valuenow')),
  };
}

/** The readout now and every one the frame shows from now on, in order, without repeats. */
function recordReadouts(label = MAIN): string[] {
  const shown = [frame(label).readout.element().textContent ?? ''];
  const observer = new MutationObserver(() => {
    const text = frame(label).readout.query()?.textContent ?? null;
    if (text !== null && shown.at(-1) !== text) shown.push(text);
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  onTestFinished(() => observer.disconnect());
  return shown;
}

// Wide enough that the column holds Desktop's 1280 px unscaled, as on a desktop monitor.
beforeEach(async () => {
  await page.viewport(1440, 900);
});

afterEach(() => {
  window.scrollTo(0, 0);
});

describe('the publish frame', () => {
  it('rests at Desktop and redraws the chart at 320, 768 and 1280 pixels as the reader picks each width', async () => {
    preferReducedMotion();
    await render(<Frame />);
    const { pick, readout, chart, fallback } = frame();
    await expect.element(chart).toBeInTheDocument();
    await expect.poll(() => chartWidth()).toBe(1280);
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');

    for (const { label, width } of WIDTHS) {
      await pick(label).click();
      await expect.element(readout).toHaveTextContent(`${label}, ${width} px wide`);
      await expect.poll(() => chartWidth()).toBe(width);
      expect(checked()).toEqual(WIDTHS.map((option) => option.label === label));
    }
    await expect.element(fallback).not.toBeInTheDocument();
  });

  it('dragging the edge redraws the chart at the width between the presets, with no preset picked', async () => {
    preferReducedMotion();
    await render(<Frame />);
    const { pick, edge, readout } = frame();
    await pick('Phone').click();
    await expect.poll(() => chartWidth()).toBe(320);

    const handle = edge.element();
    const stage = handle.parentElement?.parentElement as HTMLElement;
    const from = handle.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    const grip = { x: Math.round(from.width / 2), y: Math.round(from.height / 2) };
    await userEvent.dragAndDrop(handle, stage, {
      sourcePosition: grip,
      targetPosition: {
        x: Math.round(from.left - box.left) + grip.x + 200,
        y: Math.round(from.top - box.top) + grip.y,
      },
      steps: 10,
    });

    await expect.element(readout).toHaveTextContent('Custom, 520 px wide');
    await expect.poll(() => chartWidth()).toBe(520);
    expect(checked()).toEqual([false, false, false]);
    expect(edgeValues().now).toBe(520);
    // The edge stands where the drop was, beside a frame drawn at its full 520 px.
    expect(Math.round(handle.getBoundingClientRect().left - from.left)).toBe(200);

    await pick('Tablet').click();
    await expect.element(readout).toHaveTextContent('Tablet, 768 px wide');
    await expect.poll(() => chartWidth()).toBe(768);
  });

  it('the edge steps from the keyboard, and keeps between Phone and the widest unscaled frame', async () => {
    // A laptop window: the column is narrower than Desktop, so the edge stops short of it.
    await page.viewport(1280, 900);
    preferReducedMotion();
    await render(<Frame />);
    const { pick, edge, readout } = frame();
    await pick('Phone').click();
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    const { min, max } = edgeValues();
    expect(min).toBe(320);
    expect(max).toBeGreaterThan(768);
    expect(max).toBeLessThan(1280);

    (edge.element() as HTMLElement).focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(readout).toHaveTextContent('Custom, 330 px wide');
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await expect.element(readout).toHaveTextContent('Custom, 380 px wide');
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(readout).toHaveTextContent('Custom, 370 px wide');
    await userEvent.keyboard('{End}');
    await expect.element(readout).toHaveTextContent(`Custom, ${max} px wide`);
    await expect.poll(() => chartWidth()).toBe(max);
    await userEvent.keyboard('{ArrowRight}');
    expect(edgeValues().now).toBe(max);
    await userEvent.keyboard('{Home}');
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    expect(checked()).toEqual([true, false, false]);
  });

  it("plays Tablet, Phone, a drag of the edge through the widths between, then Desktop, the server render's width", async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Frame />);
    const { region, readout } = frame();
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');
    await expect.poll(() => chartWidth()).toBe(1280);
    const shown = recordReadouts();
    // A step that failed would log and jump to the end state, which is Desktop too.
    const error = vi.spyOn(console, 'error');
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    await expect.element(region.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(error).not.toHaveBeenCalled();

    const custom = shown.filter((text) => text.startsWith('Custom'));
    expect(shown).toEqual([
      'Desktop, 1280 px wide',
      'Tablet, 768 px wide',
      'Phone, 320 px wide',
      ...custom,
      'Desktop, 1280 px wide',
    ]);
    // The drag passes through widths between, widening all the way, and lets go at Phone plus its distance.
    const dragged = custom.map((text) => Number(/(\d+) px/.exec(text)?.[1]));
    expect(dragged.length).toBeGreaterThan(5);
    expect(dragged).toEqual([...dragged].sort((a, b) => a - b));
    expect(dragged.at(-1)).toBe(320 + PUBLISH_DRAG_PX);
    await expect.poll(() => chartWidth()).toBe(1280);
    expect(checked()).toEqual([false, false, true]);
  });

  it('under reduced motion a phone rests at Phone, unscaled and without the edge', async () => {
    await page.viewport(390, 844);
    preferReducedMotion();
    await render(<Frame />);
    const { readout, chart, edge } = frame();
    await expect.poll(() => chartWidth()).toBe(320);
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    expect(checked()).toEqual([true, false, false]);
    // No room to drag beside a phone-width frame, so no edge takes any.
    expect(edge.query()).toBeNull();
    // Drawn at zoom 1: the chart takes the 320 px it was laid out at.
    expect(chartSvg(chart.element()).getBoundingClientRect().width).toBe(320);
  });

  it('on a phone autoplays the presets without dragging an edge', async () => {
    await page.viewport(390, 844);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Frame />);
    const { region } = frame();
    await expect.element(frame().readout).toHaveTextContent('Desktop, 1280 px wide');
    const shown = recordReadouts();
    // A step that failed would log and jump to the end state, which is Desktop too.
    const error = vi.spyOn(console, 'error');
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    await expect.element(region.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(error).not.toHaveBeenCalled();
    expect(shown).toEqual([
      'Desktop, 1280 px wide',
      'Tablet, 768 px wide',
      'Phone, 320 px wide',
      'Desktop, 1280 px wide',
    ]);
  });

  it('shows the static fallback until the section’s entrance ends, then draws the chart', async () => {
    preferReducedMotion();
    document.documentElement.setAttribute('data-motion-ready', '');
    onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
    // The control frame sits outside any reveal, so it draws at once.
    await render(
      <>
        <section data-reveal="" aria-label="Publish section">
          <Frame />
        </section>
        <Frame label="Control preview" />
      </>,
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

  it('keeps the still and drops the width radios and edge when the chart fails to draw', async () => {
    preferReducedMotion();
    const broken = { ...PROJECT, spec: { ...PROJECT.spec, mark: 'no-such-mark' } };
    await render(<Frame project={broken as typeof PROJECT} />);
    const { region, fallback, edge } = frame();
    await expect.element(region.getByText(LIVE_UNAVAILABLE_TEXT)).toBeInTheDocument();
    await expect.element(fallback).toBeInTheDocument();
    await expect
      .element(region.getByRole('radiogroup', { name: publishCopy.widthGroup }))
      .not.toBeInTheDocument();
    await expect.element(edge).not.toBeInTheDocument();
    await expect.element(region.getByText(/px wide/)).not.toBeInTheDocument();
  });
});
