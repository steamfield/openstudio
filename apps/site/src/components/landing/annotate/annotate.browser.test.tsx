/**
 * The annotate demo in Chromium, with the real revenue chart drawn through
 * `mountVisualization` in edit mode and the real operations behind every
 * change. Reduced motion leaves the island to the reader in its end state; a
 * coarse pointer autoplays the player's beats, the note's drag included, at the page's own pace.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  COARSE_POINTER_QUERY,
  demoEntry,
  demoStills,
  LIVE_UNAVAILABLE_TEXT,
  legendForEndLabels,
  PRESSED_ATTRIBUTE,
} from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import {
  advanceDemoClock,
  browserMatches,
  currentCaption,
  finishDockedRun,
  holdClock,
  playUntil,
  preferReducedMotion,
  recordBarCaptions,
  region,
  stageOffset,
  walkScript,
} from '../../../demo/test/landing-demo';
import { scriptTargets } from '../../../demo/test/script-targets';
import {
  ANNOTATE_CHART_SIZES,
  ANNOTATE_PHONE_HEIGHT,
  ANNOTATE_SCRIPT,
  ANNOTATE_SERIES,
  ANNOTATE_STILL_SIZES,
  annotateTargetName,
  NOTE_FIRST_TEXT,
  NOTE_TEXT,
} from '../../../landing/annotate';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { seriesNames } from '../../../lib/studio-data';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { pointAlongLine } from '../../../test/chart-points';
import { chartSvg } from '../../../test/chart-svg';
import { AnnotateDemo } from './AnnotateDemo';
import { annotateEnd } from './annotate-states';
import { compactSpec } from './compact-spec';
import { MEASURE_NOTE_DROP, NOTE_DROP_ATTRIBUTES } from './note-drop';

const MOVE_LABEL = `Undo: Move the note “${NOTE_TEXT}”`;

/** Every step of the script's end state, as Undo names them, last first. */
const END_STEPS = [
  MOVE_LABEL,
  `Undo: Edit the note “${NOTE_FIRST_TEXT}”`,
  `Undo: Add the note “${NOTE_FIRST_TEXT}”`,
  'Undo: Highlight Amazon',
];

/** The build-time stills Annotate.astro inlines, from the same end state and sizes. */
const STILLS = demoStills(ANNOTATE_STILL_SIZES.drawn).map(({ id, width, height }) => {
  const { project } = annotateEnd().history;
  const phoneProject = {
    ...project,
    spec: legendForEndLabels(compactSpec(specFor(project), ANNOTATE_PHONE_HEIGHT, null, null)),
  };
  return {
    id,
    svg: staticSvg(id === 'narrow' ? phoneProject : project, {
      width,
      height: id === 'narrow' ? ANNOTATE_PHONE_HEIGHT : height,
      idPrefix: `annotate-${id}`,
    }),
  };
});

/** The island with its real still, inside a named region, as the page places it. */
function Island({ label }: { label: string }) {
  return (
    <section aria-label={label}>
      <AnnotateDemo>
        {STILLS.map(({ id, svg }) => (
          <div key={id} data-still={id} dangerouslySetInnerHTML={{ __html: svg }} />
        ))}
      </AnnotateDemo>
    </section>
  );
}

function undoButton(island: Locator): Locator {
  return island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ });
}

/** What the Annotate panel shows: pressed companies, the note's Text field and the Undo line. */
function panelOf(island: Locator) {
  const panel = island.getByRole('region', { name: 'Annotate' });
  return {
    pressed: panel
      .getByRole('radio', { checked: true })
      .elements()
      .map((radio) =>
        radio instanceof HTMLInputElement ? radio.labels?.[0]?.textContent?.trim() : null,
      ),
    fields: panel
      .getByRole('textbox')
      .elements()
      .map((input) => {
        const field = input as HTMLInputElement;
        return `${field.labels?.[0]?.textContent}: ${field.value}`;
      }),
    undo: undoButton(island).element().textContent,
  };
}

/** The live chart in `island`, named by OpenChart. */
function liveChart(island: Locator): Locator {
  return island.getByRole('img', { name: /^Line chart showing/ });
}

/** The note's text box relative to its chart's top left, rounded to whole pixels. */
function notePlace(chart: Element, text: string): { left: number; top: number } {
  const note = page.elementLocator(chart).getByText(text, { exact: true }).element();
  const origin = chart.getBoundingClientRect();
  const box = note.getBoundingClientRect();
  return { left: Math.round(box.left - origin.left), top: Math.round(box.top - origin.top) };
}

/** Takes every step back with Undo, returning each label read before pressing it. */
async function undoAll(island: Locator): Promise<string[]> {
  const labels: string[] = [];
  const undo = undoButton(island);
  while (!(undo.element() as HTMLButtonElement).disabled) {
    labels.push(undo.element().textContent ?? '');
    await undo.click();
  }
  return labels;
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the annotate demo', () => {
  it("resolves each of the script's targets when the script reaches it", async () => {
    preferReducedMotion();
    await render(<Island label="Annotate demo" />);
    const island = region('Annotate demo');
    await expect.element(undoButton(island)).toHaveTextContent(MOVE_LABEL);
    await expect.element(liveChart(island)).toBeVisible();
    await undoAll(island);
    await expect.element(undoButton(island)).toHaveTextContent('Nothing to undo yet');

    const walked = await walkScript(island.element() as HTMLElement, ANNOTATE_SCRIPT);
    expect(walked).toHaveLength(scriptTargets(ANNOTATE_SCRIPT).length);
    const first = walked[0];
    if (!first) throw new Error('The script reached no press target.');
    expect({
      role: first.localName,
      name: first.getAttribute('aria-label'),
      onChart: island.getByRole('group', { name: 'Parts of the chart' }).element().contains(first),
    }).toEqual({ role: 'button', name: annotateTargetName.highlight('Amazon'), onChart: true });
    expect(walked.map((element) => element.localName)).toEqual([
      'button',
      'button',
      'input',
      'button',
    ]);
    await expect.element(undoButton(island)).toHaveTextContent(MOVE_LABEL);
    await render(<Island label="Walked drop reference" />);
    const reference = region('Walked drop reference');
    await expect
      .element(reference.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const expected = liveChart(reference);
    await expect.element(expected).toBeVisible();
    await document.fonts.ready;
    // Native drag commits inverseLabelPlacement's anchor/offset; the script
    // records the authored offset. Their sub-pixel rounding can differ by 1px.
    await expect
      .poll(() => {
        const actual = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
        const end = notePlace(chartSvg(expected.element()), NOTE_TEXT);
        return {
          left: Math.abs(actual.left - end.left) <= 1,
          top: Math.abs(actual.top - end.top) <= 1,
        };
      })
      .toEqual({ left: true, top: true });
  });

  it('ends a full play in the state the server renders, with the drop as one Move step', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    const serverIsland = document.createElement('div');
    serverIsland.innerHTML = renderToString(<Island label="Server render" />);
    document.body.append(serverIsland);
    await render(<Island label="Played" />);
    const played = region('Played');
    // The beats at the page's own pace: the note is added, written, then dragged and dropped.
    await expect
      .element(undoButton(played))
      .toHaveTextContent(`Undo: Add the note “${NOTE_FIRST_TEXT}”`);
    await expect
      .element(undoButton(played))
      .toHaveTextContent(`Undo: Edit the note “${NOTE_FIRST_TEXT}”`);
    await expect.element(undoButton(played)).toHaveTextContent(MOVE_LABEL);
    await expect.element(played.getByRole('button', { name: 'Replay demo' })).toBeVisible();

    const expected = { pressed: ['Amazon'], fields: [`Text: ${NOTE_TEXT}`], undo: MOVE_LABEL };
    expect(panelOf(played)).toEqual(expected);
    expect(panelOf(region('Server render'))).toEqual(expected);

    // The note sits where the server's end state draws it, at the same size. The
    // static renderer measures text by estimate, so the two agree to a few pixels;
    // a note left where it was added, or dropped part way, is tens of pixels off.
    const chart = liveChart(played);
    await expect.element(chart).toBeVisible();
    const svg = chartSvg(chart.element());
    const { width, height } = svg.getBoundingClientRect();
    const still = document.createElement('div');
    still.style.width = `${width}px`;
    still.innerHTML = staticSvg(annotateEnd().history.project, {
      width: Math.round(width),
      height: Math.round(height),
      idPrefix: 'annotate-check',
    });
    document.body.append(still);
    const live = notePlace(svg, NOTE_TEXT);
    const server = notePlace(
      chartSvg(page.elementLocator(still).getByRole('img').element()),
      NOTE_TEXT,
    );
    expect({
      dx: Math.abs(live.left - server.left) <= 4,
      dy: Math.abs(live.top - server.top) <= 4,
    }).toEqual({
      dx: true,
      dy: true,
    });
    still.remove();

    // Every step is one Undo: the drag's frames left no steps of their own.
    expect(await undoAll(played)).toEqual(END_STEPS);
    await expect.element(undoButton(played)).toHaveTextContent('Nothing to undo yet');
    serverIsland.remove();
  });

  it("a reader's drag of the note records its own Move", async () => {
    preferReducedMotion();
    await render(<Island label="Drag" />);
    const island = region('Drag');
    await expect.element(undoButton(island)).toHaveTextContent(MOVE_LABEL);
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const chart = liveChart(island);
    await expect.element(chart).toBeVisible();
    const svg = chartSvg(chart.element());
    const before = notePlace(svg, NOTE_TEXT);
    const note = chart.getByText(NOTE_TEXT, { exact: true }).element();
    const noteBox = note.getBoundingClientRect();
    const chartBox = svg.getBoundingClientRect();
    const grip = { x: noteBox.width / 2, y: noteBox.height / 2 };

    await userEvent.dragAndDrop(note, svg, {
      sourcePosition: grip,
      targetPosition: {
        x: noteBox.left - chartBox.left + grip.x + 40,
        y: noteBox.top - chartBox.top + grip.y + 30,
      },
      steps: 12,
    });

    // The note follows the drag right and down. The label read "Move" before the
    // drag too, so the whole history below is what shows the drop was recorded, once.
    await expect
      .poll(() => {
        const after = notePlace(svg, NOTE_TEXT);
        return { right: after.left > before.left + 20, down: after.top > before.top };
      })
      .toEqual({ right: true, down: true });
    expect(await undoAll(island)).toEqual([MOVE_LABEL, ...END_STEPS]);
  });

  it('pressing the note target where the note already sits records no step', async () => {
    preferReducedMotion();
    await render(<Island label="Again" />);
    const island = region('Again');
    await expect.element(undoButton(island)).toHaveTextContent(MOVE_LABEL);
    const chart = liveChart(island);
    await expect.element(chart).toBeVisible();
    // The live chart can still be settling its layout after it shows (slow under a loaded
    // machine), so measure the note once two reads in a row agree.
    let last = '';
    await expect
      .poll(() => {
        const place = JSON.stringify(notePlace(chart.element(), NOTE_TEXT));
        const settled = place === last;
        last = place;
        return settled;
      })
      .toBe(true);
    const before = notePlace(chart.element(), NOTE_TEXT);

    // A keyboard reader's press: the target lets the mouse through to the chart.
    const target = island.getByRole('button', { name: annotateTargetName.note });
    (target.element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');

    expect(notePlace(chart.element(), NOTE_TEXT)).toEqual(before);
    expect(await undoAll(island)).toEqual(END_STEPS);
  });

  it("clicking another company's line on the chart highlights it", async () => {
    preferReducedMotion();
    await render(<Island label="Line" />);
    const island = region('Line');
    await expect.element(undoButton(island)).toHaveTextContent(MOVE_LABEL);
    const chart = liveChart(island);
    await expect.element(chart).toBeVisible();
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });

    const apple = chart.getByLabelText('Apple: line with 6 data points', { exact: true });
    await expect.element(apple).toBeInTheDocument();
    // Apple's 2024 point, its line's last. OpenChart takes clicks once its entrance has
    // ended, so the reader clicks until it does; a click on a highlighted line adds no step.
    await expect
      .poll(async () => {
        const svg = chartSvg(chart.element());
        await userEvent.click(page.elementLocator(svg), {
          position: pointAlongLine(svg, apple.element(), 1),
        });
        return undoButton(island).element().textContent;
      })
      .toBe('Undo: Highlight Apple');
    expect(panelOf(island)).toEqual({
      pressed: ['Apple'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: 'Undo: Highlight Apple',
    });
    expect(await undoAll(island)).toEqual(['Undo: Highlight Apple', ...END_STEPS]);
  });
});

describe('the stacked annotate desk', () => {
  it('keeps the phone still and live drawing in the same box across 40rem', async () => {
    await page.viewport(375, 667);
    preferReducedMotion();
    const server = document.createElement('div');
    server.innerHTML = renderToString(<Island label="Server box" />);
    server.style.paddingInline = '20px';
    document.body.append(server);
    onTestFinished(() => server.remove());
    const still = region('Server box')
      .getByRole('img', { includeHidden: true })
      .elements()
      .find((image) => chartSvg(image).getBoundingClientRect().width > 0);
    if (!still) throw new Error('The server has no visible phone drawing.');
    const box = chartSvg(still).getBoundingClientRect();
    const intrinsicHeight = chartSvg(still).viewBox.baseVal.height;
    expect(intrinsicHeight).toBe(ANNOTATE_PHONE_HEIGHT);
    const stillType = [...chartSvg(still).querySelectorAll('text')].map(
      (text) => getComputedStyle(text).fontSize,
    );
    server.remove();
    await render(
      <div style={{ paddingInline: 20 }}>
        <Island label="Live box" />
      </div>,
    );
    const island = region('Live box');
    const chart = island.getByRole('img', { name: /^Line chart showing/ });
    await expect.element(island.getByRole('table')).toBeInTheDocument();
    await expect.element(chart).toBeVisible();
    const measured = () => {
      const svg = chartSvg(chart.element());
      const live = svg.getBoundingClientRect();
      return {
        width: live.width,
        height: live.height,
        intrinsicHeight: svg.viewBox.baseVal.height,
      };
    };
    await expect.poll(measured).toEqual({ width: box.width, height: box.height, intrinsicHeight });
    expect(
      [...chartSvg(chart.element()).querySelectorAll('text')]
        .map((text) => getComputedStyle(text).fontSize)
        .sort(),
    ).toEqual(stillType.sort());
    const phone = measured();
    await page.viewport(768, 900);
    await expect.poll(() => measured().height).toBeGreaterThan(phone.height);
    await page.viewport(375, 667);
    await expect.poll(measured).toEqual(phone);
  });

  it.each([
    375, 1280,
  ])('moves its one control across 1024px mid-run from %ipx and finishes with Replay', async (width) => {
    await page.viewport(width, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Resize" />);
    const island = region('Resize');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    const panel = island.getByRole('region', { name: 'Annotate' });
    await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    await expect
      .poll(async () => {
        await advanceDemoClock(55);
        // The empty disabled field is also in the waiting still; wait for the script's note.
        const field = island.getByRole('textbox', { name: 'Text' }).query();
        return field !== null && !field.hasAttribute('disabled');
      })
      .toBe(true);
    expect(
      island
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Pause demo']);
    if (width === 375) {
      await expect.element(bar.getByRole('button', { name: 'Pause demo' })).toBeVisible();
      await expect
        .element(panel.getByRole('group', { name: 'Demo controls' }))
        .not.toBeInTheDocument();
      await expect
        .poll(
          () =>
            Math.round(bar.element().getBoundingClientRect().top) -
            Math.round(
              chartSvg(
                island.getByRole('img', { name: /^Line chart showing/ }).element(),
              ).getBoundingClientRect().bottom,
            ),
        )
        .toBe(0);
      await expect
        .element(panel.getByRole('button', { name: 'Pause demo' }))
        .not.toBeInTheDocument();
    } else {
      await expect.element(bar).not.toBeInTheDocument();
      await expect.element(panel.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    }
    await page.viewport(width === 375 ? 1280 : 375, 812);
    await expect.element(island.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(
      island
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Replay demo']);
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
    if (width === 375) {
      await expect.element(bar).not.toBeInTheDocument();
      await expect.element(panel.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    } else {
      await expect.element(bar.getByRole('button', { name: 'Replay demo' })).toBeVisible();
      await expect
        .element(panel.getByRole('group', { name: 'Demo controls' }))
        .not.toBeInTheDocument();
      await expect
        .poll(
          () =>
            Math.round(bar.element().getBoundingClientRect().top) -
            Math.round(
              chartSvg(
                island.getByRole('img', { name: /^Line chart showing/ }).element(),
              ).getBoundingClientRect().bottom,
            ),
        )
        .toBe(0);
    }
  });

  it('joins the bar to the wide chart at 768px while docked', async () => {
    await page.viewport(768, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Wide dock" />);
    const island = region('Wide dock');
    await finishDockedRun(island);
    const chart = island.getByRole('img', { name: /^Line chart showing/ });
    const bar = island.getByRole('group', { name: 'Demo controls' });
    expect({
      height: Math.round(chartSvg(chart.element()).getBoundingClientRect().height),
      gap:
        Math.round(bar.element().getBoundingClientRect().top) -
        Math.round(chartSvg(chart.element()).getBoundingClientRect().bottom),
    }).toEqual({
      height: Math.round(
        (chartSvg(chart.element()).getBoundingClientRect().width *
          ANNOTATE_CHART_SIZES.drawn.wide) /
          880,
      ),
      gap: 0,
    });
  });

  it('shows every caption in order with one stage origin through the full run, then clears the caption', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Captions" />);
    const island = region('Captions');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeVisible();
    await expect.element(island.getByRole('img', { name: /^Line chart showing/ })).toBeVisible();
    const recorded = recordBarCaptions(bar);
    const origin = stageOffset(island);
    const offsets = new Set([origin]);
    const observer = new MutationObserver(() => offsets.add(stageOffset(island)));
    observer.observe(bar.element(), { childList: true, characterData: true, subtree: true });
    onTestFinished(() => {
      recorded.stop();
      observer.disconnect();
    });
    await finishDockedRun(island);
    expect(recorded.captions()).toEqual([
      '',
      'Highlight Amazon',
      'Add a note at Amazon’s 2024 value',
      'Text',
      ...Array.from(NOTE_TEXT, (_, index) => `Text ${NOTE_TEXT.slice(0, index + 1)}`).filter(
        (value) => !value.endsWith(' '),
      ),
      'Drag the note to open space',
      '',
    ]);
    expect([...offsets]).toEqual([origin]);
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
    expect(currentCaption(bar)).toBe('');
  });

  it('waits while only the chart is on screen and starts with the controls visible', async () => {
    await page.viewport(375, 667);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000 }}>
        <Island label="Visibility" />
      </div>,
    );
    const island = region('Visibility');
    const image = island.getByRole('img', { name: /^Line chart showing/ });
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const box = chartSvg(image.element()).getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + box.top - window.innerHeight + box.height,
      behavior: 'instant',
    });
    await expect.element(bar.getByRole('button', { name: 'Pause demo' })).toBeInTheDocument();
    const { gsap } = await import('gsap');
    for (let beat = 0; beat < 10; beat++) {
      await vi.advanceTimersByTimeAsync(3000);
      gsap.globalTimeline.totalTime(gsap.globalTimeline.totalTime() + 3);
      await new Promise(requestAnimationFrame);
    }
    expect(panelOf(island)).toEqual({
      fields: ['Text: '],
      pressed: [],
      undo: 'Nothing to undo yet',
    });
    const panel = island.getByRole('region', { name: 'Annotate' });
    const visibleChart = chartSvg(image.element()).getBoundingClientRect();
    expect(visibleChart.top).toBeGreaterThanOrEqual(0);
    expect(visibleChart.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(panel.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(window.innerHeight);
    await expect
      .element(island.getByRole('button', { name: 'Nothing to undo yet' }))
      .toBeDisabled();
    await expect.element(panel.getByRole('textbox', { name: 'Text', exact: true })).toBeDisabled();
    expect(currentCaption(bar)).toBe('');
    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    await playUntil(island.getByRole('button', { name: 'Undo: Highlight Amazon' }), {
      stepMs: 55,
    });
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: ['Text: '],
      undo: 'Undo: Highlight Amazon',
    });
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
  });

  it.each([
    [375, 667],
    [360, 640],
  ])('fits the chart, bar and whole panel at %i by %i', async (width, height) => {
    await page.viewport(width, height);
    const input = cdp();
    await input.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    onTestFinished(async () => {
      await input.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000, paddingInline: 20 }}>
        <Island label="Fit" />
      </div>,
    );
    const island = region('Fit');
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const barLocator = island.getByRole('group', { name: 'Demo controls' });
    const image = island.getByRole('img', { name: /^Line chart showing/ });

    // Where the chart crosses the viewport bottom, the bar still docks at the bottom.
    window.scrollTo({
      top: window.scrollY + chartSvg(image.element()).getBoundingClientRect().bottom - height - 20,
      behavior: 'instant',
    });
    await expect.poll(() => barLocator.element().getBoundingClientRect().bottom).toBe(height);
    expect(chartSvg(image.element()).getBoundingClientRect().top).toBeGreaterThan(0);

    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    const replay = barLocator.getByRole('button', { name: 'Replay demo' });
    await playUntil(replay);
    const chart = chartSvg(image.element()).getBoundingClientRect();
    const bar = barLocator.element().getBoundingClientRect();
    expect(replay.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    const panel = island
      .getByRole('region', { name: 'Annotate' })
      .element()
      .getBoundingClientRect();
    expect(panel.bottom - chart.top).toBeLessThanOrEqual(640);
    for (const box of [chart, bar, panel]) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    }
    expect(bar.top).toBe(chart.bottom);
    expect(document.documentElement.scrollWidth).toBe(window.innerWidth);
    const pin = page.getByRole('region', { name: 'Pinned chart', includeHidden: true });
    await expect.element(pin).not.toBeVisible();
    await page.viewport(width, 400);
    scrollPanel(island, panel.top - bar.bottom);
    await expect.element(pin).toBeVisible();
    expect(chartSvg(image.element()).getBoundingClientRect().bottom).toBeLessThan(0);
  });

  it('keeps the note and line targets over their drawn parts after the drop and a redraw', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Targets" />);
    const island = region('Targets');
    await expect.element(liveChart(island)).toBeInTheDocument();
    const endpoint = () => {
      const chart = liveChart(island);
      const svg = chartSvg(chart.element());
      const point = pointAlongLine(
        svg,
        chart.getByLabelText('Amazon: line with 6 data points', { exact: true }).element(),
        1,
      );
      const origin = svg.getBoundingClientRect();
      const box = island
        .getByRole('button', { name: annotateTargetName.point('Amazon') })
        .element()
        .getBoundingClientRect();
      return {
        right: box.left <= origin.left + point.x && box.right >= origin.left + point.x,
        down: box.top <= origin.top + point.y && box.bottom >= origin.top + point.y,
      };
    };
    await expect.poll(endpoint).toEqual({ right: true, down: true });
    await finishDockedRun(island);
    const chart = liveChart(island);
    const chartBox = chartSvg(chart.element()).getBoundingClientRect();
    const barBox = island
      .getByRole('group', { name: 'Demo controls' })
      .element()
      .getBoundingClientRect();
    expect(barBox.top).toBeGreaterThanOrEqual(chartBox.bottom);
    const lineBox = island
      .getByRole('button', { name: annotateTargetName.highlight('Amazon') })
      .element()
      .getBoundingClientRect();
    const line = chart.getByLabelText('Amazon: line with 6 data points', { exact: true }).element();
    const svg = chartSvg(chart.element());
    const origin = svg.getBoundingClientRect();
    expect(
      Array.from({ length: 101 }, (_, index) => pointAlongLine(svg, line, index / 100)).some(
        (point) =>
          lineBox.left <= origin.left + point.x &&
          lineBox.right >= origin.left + point.x &&
          lineBox.top <= origin.top + point.y &&
          lineBox.bottom >= origin.top + point.y,
      ),
    ).toBe(true);
    const target = island.getByRole('button', { name: annotateTargetName.note });
    const coversNote = (text: string) => {
      const note = liveChart(island)
        .getByText(text, { exact: true })
        .element()
        .getBoundingClientRect();
      const box = target.element().getBoundingClientRect();
      return (
        box.left <= note.left + 1 &&
        box.top <= note.top + 1 &&
        box.right >= note.right - 1 &&
        box.bottom >= note.bottom - 1
      );
    };
    await expect.poll(() => coversNote(NOTE_TEXT)).toBe(true);
    await userEvent.fill(
      island.getByRole('textbox', { name: 'Text', exact: true }),
      'Revenue rose',
    );
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => coversNote('Revenue rose')).toBe(true);
    (
      island
        .getByRole('button', { name: annotateTargetName.highlight('Amazon') })
        .element() as HTMLElement
    ).focus();
    await userEvent.keyboard('{Enter}');
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: ['Text: Revenue rose'],
      undo: `Undo: Edit the note “${NOTE_TEXT}”`,
    });
  });

  it('keeps the drag caption through the moving note and lands at the established offset', async () => {
    await page.viewport(375, 812);
    const originalMedia = window.matchMedia.bind(window);
    let reduced = false;
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      if (query === COARSE_POINTER_QUERY) return originalMedia('all');
      if (query === '(prefers-reduced-motion: no-preference)')
        return originalMedia(reduced ? 'not all' : 'all');
      return originalMedia(query);
    });
    onTestFinished(() => media.mockRestore());
    holdClock();
    await render(<Island label="Drop" />);
    const island = region('Drop');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await playUntil(bar.getByText('Drag the note to open space', { exact: true }), { stepMs: 55 });
    const before = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(55);
        await new Promise(requestAnimationFrame);
        const after = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
        return Math.abs(after.left - before.left) > 10 || Math.abs(after.top - before.top) > 10;
      })
      .toBe(true);
    expect(currentCaption(bar)).toBe('Drag the note to open space');
    await finishDockedRun(island);
    const actual = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
    // A live rendering of the authored end state avoids the static renderer's text estimates.
    reduced = true;
    await render(<Island label="Established drop" />);
    const reference = region('Established drop');
    await expect
      .element(reference.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const expected = liveChart(reference);
    await expect.element(expected).toBeInTheDocument();
    await expect.poll(() => notePlace(chartSvg(expected.element()), NOTE_TEXT)).toEqual(actual);
    expect(currentCaption(bar)).toBe('');
    expect(await undoAll(island)).toEqual(END_STEPS);
  });

  it('keeps the failed chart still and its error above the docked bar', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const measure = vi
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation(() => {
        throw new Error('Chart text measurement is unavailable');
      });
    onTestFinished(() => measure.mockRestore());
    await render(<Island label="Failed" />);
    const island = region('Failed');
    await expect.element(island.getByText(LIVE_UNAVAILABLE_TEXT, { exact: true })).toBeVisible();
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    await expect.element(island.getByRole('img')).toBeVisible();
    await expect
      .element(
        island
          .getByRole('group', { name: 'Demo controls' })
          .getByRole('button', { name: /^(Pause|Replay) demo$/ }),
      )
      .toBeVisible();
    // One control, whichever state the run has reached: a slow host may have finished it.
    expect(
      island
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([expect.stringMatching(/^(Pause|Replay) demo$/)]);
    expect(
      island.getByRole('group', { name: 'Demo controls' }).element().getBoundingClientRect().top,
    ).toBeGreaterThanOrEqual(
      island.getByText(LIVE_UNAVAILABLE_TEXT, { exact: true }).element().getBoundingClientRect()
        .bottom,
    );
  });
});

/** The pin is an inert duplicate outside the island's accessibility tree. */
function pinnedChart() {
  return page.getByRole('region', { name: 'Pinned chart', includeHidden: true });
}

/** Reads only the duplicate's drawing, so the full chart cannot satisfy an assertion. */
function pinnedDrawing() {
  return pinnedChart().getByRole('img', { name: /^Line chart showing/, includeHidden: true });
}

/** Positions the fields at the pin boundary without focusing or moving a control. */
function scrollPanel(island: Locator, top = 240) {
  const panel = island.getByRole('region', { name: 'Annotate' });
  window.scrollTo({
    top: window.scrollY + panel.element().getBoundingClientRect().top - top,
    behavior: 'instant',
  });
}

/** A real phone island with enough surrounding page to scroll past both chart and fields. */
async function pinnedIsland() {
  await page.viewport(375, 812);
  preferReducedMotion();
  onTestFinished(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.documentElement.classList.remove('dark', 'light');
  });
  await render(
    <div style={{ paddingBlock: 1000 }}>
      <Island label="Pinned fields" />
    </div>,
  );
  const island = region('Pinned fields');
  await expect
    .element(island.getByRole('img', { name: /^Line chart showing/ }))
    .toBeInTheDocument();
  await expect
    .element(island.getByRole('group', { name: 'Parts of the chart' }))
    .toBeInTheDocument();
  return island;
}

describe('the pinned annotate fields', () => {
  it('previews note keystrokes and highlight changes in the pin and restores both with Undo', async () => {
    const island = await pinnedIsland();
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.element(pinnedDrawing().getByText(NOTE_TEXT, { exact: true })).toBeVisible();
    await expect.element(pinnedDrawing().getByText('Amazon', { exact: true })).toBeVisible();
    const field = island.getByRole('textbox', { name: 'Text', exact: true });
    await userEvent.fill(field, 'Revenue');
    await expect.element(pinnedDrawing().getByText('Revenue', { exact: true })).toBeVisible();
    await userEvent.keyboard('X');
    await expect.element(pinnedDrawing().getByText('RevenueX', { exact: true })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await undoButton(island).click();
    await expect.element(pinnedDrawing().getByText(NOTE_TEXT, { exact: true })).toBeVisible();
    await island
      .getByRole('radiogroup', { name: 'Highlight' })
      .getByText('Apple', { exact: true })
      .click();
    await expect.element(pinnedDrawing().getByText('Apple', { exact: true })).toBeVisible();
    await expect
      .element(pinnedDrawing().getByText('Amazon', { exact: true }))
      .not.toBeInTheDocument();
    await island.getByRole('button', { name: 'Undo: Highlight Apple' }).click();
    await expect.element(pinnedDrawing().getByText('Amazon', { exact: true })).toBeVisible();
    await expect
      .element(pinnedDrawing().getByText('Apple', { exact: true }))
      .not.toBeInTheDocument();
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
  });

  it('removes the pin at 1280px and draws it again only after docking', async () => {
    const island = await pinnedIsland();
    const phoneHeight = chartSvg(liveChart(island).element()).getBoundingClientRect().height;
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    await page.viewport(1280, 900);
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    await expect.element(liveChart(island)).toBeInTheDocument();
    await page.viewport(375, 812);
    await expect
      .poll(() => chartSvg(liveChart(island).element()).getBoundingClientRect().height)
      .toBe(phoneHeight);
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
  });

  it('keeps the edited note and highlighted line drawn at keyboard heights', async () => {
    const island = await pinnedIsland();
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    for (const height of [400, 320]) {
      await page.viewport(375, height);
      scrollPanel(island, height - 350);
      await expect.element(pinnedChart()).toBeVisible();
      await expect
        .poll(() => chartSvg(pinnedDrawing().element()).getBoundingClientRect().height)
        .toBe(height - 200 < 120 ? 120 : height - 200);
      const draft = `Revenue at ${height}`;
      const field = island.getByRole('textbox', { name: 'Text', exact: true });
      field.element().focus({ preventScroll: true });
      await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}');
      await userEvent.keyboard(draft);
      await expect.element(pinnedDrawing().getByText(draft, { exact: true })).toBeVisible();
      await expect
        .element(pinnedDrawing().getByLabelText('Amazon: line with 6 data points', { exact: true }))
        .toBeInTheDocument();
    }
  });
});

/** The contract reads the same fields and drawing name in SSR and live output. */
function contractRead(island: Locator) {
  return {
    panel: panelOf(island),
    chart: island
      .getByRole('img', { name: /^Line chart showing/ })
      .element()
      .getAttribute('aria-label'),
  };
}
function contractServer() {
  const container = document.createElement('div');
  container.innerHTML = renderToString(
    <section aria-label="Contract server">
      <AnnotateDemo>
        <div
          dangerouslySetInnerHTML={{
            __html: staticSvg(annotateEnd().history.project, {
              width: 880,
              height: ANNOTATE_CHART_SIZES.drawn.wide,
              idPrefix: 'contract-annotate',
            }),
          }}
        />
      </AnnotateDemo>
    </section>,
  );
  document.body.append(container);
  try {
    return contractRead(region('Contract server'));
  } finally {
    container.remove();
  }
}
describeDemo(demoEntry('landing/annotate'), {
  script: ANNOTATE_SCRIPT,
  server: contractServer,
  edited: (before) => ({
    ...before,
    panel: { ...before.panel, pressed: ['Apple'], undo: 'Undo: Highlight Apple' },
  }),
  act: async (step, root) => {
    const element = root.element();
    if (!(element instanceof HTMLElement)) throw new Error('Missing annotate root');
    await walkScript(element, [step]);
    return true;
  },
  render: async () => {
    const rendered = await render(
      <section aria-label="Contract">
        <AnnotateDemo>
          <div
            dangerouslySetInnerHTML={{
              __html: staticSvg(annotateEnd().history.project, {
                width: 880,
                height: ANNOTATE_CHART_SIZES.drawn.wide,
                idPrefix: 'contract-annotate-live',
              }),
            }}
          />
        </AnnotateDemo>
      </section>,
    );
    const root = region('Contract');
    await expect.element(root.getByRole('img', { name: /^Line chart showing/ })).toBeVisible();
    return {
      root,
      read: () => contractRead(root),
      reset: async () => {
        const undo = root.getByRole('button', { name: /^(Undo:|Nothing to undo)/ });
        while (!undo.element().hasAttribute('disabled')) await undo.click();
      },
      edit: async () => {
        await root
          .getByRole('radiogroup', { name: 'Highlight', exact: true })
          .getByText('Apple', { exact: true })
          .click();
      },
      unmount: rendered.unmount,
    };
  },
});

it('reports reader takeover for landing/annotate', async () => {
  const sdk = fakeSdk();
  await initAnalytics({ key: 'phc_annotate_test', site: 'openstudio' }, sdk.load);
  sdk.fireLoaded();
  sdk.calls.length = 0;
  holdClock();
  await render(<Island label="Analytics" />);
  const root = region('Analytics');
  await expect.element(root.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  const target = root.getByRole('button', { name: 'Add a note at Amazon’s 2024 value' });
  await expect.element(target).toBeInTheDocument();
  target.element().focus();
  await userEvent.keyboard('{Shift}');
  await expect.element(root.getByRole('button', { name: 'Replay demo' })).toBeVisible();
  expect(
    sdk.calls.filter(
      (call) =>
        call[1] === 'demo_interacted' &&
        typeof call[2] === 'object' &&
        call[2] !== null &&
        'action' in call[2] &&
        call[2].action === 'takeover',
    ),
  ).toEqual([
    [
      'capture',
      'demo_interacted',
      { demo: 'landing/annotate', page: location.pathname, action: 'takeover' },
    ],
  ]);
});

function highlightOptions(island: Locator) {
  return island.getByRole('radiogroup', { name: 'Highlight', exact: true });
}
function appleStroke(island: Locator) {
  const mark = liveChart(island)
    .getByLabelText('Apple: line with 6 data points', { exact: true })
    .element();
  const path = mark.matches('path') ? mark : mark.querySelector('path');
  if (!path) throw new Error('Missing drawn Apple stroke');
  return path;
}

it('Highlight eases the line stroke with a note present', async () => {
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  await render(<Island label="Stroke transition" />);
  const island = region('Stroke transition');
  await finishDockedRun(island);
  await expect.element(liveChart(island).getByText(NOTE_TEXT, { exact: true })).toBeVisible();
  const before = getComputedStyle(appleStroke(island)).stroke;
  const values: string[] = [];
  const sample = () => {
    const value = getComputedStyle(appleStroke(island)).stroke;
    if (values.at(-1) !== value) values.push(value);
  };
  const observer = new MutationObserver(sample);
  observer.observe(chartSvg(liveChart(island).element()), { attributes: true, subtree: true });
  onTestFinished(() => observer.disconnect());
  sample();
  await highlightOptions(island).getByText('Apple', { exact: true }).click();
  await expect.poll(() => getComputedStyle(appleStroke(island)).stroke).toBe('rgb(82, 82, 91)');
  sample();
  expect({
    start: values[0],
    end: values.at(-1),
    intermediate: values.some((value) => value !== before && value !== 'rgb(82, 82, 91)'),
  }).toEqual({ start: 'rgb(212, 212, 216)', end: 'rgb(82, 82, 91)', intermediate: true });
});

function BaseHighlightOptions() {
  return (
    <section className="demo-desk" aria-label="Base options">
      <section className="demo-panel">
        <div className="demo-fields">
          <fieldset className="demo-field demo-fieldset">
            <legend className="demo-label">Highlight</legend>
            <div className="demo-options">
              {seriesNames(annotateEnd().history.project).map((name) => (
                <button
                  key={name}
                  type="button"
                  className="demo-option"
                  aria-pressed={name === ANNOTATE_SERIES}
                >
                  {name}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </section>
    </section>
  );
}
function boxSize(element: Element) {
  const box = element.getBoundingClientRect();
  return { width: box.width, height: box.height };
}
function highlightOptionBoxes(island: Locator) {
  const group = highlightOptions(island);
  const origin = group.element().getBoundingClientRect();
  return seriesNames(annotateEnd().history.project).map((name) => {
    const element = group.getByRole('radio', { name, exact: true }).element();
    if (!(element instanceof HTMLInputElement) || !element.labels?.[0])
      throw new Error('Missing radio label');
    const box = element.labels[0].getBoundingClientRect();
    return {
      name,
      left: box.left - origin.left,
      top: box.top - origin.top,
      width: box.width,
      height: box.height,
      border: getComputedStyle(element.labels[0]).borderTopWidth,
    };
  });
}

it.each([
  1280, 375,
])('Highlight keeps its base row box and stable option positions at %ipx', async (width) => {
  await page.viewport(width, 900);
  onTestFinished(() => page.viewport(1280, 900));
  preferReducedMotion();
  await render(
    <>
      <Island label="Option dimensions" />
      <BaseHighlightOptions />
    </>,
  );
  const island = region('Option dimensions');
  const base = region('Base options').getByRole('group', { name: 'Highlight', exact: true });
  const group = highlightOptions(island);
  expect(boxSize(group.element())).toEqual(boxSize(base.element()));
  const before = highlightOptionBoxes(island);
  expect(before.map(({ border }) => border)).toEqual(['0px', '0px', '0px', '0px', '0px']);
  await group.getByText('Apple', { exact: true }).click();
  expect(highlightOptionBoxes(island)).toEqual(before);
});

it('Annotate radios stay disabled before hydration', () => {
  const host = document.createElement('div');
  host.innerHTML = renderToString(<Island label="Annotate server" />);
  document.body.append(host);
  try {
    const names = seriesNames(annotateEnd().history.project);
    const checks = names.map((name) =>
      region('Annotate server').getByRole('radio', { name, exact: true }).element(),
    );
    const read = () =>
      checks.map((check, index) => {
        if (!(check instanceof HTMLInputElement)) throw new Error('Expected radio');
        return {
          name: names[index],
          disabled: check.disabled,
          checked: check.checked,
        };
      });
    const expected = seriesNames(annotateEnd().history.project).map((name) => ({
      name,
      disabled: true,
      checked: name === ANNOTATE_SERIES,
    }));
    expect(read()).toEqual(expected);
    checks.forEach((check) => {
      if (check instanceof HTMLInputElement) check.click();
    });
    expect(read()).toEqual(expected);
  } finally {
    host.remove();
  }
});

it('Pressing the highlighted chart line drops an open note draft', async () => {
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  await render(<Island label="No-op draft" />);
  const island = region('No-op draft');
  const field = island.getByRole('textbox', { name: 'Text', exact: true });
  await expect
    .poll(
      async () => {
        await vi.advanceTimersByTimeAsync(55);
        const input = field.query();
        return (
          input instanceof HTMLInputElement &&
          input.value.length > NOTE_FIRST_TEXT.length &&
          input.value.length < NOTE_TEXT.length
        );
      },
      { interval: 0 },
    )
    .toBe(true);
  const target = island.getByRole('button', { name: 'Highlight Amazon', exact: true });
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(field).toHaveValue(NOTE_FIRST_TEXT);
  expect({
    highlighted: highlightOptions(island)
      .getByRole('radio', { checked: true })
      .elements()
      .map((element) => (element instanceof HTMLInputElement ? element.value : null)),
    undo: island.getByRole('button', { name: /^Undo:/ }).element().textContent,
  }).toEqual({
    highlighted: ['Amazon'],
    undo: `Undo: Add the note “${NOTE_FIRST_TEXT}”`,
  });
});

it('Note edits keep every y-axis tick aligned with its gridline before dragging', async () => {
  holdClock();
  await render(<Island label="Aligned note edits" />);
  const island = region('Aligned note edits');
  const expectedTicks = ['100', '200', '300', '400', '500', '600'].map((value) => ({
    value,
    offset: 0,
  }));
  for (const [label, text] of [
    [`Undo: Add the note “${NOTE_FIRST_TEXT}”`, NOTE_FIRST_TEXT],
    [`Undo: Edit the note “${NOTE_FIRST_TEXT}”`, NOTE_TEXT],
  ]) {
    await playUntil(island.getByRole('button', { name: label, exact: true }), { stepMs: 55 });
    island.getByRole('button', { name: 'Pause demo', exact: true }).element().focus();
    await userEvent.keyboard('{Enter}');
    const svg = chartSvg(liveChart(island).element());
    await expect
      .poll(async () => {
        await advanceDemoClock(55);
        return svg.classList.contains('oc-transitioning');
      })
      .toBe(false);
    const position = (element: SVGGraphicsElement, x: string, y: string) => {
      const matrix = element.getCTM();
      if (!matrix) throw new Error('The axis element has no coordinate transform');
      return new DOMPoint(
        Number(element.getAttribute(x)),
        Number(element.getAttribute(y)),
      ).matrixTransform(matrix).y;
    };
    const ticks = [
      ...svg.querySelectorAll<SVGGraphicsElement>('.oc-axis-y text[data-tick-key]'),
    ].map((tick) => {
      const value = tick.getAttribute('data-tick-key');
      const gridline = svg.querySelector<SVGGraphicsElement>(
        `.oc-gridline[data-tick-key="${value}"]`,
      );
      if (!gridline) throw new Error(`Missing gridline for ${value}`);
      return {
        value: tick.textContent,
        offset: position(tick, 'x', 'y') - position(gridline, 'x1', 'y1'),
      };
    });
    expect({
      ticks,
      text: (
        island.getByRole('textbox', { name: 'Text', exact: true }).element() as HTMLInputElement
      ).value,
      undo: undoButton(island).element().textContent,
    }).toEqual({ ticks: expectedTicks, text, undo: label });
    await island.getByRole('button', { name: 'Play demo', exact: true }).click();
  }
});

it('A failed note measurement logs once and leaves Annotate usable', async () => {
  preferReducedMotion();
  const nativeRect = Element.prototype.getBoundingClientRect;
  const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    if (this.classList.contains('oc-annotation-label')) return new DOMRect(Number.NaN, 0, 20, 20);
    return nativeRect.call(this);
  });
  const errors: unknown[][] = [];
  const consoleError = vi
    .spyOn(console, 'error')
    .mockImplementation((...args: unknown[]) => errors.push(args));
  onTestFinished(() => {
    rect.mockRestore();
    consoleError.mockRestore();
  });
  await render(<Island label="Failed measurement" />);
  const island = region('Failed measurement');
  const move = island.getByRole('button', { name: annotateTargetName.note });
  await expect.element(move).toBeVisible();
  move.element().focus();
  await userEvent.keyboard('{Enter}');
  await expect
    .poll(() =>
      errors.filter((entry) => entry[0] === 'The annotate demo could not preview its note drag.'),
    )
    .toEqual([
      [
        'The annotate demo could not preview its note drag.',
        'The note drawing has no finite position.',
      ],
    ]);
  await highlightOptions(island).getByText('Apple', { exact: true }).click();
  await expect.element(island.getByRole('button', { name: 'Undo: Highlight Apple' })).toBeVisible();
  await expect.element(liveChart(island).getByText(NOTE_TEXT, { exact: true })).toBeVisible();
  await expect
    .poll(() => chartSvg(liveChart(island).element()).classList.contains('oc-transitioning'))
    .toBe(false);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(
    errors.filter((entry) => entry[0] === 'The annotate demo could not preview its note drag.'),
  ).toEqual([
    [
      'The annotate demo could not preview its note drag.',
      'The note drawing has no finite position.',
    ],
  ]);
});

it('Invalid drag frames leave the note and Undo history unchanged', async () => {
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  const nativeRect = SVGSVGElement.prototype.getBoundingClientRect;
  const rect = vi
    .spyOn(SVGSVGElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: SVGSVGElement) {
      const box = nativeRect.call(this);
      return new DOMRect(box.x, box.y, 1e-300, box.height);
    });
  const errors: unknown[][] = [];
  const consoleError = vi
    .spyOn(console, 'error')
    .mockImplementation((...args: unknown[]) => errors.push(args));
  onTestFinished(() => {
    rect.mockRestore();
    consoleError.mockRestore();
  });
  await render(<Island label="Failed preview" />);
  const island = region('Failed preview');
  await expect
    .poll(
      async () => {
        await vi.advanceTimersByTimeAsync(55);
        return (
          island
            .getByRole('button', { name: `Undo: Edit the note “${NOTE_FIRST_TEXT}”` })
            .query() !== null
        );
      },
      { interval: 0 },
    )
    .toBe(true);
  island.getByRole('button', { name: 'Pause demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  const host = island.element().querySelector<HTMLElement>('.demo-live');
  if (!host) throw new Error('Missing measured chart host');
  const corruptMeasurement = () =>
    host.setAttribute(NOTE_DROP_ATTRIBUTES.x, String(Number.MAX_VALUE));
  host.addEventListener(MEASURE_NOTE_DROP, corruptMeasurement);
  onTestFinished(() => host.removeEventListener(MEASURE_NOTE_DROP, corruptMeasurement));
  island.getByRole('button', { name: 'Play demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  await finishDockedRun(island);
  expect(errors).toEqual([
    [
      'The annotate demo could not preview its note drag.',
      'The drag frame has no finite note offset.',
    ],
  ]);
  await expect.element(liveChart(island).getByText(NOTE_TEXT, { exact: true })).toBeVisible();
  await expect
    .element(island.getByRole('button', { name: `Undo: Edit the note “${NOTE_FIRST_TEXT}”` }))
    .toBeVisible();
});

it('The note reaches its drop after 1400ms of dragging', async () => {
  await page.viewport(375, 812);
  const originalMedia = window.matchMedia.bind(window);
  let reduced = false;
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    if (query === COARSE_POINTER_QUERY) return originalMedia('all');
    if (query === '(prefers-reduced-motion: no-preference)')
      return originalMedia(reduced ? 'not all' : 'all');
    return originalMedia(query);
  });
  onTestFinished(() => media.mockRestore());
  const position = (drawing: Element) => {
    const origin = drawing.getBoundingClientRect();
    const box = page
      .elementLocator(drawing)
      .getByText(NOTE_TEXT, { exact: true })
      .element()
      .getBoundingClientRect();
    return { left: box.left - origin.left, top: box.top - origin.top };
  };
  holdClock();
  const { gsap } = await import('gsap');
  const timeline = gsap.globalTimeline;
  const paused = timeline.paused();
  timeline.pause();
  onTestFinished(() => {
    timeline.paused(paused);
  });
  let pressed = false;
  const observer = new MutationObserver((records) => {
    for (const { target } of records) {
      if (
        target instanceof HTMLElement &&
        target.getAttribute('aria-label') === annotateTargetName.note &&
        target.hasAttribute(PRESSED_ATTRIBUTE)
      )
        pressed = true;
    }
  });
  observer.observe(document.body, {
    attributes: true,
    subtree: true,
    attributeFilter: [PRESSED_ATTRIBUTE],
  });
  onTestFinished(() => observer.disconnect());
  await render(<Island label="Timed drag" />);
  const island = region('Timed drag');
  await expect
    .poll(
      async () => {
        await vi.advanceTimersByTimeAsync(55);
        timeline.totalTime(timeline.totalTime() + 0.055);
        await new Promise(requestAnimationFrame);
        return pressed;
      },
      { interval: 0 },
    )
    .toBe(true);
  // Finish the arrow's press-down while the script clock is still held.
  timeline.totalTime(timeline.totalTime() + 1);
  await vi.advanceTimersByTimeAsync(0);
  // Observe the drawing on both sides of the 1400ms drag boundary.
  await vi.advanceTimersByTimeAsync(1366);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(undoButton(island).element().textContent).toBe(`Undo: Edit the note “${NOTE_FIRST_TEXT}”`);
  const before = position(chartSvg(liveChart(island).element()));
  await vi.advanceTimersByTimeAsync(33);
  expect(undoButton(island).element().textContent).toBe(`Undo: Edit the note “${NOTE_FIRST_TEXT}”`);
  await vi.advanceTimersByTimeAsync(1);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(position(chartSvg(liveChart(island).element()))).not.toEqual(before);
  expect(undoButton(island).element().textContent).toBe(MOVE_LABEL);
  const drop = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);

  // Read the authored position from a live end-state chart after measuring the
  // timed drop, so a cold font draw cannot become the reference position.
  reduced = true;
  await render(<Island label="Timed drop reference" />);
  const reference = region('Timed drop reference');
  await expect
    .element(reference.getByRole('group', { name: 'Parts of the chart' }))
    .toBeInTheDocument();
  await document.fonts.ready;
  await expect
    .poll(() => notePlace(chartSvg(liveChart(reference).element()), NOTE_TEXT))
    .toEqual(drop);
});

it('Highlight chooses one series and a repeated choice adds no Undo step', async () => {
  preferReducedMotion();
  await render(<Island label="One highlight" />);
  const island = region('One highlight');
  const group = highlightOptions(island);
  const names = seriesNames(annotateEnd().history.project);
  expect(
    group
      .getByRole('radio')
      .elements()
      .map((radio) => {
        if (!(radio instanceof HTMLInputElement)) throw new Error('Missing radio');
        return radio.value;
      }),
  ).toEqual(names);
  await group.getByText('Apple', { exact: true }).click();
  await group.getByText('Apple', { exact: true }).click();
  await userEvent.keyboard(' ');
  expect(panelOf(island)).toEqual({
    pressed: ['Apple'],
    fields: [`Text: ${NOTE_TEXT}`],
    undo: 'Undo: Highlight Apple',
  });
  expect(await undoAll(island)).toEqual(['Undo: Highlight Apple', ...END_STEPS]);
});

it.each([
  true,
  false,
])('the keyboard note move shares the scripted drop (motion: %s)', async (motion) => {
  const originalMedia = window.matchMedia.bind(window);
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    if (query === COARSE_POINTER_QUERY) return originalMedia('all');
    if (query === '(prefers-reduced-motion: no-preference)')
      return originalMedia(motion ? 'all' : 'not all');
    return originalMedia(query);
  });
  onTestFinished(() => media.mockRestore());
  holdClock();
  await render(<Island label="Keyboard drop" />);
  const island = region('Keyboard drop');
  if (motion) await finishDockedRun(island);
  await expect.element(liveChart(island)).toBeVisible();
  let drawn = '';
  await expect
    .poll(() => {
      const place = JSON.stringify(notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT));
      const stable = place === drawn;
      drawn = place;
      return (
        stable && !chartSvg(liveChart(island).element()).classList.contains('oc-transitioning')
      );
    })
    .toBe(true);
  const end = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
  await undoButton(island).click();
  await expect
    .element(undoButton(island))
    .toHaveTextContent(`Undo: Edit the note “${NOTE_FIRST_TEXT}”`);
  await expect
    .poll(() => chartSvg(liveChart(island).element()).classList.contains('oc-transitioning'))
    .toBe(false);
  // A stable drawing lets the island measure travel before the keyboard press.
  let last = '';
  await expect
    .poll(() => {
      const place = JSON.stringify(notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT));
      const stable = place === last;
      last = place;
      return stable;
    })
    .toBe(true);
  const before = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
  expect(before).not.toEqual(end);
  const target = island.getByRole('button', { name: annotateTargetName.note });
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  if (motion) {
    await vi.advanceTimersByTimeAsync(700);
    await new Promise(requestAnimationFrame);
    const halfway = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
    expect({
      atStart: JSON.stringify(halfway) === JSON.stringify(before),
      atEnd: JSON.stringify(halfway) === JSON.stringify(end),
    }).toEqual({ atStart: false, atEnd: false });
    expect(undoButton(island).element().textContent).toBe(
      `Undo: Edit the note “${NOTE_FIRST_TEXT}”`,
    );
    await vi.advanceTimersByTimeAsync(699);
    expect(undoButton(island).element().textContent).toBe(
      `Undo: Edit the note “${NOTE_FIRST_TEXT}”`,
    );
    await vi.advanceTimersByTimeAsync(1);
  } else {
    await vi.advanceTimersByTimeAsync(0);
  }
  await new Promise(requestAnimationFrame);
  expect({
    place: notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT),
    undo: undoButton(island).element().textContent,
  }).toEqual({ place: end, undo: MOVE_LABEL });
  expect(await undoAll(island)).toEqual(END_STEPS);
});

/** Reach the script's pre-move state through Play and Undo, with a settled drawing. */
async function keyboardNote() {
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  await render(<Island label="Reader note" />);
  const island = region('Reader note');
  await finishDockedRun(island);
  const end = notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT);
  await undoButton(island).click();
  let last = '';
  await expect
    .poll(() => {
      const svg = chartSvg(liveChart(island).element());
      const place = JSON.stringify(notePlace(svg, NOTE_TEXT));
      const stable = last === place;
      last = place;
      return stable && !svg.classList.contains('oc-transitioning');
    })
    .toBe(true);
  const target = island.getByRole('button', { name: annotateTargetName.note });
  target.element().focus();
  return { island, end, target };
}

it('a repeated Enter on the moving note finishes at the drop with one Undo step', async () => {
  const { island, end } = await keyboardNote();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(700);
  await userEvent.keyboard('{Enter}');
  expect(undoButton(island).element().textContent).toBe(`Undo: Edit the note “${NOTE_FIRST_TEXT}”`);
  expect(notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT)).not.toEqual(end);
  await vi.advanceTimersByTimeAsync(1400);
  await new Promise(requestAnimationFrame);
  expect(notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT)).toEqual(end);
  expect(await undoAll(island)).toEqual(END_STEPS);
});

it('Tab during a keyboard note move finishes at the drop with one Undo step', async () => {
  const { island, end } = await keyboardNote();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(300);
  await userEvent.keyboard('{Tab}');
  await vi.advanceTimersByTimeAsync(1400);
  await new Promise(requestAnimationFrame);
  expect(notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT)).toEqual(end);
  expect(await undoAll(island)).toEqual(END_STEPS);
});

it('a failed keyboard note measurement still commits the drop once', async () => {
  const { island, end } = await keyboardNote();
  const nativeRect = Element.prototype.getBoundingClientRect;
  const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    if (this.classList.contains('oc-annotation-label')) return new DOMRect(Number.NaN, 0, 20, 20);
    return nativeRect.call(this);
  });
  const errors: unknown[][] = [];
  const logging = vi
    .spyOn(console, 'error')
    .mockImplementation((...args: unknown[]) => errors.push(args));
  onTestFinished(() => {
    rect.mockRestore();
    logging.mockRestore();
  });
  await userEvent.keyboard('{Enter}');
  rect.mockRestore();
  await expect.element(undoButton(island)).toHaveTextContent(MOVE_LABEL);
  await expect.poll(() => notePlace(chartSvg(liveChart(island).element()), NOTE_TEXT)).toEqual(end);
  expect(await undoAll(island)).toEqual(END_STEPS);
  expect(errors).toEqual([
    [
      'The annotate demo could not preview its note drag.',
      'The note drawing has no finite position.',
    ],
  ]);
});
