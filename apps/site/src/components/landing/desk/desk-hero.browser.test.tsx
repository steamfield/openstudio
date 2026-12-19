/**
 * The hero desk in Chromium on the wide layout: the full play, drafted titles, Undo, inspector tabs, a failed chart,
 * the shared demo contract and the highlight and drafting regressions.
 * Real operations, the real chart drawn through `mountVisualization` and the real pointer player, with held timeouts and
 * condition waits as in the other desk files. Shared fixtures are in desk.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
// The page's base styles and tokens, as BaseLayout loads them.
import '../../../styles/global.css';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, LIVE_UNAVAILABLE_TEXT, NOTHING_TO_UNDO } from '../../../demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
  region,
} from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import {
  DESK_PHONE_HEIGHT,
  DESK_STILLS,
  DESK_TITLE,
  type DeskChartType,
} from '../../../landing/desk';
import { chartSvg } from '../../../test/chart-svg';
import {
  chart,
  colorMap,
  Desk,
  drawnTitle,
  failChartMeasurement,
  playedDesk,
  SAMPLE_TITLE,
  SLOW_TYPING,
  seen,
  showServerRender,
  stillsHtml,
} from './desk.test-support';
import { HeroDesk } from './HeroDesk';

/** The line chart's end labels at the desk's full width, top to bottom by value order. */
const END_LABELS = ['Apple: 396', 'Alphabet: 350', 'Microsoft: 262', 'Meta: 164', 'Amazon: 638'];

const WIDE = DESK_STILLS[0];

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

  // The contract's case 2 compares the played project to the server's, without the eased series
  // colors, and case 1 checks each target against a reader's query; this adds the colors, the
  // drawn text and the wide still's size.
  test('the played desk shows the server render’s colors and chart text at the wide still’s size', async () => {
    const desk = await playedDesk('Live desk');
    const server = showServerRender('Server render');

    // Polled: OpenChart's last color transition may still be easing toward the end colors.
    await expect.poll(() => seen(desk)).toEqual(seen(server));
    expect(chartText(desk)).toBe(chartText(server));
    expect(chartSize(desk)).toEqual({ width: WIDE.width, height: WIDE.height });
    expect(chartSize(server)).toEqual({ width: WIDE.width, height: WIDE.height });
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

  test.each(['Enter', 'blur'])(
    'reader typing redraws each partial title and %s commits one Undo step',
    async (commit) => {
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
    },
  );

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
  ])(
    'the $id paper keeps its chart height across reset and draws before the entrance ends',
    async (size) => {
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
      const invitation = desk.getByText('Edit the title in Refine.', { exact: true });
      await expect.element(desk.getByText('Revenue, 2019–2024', { exact: true })).toBeVisible();
      await expect.element(invitation).not.toBeVisible();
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
      await expect.element(invitation).toBeVisible();
      await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).not.toBeInTheDocument();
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
    },
  );
});
