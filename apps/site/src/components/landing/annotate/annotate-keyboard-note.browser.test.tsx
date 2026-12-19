/**
 * Moving the annotate note from the keyboard, and the inline y labels' gap to their gridline.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in annotate.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY } from '../../../demo';
import {
  browserMatches,
  finishDockedRun,
  holdClock,
  playUntil,
  region,
} from '../../../demo/test/landing-demo';
import { annotateTargetName, NOTE_FIRST_TEXT, NOTE_TEXT } from '../../../landing/annotate';
import { chartSvg } from '../../../test/chart-svg';
import {
  END_STEPS,
  Island,
  liveChart,
  MOVE_LABEL,
  notePlace,
  undoAll,
  undoButton,
} from './annotate.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

it.each([true, false])(
  'the keyboard note move shares the scripted drop (motion: %s)',
  async (motion) => {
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
  },
);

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

it.each(['drop commit', 'run end'])(
  'every inline y label stays 6px above its gridline after %s',
  async (stage) => {
    holdClock();
    await render(<Island label="Inline ticks" />);
    const island = region('Inline ticks');
    await playUntil(
      island.getByRole('button', { name: `Undo: Add the note “${NOTE_FIRST_TEXT}”`, exact: true }),
      { stepMs: 50 },
    );
    await playUntil(island.getByRole('button', { name: MOVE_LABEL, exact: true }), { stepMs: 50 });
    if (stage === 'run end') await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    const ticks = () => {
      const svg = chartSvg(liveChart(island).element());
      const lines = [...svg.querySelectorAll('.oc-gridline')].filter(
        (line) => line.getAttribute('y1') === line.getAttribute('y2'),
      );
      return [...svg.querySelectorAll('text.oc-axis-tick-inline')].map((label) => {
        const grid = lines.find(
          (line) => line.getAttribute('data-tick-key') === label.getAttribute('data-tick-key'),
        );
        return {
          text: label.textContent,
          offset: grid
            ? Math.round(
                (Number(label.getAttribute('y')) - Number(grid.getAttribute('y1'))) * 100,
              ) / 100
            : null,
        };
      });
    };
    const expected = ['100', '200', '300', '400', '500', '600'].map((text) => ({
      text,
      offset: -6,
    }));
    await expect.poll(ticks).toEqual(expected);
  },
);
