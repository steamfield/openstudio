/**
 * Shared fixtures for the data demo's browser tests: the played demo, the server render and readers for the chart and its text.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '../../../styles/global.css';
import { renderToString } from 'react-dom/server';
import { expect, onTestFinished } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { browserMatches, holdClock, playUntil, region } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { DATA_SAMPLE_CSV, DATA_TITLE } from '../../../landing/data';
import { chartSvg } from '../../../test/chart-svg';
import { DataDemo } from './DataDemo';
import { endDataProject } from './data-state';
import { dataStills } from './data-stills';

export const SAMPLE_SUGGESTIONS = [
  { name: 'Bar', reason: 'Compares seats by party, with room for long names' },
  { name: 'Column', reason: 'Compares seats by party in upright columns' },
  { name: 'Donut', reason: 'Shows each party’s share of all seats' },
];

/** The chart on the paper: the live one once drawn, the build-time one before. */
export function chart(demo: Locator): Locator {
  return demo.getByRole('img', { name: /^\w[\w ]* chart showing / });
}

/**
 * The chart a reader sees on the paper, live or still. includeHidden: the
 * server markup is inert until it hydrates; of its stills, the one the
 * paper's width shows is the one with a size.
 */
export function shownChart(demo: Locator): Element | null {
  return (
    demo
      .getByRole('img', { name: /^\w[\w ]* chart showing /, includeHidden: true })
      .elements()
      .find((drawing) => chartSvg(drawing).getBoundingClientRect().width > 0) ?? null
  );
}

/** What a reader sees in the Paste tab: the box, the column types, each suggestion with its reason and state, the chart. */
export function seen(demo: Locator) {
  // includeHidden: the server markup is inert until it hydrates, and is still what a reader sees.
  const suggestions = demo.getByRole('list', {
    name: 'Suggested for your data',
    includeHidden: true,
  });
  return {
    tab: demo.getByRole('tab', { selected: true }).element().textContent,
    text: (
      demo
        .getByRole('textbox', { name: 'Paste a table', includeHidden: true })
        .element() as HTMLTextAreaElement
    ).value,
    columns: demo.getByText(/ is (text|a number|a date)/).query()?.textContent ?? null,
    suggestions: suggestions
      .getByRole('button', { includeHidden: true })
      .elements()
      .map((button) => ({
        name: button.textContent,
        reason: button.getAttribute('aria-describedby')
          ? document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent
          : null,
        picked: button.getAttribute('aria-pressed') === 'true',
      })),
    title:
      (
        demo
          .getByRole('textbox', { name: 'Title', includeHidden: true })
          .query() as HTMLInputElement | null
      )?.value ?? null,
    subtitle:
      (
        demo
          .getByRole('textbox', { name: 'Subtitle', includeHidden: true })
          .query() as HTMLInputElement | null
      )?.value ?? null,
    source:
      (
        demo
          .getByRole('textbox', { name: 'Source', includeHidden: true })
          .query() as HTMLInputElement | null
      )?.value ?? null,
    chart: shownChart(demo)?.getAttribute('aria-label') ?? null,
  };
}

/** Every piece of text the chart on the paper draws, in document order, with spacing evened out. */
export function chartTexts(demo: Locator): string[] {
  const drawing = shownChart(demo);
  return [...(drawing ? chartSvg(drawing).querySelectorAll('text') : [])].map((text) =>
    (text.querySelector('tspan')
      ? [...text.querySelectorAll('tspan')].map((line) => line.textContent).join(' ')
      : (text.textContent ?? '')
    ).replace(/\s+/g, ' '),
  );
}

/** The chart's text as one string, in document order. */
export function chartText(demo: Locator): string {
  return chartTexts(demo).join(' ').replace(/\s+/g, ' ');
}

/** Categories run down the page in Bar and across the page in Column. */
export function categoryDirection(demo: Locator): 'horizontal' | 'vertical' {
  const first = chart(demo)
    .getByText('Social Democrats', { exact: true })
    .element()
    .getBoundingClientRect();
  const last = chart(demo)
    .getByText('Independents', { exact: true })
    .element()
    .getBoundingClientRect();
  const dx = (last.left + last.right - first.left - first.right) / 2;
  const dy = (last.top + last.bottom - first.top - first.bottom) / 2;
  return Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
}

/** The chart's drawn size in CSS pixels, its height rounded to the still's whole pixels. */
export function chartSize(demo: Locator) {
  const drawing = shownChart(demo);
  const { width, height } = drawing
    ? chartSvg(drawing).getBoundingClientRect()
    : { width: 0, height: 0 };
  return { width, height: Math.round(height) };
}

/** Renders a live demo and waits until its script has played to the end and the chart has drawn. */
export async function playedDemo(label = 'Data demo') {
  holdClock();
  await render(
    <section aria-label={label} style={{ paddingInline: 20 }}>
      <DataDemo timing={FAST_TIMING} />
    </section>,
  );
  const demo = region(label);
  await playUntil(demo.getByRole('button', { name: 'Replay demo' }));
  await expect.element(chart(demo)).toHaveAccessibleName(new RegExp(DATA_TITLE));
  return demo;
}

/** The island's server markup with the build-time chart in its slot, as Data.astro renders it, unhydrated. */
export function showServerRender(label: string): Locator {
  // Build tests use the server's font files. In Chromium measure with the loaded page faces.
  const canvas = document.createElement('canvas').getContext('2d');
  if (!canvas) throw Error('No 2D text measurement context.');
  const stills = dataStills(
    endDataProject(),
    (text, size, weight = 400, family = 'Inter', _, tracking = 0) => {
      canvas.font = `${weight} ${size}px ${family}`;
      canvas.letterSpacing = `${tracking}px`;
      return { width: canvas.measureText(text).width, height: size * 1.2 };
    },
  )
    .map(({ id, svg }) => `<div data-still="${id}">${svg}</div>`)
    .join('');
  const slot = 'BUILD_TIME_SVG';
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <section aria-label={label} style={{ paddingInline: 20 }}>
      <DataDemo>{slot}</DataDemo>
    </section>,
  ).replace(slot, stills);
  document.body.append(host);
  onTestFinished(() => host.remove());
  return region(label);
}

/** A stacked island waiting off screen, with room to scroll its stage into view. */
export async function dockedDemo(width = 375, height = 812, coarse = true) {
  await page.viewport(width, height);
  onTestFinished(async () => {
    await page.viewport(1280, 900);
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  browserMatches('(pointer: coarse)', coarse);
  holdClock();
  await render(
    <>
      <div style={{ height: 900 }} />
      <section aria-label="Docked data" style={{ paddingInline: 20 }}>
        <DataDemo timing={{ ...FAST_TIMING, perCharacterMs: 40 }} />
      </section>
      <div style={{ height: 900 }} />
    </>,
  );
  const demo = region('Docked data');
  const controls = width < 1024 ? demo.getByRole('group', { name: 'Demo controls' }) : demo;
  await expect.element(controls.getByRole('button', { name: 'Pause demo' })).toBeInTheDocument();
  await expect.poll(() => seen(demo).text).toBe(width < 1024 ? DATA_SAMPLE_CSV : '');
  return demo;
}

/**
 * Returns the bar's stage with the one sanctioned structural read: the bar is
 * last in the stage's block, which has no role of its own before a chart draws.
 * @throws {Error} The bar has no parent block.
 */
export function stageOf(bar: Locator): HTMLElement {
  const stage = bar.element().parentElement;
  if (!stage) throw new Error('Demo controls has no stage block.');
  return stage;
}

/** Scrolls the drawn chart into view, using its stage before it draws, without reader input. */
export function viewStage(demo: Locator): void {
  const bar = demo.getByRole('group', { name: 'Demo controls' });
  window.scrollBy({ top: stageOf(bar).getBoundingClientRect().top - 80, behavior: 'instant' });
}

/** The rendered suggestions list's height, including its reserved room. */
export function suggestionsHeight(demo: Locator): number {
  return demo
    .getByRole('list', { name: 'Suggested for your data', includeHidden: true })
    .element()
    .getBoundingClientRect().height;
}
