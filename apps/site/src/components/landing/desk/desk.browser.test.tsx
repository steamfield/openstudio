/**
 * The hero desk in Chromium: core's real operations, the real chart drawn
 * through `mountVisualization`, and the real pointer player running the desk's
 * own script. Timeouts are held (the player's clock) and the condition waits
 * advance them, so the script's waits cost no real time; the pointer travels
 * at a quick pace passed through the island's `timing`.
 *
 * A chart's colors are only observable in what OpenChart draws, so `seriesColors`
 * reads each series' marks by OpenChart's `data-series` attribute. Inter and
 * the site's base styles load as they do on the page, so the desk lays out at
 * its real size and the live chart sets its text as the stills do.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
// The page's base styles and tokens, as BaseLayout loads them.
import '../../../styles/global.css';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  COARSE_POINTER_QUERY,
  type DemoTiming,
  demoEntry,
  LIVE_UNAVAILABLE_TEXT,
  NOTHING_TO_UNDO,
  PINNED_KEYBOARD_SETTLE_MS,
  resolveTarget,
} from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
  recordBarCaptions,
  region,
} from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import {
  DESK_PHONE_HEIGHT,
  DESK_SCRIPT,
  DESK_STILLS,
  DESK_TITLE,
  type DeskChartType,
} from '../../../landing/desk';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { chartSvg } from '../../../test/chart-svg';
import { compactSpec } from './compact-spec';
import { endDesk } from './desk-state';
import { deskStills } from './desk-stills';
import { HeroDesk } from './HeroDesk';

/** Typing slow enough, on a held clock, to press between two characters. */
const SLOW_TYPING: Partial<DemoTiming> = { ...FAST_TIMING, perCharacterMs: 200 };
const SAMPLE_TITLE = 'Amazon pulls away from its peers';
const SERIES = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'];
/** The sample's own series colors, before anything is highlighted. */
const SAMPLE_COLORS = ['#0f766e', '#52525b', '#78716c', '#64748b', '#71717a'];
/** OpenChart's muted color for the series a highlight leaves out. */
const MUTED = '#d4d4d8';
/** The line chart's end labels at the desk's full width, top to bottom by value order. */
const END_LABELS = ['Apple: 396', 'Alphabet: 350', 'Microsoft: 262', 'Meta: 164', 'Amazon: 638'];
const WIDE = DESK_STILLS[0];
/** Every step's target, in order (the player's own list lives with its tests). */
const TARGETS = DESK_SCRIPT.flatMap((step) => ('target' in step ? [step.target] : []));

/** The build-time stills, as Desk.astro draws them. */
function stillsHtml(): string {
  return deskStills()
    .map(({ state, id, svg }) => `<div data-state="${state}" data-still="${id}">${svg}</div>`)
    .join('');
}

/** The sample's colors, or the highlight's when `highlighted` names a series, as the browser computes them. */
function colorMap(highlighted?: string): Record<string, string> {
  return Object.fromEntries(
    SERIES.map((name, index) => [
      name,
      computed(
        highlighted === undefined || name === highlighted ? (SAMPLE_COLORS[index] ?? '') : MUTED,
      ),
    ]),
  );
}

/** The desk in its frame, as Desk.astro sets it, in a labelled region so a test can tell a live desk from the server markup beside it. */
function Desk({ label, timing }: { label: string; timing?: Partial<DemoTiming> }) {
  return (
    <section aria-label={label} className="desk-frame">
      <HeroDesk timing={timing} />
    </section>
  );
}

/** The island's server markup with the build-time SVG in its slot, as Desk.astro renders it, unhydrated. */
function showServerRender(label: string, width?: number): Locator {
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
function chart(desk: Locator): Locator {
  return desk.getByRole('img', { name: /^\w[\w ]* chart showing / });
}

/** The whole drawn title, allowing SVG line breaks between words to omit a space. */
function drawnTitle(desk: Locator, title: string): Locator {
  const words = title.split(' ').map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return chart(desk).getByText(new RegExp(`^${words.join('\\s*')}$`));
}

/** `color` as the browser computes it, so a hex and an rgb() of one color compare equal. */
function computed(color: string): string {
  const probe = document.createElement('span');
  probe.style.color = color;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

/** Each series' color as drawn: the stroke or fill of its first mark. */
function seriesColors(desk: Locator): Record<string, string> {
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
function endLabels(desk: Locator): string[] {
  return chart(desk)
    .getByRole('list', { name: 'Endpoint labels' })
    .getByRole('listitem')
    .elements()
    .map((item) => item.getAttribute('aria-label') ?? '');
}

/** Every piece of text the chart on the paper draws, in document order, with spacing evened out. */
function chartText(desk: Locator): string {
  const texts = [...chart(desk).element().querySelectorAll('text')];
  return texts
    .map((text) => text.textContent)
    .join(' ')
    .replace(/\s+/g, ' ');
}

/** The chart's drawn size in CSS pixels, its height rounded to the still's whole pixels. */
function chartSize(desk: Locator) {
  const { width, height } = chartSvg(chart(desk).element()).getBoundingClientRect();
  return { width, height: Math.round(height) };
}

/** What a reader sees on the desk: the chart, the inspector's state and the Undo button. */
function seen(desk: Locator) {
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
function failChartMeasurement() {
  return vi.spyOn(CanvasRenderingContext2D.prototype, 'measureText').mockImplementation(() => {
    throw new Error('Chart text measurement is unavailable');
  });
}

/** Renders a live desk and waits until its script has played to the end. */
async function playedDesk(label = 'Hero desk') {
  holdClock();
  await render(<Desk label={label} timing={FAST_TIMING} />);
  const desk = region(label);
  await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
  await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
  // The script's last redraw has drawn: the chart names the title the script typed.
  await expect.element(chart(desk)).toHaveAccessibleName(new RegExp(DESK_TITLE));
  // OpenChart's highlight transition has finished: Amazon keeps its color and the rest are muted.
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(100);
      return seriesColors(desk);
    })
    .toEqual(colorMap('Amazon'));
  return desk;
}

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the hero desk', () => {
  test('after a full play the chart is the retitled line chart with only Amazon in color and every end label, and Undo names the highlight', async () => {
    const error = vi.spyOn(console, 'error');
    const desk = await playedDesk();

    expect(seen(desk)).toEqual({
      chart: `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: colorMap('Amazon'),
      endLabels: END_LABELS,
      tab: 'Refine',
      chartType: 'Line',
      title: DESK_TITLE,
      highlighted: ['Amazon'],
      undo: 'Undo: Highlight Amazon',
    });
    expect(error).not.toHaveBeenCalled();
  });

  test("the end state equals the server render, drawn at the same size, and every script target resolves to the control a reader's query finds", async () => {
    const desk = await playedDesk('Live desk');
    const server = showServerRender('Server render');

    // Polled: OpenChart's last color transition may still be easing toward the end colors.
    await expect.poll(() => seen(desk)).toEqual(seen(server));
    expect(chartText(desk)).toBe(chartText(server));
    expect(chartSize(desk)).toEqual({ width: WIDE.width, height: WIDE.height });
    expect(chartSize(server)).toEqual({ width: WIDE.width, height: WIDE.height });

    const root = desk.element();
    const resolved = new Set<number>();
    for (const tab of ['Chart type', 'Refine']) {
      await userEvent.click(desk.getByRole('tab', { name: tab }));
      for (const [index, target] of TARGETS.entries()) {
        const byRole = desk.getByRole(target.role as 'button', { name: target.name, exact: true });
        if (!byRole.query()) continue;
        expect(resolveTarget(root, target)).toBe(byRole.element());
        resolved.add(index);
      }
    }
    expect([...resolved].sort((a, b) => a - b)).toEqual(TARGETS.map((_, index) => index));
  });

  test('the script draws each partial title and a reader can stop it mid-word', async () => {
    holdClock();
    await render(<Desk label="Pressed desk" timing={SLOW_TYPING} />);
    const desk = region('Pressed desk');
    const field = desk.getByRole('textbox', { name: 'Title' });
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return (field.query() as HTMLInputElement | null)?.value;
      })
      .toBe('Am');

    await expect
      .element(chart(desk))
      .toHaveAccessibleName(
        'Line chart showing Am from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)',
      );
    await expect.element(chart(desk).getByText('Am', { exact: true })).toBeVisible();

    await userEvent.click(chart(desk));
    const typed = (field.element() as HTMLInputElement).value;
    await vi.advanceTimersByTimeAsync(20_000);

    expect(typed.length).toBeGreaterThanOrEqual(2);
    expect(typed.length).toBeLessThan(DESK_TITLE.length);
    expect(DESK_TITLE.startsWith(typed)).toBe(true);
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(seen(desk)).toEqual({
      chart: `Line chart showing ${typed} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: colorMap(),
      endLabels: ['Amazon: 638', 'Apple: 396', 'Alphabet: 350', 'Microsoft: 262', 'Meta: 164'],
      tab: 'Refine',
      chartType: 'Line',
      title: typed,
      highlighted: [],
      undo: `Undo: Set the title to “${typed}”`,
    });
  });

  test('Undo after the script steps back through the real labels, and the controls stay the reader’s', async () => {
    const desk = await playedDesk();
    const undo = () => userEvent.click(desk.getByRole('button', { name: /^Undo: / }));
    const steps: { undo: string; chart: string }[] = [];
    const record = async (undoText: string, chartName: string) => {
      await expect.element(desk.getByRole('button', { name: undoText })).toBeVisible();
      await expect.element(chart(desk)).toHaveAccessibleName(chartName);
      steps.push({ undo: undoText, chart: chartName });
    };

    await undo();
    await record(
      `Undo: Set the title to “${DESK_TITLE}”`,
      `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
    );
    expect(seen(desk).highlighted).toEqual([]);
    await undo();
    await record(
      'Undo: Change chart type to Line',
      `Line chart showing ${SAMPLE_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
    );
    expect(seen(desk).title).toBe(SAMPLE_TITLE);
    await undo();
    await record(
      'Undo: Change chart type to Grouped column',
      `Bar chart showing ${SAMPLE_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
    );
    await undo();
    await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
    expect(seen(desk).chartType).toBe('Line');

    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    const stacked: DeskChartType['name'] = 'Stacked area';
    await userEvent.click(desk.getByRole('button', { name: stacked }));
    await expect
      .element(desk.getByRole('button', { name: 'Undo: Change chart type to Stacked area' }))
      .toBeVisible();
    await expect.element(chart(desk)).toHaveAccessibleName(/^Area chart showing /);
    expect(seen(desk).chartType).toBe('Stacked area');
  });
  test('Undo drops a drawn title draft and preserves the last committed step', async () => {
    const desk = await playedDesk();
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.click(field);
    await userEvent.keyboard('{End} today');
    const typed = `${DESK_TITLE} today`;
    const undoTyping = desk.getByRole('button', { name: `Undo: Set the title to “${typed}”` });
    await expect.element(undoTyping).toBeVisible();

    await expect.element(drawnTitle(desk, typed)).toBeVisible();
    await userEvent.click(undoTyping);

    await expect
      .element(desk.getByRole('button', { name: 'Undo: Highlight Amazon' }))
      .toBeVisible();
    await expect.element(field).toHaveValue(DESK_TITLE);
    expect(seen(desk)).toEqual({
      chart: `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: colorMap('Amazon'),
      endLabels: END_LABELS,
      tab: 'Refine',
      chartType: 'Line',
      title: DESK_TITLE,
      highlighted: ['Amazon'],
      undo: 'Undo: Highlight Amazon',
    });
    await expect.element(drawnTitle(desk, DESK_TITLE)).toBeVisible();
  });

  test('the arrow keys, Home and End move between the inspector tabs and take focus with them', async () => {
    const desk = await playedDesk();
    const tab = (name: string) => desk.getByRole('tab', { name });
    const panel = (name: string) => desk.getByRole('tabpanel', { name });
    await userEvent.click(tab('Chart type'));
    await expect.element(panel('Chart type')).toBeVisible();

    const steps: [string, string][] = [
      ['{ArrowRight}', 'Refine'],
      ['{ArrowRight}', 'Chart type'],
      ['{ArrowLeft}', 'Refine'],
      ['{Home}', 'Chart type'],
      ['{End}', 'Refine'],
    ];
    for (const [key, name] of steps) {
      await userEvent.keyboard(key);
      await expect.element(tab(name)).toHaveAttribute('aria-selected', 'true');
      await expect.element(tab(name)).toHaveFocus();
      await expect.element(panel(name)).toBeVisible();
    }
  });

  test.each([
    'Enter',
    'blur',
  ])('reader typing redraws each partial title and %s commits one Undo step', async (commit) => {
    const desk = await playedDesk();
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, '');
    await expect.element(field).toHaveValue('');
    await expect
      .element(chart(desk))
      .toHaveAccessibleName(
        'Line chart showing from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)',
      );
    await userEvent.fill(field, 'A');
    await expect.element(chart(desk).getByText('A', { exact: true })).toBeVisible();
    await userEvent.keyboard(' new title');
    await expect.element(field).toHaveValue('A new title');
    await expect.element(chart(desk).getByText('A new title', { exact: true })).toBeVisible();
    if (commit === 'Enter') await userEvent.keyboard('{Enter}');
    else await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    const undo = desk.getByRole('button', { name: 'Undo: Set the title to “A new title”' });
    await expect.element(undo).toBeVisible();
    await userEvent.click(undo);
    await expect.element(field).toHaveValue(DESK_TITLE);
    await expect.element(drawnTitle(desk, DESK_TITLE)).toBeVisible();
    await expect
      .element(desk.getByRole('button', { name: 'Undo: Highlight Amazon' }))
      .toBeVisible();
  });

  test('a failed chart under reduced motion keeps the completed inspector and still', async () => {
    preferReducedMotion();
    failChartMeasurement();
    await render(
      <section aria-label="Reduced failed desk" className="desk-frame">
        <HeroDesk timing={FAST_TIMING}>
          <div dangerouslySetInnerHTML={{ __html: stillsHtml() }} />
        </HeroDesk>
      </section>,
    );
    const desk = region('Reduced failed desk');
    await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
    await expect.element(drawnTitle(desk, DESK_TITLE)).toBeVisible();
    expect(seen(desk)).toEqual({
      chart: `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: colorMap('Amazon'),
      endLabels: END_LABELS,
      tab: 'Refine',
      chartType: 'Line',
      title: DESK_TITLE,
      highlighted: ['Amazon'],
      undo: 'Undo: Highlight Amazon',
    });
  });

  test('a failed chart keeps a still matching the script’s start and completed inspector', async () => {
    holdClock();
    browserMatches(COARSE_POINTER_QUERY, true);
    const stills = stillsHtml();
    failChartMeasurement();
    await render(
      <section aria-label="Failed desk" className="desk-frame">
        <HeroDesk timing={FAST_TIMING}>
          <div dangerouslySetInnerHTML={{ __html: stills }} />
        </HeroDesk>
      </section>,
    );
    const desk = region('Failed desk');
    await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
    await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
    await expect.element(drawnTitle(desk, SAMPLE_TITLE)).toBeVisible();
    await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
    await expect.element(drawnTitle(desk, DESK_TITLE)).toBeVisible();
    expect(seen(desk)).toEqual({
      chart: `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: colorMap('Amazon'),
      endLabels: END_LABELS,
      tab: 'Refine',
      chartType: 'Line',
      title: DESK_TITLE,
      highlighted: ['Amazon'],
      undo: 'Undo: Highlight Amazon',
    });
  });

  test.each([
    { id: 'wide', frameWidth: 900, width: 600, height: DESK_STILLS[0].height },
    { id: 'phone', frameWidth: 500, width: 448, height: DESK_PHONE_HEIGHT },
  ])('the $id paper keeps its chart height across reset and draws before the entrance ends', async (size) => {
    await page.viewport(size.id === 'wide' ? 1280 : 390, 900);
    holdClock();
    document.documentElement.setAttribute('data-motion-ready', '');
    onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
    const { frameWidth } = size;
    const server = showServerRender('Server desk', frameWidth);
    expect(chartSize(server)).toEqual({ width: size.width, height: size.height });
    server.element().remove();
    browserMatches(COARSE_POINTER_QUERY, true);
    const stills = stillsHtml();
    const measurement = failChartMeasurement();
    const frames: { chart: boolean; height: number }[] = [];
    const sample = () => {
      const desk = region('Entering desk');
      if (!desk.query()) return;
      const visible = chart(desk).query();
      frames.push({
        chart: visible !== null,
        height: visible ? chartSize(desk).height : 0,
      });
    };
    const observer = new MutationObserver(sample);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    onTestFinished(() => observer.disconnect());
    await render(
      <section
        aria-label="Entering desk"
        className="desk-frame"
        style={{ width: frameWidth }}
        data-reveal
      >
        <HeroDesk timing={FAST_TIMING}>
          <div dangerouslySetInnerHTML={{ __html: stills }} />
        </HeroDesk>
      </section>,
    );
    const desk = region('Entering desk');
    await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
    await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
    await expect.element(drawnTitle(desk, SAMPLE_TITLE)).toBeVisible();
    // The player reset the desk while the browser dependency still prevents any live draw.
    expect(chartSize(desk)).toEqual({ width: size.width, height: size.height });
    measurement.mockRestore();
    await userEvent.click(desk.getByRole('button', { name: 'Grouped column' }));
    await expect
      .element(
        desk.getByRole('table', {
          name: `Data table: Bar chart showing ${SAMPLE_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
        }),
      )
      .toBeInTheDocument();
    expect(desk.element().hasAttribute('data-revealed')).toBe(false);
    expect(chartSize(desk)).toEqual({ width: size.width, height: size.height });
    expect(frames.length).toBeGreaterThan(0);
    expect([...new Map(frames.map((frame) => [JSON.stringify(frame), frame])).values()]).toEqual([
      { chart: true, height: size.height },
    ]);
    desk.element().setAttribute('data-revealed', 'true');
    await userEvent.click(desk.getByRole('button', { name: 'Replay demo' }));
    if (size.id === 'phone') {
      await page.viewport(600, 900);
      desk.element().scrollIntoView({ block: 'start' });
    }
    await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    await expect.element(drawnTitle(desk, DESK_TITLE)).toBeVisible();
  });
});

/** A frame whose width can differ from the viewport, with room to approach either end by scrolling. */
async function dockedDesk(width = 335, viewport = { width: 375, height: 812 }) {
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
function showChart(desk: Locator) {
  const top = chartSvg(chart(desk).element()).getBoundingClientRect().top + window.scrollY;
  window.scrollTo({ top: top - 30, behavior: 'instant' });
}

/** Every demo control's accessible name and its membership in the playbar. */
function demoControls(desk: Locator) {
  const bar = desk.getByRole('group', { name: 'Demo controls' }).query();
  return desk
    .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
    .elements()
    .map((button) => ({
      name: button.getAttribute('aria-label'),
      inBar: bar?.contains(button) ?? false,
    }));
}

describe('the stacked hero desk', () => {
  test('the first demo control is docked while the unrevealed paper lifts beyond its bottom margin', async () => {
    await page.viewport(375, 812);
    onTestFinished(async () => {
      await page.viewport(1280, 900);
      document.documentElement.removeAttribute('data-motion-ready');
    });
    holdClock();
    browserMatches(COARSE_POINTER_QUERY, true);
    document.documentElement.setAttribute('data-motion-ready', '');
    const desk = region('Unrevealed desk');
    const controls: ReturnType<typeof demoControls>[] = [];
    const sample = () => {
      if (!desk.query()) return;
      const next = demoControls(desk);
      if (next.length && JSON.stringify(controls.at(-1)) !== JSON.stringify(next))
        controls.push(next);
    };
    const observer = new MutationObserver(sample);
    observer.observe(document.body, { subtree: true, childList: true });
    onTestFinished(() => observer.disconnect());
    const frameStyle = { width: 335, '--sf-reveal-lift': '24px' };
    await render(
      <section aria-label="Unrevealed desk" className="desk-frame" style={frameStyle} data-reveal>
        <HeroDesk timing={FAST_TIMING}>
          <div dangerouslySetInnerHTML={{ __html: stillsHtml() }} />
        </HeroDesk>
      </section>,
    );
    await expect.element(desk.getByRole('button', { name: 'Pause demo' })).toBeInTheDocument();
    sample();
    expect(controls).toEqual([[{ name: 'Pause demo', inBar: true }]]);
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeInTheDocument();
    const paper = bar.element().parentElement;
    if (!paper) throw new Error('The desk bar has no paper.');
    const style = getComputedStyle(paper);
    expect(new DOMMatrixReadOnly(style.transform).m42).toBe(24);
    expect(24).toBeGreaterThan(Number.parseFloat(style.marginBottom));
    expect(desk.element().hasAttribute('data-revealed')).toBe(false);
    await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
    await expect.element(chart(desk)).toHaveAccessibleName(new RegExp(SAMPLE_TITLE));
  });

  test('the measured frame puts one control inside the paper and returns it to the inspector at the exact breakpoint', async () => {
    const desk = await dockedDesk(335, { width: 1000, height: 900 });
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeInTheDocument();
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: true }]);
    // The role query finds the bar; this assertion checks its required containing block, not a selector.
    expect(bar.element().parentElement?.contains(chart(desk).element())).toBe(true);
    expect(bar.element().parentElement?.lastElementChild?.getAttribute('aria-label')).toBe(
      'Demo controls',
    );
    expect(
      bar
        .element()
        .parentElement?.contains(desk.getByRole('tablist', { name: 'Inspector' }).element()),
    ).toBe(false);
    desk.element().style.width = '900px';
    await expect.element(bar).not.toBeInTheDocument();
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: false }]);
    const undo = desk.getByRole('button', { name: NOTHING_TO_UNDO }).element();
    const control = desk.getByRole('button', { name: 'Pause demo' }).element();
    expect(undo.parentElement?.contains(control)).toBe(true);
    expect(control.getBoundingClientRect().left).toBeGreaterThan(
      chart(desk).element().getBoundingClientRect().right,
    );
    desk.element().style.width = '335px';
    await expect.element(bar).toBeInTheDocument();
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: true }]);
    // From 64rem the page is not stacked, so a narrow desk column keeps its inspector control.
    await page.viewport(1280, 900);
    await expect.element(bar).not.toBeInTheDocument();
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: false }]);
  });

  test('a full docked run mirrors every caption and keeps the paper top still through reset and live drawing', async () => {
    const desk = await dockedDesk();
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeInTheDocument();
    const recording = recordBarCaptions(bar);
    onTestFinished(recording.stop);
    const offsets: number[] = [];
    const sample = () =>
      offsets.push(
        (bar.element().parentElement?.getBoundingClientRect().top ?? 0) -
          desk.element().getBoundingClientRect().top,
      );
    sample();
    const observer = new MutationObserver(sample);
    observer.observe(bar.element(), { subtree: true, childList: true, characterData: true });
    onTestFinished(() => observer.disconnect());
    showChart(desk);
    await playUntil(bar.getByRole('button', { name: 'Replay demo' }), { stepMs: 20 });
    await expect.element(chart(desk)).toHaveAccessibleName(new RegExp(DESK_TITLE));
    expect(recording.captions()).toEqual([
      '',
      'Grouped column',
      'Line',
      'Refine',
      'Title Amazon pulls away from its peers',
      'Title',
      'Title A',
      'Title Am',
      'Title Ama',
      'Title Amaz',
      'Title Amazo',
      'Title Amazon',
      'Title Amazon n',
      'Title Amazon no',
      'Title Amazon now',
      'Title Amazon now o',
      'Title Amazon now ou',
      'Title Amazon now out',
      'Title Amazon now outs',
      'Title Amazon now outse',
      'Title Amazon now outsel',
      'Title Amazon now outsell',
      'Title Amazon now outsells',
      'Title Amazon now outsells A',
      'Title Amazon now outsells Ap',
      'Title Amazon now outsells App',
      'Title Amazon now outsells Appl',
      'Title Amazon now outsells Apple',
      'Title Amazon now outsells Apple a',
      'Title Amazon now outsells Apple an',
      'Title Amazon now outsells Apple and',
      'Title Amazon now outsells Apple and M',
      'Title Amazon now outsells Apple and Me',
      'Title Amazon now outsells Apple and Met',
      'Title Amazon now outsells Apple and Meta',
      'Title Amazon now outsells Apple and Meta c',
      'Title Amazon now outsells Apple and Meta co',
      'Title Amazon now outsells Apple and Meta com',
      'Title Amazon now outsells Apple and Meta comb',
      'Title Amazon now outsells Apple and Meta combi',
      'Title Amazon now outsells Apple and Meta combin',
      'Title Amazon now outsells Apple and Meta combine',
      'Title Amazon now outsells Apple and Meta combined',
      'Highlight Amazon',
      '',
    ]);
    expect([...new Set(offsets)]).toEqual([offsets[0]]);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return seen(desk);
      })
      .toEqual({
        chart: `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
        colors: colorMap('Amazon'),
        endLabels: [],
        tab: 'Refine',
        chartType: 'Line',
        title: DESK_TITLE,
        highlighted: ['Amazon'],
        undo: 'Undo: Highlight Amazon',
      });
  });

  test('waits with only the inspector or only the chart visible and plays when both are in view', async () => {
    const desk = await dockedDesk(335, { width: 375, height: 667 });
    const drawing = () => chartSvg(chart(desk).element()).getBoundingClientRect();
    const tabs = desk.getByRole('tablist', { name: 'Inspector' });
    const start = {
      chart: `Line chart showing ${SAMPLE_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: colorMap(),
      endLabels: [],
      tab: 'Chart type',
      chartType: 'Line',
      title: SAMPLE_TITLE,
      highlighted: [],
      undo: NOTHING_TO_UNDO,
    };
    const expectWaiting = async () => {
      // The observer reports on a later frame than the scroll, and the arrow travels between beats.
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      for (let beat = 0; beat < 10; beat++) {
        await vi.advanceTimersByTimeAsync(3000);
        await new Promise(requestAnimationFrame);
      }
      expect(seen(desk)).toEqual(start);
    };
    tabs.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    await expect.poll(() => drawing().bottom).toBeLessThan(0);
    await expectWaiting();
    window.scrollBy({ top: drawing().bottom - window.innerHeight, behavior: 'instant' });
    expect(drawing().top).toBeGreaterThanOrEqual(0);
    expect(tabs.element().getBoundingClientRect().top).toBeGreaterThan(window.innerHeight);
    await expectWaiting();
    showChart(desk);
    await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
  });

  test('at 360 by 640 the running bar sits under the chart with a thumb-sized control and no horizontal scroll', async () => {
    await touchPointer();
    const desk = await dockedDesk(335, { width: 360, height: 640 });
    showChart(desk);
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    await playUntil(bar.getByText('Grouped column', { exact: true }), { stepMs: 20 });
    const drawing = chartSvg(chart(desk).element()).getBoundingClientRect();
    const barBox = bar.element().getBoundingClientRect();
    expect(drawing.top).toBe(30);
    // Main's paper leaves its 12px padding between the SVG and the playbar.
    expect(barBox.top).toBe(drawing.bottom + 12);
    expect(barBox.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(document.documentElement.scrollWidth).toBe(360);
    expect(
      bar.getByRole('button', { name: 'Pause demo' }).element().getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(44);
  });

  test('fits the phone chart, bar and whole panel in one screen', async () => {
    const desk = await dockedDesk(335, { width: 375, height: 667 });
    window.scrollBy({ top: desk.element().getBoundingClientRect().top, behavior: 'instant' });
    await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
    const drawing = chartSvg(chart(desk).element()).getBoundingClientRect();
    const bar = desk
      .getByRole('group', { name: 'Demo controls' })
      .element()
      .getBoundingClientRect();
    const inspector = desk
      .getByRole('tablist', { name: 'Inspector' })
      .element()
      .getBoundingClientRect();
    const bottom = desk.element().getBoundingClientRect().bottom;
    expect(bottom - drawing.top).toBeLessThanOrEqual(640);
    for (const box of [drawing, bar, inspector]) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    }
    expect(bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(document.documentElement.scrollWidth).toBe(window.innerWidth);
    await expect.element(pinnedChart()).not.toBeVisible();
    await page.viewport(375, 400);
    scrollTabsTo(desk, 0);
    await expect.element(pinnedChart()).toBeVisible();
    expect(chartSvg(chart(desk).element()).getBoundingClientRect().bottom).toBeLessThan(0);
  });

  test('keeps the phone still and live drawing in the same box across 40rem', async () => {
    await page.viewport(375, 667);
    preferReducedMotion();
    const server = showServerRender('Server box', 335);
    const still = chartSvg(chart(server).element());
    const box = still.getBoundingClientRect();
    const intrinsicHeight = still.viewBox.baseVal.height;
    const stillType = [...still.querySelectorAll('text')].map(
      (text) => getComputedStyle(text).fontSize,
    );
    server.element().remove();
    await render(
      <section aria-label="Live box" className="desk-frame" style={{ width: 335 }}>
        <HeroDesk />
      </section>,
    );
    const desk = region('Live box');
    await expect.element(desk.getByRole('table')).toBeInTheDocument();
    await expect.element(chart(desk)).toBeVisible();
    const measured = () => {
      const svg = chartSvg(chart(desk).element());
      const live = svg.getBoundingClientRect();
      return {
        width: live.width,
        height: live.height,
        intrinsicHeight: svg.viewBox.baseVal.height,
      };
    };
    await expect.poll(measured).toEqual({ width: box.width, height: box.height, intrinsicHeight });
    expect(
      [...chartSvg(chart(desk).element()).querySelectorAll('text')]
        .map((text) => getComputedStyle(text).fontSize)
        .sort(),
    ).toEqual(stillType.sort());
    const phone = measured();
    await page.viewport(768, 900);
    await expect.poll(() => measured().height).toBeGreaterThan(phone.height);
    await page.viewport(375, 667);
    await expect.poll(measured).toEqual(phone);
  });

  test('stacked panels reserve the taller height and keep inactive controls hidden from readers and target resolution', async () => {
    const desk = await dockedDesk();
    // Take over before the paper enters view: the Refine click below scrolls it in, and the
    // script's first press (on GSAP's real clock) would otherwise land first on a slow host.
    desk.getByRole('tab', { name: 'Chart type' }).element().focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    const panel = (name: string) => desk.getByRole('tabpanel', { name, includeHidden: true });
    const height = () =>
      desk.getByRole('button', { name: NOTHING_TO_UNDO }).element().getBoundingClientRect().bottom -
      desk.getByRole('tablist', { name: 'Inspector' }).element().getBoundingClientRect().top;
    const before = height();
    await expect.element(desk.getByRole('button', { name: 'Grouped column' })).toBeVisible();
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).not.toBeInTheDocument();
    expect(getComputedStyle(panel('Refine').element()).display).toBe('grid');
    expect(getComputedStyle(panel('Refine').element()).visibility).toBe('hidden');
    expect(() => resolveTarget(desk.element(), { role: 'textbox', name: 'Title' })).toThrow();
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toBeVisible();
    await expect
      .element(desk.getByRole('button', { name: 'Grouped column' }))
      .not.toBeInTheDocument();
    expect(getComputedStyle(panel('Chart type').element()).visibility).toBe('hidden');
    expect(height()).toBe(before);
    desk.element().style.width = '900px';
    await page.viewport(1280, 900);
    await expect.poll(() => getComputedStyle(panel('Chart type').element()).display).toBe('none');
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    await expect.element(desk.getByRole('button', { name: 'Grouped column' })).toBeVisible();
    expect(getComputedStyle(panel('Refine').element()).display).toBe('none');
  });

  test('widening a running frame ends at Replay in the inspector foot with one control throughout', async () => {
    const desk = await dockedDesk(335, { width: 1000, height: 900 });
    showChart(desk);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(20);
        return desk.getByRole('tab', { name: 'Refine', selected: true }).query() !== null;
      })
      .toBe(true);
    const controls: ReturnType<typeof demoControls>[] = [];
    const observer = new MutationObserver(() => controls.push(demoControls(desk)));
    observer.observe(desk.element(), { childList: true, subtree: true });
    onTestFinished(() => observer.disconnect());
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: true }]);
    desk.element().style.width = '900px';
    await expect
      .element(desk.getByRole('group', { name: 'Demo controls' }))
      .not.toBeInTheDocument();
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(demoControls(desk)).toEqual([{ name: 'Replay demo', inBar: false }]);
    expect(controls.every((sample) => sample.length === 1)).toBe(true);
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toBeChecked();
    await expect
      .element(desk.getByRole('button', { name: 'Undo: Highlight Amazon' }))
      .toBeVisible();
    await expect.element(chart(desk)).toHaveAccessibleName(new RegExp(DESK_TITLE));
  });
});

/** The duplicate drawing is deliberately absent from the accessibility tree. */
function pinnedChart() {
  return page.getByRole('region', { name: 'Pinned chart', includeHidden: true });
}

/** Reads the hidden duplicate's real artwork, as the full chart helpers read the paper. */
function pinnedDrawing() {
  return pinnedChart().getByRole('img', { name: /^\w[\w ]* chart showing /, includeHidden: true });
}

/** The duplicate's full chart description and every series' drawn color. */
function pinnedSeen() {
  const drawing = pinnedDrawing().element();
  return {
    chart: drawing.getAttribute('aria-label'),
    colors: Object.fromEntries(
      SERIES.map((name) => {
        const mark = drawing.querySelector(`[data-series="${name}"] path`);
        const stroke = mark?.getAttribute('stroke');
        return [
          name,
          computed(stroke && stroke !== 'none' ? stroke : (mark?.getAttribute('fill') ?? '')),
        ];
      }),
    ),
  };
}

/** Enables Chromium's real coarse pointer preference and restores it after the case. */
async function touchPointer() {
  const session = cdp();
  onTestFinished(async () => {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  return session;
}

/** A reader-owned phone desk with enough page on either side to scroll naturally. */
async function phoneDesk(width = 375, height = 812) {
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
function showInspector(desk: Locator) {
  // Keep the inspector across the pin boundary with either 28px or 44px rows.
  scrollTabsTo(desk, 260);
}

/**
 * The real static renderer's plot budget for this compact spec at the keyboard's minimum height.
 * @throws {Error} When OpenChart does not produce a plot clip.
 */
function keyboardPlotMinimum(width: number): number {
  const { project } = endDesk();
  const spec = compactSpec(specFor(project, { chromeLayout: 'subtract' }), 120);
  const svg = staticSvg({ ...project, spec }, { width, height: 120, chromeLayout: 'subtract' });
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const clip = document.querySelector('clipPath rect');
  if (!clip) throw new Error('The compact reference drawing has no plot clip.');
  return Number(clip.getAttribute('height'));
}

/** Places the first tab on either side of the pinned box's bottom edge. */
function scrollTabsTo(desk: Locator, top: number) {
  const tabs = desk.getByRole('tablist', { name: 'Inspector' }).element();
  window.scrollTo({
    top: tabs.getBoundingClientRect().top + window.scrollY - top,
    behavior: 'instant',
  });
}

/** Every active control's viewport position and the page's exact scroll offset. */
function inspectorPosition(desk: Locator) {
  const drawing = chartSvg(chart(desk).element());
  return {
    scrollY: window.scrollY,
    controls: (['tab', 'textbox', 'checkbox', 'button'] as const).flatMap((role) =>
      desk
        .getByRole(role)
        .elements()
        .filter((control) => !drawing.contains(control))
        .map((control) => ({
          name: control.getAttribute('aria-label') ?? control.textContent,
          top: control.getBoundingClientRect().top,
          left: control.getBoundingClientRect().left,
        })),
    ),
  };
}

describe('the pinned hero chart', () => {
  test('returning after the panel scrolls far out of view restores the pin and follows a Title edit', async () => {
    const desk = await phoneDesk();
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    await expect
      .poll(() => pinnedDrawing().element().getAttribute('aria-label'))
      .toBe(
        `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      );

    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await expect.element(pinnedChart()).not.toBeVisible();
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const title = 'A returning reader edits the title';
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), title);
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
    await expect
      .poll(() => pinnedDrawing().element().getAttribute('aria-label'))
      .toBe(
        `Line chart showing ${title} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      );
    await expect
      .element(pinnedDrawing().getByText(/^A\s*returning\s*reader\s*edits\s*the\s*title$/))
      .toBeVisible();
  });

  test('at 375 by 812 compact grouped columns label only the highlighted series and none without a highlight', async () => {
    const desk = await phoneDesk(375, 812);
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    scrollTabsTo(desk, 330);
    await userEvent.click(desk.getByRole('button', { name: 'Grouped column' }));
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const values = () =>
      pinnedDrawing()
        .getByText(/^\$[\d,]+$/)
        .elements()
        .filter((label) => label.checkVisibility())
        .map((label) => label.textContent);
    await expect.poll(values).toEqual(['$280', '$386', '$470', '$514', '$574', '$638']);
    const highlight = desk.getByRole('group', { name: 'Highlight' });
    await userEvent.click(highlight.getByText('Amazon', { exact: true }));
    await expect
      .element(desk.getByRole('checkbox', { name: 'Highlight Amazon' }))
      .not.toBeChecked();
    await expect.poll(values).toEqual([]);
    await userEvent.click(highlight.getByText('Apple', { exact: true }));
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Apple' })).toBeChecked();
    await expect.poll(values).toEqual(['$268', '$296', '$378', '$387', '$387', '$396']);
    await expect
      .element(
        pinnedDrawing().getByText(/^Amazon\s*now\s*outsells\s*Apple\s*and\s*Meta\s*combined$/),
      )
      .toBeVisible();
    await pinnedChart().screenshot({ path: '../../../../../../.vitest/hero-seven-labels.png' });
  });

  test('page.viewport stands in for a keyboard settling around a low focused Title, then leaves manual scrolling alone', async () => {
    const desk = await phoneDesk(375, 844);
    const field = desk.getByRole('textbox', { name: 'Title' });
    window.scrollTo({
      top: field.element().getBoundingClientRect().top + window.scrollY - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    await userEvent.fill(field, 'Keyboard title');
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    const resize = async (height: number) => {
      const resized = new Promise<void>((resolve) =>
        viewport.addEventListener('resize', () => resolve(), { once: true }),
      );
      await page.viewport(375, height);
      await resized;
    };
    const position = () => ({
      scrollY: window.scrollY,
      title: field.element().getBoundingClientRect().top,
    });
    const checkFrames = async () => {
      const before = position();
      await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
      expect(position()).toEqual(before);
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame);
        expect(position()).toEqual(before);
      }
    };
    const aligned = () => {
      const title = field.element().getBoundingClientRect();
      const box = pinnedChart().element().getBoundingClientRect();
      return { gap: Math.round(title.top - box.bottom), inside: title.bottom <= innerHeight };
    };
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}{ArrowRight}');
    const low = position();
    await vi.advanceTimersByTimeAsync(160);
    expect(position()).toEqual(low);
    await resize(500);
    // Safari pans about 250ms after the resize, without another height change.
    await vi.advanceTimersByTimeAsync(250);
    expect(position()).toEqual(low);
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 430,
      behavior: 'instant',
    });
    viewport.dispatchEvent(new Event('scroll'));
    const panned = position();
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS - 1);
    expect(position()).toEqual(panned);
    // Resizing again restarts the quiet interval, even with the same chart height.
    await resize(480);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS - 1);
    expect(position()).toEqual(panned);
    await vi.advanceTimersByTimeAsync(1);
    expect(window.scrollY).toBeGreaterThan(low.scrollY);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.poll(aligned).toEqual({ gap: 8, inside: true });
    expect(chartSvg(pinnedDrawing().element()).getBoundingClientRect().height).toBe(256);
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard('X');
    await expect.element(field).toHaveValue('Keyboard titleX');
    await expect.element(pinnedDrawing().getByText('Keyboard titleX')).toBeVisible();
    const settleCovered = async (height: number, chartHeight: number) => {
      window.scrollBy({ top: 60, behavior: 'instant' });
      await checkFrames();
      expect(field.element().getBoundingClientRect().top).toBeLessThan(
        pinnedChart().element().getBoundingClientRect().bottom,
      );
      const covered = position();
      await resize(height);
      expect(position()).toEqual(covered);
      await new Promise(requestAnimationFrame);
      expect(position()).toEqual(covered);
      await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS - 1);
      expect(position()).toEqual(covered);
      await vi.advanceTimersByTimeAsync(1);
      expect(window.scrollY).toBeLessThan(covered.scrollY);
      await expect.poll(aligned).toEqual({ gap: 8, inside: true });
      await expect.element(pinnedChart()).toBeVisible();
      expect(chartSvg(pinnedDrawing().element()).getBoundingClientRect().height).toBe(chartHeight);
    };
    // Changing the chart's own height must preserve the settle timer, including on keyboard close.
    await settleCovered(450, 250);
    await settleCovered(844, 256);
    window.scrollBy({ top: -40, behavior: 'instant' });
    viewport.dispatchEvent(new Event('scroll'));
    await checkFrames();
    expect(Math.round(field.element().getBoundingClientRect().top)).toBe(
      Math.round(pinnedChart().element().getBoundingClientRect().bottom) + 48,
    );
  });

  test('a fine pointer can focus a fully visible Title without a delayed page scroll', async () => {
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
    const desk = await phoneDesk(375, 812);
    const field = desk.getByRole('textbox', { name: 'Title' });
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    await expect.poll(() => matchMedia(COARSE_POINTER_QUERY).matches).toBe(false);
    const position = () => ({ scrollY, title: field.element().getBoundingClientRect().top });
    const before = position();
    holdClock();
    await userEvent.click(field);
    expect(position()).toEqual(before);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
    expect(position()).toEqual(before);
    await expect.element(field).toHaveFocus();
    await expect.element(pinnedChart()).not.toBeVisible();
  });

  test.each([
    'touchEnd',
    'touchCancel',
  ] as const)('viewport resizing stays reader-owned until %s releases the touch', async (end) => {
    const session = await touchPointer();
    const desk = await phoneDesk(375, 812);
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.click(field);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    const resize = async (height: number) => {
      const resized = new Promise<void>((resolve) =>
        viewport.addEventListener('resize', () => resolve(), { once: true }),
      );
      await page.viewport(375, height);
      await resized;
    };
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    const rect = field.element().getBoundingClientRect();
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: rect.left + 10, y: rect.top + 10 }],
    });
    const before = { scrollY, title: field.element().getBoundingClientRect().top };
    await resize(480);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
    expect({ scrollY, title: field.element().getBoundingClientRect().top }).toEqual(before);
    await session.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] });
    viewport.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
    expect({ scrollY, title: field.element().getBoundingClientRect().top }).toEqual(before);
    await resize(460);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    expect(scrollY).toBeGreaterThan(before.scrollY);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.element(field).toHaveFocus();
    expect(
      Math.round(
        field.element().getBoundingClientRect().top -
          pinnedChart().element().getBoundingClientRect().bottom,
      ),
    ).toBe(8);
  });

  test('text focus opens a keyboard window even without a viewport resize', async () => {
    await touchPointer();
    const desk = await phoneDesk(375, 500);
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Focus title');
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}{ArrowRight}');
    await vi.advanceTimersByTimeAsync(250);
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 430,
      behavior: 'instant',
    });
    viewport.dispatchEvent(new Event('scroll'));
    const before = { scrollY, title: field.element().getBoundingClientRect().top };
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS - 1);
    expect({ scrollY, title: field.element().getBoundingClientRect().top }).toEqual(before);
    await vi.advanceTimersByTimeAsync(1);
    expect(scrollY).toBeGreaterThan(before.scrollY);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.element(field).toHaveFocus();
    await expect.element(pinnedDrawing().getByText('Focus title')).toBeVisible();
    expect(
      Math.round(
        field.element().getBoundingClientRect().top -
          pinnedChart().element().getBoundingClientRect().bottom,
      ),
    ).toBe(8);
  });

  test.each([
    'touch',
    'pointer',
  ] as const)('%s takeover cancels the keyboard window without losing Title focus', async (input) => {
    const session = cdp();
    onTestFinished(async () => {
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    if (input === 'touch') {
      await session.send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: 1,
      });
    }
    const desk = await phoneDesk(375, 812);
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Reader title');
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}{ArrowRight}');
    const resized = new Promise<void>((resolve) =>
      viewport.addEventListener('resize', () => resolve(), { once: true }),
    );
    await page.viewport(375, 500);
    await resized;
    await vi.advanceTimersByTimeAsync(250);
    const rect = field.element().getBoundingClientRect();
    const point = { x: rect.left + 10, y: rect.top + 10 };
    if (input === 'touch') {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await session.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        ...point,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
      await session.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        ...point,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      });
    }
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 430,
      behavior: 'instant',
    });
    viewport.dispatchEvent(new Event('scroll'));
    const before = { scrollY, title: field.element().getBoundingClientRect().top };
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
    expect({ scrollY, title: field.element().getBoundingClientRect().top }).toEqual(before);
    await expect.element(field).toHaveFocus();
    await expect.element(field).toHaveValue('Reader title');
    await expect.element(pinnedChart()).not.toBeVisible();
  });

  test('at 375 by 812 Chart type keeps desktop option gaps and equal panel heights', async () => {
    const desk = await phoneDesk(375, 812);
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    scrollTabsTo(desk, 330);
    const options = ['Line', 'Grouped column', 'Stacked area'].map((name) =>
      desk.getByRole('button', { name, exact: true }),
    );
    const gaps = () => {
      const rects = options.map((option) => option.element().getBoundingClientRect());
      return rects.slice(1).map((rect, index) => rect.top - rects[index].bottom);
    };
    await expect.element(options[0]).toBeVisible();
    const phoneGaps = gaps();
    const height = desk.element().getBoundingClientRect().height;
    const panelHeight = desk
      .getByRole('tabpanel', { name: 'Chart type' })
      .element()
      .getBoundingClientRect().height;
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    expect(
      desk.getByRole('tabpanel', { name: 'Refine' }).element().getBoundingClientRect().height,
    ).toBe(panelHeight);
    expect(desk.element().getBoundingClientRect().height).toBe(height);
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    desk.element().style.width = '900px';
    await page.viewport(1280, 900);
    await expect
      .poll(() => options.map((option) => option.element().getBoundingClientRect().height))
      .toEqual([28, 28, 28]);
    expect(gaps()).toEqual([4, 4]);
    expect(phoneGaps).toEqual(gaps());
  });

  test('coarse pointers give Title exactly 16px while fine pointers keep 14px', async () => {
    const session = cdp();
    onTestFinished(async () => {
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    const desk = await phoneDesk();
    const field = desk.getByRole('textbox', { name: 'Title' });
    await expect.poll(() => matchMedia(COARSE_POINTER_QUERY).matches).toBe(false);
    expect(getComputedStyle(field.element()).fontSize).toBe('14px');
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await expect.poll(() => matchMedia(COARSE_POINTER_QUERY).matches).toBe(true);
    await expect.poll(() => getComputedStyle(field.element()).fontSize).toBe('16px');
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await expect.poll(() => matchMedia(COARSE_POINTER_QUERY).matches).toBe(false);
    await expect.poll(() => getComputedStyle(field.element()).fontSize).toBe('14px');
  });

  test('a focused Title clears keyboard resizes but leaves later viewport scrolling alone', async () => {
    const desk = await phoneDesk(360, 640);
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const field = desk.getByRole('textbox', { name: 'Title' });
    holdClock();
    await userEvent.click(field);
    // Let the focus event's own frame finish before reproducing Safari's later scroll.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    // Safari may scroll after focusin, before reporting the keyboard's viewport size.
    window.scrollBy({ top: field.element().getBoundingClientRect().top - 80, behavior: 'instant' });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(field.element().getBoundingClientRect().top).toBeLessThan(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
    await page.viewport(360, 320);
    await new Promise(requestAnimationFrame);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    await expect
      .poll(() => ({
        chartHeight: chartSvg(pinnedDrawing().element()).getBoundingClientRect().height,
        below:
          field.element().getBoundingClientRect().top >=
          pinnedChart().element().getBoundingClientRect().bottom,
        inside: field.element().getBoundingClientRect().bottom <= window.innerHeight,
      }))
      .toEqual({ chartHeight: 120, below: true, inside: true });
    await expect.element(field).toHaveFocus();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    const position = () => ({
      scrollY: window.scrollY,
      title: field.element().getBoundingClientRect().top,
    });
    const checkFrames = async () => {
      const before = position();
      await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
      expect(position()).toEqual(before);
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame);
        expect(position()).toEqual(before);
      }
    };
    await checkFrames();
    window.scrollBy({ top: 60, behavior: 'instant' });
    const manual = position();
    await checkFrames();
    expect(field.element().getBoundingClientRect().top).toBeLessThan(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
    // Viewport panning after the keyboard window closes belongs to the reader.
    viewport.dispatchEvent(new Event('scroll'));
    viewport.dispatchEvent(new Event('scroll'));
    await checkFrames();
    expect(position()).toEqual(manual);
    window.scrollBy({ top: 60, behavior: 'instant' });
    await checkFrames();
    await page.viewport(360, 319);
    await new Promise(requestAnimationFrame);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    await expect
      .poll(
        () =>
          field.element().getBoundingClientRect().top -
          pinnedChart().element().getBoundingClientRect().bottom,
      )
      .toBeGreaterThanOrEqual(0);
    await checkFrames();
    await userEvent.click(pinnedChart(), { position: { x: 5, y: 5 } });
    await expect.element(field).not.toHaveFocus();
    window.scrollBy({ top: 60, behavior: 'instant' });
    await page.viewport(360, 318);
    viewport.dispatchEvent(new Event('scroll'));
    await checkFrames();
    expect(field.element().getBoundingClientRect().top).toBeLessThan(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
  });

  test('typing each Title character redraws the pinned chart at the viewport top and Undo restores it', async () => {
    const desk = await phoneDesk();
    await expect.element(pinnedChart()).not.toBeVisible();
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    expect(pinnedChart().element().getBoundingClientRect().top).toBe(0);
    expect(pinnedChart().element().getBoundingClientRect().width).toBe(
      desk.element().getBoundingClientRect().width - 2,
    );
    expect(pinnedChart().element().getAttribute('aria-hidden')).toBe('true');
    await expect
      .element(
        pinnedDrawing().getByText(/^Amazon\s*now\s*outsells\s*Apple\s*and\s*Meta\s*combined$/),
      )
      .toBeVisible();
    await userEvent.click(desk.getByRole('textbox', { name: 'Title' }));
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), 'Pinned title');
    await expect.element(pinnedDrawing().getByText('Pinned title')).toBeVisible();
    await userEvent.keyboard('X');
    await expect.element(pinnedDrawing().getByText('Pinned titleX')).toBeVisible();
    await userEvent.keyboard('Y');
    await expect.element(pinnedDrawing().getByText('Pinned titleXY')).toBeVisible();
    await userEvent.click(
      desk.getByRole('button', { name: 'Undo: Set the title to “Pinned titleXY”' }),
    );
    await expect
      .element(
        pinnedDrawing().getByText(/^Amazon\s*now\s*outsells\s*Apple\s*and\s*Meta\s*combined$/),
      )
      .toBeVisible();
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
  });

  test('chart type and highlight presses change the pinned artwork', async () => {
    const desk = await phoneDesk();
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    scrollTabsTo(desk, 240);
    await expect.element(pinnedChart()).toBeVisible();
    const description = (kind: string) =>
      `${kind} chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`;
    await expect
      .poll(pinnedSeen)
      .toEqual({ chart: description('Line'), colors: colorMap('Amazon') });
    await userEvent.click(desk.getByRole('button', { name: 'Grouped column' }));
    await expect
      .poll(pinnedSeen)
      .toEqual({ chart: description('Bar'), colors: colorMap('Amazon') });
    scrollTabsTo(desk, 284);
    await expect.element(pinnedChart()).not.toBeVisible();
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    await userEvent.click(
      desk.getByRole('group', { name: 'Highlight' }).getByText('Amazon', { exact: true }),
    );
    await expect.poll(pinnedSeen).toEqual({ chart: description('Bar'), colors: colorMap() });
    await userEvent.click(
      desk.getByRole('group', { name: 'Highlight' }).getByText('Apple', { exact: true }),
    );
    await expect.poll(pinnedSeen).toEqual({ chart: description('Bar'), colors: colorMap('Apple') });
  });

  test('the inspector-edge pin leaves controls and scroll untouched with the same bar-to-tab gap as before its first mount', async () => {
    await page.viewport(375, 812);
    onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    holdClock();
    browserMatches(COARSE_POINTER_QUERY, true);
    const measurement = failChartMeasurement();
    await render(
      <div style={{ paddingBlock: 1000 }}>
        <section aria-label="Phone desk" className="desk-frame" style={{ width: 335 }}>
          <HeroDesk timing={FAST_TIMING}>
            <div dangerouslySetInnerHTML={{ __html: stillsHtml() }} />
          </HeroDesk>
        </section>
      </div>,
    );
    const desk = region('Phone desk');
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    const gap = () =>
      desk.getByRole('tab', { name: 'Chart type' }).element().getBoundingClientRect().top -
      bar.element().getBoundingClientRect().bottom;
    await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
    await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
    // Take over before the paper enters view, so held-clock condition waits cannot start the script.
    desk.getByRole('tab', { name: 'Chart type' }).element().focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    showChart(desk);
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    // The bar is at rest under the full paper; its original margin and border leave 14px.
    await expect.poll(gap).toBe(14);
    const neverMountedGap = gap();
    measurement.mockRestore();
    await userEvent.click(desk.getByRole('button', { name: 'Grouped column' }));
    await expect
      .element(chart(desk))
      .toHaveAccessibleName(new RegExp(`Bar chart showing ${SAMPLE_TITLE}`));
    showChart(desk);
    await expect.element(pinnedChart()).not.toBeVisible();
    expect(gap()).toBe(neverMountedGap);
    scrollTabsTo(desk, 284);
    await new Promise(requestAnimationFrame);
    await expect.element(pinnedChart()).not.toBeVisible();
    scrollTabsTo(desk, 282);
    const beforeAppearance = inspectorPosition(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const boundary = pinnedChart().element().getBoundingClientRect().bottom;
    expect(boundary).toBe(281);
    expect(inspectorPosition(desk)).toEqual(beforeAppearance);
    expect(gap()).toBe(neverMountedGap);
    scrollTabsTo(desk, 284);
    const beforeDisappearance = inspectorPosition(desk);
    await expect.element(pinnedChart()).not.toBeVisible();
    expect(inspectorPosition(desk)).toEqual(beforeDisappearance);
    const bottom = desk.element().getBoundingClientRect().bottom + window.scrollY;
    window.scrollTo({ top: bottom - boundary - 3, behavior: 'instant' });
    await expect.element(pinnedChart()).toBeVisible();
    window.scrollTo({ top: bottom - boundary + 1, behavior: 'instant' });
    await expect.element(pinnedChart()).not.toBeVisible();
  });

  test('at 360 by 640 a three-line title is capped at two with at least 120px of plot and no horizontal scroll', async () => {
    const desk = await phoneDesk(360, 640);
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const title =
      'Amazon now outsells Apple and Meta combined across the entire world in annual revenue';
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), title);
    await expect
      .poll(() => pinnedDrawing().element().getAttribute('aria-label'))
      .toBe(
        `Line chart showing ${title} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      );
    const svg = chartSvg(pinnedDrawing().element());
    const titleText = [...svg.querySelectorAll('text')].find((text) =>
      text.textContent?.startsWith('Amazon now'),
    );
    expect(titleText?.querySelectorAll('tspan').length).toBe(2);
    // Where the two lines break depends on the host's font metrics, so compare without spaces:
    // the drawn text is the start of the title, cut short and ended with an ellipsis.
    const drawn = (titleText?.textContent ?? '').replaceAll(' ', '');
    expect(drawn.endsWith('…')).toBe(true);
    expect(drawn.length).toBeLessThan(title.replaceAll(' ', '').length);
    expect(title.replaceAll(' ', '').startsWith(drawn.slice(0, -1))).toBe(true);
    const clip = svg.querySelector('clipPath rect');
    expect(Number(clip?.getAttribute('height'))).toBeGreaterThanOrEqual(120);
    expect(document.documentElement.scrollWidth).toBe(360);
  });

  test('widening past the side-by-side breakpoint removes an inspector-edge pin and stacking can pin it again', async () => {
    const desk = await phoneDesk();
    scrollTabsTo(desk, 284);
    await new Promise(requestAnimationFrame);
    await expect.element(pinnedChart()).not.toBeVisible();
    scrollTabsTo(desk, 282);
    await expect.element(pinnedChart()).toBeVisible();
    // The page's height carries a fraction, so an instant scroll lands within a pixel.
    expect(
      desk.getByRole('tab', { name: 'Chart type' }).element().getBoundingClientRect().top,
    ).toBeCloseTo(282, 0);
    await page.viewport(1280, 900);
    desk.element().style.width = '900px';
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    await expect.element(chart(desk)).toHaveAccessibleName(new RegExp(DESK_TITLE));
    desk.element().style.width = '335px';
    await page.viewport(375, 812);
    scrollTabsTo(desk, 282);
    await expect.element(pinnedChart()).toBeVisible();
  });

  test('a tap on the pin over Replay leaves the edited project, Title and player status untouched', async () => {
    const desk = await dockedDesk();
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    const title = 'These reader edits survive a tap';
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), title);
    await userEvent.keyboard('{Enter}');
    await expect.element(drawnTitle(desk, title)).toBeVisible();
    const replay = desk.getByRole('button', { name: 'Replay demo' });
    await expect.element(replay).toBeInTheDocument();
    const initial = replay.element().getBoundingClientRect();
    window.scrollTo({
      top: initial.top + window.scrollY + initial.height / 2 - 200,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).toBeVisible();
    const before = seen(desk);
    expect(demoControls(desk)).toEqual([{ name: 'Replay demo', inBar: true }]);
    const button = replay.element().getBoundingClientRect();
    const box = pinnedChart().element().getBoundingClientRect();
    const point = {
      x: button.left + button.width / 2 - box.left,
      y: button.top + button.height / 2 - box.top,
    };
    expect(point.x).toBeGreaterThan(0);
    expect(point.x).toBeLessThan(box.width);
    expect(point.y).toBeGreaterThan(0);
    expect(point.y).toBeLessThan(box.height);
    // Skip locator hit checks so this remains a real point click when the pin stops intercepting taps.
    await userEvent.click(pinnedChart(), { position: point, force: true });
    await expect
      .poll(() => ({ project: seen(desk), controls: demoControls(desk) }))
      .toEqual({
        project: before,
        controls: [{ name: 'Replay demo', inBar: true }],
      });
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
  });

  test('keyboard focus reveals a Title field already inside the viewport but covered by the pin', async () => {
    const desk = await phoneDesk();
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.click(field);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    const title = field.element().getBoundingClientRect();
    window.scrollTo({ top: title.top + window.scrollY - 180, behavior: 'instant' });
    await expect.element(pinnedChart()).toBeVisible();
    expect(field.element().getBoundingClientRect().top).toBeGreaterThan(0);
    expect(field.element().getBoundingClientRect().bottom).toBeLessThan(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect.element(field).toHaveFocus();
    await expect
      .poll(
        () =>
          field.element().getBoundingClientRect().top -
          pinnedChart().element().getBoundingClientRect().bottom,
      )
      .toBeGreaterThanOrEqual(0);
  });

  test('a short page.viewport stands in for the phone keyboard: the pin and focused Title fit, then the chart restores its height', async () => {
    await touchPointer();
    const desk = await phoneDesk(360, 640);
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, DESK_TITLE);
    const chartHeight = () => chartSvg(pinnedDrawing().element()).getBoundingClientRect().height;
    expect(chartHeight()).toBe(256);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    // The reader has scrolled past Title while its neighbour still has focus.
    window.scrollTo({
      top: field.element().getBoundingClientRect().top + window.scrollY - 180,
      behavior: 'instant',
    });
    await page.viewport(360, 400);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect.poll(chartHeight).toBe(200);
    await page.viewport(360, 320);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    await expect.poll(chartHeight).toBe(120);
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.poll(chartHeight).toBe(120);
    await expect
      .element(
        pinnedDrawing().getByText(/^Amazon\s*now\s*outsells\s*Apple\s*and\s*Meta\s*combined$/),
      )
      .toBeVisible();
    expect(document.activeElement).toBe(field.element());
    const box = pinnedChart().element().getBoundingClientRect();
    const title = field.element().getBoundingClientRect();
    const viewport = window.visualViewport?.height ?? window.innerHeight;
    expect(box.top).toBe(0);
    expect(title.top).toBeGreaterThanOrEqual(box.bottom);
    expect(title.bottom).toBeLessThanOrEqual(viewport);
    expect(box.height + title.height).toBeLessThanOrEqual(viewport);
    const clip = chartSvg(pinnedDrawing().element()).querySelector('clipPath rect');
    const minimum = keyboardPlotMinimum(
      chartSvg(pinnedDrawing().element()).getBoundingClientRect().width,
    );
    // Static SVG rounds coordinates when serializing them; compare the same fractional-pixel precision.
    expect(Math.round(Number(clip?.getAttribute('height')) * 1000)).toBeGreaterThanOrEqual(
      Math.round(minimum * 1000),
    );
    await userEvent.keyboard('{ArrowRight}X');
    await expect
      .poll(() => pinnedDrawing().element().getAttribute('aria-label'))
      .toBe(
        `Line chart showing ${DESK_TITLE}X from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      );
    await expect
      .element(
        pinnedDrawing().getByText(/^Amazon\s*now\s*outsells\s*Apple\s*and\s*Meta\s*combinedX$/),
      )
      .toBeVisible();
    await page.viewport(360, 640);
    await expect.poll(chartHeight).toBe(256);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect.element(pinnedChart()).toBeVisible();
    expect(field.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
  });

  test('a failed full chart never draws a pinned chart over the working inspector', async () => {
    failChartMeasurement();
    await page.viewport(375, 812);
    preferReducedMotion();
    onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await render(
      <section aria-label="Failed phone" className="desk-frame" style={{ marginBlock: 1000 }}>
        <HeroDesk />
      </section>,
    );
    const desk = region('Failed phone');
    await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
    showInspector(desk);
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), 'Still editable');
    await expect
      .element(desk.getByRole('textbox', { name: 'Title' }))
      .toHaveValue('Still editable');
    await expect.element(pinnedChart()).not.toBeInTheDocument();
  });

  test('a compact draw failure hides it, logs once, and leaves the inspector working', async () => {
    const liveContexts = new WeakSet<CanvasRenderingContext2D>();
    const measureText = CanvasRenderingContext2D.prototype.measureText;
    let failNewContexts = false;
    // A pending OpenChart resize can still measure the main chart while the pin first mounts.
    const measurement = vi
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation(function (this: CanvasRenderingContext2D, text: string) {
        if (failNewContexts && !liveContexts.has(this))
          throw new Error('Chart text measurement is unavailable');
        liveContexts.add(this);
        return measureText.call(this, text);
      });
    const desk = await phoneDesk();
    const errors: string[] = [];
    const original = console.error;
    vi.spyOn(console, 'error').mockImplementation((message, ...rest) => {
      errors.push(String(message));
      original(message, ...rest);
    });
    // OpenChart redraws the main chart once when its resize observer first reports, outside the
    // mount's error path; let that pass so only the pinned chart draws while measurement fails.
    await expect
      .poll(() => chart(desk).element().closest('[data-oc-render-gen]') !== null)
      .toBe(true);
    failNewContexts = true;
    showInspector(desk);
    await expect
      .poll(() => errors)
      .toEqual(['The pinned hero desk chart did not draw: Chart text measurement is unavailable']);
    await expect.element(pinnedChart()).not.toBeVisible();
    measurement.mockRestore();
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), 'The inspector still works');
    await expect
      .element(chart(desk))
      .toHaveAccessibleName(
        'Line chart showing The inspector still works from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)',
      );
    showChart(desk);
    showInspector(desk);
    await expect.element(pinnedChart()).not.toBeVisible();
    expect(errors).toEqual([
      'The pinned hero desk chart did not draw: Chart text measurement is unavailable',
    ]);
  });
});

/** Durable project output; the parity cases above wait for and assert every animated series color. */
function contractRead(root: Locator) {
  const state = seen(root);
  return {
    chart: state.chart,
    endLabels: state.endLabels,
    tab: state.tab,
    chartType: state.chartType,
    title: state.title,
    highlighted: state.highlighted,
    undo: state.undo,
  };
}

function contractServer() {
  const server = showServerRender('Hero contract server');
  try {
    return contractRead(server);
  } finally {
    server.element().remove();
  }
}

const CONTRACT_LABEL = 'Hero contract';
describeDemo(demoEntry('landing/hero'), {
  script: DESK_SCRIPT,
  server: contractServer,
  edited: (before) => ({
    ...before,
    tab: 'Refine',
    title: 'Reader',
    chart: before.chart?.replace(/showing .* from/, 'showing Reader from') ?? null,
    undo: 'Undo: Set the title to “Reader”',
  }),
  render: async () => {
    const rendered = await render(<Desk label={CONTRACT_LABEL} timing={FAST_TIMING} />);
    const root = region(CONTRACT_LABEL);
    await expect.element(chart(root)).toBeVisible();
    return {
      root,
      read: () => contractRead(root),
      reset: async () => {
        while (root.getByRole('button', { name: /^Undo: / }).query()) {
          await root.getByRole('button', { name: /^Undo: / }).click();
        }
        await root.getByRole('tab', { name: 'Chart type', exact: true }).click();
      },
      edit: async () => {
        await root.getByRole('tab', { name: 'Refine', exact: true }).click();
        await root.getByRole('textbox', { name: 'Title', exact: true }).fill('Reader');
        await userEvent.keyboard('{Enter}');
      },
      unmount: rendered.unmount,
    };
  },
});

test('hero demo reports the reader takeover with its registered analytics id', async () => {
  const sdk = fakeSdk();
  await initAnalytics({ key: 'phc_demo_test', site: 'openstudio' }, sdk.load);
  sdk.fireLoaded();
  sdk.calls.length = 0;
  holdClock();
  await render(<Desk label="Hero analytics" timing={FAST_TIMING} />);
  const root = region('Hero analytics');
  await expect.element(root.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await root.getByRole('tab', { name: 'Refine', exact: true }).click();
  await expect.element(root.getByRole('button', { name: 'Replay demo' })).toBeVisible();
  expect(sdk.calls.filter((call) => call[1] === 'demo_interacted')).toEqual([
    [
      'capture',
      'demo_interacted',
      { demo: 'landing/hero', action: 'play', page: location.pathname },
    ],
    [
      'capture',
      'demo_interacted',
      { demo: 'landing/hero', action: 'takeover', page: location.pathname },
    ],
  ]);
});

test('restoring the committed title before Undo still undoes the highlight', async () => {
  const desk = await playedDesk();
  const before = seen(desk);
  const field = desk.getByRole('textbox', { name: 'Title', exact: true });
  await field.fill('Temporary title');
  await expect.element(drawnTitle(desk, 'Temporary title')).toBeVisible();
  await field.fill(DESK_TITLE);
  const undo = desk.getByRole('button', { name: 'Undo: Highlight Amazon', exact: true });
  await expect.element(undo).toBeVisible();
  await undo.click();
  await expect
    .poll(() => seen(desk))
    .toEqual({
      ...before,
      colors: colorMap(),
      endLabels: ['Amazon: 638', 'Apple: 396', 'Alphabet: 350', 'Microsoft: 262', 'Meta: 164'],
      highlighted: [],
      undo: `Undo: Set the title to “${DESK_TITLE}”`,
    });
});

test('a failed live chart keeps the start still while the title is drafted', async () => {
  const stills = stillsHtml();
  holdClock({ script: DESK_SCRIPT, timing: FAST_TIMING });
  document.documentElement.setAttribute('data-motion-ready', '');
  onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
  failChartMeasurement();
  await render(
    <section aria-label="Drafting failed desk" className="desk-frame" data-reveal>
      <HeroDesk timing={FAST_TIMING}>
        <div dangerouslySetInnerHTML={{ __html: stills }} />
      </HeroDesk>
    </section>,
  );
  const desk = region('Drafting failed desk');
  await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
  await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
  await expect.element(drawnTitle(desk, SAMPLE_TITLE)).toBeVisible();
  await desk.getByRole('tab', { name: 'Refine', exact: true }).click();
  const before = seen(desk);
  await desk.getByRole('textbox', { name: 'Title', exact: true }).fill('Reader draft');
  expect(seen(desk)).toEqual({
    ...before,
    title: 'Reader draft',
    undo: 'Undo: Set the title to “Reader draft”',
  });
  await desk
    .getByRole('button', { name: 'Undo: Set the title to “Reader draft”', exact: true })
    .click();
  expect(seen(desk)).toEqual(before);
});
