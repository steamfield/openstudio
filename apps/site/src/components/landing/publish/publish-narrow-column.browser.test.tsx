/**
 * The publish frame in Chromium, part two: width agreement at each viewport, touch drags, measured columns, takeover and failure.
 * Real chart drawn through `mountVisualization`; shared fixtures are in publish.test-support.tsx.
 */

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PUBLISH_DRAG_PX, publishCopy } from '../../../landing/publish';
import { chartSvg } from '../../../test/chart-svg';
import '../../../styles/global.css';
import './publish.css';
import { COARSE_POINTER_QUERY, LIVE_UNAVAILABLE_TEXT } from '../../../demo';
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

/** Records the frame's accessible slider presence without consecutive repeats. */
function recordSliders(): boolean[] {
  const { region } = frame();
  const shown: boolean[] = [];
  const record = () => {
    const present = region.getByRole('slider').query() !== null;
    if (shown.at(-1) !== present) shown.push(present);
  };
  record();
  const observer = new MutationObserver(record);
  observer.observe(region.element(), { subtree: true, childList: true, attributes: true });
  onTestFinished(() => observer.disconnect());
  return shown;
}

/** Drags a finger across the edge through Chromium's native touch input. */
async function touchDrag(element: Element, by: number) {
  const outer = window.frameElement?.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  const x = (outer?.left ?? 0) + box.left + box.width / 2;
  const y = (outer?.top ?? 0) + box.top + box.height / 2;
  const session = cdp();
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 4; step++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + (by * step) / 4, y }],
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

// Wide enough that the column holds Desktop's 1280 px unscaled, as on a desktop monitor.
beforeEach(async () => {
  await page.viewport(1440, 900);
});

afterEach(() => {
  window.scrollTo(0, 0);
});

describe('the publish frame', () => {
  it.each([true, false])(
    'on a phone autoplays the presets and ends in the reduced-motion resting state (coarse pointer: %s)',
    async (coarse) => {
      await page.viewport(375, 812);
      browserMatches(COARSE_POINTER_QUERY, coarse);
      holdClock();
      await render(<Frame />);
      const { region } = frame();
      await expect.element(frame().readout).toHaveTextContent('Phone, 320 px wide');
      const shown = recordReadouts();
      const error = vi.spyOn(console, 'error');
      await playUntil(region.getByRole('button', { name: 'Replay demo' }));
      expect(error).not.toHaveBeenCalled();
      expect(shown).toEqual(['Phone, 320 px wide', 'Tablet, 768 px wide', 'Phone, 320 px wide']);
      await expect.poll(() => widthState()).toEqual(PHONE_STATE);
    },
  );

  it.each([
    { from: 375, to: 1280, end: 'Desktop, 1280 px wide', width: 1280 },
    { from: 1280, to: 375, end: 'Phone, 320 px wide', width: 320 },
  ])(
    'crossing from $from to $to mid-run ends immediately in the new column’s state for its edge',
    async ({ from, to, end, width }) => {
      await page.viewport(from, 812);
      browserMatches(COARSE_POINTER_QUERY, true);
      holdClock();
      await render(
        <div className="page-container">
          <Frame />
        </div>,
      );
      const { region, readout, edge } = frame();
      const error = vi.spyOn(console, 'error');
      await playUntil(region.getByText('Tablet, 768 px wide', { exact: true }));
      await expect.element(readout).toHaveTextContent('Tablet, 768 px wide');
      if (from === 1280) await expect.element(edge).toBeVisible();
      const pause = region.getByRole('button', { name: 'Pause demo' });
      (pause.element() as HTMLElement).focus();
      await userEvent.keyboard('{Enter}');
      await expect.element(region.getByRole('button', { name: 'Play demo' })).toBeVisible();
      await page.viewport(to, 812);
      await expect.element(region.getByRole('button', { name: 'Replay demo' })).toBeVisible();
      await expect.poll(() => chartWidth()).toBe(width);
      await expect.element(readout).toHaveTextContent(end);
      expect(error).not.toHaveBeenCalled();
      const completed = await widthState();

      // A still island supplies the end state: Desktop with an edge, resting without one.
      vi.mocked(window.matchMedia).mockRestore();
      const original = window.matchMedia.bind(window);
      const preference = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
        if (query === COARSE_POINTER_QUERY) return original('all');
        if (query === '(prefers-reduced-motion: no-preference)') return original('not all');
        return original(query);
      });
      onTestFinished(() => preference.mockRestore());
      await render(
        <div className="page-container">
          <Frame label="End preview" />
        </div>,
      );
      if (to === 1280) {
        await expect.element(frame('End preview').readout).toHaveTextContent('Tablet, 768 px wide');
        await frame('End preview').pick('Desktop').click();
      }
      await expect.poll(() => chartWidth('End preview')).toBe(width);
      await expect.poll(() => widthState('End preview')).toEqual(completed);
      if (to === 375) expect(completed).toEqual(PHONE_STATE);
    },
  );

  it('a touch drag after playback keeps its custom width across the edge threshold and back', async () => {
    await page.viewport(1280, 900);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div className="page-container">
        <Frame />
      </div>,
    );
    const { region, edge, readout } = frame();
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    await expect.element(edge).toBeVisible();
    const custom = edgeValues().now - 200;
    await touchDrag(edge.element(), -200);
    await expect.element(readout).toHaveTextContent(`Custom, ${custom} px wide`);
    await expect.poll(() => chartWidth()).toBe(custom);
    expect(checked()).toEqual([false, false, false]);

    await page.viewport(375, 812);
    await expect.element(edge).not.toBeInTheDocument();
    await expect.element(readout).toHaveTextContent(`Custom, ${custom} px wide`);
    await expect.poll(() => chartWidth()).toBe(custom);
    expect(checked()).toEqual([false, false, false]);
    await page.viewport(1280, 900);
    await expect.element(edge).toBeVisible();
    await expect.element(readout).toHaveTextContent(`Custom, ${custom} px wide`);
    await expect.poll(() => chartWidth()).toBe(custom);
    expect(checked()).toEqual([false, false, false]);
  });

  it('after narrowing a measured wide column, Replay uses the no-edge script without exposing a slider', async () => {
    await page.viewport(1280, 900);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div className="page-container">
        <Frame />
      </div>,
    );
    const { region, edge, readout } = frame();
    const error = vi.spyOn(console, 'error');
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    await expect.element(edge).toBeVisible();
    await page.viewport(375, 812);
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
    const shown = recordReadouts();
    const sliders = recordSliders();
    // The toolbar is measured again at the new width before its control returns.
    await expect.element(region.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    (region.getByRole('button', { name: 'Replay demo' }).element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    expect(shown).toEqual(['Phone, 320 px wide', 'Tablet, 768 px wide', 'Phone, 320 px wide']);
    expect(sliders).toEqual([false]);
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
    expect(error).not.toHaveBeenCalled();
  });

  it('after widening a measured narrow column, Replay uses the edge script ending on Desktop', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div className="page-container">
        <Frame />
      </div>,
    );
    const { region, edge, readout } = frame();
    const error = vi.spyOn(console, 'error');
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
    await page.viewport(1280, 900);
    await expect.element(edge).toBeVisible();
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');
    await expect.poll(() => chartWidth()).toBe(1280);
    // Gaining the edge rebuilds the player, so its control returns a render after the chart redraws.
    await expect.element(region.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    const desktop = await widthState();
    const shown = recordReadouts();
    (region.getByRole('button', { name: 'Replay demo' }).element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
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
    expect(dragged.at(-1)).toBe(320 + PUBLISH_DRAG_PX);
    await expect.poll(() => widthState()).toEqual(desktop);
    expect(error).not.toHaveBeenCalled();
  });

  it('a reader taking over a narrow run keeps their selected preset', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Frame />);
    const { region, readout } = frame();
    await playUntil(region.getByText('Tablet, 768 px wide', { exact: true }));
    (region.getByRole('radio', { name: 'Phone' }).element() as HTMLElement).focus();
    await userEvent.keyboard(' ');
    await expect.element(region.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    await expect.element(readout).toHaveTextContent('Phone, 320 px wide');
    await expect.poll(() => chartWidth()).toBe(320);
    expect(checked()).toEqual([true, false, false]);

    (region.getByRole('button', { name: 'Replay demo' }).element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(region.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await expect.element(region.getByRole('button', { name: 'Play demo' })).toBeVisible();
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
    await userEvent.keyboard('{Enter}');
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
  });

  it('turning on reduced motion mid-run shows the narrow column’s resting state', async () => {
    await page.viewport(375, 812);
    const original = window.matchMedia.bind(window);
    const motion = original('all');
    let enabled = true;
    Object.defineProperty(motion, 'matches', { get: () => enabled });
    const preference = vi
      .spyOn(window, 'matchMedia')
      .mockImplementation((query) =>
        query === '(prefers-reduced-motion: no-preference)'
          ? motion
          : original(query === COARSE_POINTER_QUERY ? 'all' : query),
      );
    onTestFinished(() => preference.mockRestore());
    holdClock();
    await render(<Frame />);
    const { region, readout } = frame();
    await playUntil(region.getByText('Tablet, 768 px wide', { exact: true }));
    await expect.element(readout).toHaveTextContent('Tablet, 768 px wide');
    await expect.element(region.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    enabled = false;
    motion.dispatchEvent(new Event('change'));
    await expect.element(region.getByRole('button', { name: /demo$/ })).not.toBeInTheDocument();
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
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

it.each([1440, 1280, 375, 360])(
  'the drawn widths, readout and slider agree and fit the stage at %i',
  async (viewport) => {
    await page.viewport(viewport, 812);
    preferReducedMotion();
    await render(<Frame />);
    const { chart, pick, edge, readout } = frame();
    await expect.element(chart).toBeVisible();
    const fit = (gapAt: 'stage' | 'device' = 'stage') => {
      const svg = chartSvg(chart.element());
      const device = svg.parentElement?.parentElement;
      const sizer = device?.parentElement;
      const stage = sizer?.parentElement;
      if (!device || !sizer || !stage) throw new Error('Missing publish frame');
      const drawn = svg.getBoundingClientRect();
      const box = stage.getBoundingClientRect();
      return {
        // OpenChart draws at the advertised layout width. Zoom fits the whole frame, including borders.
        width: svg.viewBox.baseVal.width,
        hostWidth: device.clientWidth,
        drawn: Math.round(drawn.width),
        fitted: Math.round(sizer.getBoundingClientRect().right) <= Math.round(box.right),
        bottomGap: Math.round(
          (gapAt === 'device' ? device.getBoundingClientRect().bottom : box.bottom) - drawn.bottom,
        ),
      };
    };
    for (const preset of WIDTHS) {
      await pick(preset.label).click();
      await expect.element(readout).toHaveTextContent(`${preset.label}, ${preset.width} px wide`);
      await expect.poll(() => fit().width).toBe(preset.width);
      const state = fit();
      const svg = chartSvg(chart.element());
      const device = svg.parentElement?.parentElement;
      const zoom = Number.parseFloat((device as HTMLElement).style.zoom);
      expect({ width: state.hostWidth, drawn: state.drawn, fitted: state.fitted }).toEqual({
        width: preset.width,
        drawn: Math.round(preset.width * zoom),
        fitted: true,
      });
      if (edge.query()) {
        const values = edgeValues();
        expect(values).toEqual({
          min: 320,
          max: Math.min(1280, viewport - 16 - 2),
          now: Math.min(preset.width, values.max),
        });
      } else {
        expect(state.bottomGap).toBeGreaterThanOrEqual(0);
        expect(state.bottomGap).toBeLessThanOrEqual(2);
      }
    }
    if (edge.query()) {
      edge.element().focus();
      await userEvent.keyboard('{Home}{ArrowRight}');
      await expect.element(readout).toHaveTextContent('Custom, 330 px wide');
      // The wide stage reserves space across presets; the custom frame itself fits its drawing.
      await expect
        .poll(() => fit('device'))
        .toEqual({
          width: 330,
          hostWidth: 330,
          drawn: 330,
          fitted: true,
          bottomGap: 1,
        });
      expect(edgeValues().now).toBe(330);
    }
  },
);
