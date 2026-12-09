/**
 * The publish frame in Chromium, with the real chart drawn through
 * `mountVisualization`: the width radios redraw the chart at each preset, the
 * frame's edge drags (or steps from the keyboard) to any width between Phone
 * and the column. The script walks the presets and drags where the edge fits,
 * finishing at Desktop with a draggable edge or the resting preset without one.
 * Reduced motion leaves the frame to the reader; pointer runs use a held clock. The
 * live chart waits for the section's reveal entrance, with the static fallback
 * shown until then.
 */

import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PUBLISH_DRAG_PX, PUBLISH_SAMPLE, publishCopy } from '../../../landing/publish';
import { sampleProject } from '../../../lib/studio-demo';
import { chartSvg } from '../../../test/chart-svg';
import { type FrameWidth, PublishFrame } from './PublishFrame';
import '../../../styles/global.css';
import './publish.css';
import { COARSE_POINTER_QUERY, LIVE_UNAVAILABLE_TEXT } from '../../../demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
} from '../../../demo/test/landing-demo';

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

/**
 * Waits for the live chart's first draw. The first mount loads OpenChart's modules in
 * real time, which the held clock does not move, while `playUntil` spends the
 * player's 5 s settle budget in about ten paints.
 */
async function firstDraw(label = MAIN) {
  await expect.element(frame(label).chart).toBeInTheDocument();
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

/** The frame's complete visible width state, including its effective zoom. */
async function widthState(label = MAIN) {
  const { readout, chart, edge } = frame(label);
  const width = await chartWidth(label);
  const drawnWidth = chartSvg(chart.element()).getBoundingClientRect().width;
  return {
    readout: readout.element().textContent,
    checked: checked(label),
    width,
    drawnWidth,
    zoom: drawnWidth / width,
    edge: edge.query() ? edgeValues(label) : null,
  };
}

// The readout names the chart width; the border sits outside it.
const PHONE_STATE = {
  readout: 'Phone, 320 px wide',
  checked: [true, false, false],
  width: 320,
  drawnWidth: 320,
  zoom: 1,
  edge: null,
};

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

  it.each([
    true,
    false,
  ])('on a phone autoplays the presets and ends in the reduced-motion resting state (coarse pointer: %s)', async (coarse) => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, coarse);
    holdClock();
    await render(<Frame />);
    const { region } = frame();
    await expect.element(frame().readout).toHaveTextContent('Phone, 320 px wide');
    const shown = recordReadouts();
    const error = vi.spyOn(console, 'error');
    await firstDraw();
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    expect(error).not.toHaveBeenCalled();
    expect(shown).toEqual(['Phone, 320 px wide', 'Tablet, 768 px wide', 'Phone, 320 px wide']);
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
  });

  it.each([
    { from: 375, to: 1280, end: 'Desktop, 1280 px wide', width: 1280 },
    { from: 1280, to: 375, end: 'Phone, 320 px wide', width: 320 },
  ])('crossing from $from to $to mid-run ends immediately in the new column’s state for its edge', async ({
    from,
    to,
    end,
    width,
  }) => {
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
    await firstDraw();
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
    vi.useRealTimers();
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
  });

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
    await firstDraw();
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
    await firstDraw();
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
    await firstDraw();
    await playUntil(region.getByRole('button', { name: 'Replay demo' }));
    await expect.poll(() => widthState()).toEqual(PHONE_STATE);
    await page.viewport(1280, 900);
    await expect.element(edge).toBeVisible();
    await expect.element(readout).toHaveTextContent('Desktop, 1280 px wide');
    await expect.poll(() => chartWidth()).toBe(1280);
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
    await firstDraw();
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
    await firstDraw();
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

it.each([
  1440, 1280, 375, 360,
])('the drawn widths, readout and slider agree and fit the stage at %i', async (viewport) => {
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
});
