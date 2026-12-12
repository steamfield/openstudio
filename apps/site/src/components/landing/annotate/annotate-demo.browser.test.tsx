/**
 * The annotate demo in Chromium: the script, a reader's drag and clicks, and the shared demo contract.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in annotate.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, demoEntry } from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import {
  browserMatches,
  preferReducedMotion,
  region,
  walkScript,
} from '../../../demo/test/landing-demo';
import {
  ANNOTATE_CHART_SIZES,
  ANNOTATE_SCRIPT,
  annotateTargetName,
  NOTE_FIRST_TEXT,
  NOTE_TEXT,
} from '../../../landing/annotate';
import { staticSvg } from '../../../lib/studio-demo';
import { pointAlongLine } from '../../../test/chart-points';
import { chartSvg } from '../../../test/chart-svg';
import { AnnotateDemo } from './AnnotateDemo';
import {
  END_STEPS,
  Island,
  liveChart,
  MOVE_LABEL,
  notePlace,
  panelOf,
  undoAll,
  undoButton,
} from './annotate.test-support';
import { annotateEnd } from './annotate-states';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the annotate demo', () => {
  // The contract's case 1 already walks this script and checks each target is the control a
  // reader's query finds and that the walk reaches the server's end state. This walk adds what
  // only the annotate script has: the kinds of control it presses, the first one sitting on the
  // chart, and where its drag leaves the note, which depends on the walk before it.
  it("walks the script's controls on the chart and drops the note where a live end state draws it", async () => {
    preferReducedMotion();
    await render(<Island label="Annotate demo" />);
    const island = region('Annotate demo');
    await expect.element(undoButton(island)).toHaveTextContent(MOVE_LABEL);
    await expect.element(liveChart(island)).toBeVisible();
    await undoAll(island);

    const walked = await walkScript(island.element() as HTMLElement, ANNOTATE_SCRIPT);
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

  // The contract's case 2 checks a full play ends in the server's panel and chart; this play adds
  // the Undo labels it passes through, the note's place against the static render, and that the
  // drop's frames left one step, each read from the state the play before it left.
  it('a full play passes through each note step, drops the note where the still draws it and records the drop as one Move', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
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
