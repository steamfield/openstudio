/**
 * The vision figure in Chromium, with the real chart: the "Color vision"
 * radiogroup redraws the same chart with the palette as each kind of color
 * vision sees it, using OpenChart's `simulateColorBlindness`, and the pointer
 * visits every option once.
 */
import { simulateColorBlindness } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { sampleProject } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import { holdClock, playUntil, preferReducedMotion } from '../../../demo/test/landing-demo';
import {
  COLUMN_TITLE,
  columnSpec,
  RANGE_COLORS,
  rangeColumnSpec,
} from '../../../test/blog-figure-specs';
import { chartSvg } from '../../../test/chart-svg';
import { VisionFigure } from './VisionFigure';

const HEIGHTS = { narrow: 360, wide: 440 };
const PROJECT = sampleProject(columnSpec);

/** The figure with a stand-in still. */
function Figure() {
  return (
    <VisionFigure project={PROJECT} heights={HEIGHTS}>
      <div data-still="wide">
        <svg role="img" aria-label="Static fallback" />
      </div>
    </VisionFigure>
  );
}

/** The figure's parts, found by role and visible text. */
function figure() {
  const group = page.getByRole('radiogroup', { name: 'Color vision' });
  return {
    pick: (label: string) => group.getByText(label, { exact: true }),
    radio: (label: string) => page.getByRole('radio', { name: label }),
    drawing: page.getByRole('img', { name: new RegExp(COLUMN_TITLE) }),
    replay: page.getByRole('button', { name: 'Replay demo' }),
  };
}

/** `color` as the `rgb(r, g, b)` text the browser reports for it. */
function asRgb(color: string): string {
  const probe = document.createElement('span');
  probe.style.color = color;
  document.body.append(probe);
  const rgb = getComputedStyle(probe).color;
  probe.remove();
  return rgb;
}

/** The distinct colors the chart's columns are filled with, in drawing order. */
function columnColors(): string[] {
  const svg = chartSvg(figure().drawing.element());
  const colors = [...svg.querySelectorAll('rect, path')]
    .filter((shape) => {
      const box = shape.getBoundingClientRect();
      return box.width > 20 && box.height > 5;
    })
    .map((shape) => getComputedStyle(shape).fill)
    .filter((fill) => fill.startsWith('rgb('));
  return [...new Set(colors)];
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(() => {
  window.scrollTo(0, 0);
});

describe('the vision figure', () => {
  it('lists the four kinds of color vision and redraws the palette as each one sees it', async () => {
    preferReducedMotion();
    await render(<Figure />);
    const { pick, radio, drawing } = figure();
    await expect.element(drawing).toBeVisible();
    expect(
      page
        .getByRole('radio')
        .elements()
        .map((element) => element.parentElement?.textContent),
    ).toEqual(['Typical', 'Protanopia', 'Deuteranopia', 'Tritanopia']);
    await expect.element(radio('Typical')).toBeChecked();
    const typical = columnColors();
    expect(typical.length).toBe(6);

    for (const [label, type] of [
      ['Protanopia', 'protanopia'],
      ['Deuteranopia', 'deuteranopia'],
      ['Tritanopia', 'tritanopia'],
    ] as const) {
      await pick(label).click();
      await expect.element(radio(label)).toBeChecked();
      await expect
        .poll(() => columnColors())
        .toEqual(typical.map((color) => asRgb(simulateColorBlindness(hexOf(color), type))));
    }

    await pick('Typical').click();
    await expect.poll(() => columnColors()).toEqual(typical);
  });

  it('redraws the colors a chart names in its own color scale as each kind of color vision sees them', async () => {
    preferReducedMotion();
    await render(
      <VisionFigure project={sampleProject(rangeColumnSpec)} heights={HEIGHTS}>
        <div data-still="wide" />
      </VisionFigure>,
    );
    const { pick, radio, drawing } = figure();
    await expect.element(drawing).toBeVisible();
    await expect.poll(() => columnColors()).toEqual(RANGE_COLORS.map(asRgb));
    for (const [label, type] of [
      ['Protanopia', 'protanopia'],
      ['Tritanopia', 'tritanopia'],
    ] as const) {
      await pick(label).click();
      await expect.element(radio(label)).toBeChecked();
      await expect
        .poll(() => columnColors())
        .toEqual(RANGE_COLORS.map((color) => asRgb(simulateColorBlindness(color, type))));
    }
  });

  it('plays through every kind once with the pointer, then rests on Typical with Replay offered', async () => {
    holdClock();
    await render(<Figure />);
    const { drawing, replay } = figure();
    await expect.element(drawing).toBeVisible();
    const shown: string[] = [];
    const read = () =>
      page
        .getByRole('radio')
        .elements()
        .filter((radio) => (radio as HTMLInputElement).checked)
        .map((radio) => radio.parentElement?.textContent ?? '')[0] ?? '';
    shown.push(read());
    const observer = new MutationObserver(() => {
      const now = read();
      if (now !== shown.at(-1)) shown.push(now);
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    onTestFinished(() => observer.disconnect());
    const error = vi.spyOn(console, 'error');
    await playUntil(replay);
    expect(error).not.toHaveBeenCalled();
    expect(shown).toEqual(['Typical', 'Protanopia', 'Deuteranopia', 'Tritanopia', 'Typical']);
  });
});

/** An `rgb(r, g, b)` color as the `#rrggbb` text OpenChart's simulation takes. */
function hexOf(rgb: string): string {
  const [r = 0, g = 0, b = 0] = rgb.match(/\d+/g)?.map(Number) ?? [];
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}
