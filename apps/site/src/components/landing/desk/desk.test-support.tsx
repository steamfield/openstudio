/**
 * Shared fixtures and readers for the hero desk's browser tests: the fixture island, the server render, and
 * readers for the drawn chart's colors, labels and size.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
// The page's base styles and tokens, as BaseLayout loads them.
import '../../../styles/global.css';
import { renderToString } from 'react-dom/server';
import { expect, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  COARSE_POINTER_QUERY,
  type DemoTiming,
  NOTHING_TO_UNDO,
  PINNED_KEYBOARD_SETTLE_MS,
} from '../../../demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
  region,
  scrollTopTo,
} from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { DESK_TITLE } from '../../../landing/desk';
import { chartSvg } from '../../../test/chart-svg';
import { deskStills } from './desk-stills';
import { HeroDesk } from './HeroDesk';

/** Typing slow enough, on a held clock, to press between two characters. */
export const SLOW_TYPING: Partial<DemoTiming> = { ...FAST_TIMING, perCharacterMs: 200 };

export const SAMPLE_TITLE = 'Amazon pulls away from its peers';

export const FINAL_CHART_NAME = `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`;

export const SERIES = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'];

/** The sample's own series colors, before anything is highlighted. */
export const SAMPLE_COLORS = ['#1f6afc', '#960000', '#00754d', '#a00eb2', '#966e00'];

/** OpenChart's muted color for the series a highlight leaves out. */
export const MUTED = '#d4d4d8';

/** The build-time stills, as Desk.astro draws them. */
export function stillsHtml(): string {
  return deskStills()
    .map(({ state, id, svg }) => `<div data-state="${state}" data-still="${id}">${svg}</div>`)
    .join('');
}

/** The sample's colors, or the highlight's when `highlighted` names a series, as the browser computes them. */
export function colorMap(
  highlighted?: string,
  mark: 'line' | 'bar' = 'line',
): Record<string, string> {
  const colors =
    mark === 'bar' ? ['#005f9a', '#be0600', '#00a282', '#d447d2', '#c08400'] : SAMPLE_COLORS;
  return Object.fromEntries(
    SERIES.map((name, index) => [
      name,
      computed(highlighted === undefined || name === highlighted ? (colors[index] ?? '') : MUTED),
    ]),
  );
}

/** The desk in its frame, as Desk.astro sets it, in a labelled region so a test can tell a live desk from the server markup beside it. */
export function Desk({ label, timing }: { label: string; timing?: Partial<DemoTiming> }) {
  return (
    <section aria-label={label} className="desk-frame">
      <HeroDesk timing={timing} />
    </section>
  );
}

/** The island's server markup with the build-time SVG in its slot, as Desk.astro renders it, unhydrated. */
export function showServerRender(label: string, width?: number): Locator {
  const slot = 'BUILD_TIME_SVG';
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <section aria-label={label} className="desk-frame" style={{ width }}>
      <HeroDesk>{slot}</HeroDesk>
    </section>,
  ).replace(slot, stillsHtml());
  document.body.append(host);
  onTestFinished(() => host.remove());
  return region(label);
}

/** The chart on the desk's paper: the live one once drawn, the build-time one before. */
export function chart(desk: Locator): Locator {
  return desk.getByRole('img', { name: /^\w[\w ]* chart showing / });
}

/** The whole drawn title, allowing SVG line breaks between words to omit a space. */
export function titlePattern(title: string): RegExp {
  const words = title.split(' ').map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${words.join('\\s*')}$`);
}

export function drawnTitle(desk: Locator, title: string): Locator {
  return chart(desk).getByText(titlePattern(title));
}

/** `color` as the browser computes it, so a hex and an rgb() of one color compare equal. */
export function computed(color: string): string {
  const probe = document.createElement('span');
  probe.style.color = color;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

/** Each series' color as drawn: the stroke or fill of its first mark. */
export function seriesColors(desk: Locator): Record<string, string> {
  const svg = chart(desk).element();
  return Object.fromEntries(
    SERIES.map((name) => {
      const mark = svg.querySelector(`[data-series="${name}"] path`);
      const stroke = mark?.getAttribute('stroke');
      return [
        name,
        computed(stroke && stroke !== 'none' ? stroke : (mark?.getAttribute('fill') ?? '')),
      ];
    }),
  );
}

/** The chart's end labels by their accessible names, empty when it draws none. */
export function endLabels(desk: Locator): string[] {
  return chart(desk)
    .getByRole('list', { name: 'Endpoint labels' })
    .getByRole('listitem')
    .elements()
    .map((item) => item.getAttribute('aria-label') ?? '');
}

/** What a reader sees on the desk: the chart, the inspector's state and the Undo button. */
export function seen(desk: Locator) {
  const field = desk.getByRole('textbox', { name: 'Title', includeHidden: true });
  return {
    chart: chart(desk).element().getAttribute('aria-label'),
    colors: seriesColors(desk),
    endLabels: endLabels(desk),
    tab: desk.getByRole('tab', { selected: true }).element().textContent,
    chartType: desk
      .getByRole('group', { name: 'Chart type', includeHidden: true })
      .getByRole('button', { pressed: true, includeHidden: true })
      .element().textContent,
    title: (field.element() as HTMLInputElement).value,
    highlighted: SERIES.filter(
      (name) =>
        (
          desk
            .getByRole('checkbox', { name: `Highlight ${name}`, includeHidden: true })
            .element() as HTMLInputElement
        ).checked,
    ),
    undo: desk.getByRole('button', { name: /^(Undo: |Nothing to undo)/ }).element().textContent,
  };
}

/** Stop the real chart before it creates an SVG by failing browser text measurement. */
export function failChartMeasurement() {
  return vi.spyOn(CanvasRenderingContext2D.prototype, 'measureText').mockImplementation(() => {
    throw new Error('Chart text measurement is unavailable');
  });
}

/** Renders a live desk and waits until its script has played to the end. */
export async function playedDesk(label = 'Hero desk') {
  holdClock();
  await render(<Desk label={label} timing={FAST_TIMING} />);
  const desk = region(label);
  await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
  await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
  // The script's last redraw has drawn: the chart names the title the script typed.
  await expect.element(chart(desk)).toHaveAccessibleName(FINAL_CHART_NAME);
  // OpenChart's highlight transition has finished: Amazon keeps its color and the rest are muted.
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(100);
      return seriesColors(desk);
    })
    .toEqual(colorMap('Amazon'));
  return desk;
}

/** A frame whose width can differ from the viewport, with room to approach either end by scrolling. */
export async function dockedDesk(width = 335, viewport = { width: 375, height: 812 }) {
  await page.viewport(viewport.width, viewport.height);
  onTestFinished(async () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    await page.viewport(1280, 900);
  });
  holdClock();
  browserMatches(COARSE_POINTER_QUERY, true);
  await render(
    <div style={{ paddingBlock: 1000 }}>
      <section aria-label="Docked desk" className="desk-frame" style={{ width }}>
        <HeroDesk timing={SLOW_TYPING}>
          <div dangerouslySetInnerHTML={{ __html: stillsHtml() }} />
        </HeroDesk>
      </section>
    </div>,
  );
  const desk = region('Docked desk');
  await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
  await expect.element(chart(desk)).toHaveAccessibleName(new RegExp(SAMPLE_TITLE));
  await expect
    .element(
      desk.getByRole('table', {
        name: `Data table: Line chart showing ${SAMPLE_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      }),
    )
    .toBeInTheDocument();
  return desk;
}

/** Scrolls without reader input inside the island, keeping the player's stage gate in charge. */
export function showChart(desk: Locator) {
  const top = chartSvg(chart(desk).element()).getBoundingClientRect().top + window.scrollY;
  window.scrollTo({ top: top - 30, behavior: 'instant' });
}

/** Every demo control's accessible name and its membership in the playbar. */
export function demoControls(desk: Locator) {
  const bar = desk.getByRole('group', { name: 'Demo controls' }).query();
  return desk
    .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
    .elements()
    .map((button) => ({
      name: button.getAttribute('aria-label'),
      inBar: bar?.contains(button) ?? false,
    }));
}

/** Enables Chromium's real coarse pointer preference and restores it after the case. */
export async function touchPointer() {
  const session = cdp();
  onTestFinished(async () => {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  return session;
}

/** A reader-owned phone desk with enough page on either side to scroll naturally. */
export async function phoneDesk(width = 375, height = 812) {
  await page.viewport(width, height);
  onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  preferReducedMotion();
  await render(
    <div style={{ paddingBlock: 1000 }}>
      <section aria-label="Phone desk" className="desk-frame" style={{ width: width - 40 }}>
        <HeroDesk />
      </section>
    </div>,
  );
  const desk = region('Phone desk');
  await expect
    .element(
      desk.getByRole('table', {
        name: `Data table: Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      }),
    )
    .toBeInTheDocument();
  return desk;
}

/** Puts the Title field below the compact drawing without focusing or taking over scrolling. */
export function showInspector(desk: Locator) {
  // Keep the inspector across the pin boundary with either 28px or 44px rows.
  scrollTabsTo(desk, 260);
}

/** Places the first tab on either side of the pinned box's bottom edge. */
export function scrollTabsTo(desk: Locator, top: number) {
  scrollTopTo(desk.getByRole('tablist', { name: 'Inspector' }), top);
}

/** The focused title and scroll offset while a phone keyboard settles. */
export function titlePosition(field: Locator) {
  return { scrollY: window.scrollY, title: field.element().getBoundingClientRect().top };
}

/** No late scroll or title movement after the keyboard settle window and subsequent paints. */
export async function checkTitleFrames(field: Locator) {
  const before = titlePosition(field);
  await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
  expect(titlePosition(field)).toEqual(before);
  for (let frame = 0; frame < 3; frame++) {
    await new Promise(requestAnimationFrame);
    expect(titlePosition(field)).toEqual(before);
  }
}
