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
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DESK_SCRIPT, DESK_STILLS, DESK_TITLE, type DeskChartType } from '../../../landing/desk';
import { staticSvg } from '../../../lib/studio-demo';
import { type DemoTiming, resolveTarget } from '../../shared/demo-pointer';
import { NOTHING_TO_UNDO } from '../../shared/UndoButton';
import { endDesk } from './desk-state';
import { HeroDesk } from './HeroDesk';

/**
 * The pointer at a quick pace. The settle limit is the player's clock, which the
 * tests advance faster than a real draw can finish on a busy runner, so it is
 * set past anything a condition wait can advance it by.
 */
const QUICK: Partial<DemoTiming> = {
  moveMs: 30,
  pressMs: 10,
  perCharacterMs: 5,
  settleTimeoutMs: 600_000,
};
/** Typing slow enough, on a held clock, to press between two characters. */
const SLOW_TYPING: Partial<DemoTiming> = { ...QUICK, perCharacterMs: 200 };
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
  const { project } = endDesk();
  return DESK_STILLS.map(
    ({ id, width, height }) =>
      `<div data-still="${id}">${staticSvg(project, { width, height, idPrefix: `desk-${id}` })}</div>`,
  ).join('');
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
function showServerRender(label: string): Locator {
  const slot = 'BUILD_TIME_SVG';
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <section aria-label={label} className="desk-frame">
      <HeroDesk>{slot}</HeroDesk>
    </section>,
  ).replace(slot, stillsHtml());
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
  const { width, height } = chart(desk).element().getBoundingClientRect();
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
    expect(seen(desk)).toEqual({
      chart: `Line chart showing ${SAMPLE_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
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
  test('Undo while a title is being typed takes the typed text back without ever drawing it, as the editor does', async () => {
    const desk = await playedDesk();
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.click(field);
    await userEvent.keyboard('{End} today');
    const typed = `${DESK_TITLE} today`;
    const undoTyping = desk.getByRole('button', { name: `Undo: Set the title to “${typed}”` });
    await expect.element(undoTyping).toBeVisible();

    const names: string[] = [];
    const watch = new MutationObserver(() =>
      names.push(chart(desk).element().getAttribute('aria-label') ?? ''),
    );
    watch.observe(desk.element(), {
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-label'],
    });
    onTestFinished(() => watch.disconnect());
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
    expect(names.filter((name) => name.includes('today'))).toEqual([]);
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

  test("the live chart waits for the desk's entrance to end before it draws", async () => {
    document.documentElement.setAttribute('data-motion-ready', '');
    const styles = document.createElement('style');
    styles.textContent = `
      [data-reveal]:not([data-revealed]) [data-test-entering] { opacity: 0.2; }
      [data-test-entering] { transition: opacity 600ms linear; }
    `;
    document.head.append(styles);
    onTestFinished(() => {
      document.documentElement.removeAttribute('data-motion-ready');
      styles.remove();
    });
    await render(
      <>
        <Desk label="Settled desk" timing={QUICK} />
        <section aria-label="Entering desk" className="desk-frame" data-reveal>
          <div data-test-entering>
            <HeroDesk timing={QUICK} />
          </div>
        </section>
      </>,
    );
    const desk = region('Entering desk');
    const anyChart = desk.getByRole('img', { name: /chart showing/, includeHidden: true });
    // A desk with no entrance has drawn: the time the entering one had, had it not waited.
    await expect.element(chart(region('Settled desk'))).toBeVisible();
    expect(anyChart.query()).toBeNull();

    let atTransitionEnd: Element | null | undefined;
    const frame = desk.element().querySelector('[data-test-entering]') as HTMLElement;
    frame.addEventListener('transitionend', () => {
      atTransitionEnd = anyChart.query();
    });
    desk.element().setAttribute('data-revealed', 'true');

    await expect.element(chart(desk)).toBeVisible();
    expect(atTransitionEnd).toBeNull();
  });
});
