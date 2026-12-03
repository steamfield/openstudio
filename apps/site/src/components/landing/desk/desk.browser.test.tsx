/**
 * The hero desk in Chromium: core's real operations, the real chart drawn
 * through `mountVisualization`, and the real pointer player running the desk's
 * own script. Timeouts are held (the player's clock) and the condition waits
 * advance them, so the script's waits cost no real time; the pointer travels
 * at a quick pace passed through the island's `timing`.
 *
 * A chart's colors are only observable in what OpenChart draws, so `seriesColors`
 * reads each series' marks by OpenChart's `data-series` attribute.
 */
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  DESK_SCRIPT,
  DESK_TITLE,
  type DeskChartType,
  NOTHING_TO_UNDO,
} from '../../../landing/desk';
import { staticSvg } from '../../../lib/studio-demo';
import { type DemoTiming, resolveTarget } from '../../shared/demo-pointer';
import { endDesk } from './desk-state';
import { HeroDesk } from './HeroDesk';

const QUICK: Partial<DemoTiming> = { moveMs: 30, pressMs: 10, perCharacterMs: 5 };
/** Typing slow enough, on a held clock, to press between two characters. */
const SLOW_TYPING: Partial<DemoTiming> = { moveMs: 30, pressMs: 10, perCharacterMs: 200 };
const SAMPLE_TITLE = 'Amazon pulls away from its peers';
const SERIES = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'];
/** Every step's target, in order (the player's own list lives with its tests). */
const TARGETS = DESK_SCRIPT.flatMap((step) => ('target' in step ? [step.target] : []));

/** The build-time chart, as Desk.astro draws it. */
function stillSvg(): string {
  return staticSvg(endDesk().project, { width: 640, height: 352, idPrefix: 'desk' });
}

/** The desk in a labelled region, so a test can tell a live desk from the server markup beside it. */
function Desk({ label, timing }: { label: string; timing?: Partial<DemoTiming> }) {
  return (
    <section aria-label={label}>
      <HeroDesk timing={timing} />
    </section>
  );
}

/** The island's server markup with the build-time SVG in its slot, as Desk.astro renders it, unhydrated. */
function showServerRender(label: string): Locator {
  const slot = 'BUILD_TIME_SVG';
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <section aria-label={label}>
      <HeroDesk>{slot}</HeroDesk>
    </section>,
  ).replace(slot, stillSvg());
  document.body.append(host);
  onTestFinished(() => host.remove());
  return region(label);
}

function region(label: string): Locator {
  return page.getByRole('region', { name: label });
}

/** The chart on the desk's paper: the live one once drawn, the build-time one before. */
function chart(desk: Locator): Locator {
  return desk.getByRole('img', { name: /^\w[\w ]* chart showing / });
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

/** What a reader sees on the desk: the chart, the inspector's state and the Undo button. */
function seen(desk: Locator) {
  const field = desk.getByRole('textbox', { name: 'Title', includeHidden: true });
  return {
    chart: chart(desk).element().getAttribute('aria-label'),
    colors: seriesColors(desk),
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

/** Freezes timeouts, so the player's clock moves only when a condition wait advances it. */
function holdClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/** Moves the held clock on in steps until `locator` is on the page. */
async function playUntil(locator: Locator) {
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(500);
      return locator.query() !== null;
    })
    .toBe(true);
}

/** Renders a live desk and waits until its script has played to the end. */
async function playedDesk(label = 'Hero desk') {
  holdClock();
  await render(<Desk label={label} timing={QUICK} />);
  const desk = region(label);
  await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
  // The script's last redraw has drawn: the chart names the title the script typed.
  await expect.element(chart(desk)).toHaveAccessibleName(new RegExp(DESK_TITLE));
  // OpenChart's highlight transition has finished: the other four share one muted color.
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(100);
      return new Set(SERIES.slice(1).map((name) => seriesColors(desk)[name])).size;
    })
    .toBe(1);
  return desk;
}

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the hero desk', () => {
  test('after a full play the chart is the retitled line chart with only Amazon in color, and Undo names the highlight', async () => {
    const error = vi.spyOn(console, 'error');
    const desk = await playedDesk();

    const end = seen(desk);
    expect(end).toEqual({
      chart: `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: end.colors,
      tab: 'Refine',
      chartType: 'Line',
      title: DESK_TITLE,
      highlighted: ['Amazon'],
      undo: 'Undo: Highlight Amazon',
    });
    const others = SERIES.slice(1).map((name) => end.colors[name]);
    expect(new Set(others).size).toBe(1);
    expect(end.colors.Amazon).not.toBe(others[0]);
    expect(error).not.toHaveBeenCalled();
  });

  test("the end state equals the server render, and every script target resolves to the control a reader's query finds", async () => {
    const desk = await playedDesk('Live desk');
    const server = showServerRender('Server render');

    // Polled: OpenChart's last color transition may still be easing toward the end colors.
    await expect.poll(() => seen(desk)).toEqual(seen(server));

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

  test('a press during the typing stops the script with the typed text in the field and the chart title unchanged', async () => {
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

    await userEvent.click(chart(desk));
    const typed = (field.element() as HTMLInputElement).value;
    await vi.advanceTimersByTimeAsync(20_000);

    expect(typed.length).toBeGreaterThanOrEqual(2);
    expect(typed.length).toBeLessThan(DESK_TITLE.length);
    expect(DESK_TITLE.startsWith(typed)).toBe(true);
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    const after = seen(desk);
    expect(after).toEqual({
      chart: `Line chart showing ${SAMPLE_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: after.colors,
      tab: 'Refine',
      chartType: 'Line',
      title: typed,
      highlighted: [],
      undo: 'Undo: Change chart type to Line',
    });
    expect(new Set(Object.values(after.colors)).size).toBe(SERIES.length);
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
});
