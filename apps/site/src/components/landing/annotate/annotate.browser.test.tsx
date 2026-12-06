/**
 * The annotate demo in Chromium, with the real revenue chart drawn through
 * `mountVisualization` in edit mode and the real operations behind every
 * change. Reduced motion leaves the island to the reader in its end state; a
 * coarse pointer autoplays the player's beats, the note's drag included, at the page's own pace.
 */
import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  ANNOTATE_CHART_SIZES,
  ANNOTATE_PHONE_HEIGHT,
  ANNOTATE_SCRIPT,
  ANNOTATE_STILL_SIZES,
  annotateTargetName,
  NOTE_FIRST_TEXT,
  NOTE_TEXT,
} from '../../../landing/annotate';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { pointAlongLine } from '../../../test/chart-points';
import { chartSvg } from '../../../test/chart-svg';
import {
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
} from '../../../test/landing-demo';
import { scriptTargets } from '../../../test/script-targets';
import { COARSE_POINTER_QUERY } from '../../shared/demo-pointer';
import { demoStills } from '../../shared/demo-stills';
import { legendForEndLabels } from '../../shared/pinned-chart/compact-spec';
import { LIVE_UNAVAILABLE_TEXT } from '../../shared/StillNote';
import { AnnotateDemo } from './AnnotateDemo';
import { annotateEnd } from './annotate-states';
import { compactSpec } from './compact-spec';

const MOVE_LABEL = `Undo: Move the note “${NOTE_TEXT}”`;

/** Every step of the script's end state, as Undo names them, last first. */
const END_STEPS = [
  MOVE_LABEL,
  `Undo: Edit the note “${NOTE_FIRST_TEXT}”`,
  `Undo: Add the note “${NOTE_FIRST_TEXT}”`,
  'Undo: Highlight Amazon',
];

/** The island with a stand-in for its still, inside a named region, as the page places it. */
function Island({ label }: { label: string }) {
  return (
    <section aria-label={label}>
      <AnnotateDemo>
        {demoStills(ANNOTATE_STILL_SIZES.drawn).map(({ id, width, height }) => {
          const project = annotateEnd().history.project;
          const compact = {
            ...project,
            spec: legendForEndLabels(
              compactSpec(specFor(project), ANNOTATE_PHONE_HEIGHT, null, null),
            ),
          };
          return (
            <div
              key={id}
              data-still={id}
              dangerouslySetInnerHTML={{
                __html: staticSvg(id === 'narrow' ? compact : project, {
                  width,
                  height: id === 'narrow' ? ANNOTATE_PHONE_HEIGHT : height,
                }),
              }}
            />
          );
        })}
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
      .getByRole('button', { pressed: true })
      .elements()
      .map((button) => button.textContent),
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

/** The live chart in `island`, named by OpenChart (the still stand-in is named otherwise). */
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

afterEach(async () => {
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
    expect(walked.map((element) => element.localName)).toEqual([
      'button',
      'button',
      'input',
      'button',
    ]);
    await expect.element(undoButton(island)).toHaveTextContent(MOVE_LABEL);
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
    document.body.append(server);
    onTestFinished(() => server.remove());
    const still = region('Server box')
      .getByRole('img', { includeHidden: true })
      .elements()
      .find((image) => chartSvg(image).getBoundingClientRect().width > 0);
    if (!still) throw new Error('The server has no visible phone drawing.');
    const box = chartSvg(still).getBoundingClientRect();
    const intrinsicHeight = chartSvg(still).viewBox.baseVal.height;
    const stillType = [...chartSvg(still).querySelectorAll('text')].map(
      (text) => getComputedStyle(text).fontSize,
    );
    server.remove();
    await render(<Island label="Live box" />);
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
        await vi.advanceTimersByTimeAsync(55);
        return island.getByRole('textbox', { name: 'Text' }).query() !== null;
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
    await expect.element(image).toBeInTheDocument();
    const box = chartSvg(image.element()).getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + box.top - window.innerHeight + box.height,
      behavior: 'instant',
    });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    for (let beat = 0; beat < 10; beat++) {
      await vi.advanceTimersByTimeAsync(3000);
      await new Promise(requestAnimationFrame);
    }
    expect(panelOf(island)).toEqual({
      fields: ['Text: '],
      pressed: [],
      undo: 'Nothing to undo yet',
    });
    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
  });

  it('fits the phone chart, bar and whole panel in one screen', async () => {
    await page.viewport(375, 667);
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
    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    const chart = chartSvg(
      island.getByRole('img', { name: /^Line chart showing/ }).element(),
    ).getBoundingClientRect();
    const bar = island
      .getByRole('group', { name: 'Demo controls' })
      .element()
      .getBoundingClientRect();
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
    await page.viewport(375, 400);
    scrollPanel(island, panel.top - bar.bottom);
    await expect.element(pin).toBeVisible();
    expect(
      chartSvg(
        island.getByRole('img', { name: /^Line chart showing/ }).element(),
      ).getBoundingClientRect().bottom,
    ).toBeLessThan(0);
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
    await expect
      .poll(
        async () => {
          await vi.advanceTimersByTimeAsync(55);
          return currentCaption(bar);
        },
        { interval: 0 },
      )
      .toBe('Drag the note to open space');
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
    const expected = liveChart(region('Established drop'));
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
      .getByRole('group', { name: 'Highlight' })
      .getByRole('button', { name: 'Apple', exact: true })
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
