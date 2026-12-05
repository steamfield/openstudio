/**
 * The annotate demo in Chromium, with the real revenue chart drawn through
 * `mountVisualization` in edit mode and the real operations behind every
 * change. Reduced motion leaves the island to the reader in its end state; a
 * coarse pointer runs the player's beats, the note's drag included, through
 * Play at the page's own pace.
 */
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  ANNOTATE_SCRIPT,
  annotateTargetName,
  NOTE_FIRST_TEXT,
  NOTE_TEXT,
} from '../../../landing/annotate';
import { staticSvg } from '../../../lib/studio-demo';
import { pointAlongLine } from '../../../test/chart-points';
import { chartSvg } from '../../../test/chart-svg';
import {
  browserMatches,
  preferReducedMotion,
  region,
  walkScript,
} from '../../../test/landing-demo';
import { scriptTargets } from '../../../test/script-targets';
import { COARSE_POINTER_QUERY } from '../../shared/demo-pointer';
import { AnnotateDemo } from './AnnotateDemo';
import { annotateEnd } from './annotate-states';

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
        <svg role="img" aria-label="The annotate still" />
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
    await played.getByRole('button', { name: 'Play demo' }).click();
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
