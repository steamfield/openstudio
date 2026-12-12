/**
 * The publish frame in Chromium, part one: the width radios, edge drags and keyboard steps, the script and phone fit.
 * Real chart drawn through `mountVisualization`; shared fixtures are in publish.test-support.tsx.
 */

import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PUBLISH_DRAG_PX, publishCopy } from '../../../landing/publish';
import { chartSvg } from '../../../test/chart-svg';
import { PublishFrame } from './PublishFrame';
import '../../../styles/global.css';
import './publish.css';
import { COARSE_POINTER_QUERY } from '../../../demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
} from '../../../demo/test/landing-demo';
import {
  chartWidth,
  checked,
  edgeValues,
  Frame,
  frame,
  PHONE_STATE,
  PROJECT,
  recordReadouts,
  WIDTHS,
  widthState,
} from './publish.test-support';

// Wide enough that the column holds Desktop's 1280 px unscaled, as on a desktop monitor.
beforeEach(async () => {
  await page.viewport(1440, 900);
});

afterEach(() => {
  window.scrollTo(0, 0);
});

describe('the publish frame', () => {
  it('without a phone slot keeps both server drawings and caps the visible phone fallback', async () => {
    await page.viewport(375, 812);
    const host = document.createElement('div');
    host.innerHTML = renderToString(
      <PublishFrame
        project={PROJECT}
        widths={WIDTHS}
        groupLabel={publishCopy.widthGroup}
        frameLabel="Fallback preview"
        resizeLabel={publishCopy.resizeLabel}
        customLabel={publishCopy.customLabel}
      >
        <svg role="img" aria-label="Fallback chart" width="880" height="400" />
      </PublishFrame>,
    );
    document.body.append(host);
    onTestFinished(() => host.remove());
    const preview = page.getByRole('region', { name: 'Fallback preview', exact: true });
    // The page renders 320px of drawing inside the fallback's two 1px borders.
    expect({
      images: preview
        .getByRole('img', { includeHidden: true })
        .elements()
        .map((image) => image.getAttribute('aria-label')),
      visibleWidths: preview
        .getByRole('img')
        .elements()
        .map((image) => Math.round(image.getBoundingClientRect().width)),
    }).toEqual({ images: ['Fallback chart', 'Fallback chart'], visibleWidths: [320] });
  });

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
    await expect
      .poll(() => chartSvg(frame().chart.element()).getBoundingClientRect().width)
      .toBe(520);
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

  // Keep this playback whole: intermediate drag readouts and the final Desktop state must
  // come from the same run in a measured column narrower than the advertised drawing.
  // The run redraws a 1280px chart at each preset and through the drag; on CI's runners those
  // real redraws take longer than the 5 s default wait, so this run gets 20 s inside a 30 s test.
  it(
    'at 1280 a fine-pointer run with an edge keeps the Desktop ending in a column narrower than Desktop',
    { timeout: 30_000 },
    async () => {
      await page.viewport(1280, 900);
      browserMatches(COARSE_POINTER_QUERY, false);
      holdClock();
      await render(
        <div className="page-container">
          <Frame />
        </div>,
      );
      const { region, readout, edge } = frame();
      await expect.element(edge).toBeVisible();
      await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');
      await expect.poll(() => chartWidth()).toBe(1280);
      expect(region.element().clientWidth).toBeLessThan(1280);
      const desktop = await widthState();
      expect(desktop.checked).toEqual([false, false, true]);
      expect(desktop.zoom).toBeLessThan(1);
      const shown = recordReadouts();
      const error = vi.spyOn(console, 'error');
      await expect
        .poll(
          async () => {
            await vi.advanceTimersByTimeAsync(500);
            return region.getByRole('button', { name: 'Replay demo' }).query() !== null;
          },
          { interval: 0, timeout: 20_000 },
        )
        .toBe(true);
      expect(error).not.toHaveBeenCalled();

      const custom = shown.filter((text) => text.startsWith('Custom'));
      expect(shown).toEqual([
        'Desktop, 1280 px wide',
        'Tablet, 768 px wide',
        'Phone, 320 px wide',
        ...custom,
        'Desktop, 1280 px wide',
      ]);
      const dragged = custom.map((text) => Number(/(\d+) px/.exec(text)?.[1]));
      expect(dragged.length).toBeGreaterThan(5);
      expect(dragged).toEqual([...dragged].sort((a, b) => a - b));
      expect(dragged[0]).toBeGreaterThan(320);
      expect(dragged.at(-1)).toBe(320 + PUBLISH_DRAG_PX);
      await expect.poll(() => widthState()).toEqual(desktop);
    },
  );

  it('under reduced motion a phone rests at Phone inside its borders and without the edge', async () => {
    await page.viewport(375, 812);
    preferReducedMotion();
    await render(<Frame />);
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
  });

  it('on a phone a wider preset draws the whole chart zoomed out, in a frame no taller than the drawing', async () => {
    await page.viewport(375, 812);
    preferReducedMotion();
    await render(<Frame />);
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
    const { region, chart, pick } = frame();
    /** The chart's laid-out box, its box on screen, and the frame's height below it. */
    const boxes = () => {
      const svg = chartSvg(chart.element());
      const drawn = svg.getBoundingClientRect();
      return {
        viewBox: svg.getAttribute('viewBox'),
        ratio: Math.round((drawn.height / drawn.width) * 100) / 100,
        // Measured below the drawing: the toolbar above it wraps where the host's font is wider.
        below: Math.round(region.element().getBoundingClientRect().bottom - drawn.bottom),
        around: Math.round(region.element().getBoundingClientRect().height - drawn.height),
      };
    };
    const phone = boxes();
    // The frame's rule is zoomed with the drawing, so the space below it may lose its two pixels.
    const sameBelow = () => {
      const now = boxes();
      return {
        ...now,
        below: Math.abs(now.below - phone.below) <= 2,
        around: Math.abs(now.around - phone.around) <= 2,
      };
    };
    for (const { label, width, height } of WIDTHS.slice(1)) {
      await pick(label).click();
      await expect.poll(sameBelow).toEqual({
        viewBox: `0 0 ${width} ${height}`,
        ratio: Math.round((height / width) * 100) / 100,
        below: true,
        around: true,
      });
    }
  });
});
