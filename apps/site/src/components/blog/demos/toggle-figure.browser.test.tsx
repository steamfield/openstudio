/**
 * The toggle figure in Chromium, with the real chart and table drawn through
 * `mountVisualization`: the segmented control switches views in place, a view
 * can be a table, the pointer visits every view once and rests on the first,
 * a reader's press stops it at once, and reduced motion leaves the figure to
 * the reader.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type StudioProject, sampleProject } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import {
  holdClock,
  playUntil,
  playUntilReady,
  preferReducedMotion,
} from '../../../demo/test/landing-demo';
import {
  BAR_TITLE,
  barSpec,
  LINE_TITLE,
  lineSpec,
  TABLE_TITLE,
  TALL_HEIGHT,
  tableSpec,
  tallBarSpec,
} from '../../../test/blog-figure-specs';
import { chartSvg } from '../../../test/chart-svg';
import { ToggleFigure } from './ToggleFigure';

const GROUP = 'Chart form';
const HEIGHTS = { narrow: 360, wide: 440 };
const VIEWS: { label: string; project: StudioProject }[] = [
  { label: 'Lines', project: sampleProject(lineSpec) },
  { label: 'Bars', project: sampleProject(barSpec) },
  { label: 'Table', project: sampleProject(tableSpec) },
];

/** One toggle figure with a stand-in still. */
function Figure() {
  return (
    <ToggleFigure groupLabel={GROUP} views={VIEWS} heights={HEIGHTS}>
      <div data-still="wide">
        <svg role="img" aria-label="Static fallback" />
      </div>
    </ToggleFigure>
  );
}

/** The figure's parts, found by role and visible text. */
function figure() {
  const group = page.getByRole('radiogroup', { name: GROUP });
  return {
    pick: (label: string) => group.getByText(label, { exact: true }),
    radio: (label: string) => page.getByRole('radio', { name: label }),
    drawing: (title: string) => page.getByRole('img', { name: new RegExp(title) }),
    replay: page.getByRole('button', { name: 'Replay demo' }),
  };
}

/** The labels of the checked radio now and each one it moves to, in order, without repeats. */
function recordChecked(): string[] {
  const read = () =>
    page
      .getByRole('radio')
      .elements()
      .filter((radio) => (radio as HTMLInputElement).checked)
      .map((radio) => radio.parentElement?.textContent ?? '')[0] ?? '';
  const seen = [read()];
  const observer = new MutationObserver(() => {
    const now = read();
    if (now !== seen.at(-1)) seen.push(now);
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true });
  onTestFinished(() => observer.disconnect());
  return seen;
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(() => {
  window.scrollTo(0, 0);
});

describe('the toggle figure', () => {
  it('starts on the first view and shows each view as the reader picks it, a table included', async () => {
    preferReducedMotion();
    await render(<Figure />);
    const { pick, radio, drawing } = figure();
    await expect.element(drawing(LINE_TITLE)).toBeVisible();
    await expect.element(radio('Lines')).toBeChecked();

    await pick('Bars').click();
    await expect.element(drawing(BAR_TITLE)).toBeVisible();
    await expect.element(radio('Bars')).toBeChecked();
    await expect.element(radio('Lines')).not.toBeChecked();

    await pick('Table').click();
    await expect.element(page.getByText(TABLE_TITLE)).toBeVisible();
    expect(
      page
        .getByRole('row')
        .elements()
        .map((row) => row.textContent),
    ).toEqual([
      'CompanyRevenue',
      'Amazon$80',
      'Apple$107',
      'Alphabet$134',
      'Microsoft$161',
      'Meta$188',
      'Netflix$215',
    ]);

    await pick('Lines').click();
    await expect.element(drawing(LINE_TITLE)).toBeVisible();
    await expect.poll(() => page.getByText(TABLE_TITLE).elements().length).toBe(0);
  });

  it('plays through every view once with the pointer, then rests on the first with Replay offered', async () => {
    holdClock();
    await render(<Figure />);
    const { replay, radio, drawing } = figure();
    await expect.element(radio('Lines')).toBeChecked();
    await expect.element(drawing(LINE_TITLE)).toBeVisible();
    const shown = recordChecked();
    const error = vi.spyOn(console, 'error');
    await playUntil(replay);
    expect(error).not.toHaveBeenCalled();
    expect(shown).toEqual(['Lines', 'Bars', 'Table', 'Lines']);
    await expect.element(drawing(LINE_TITLE)).toBeVisible();
  });

  it('stops the pointer when the reader presses a view, and the run does not go back to the first', async () => {
    holdClock();
    await render(<Figure />);
    const { pick, radio, replay, drawing } = figure();
    await expect.element(drawing(LINE_TITLE)).toBeVisible();
    await playUntilReady(() => (radio('Bars').element() as HTMLInputElement).checked);
    await pick('Table').click();
    await expect.element(radio('Table')).toBeChecked();
    // Past the script's whole length: nothing moves the figure off the reader's pick.
    await vi.advanceTimersByTimeAsync(30_000);
    await expect.element(radio('Table')).toBeChecked();
    await expect.element(page.getByText(TABLE_TITLE)).toBeVisible();
    await expect.element(replay).toBeVisible();
  });

  it('under reduced motion nothing plays and no pointer control is offered', async () => {
    preferReducedMotion();
    await render(<Figure />);
    const { radio, drawing } = figure();
    await expect.element(drawing(LINE_TITLE)).toBeVisible();
    await expect.element(radio('Lines')).toBeChecked();
    expect(page.getByRole('button').query()).toBeNull();
  });

  it('draws a chart at the height its spec sets and fits the stage to each view, leaving no blank room under a shorter one', async () => {
    preferReducedMotion();
    const views = [
      { label: 'Tall', project: sampleProject(tallBarSpec) },
      { label: 'Short', project: sampleProject(lineSpec) },
    ];
    await render(
      <>
        <ToggleFigure
          groupLabel={GROUP}
          views={views}
          heights={{ narrow: TALL_HEIGHT, wide: TALL_HEIGHT }}
        >
          <div data-still="wide" />
        </ToggleFigure>
        <p>The text after the figure</p>
      </>,
    );
    const { pick, drawing } = figure();
    const drawnHeight = (title: string) =>
      Number(chartSvg(drawing(title).element()).getAttribute('viewBox')?.split(' ')[3]);
    await expect.element(drawing(BAR_TITLE)).toBeVisible();
    await expect.poll(() => drawnHeight(BAR_TITLE)).toBe(TALL_HEIGHT);
    // The chart's host is as tall as the chart, so nothing hangs out of it over the page below.
    const hostGap = (title: string) => {
      const svg = chartSvg(drawing(title).element());
      return Math.round(
        (svg.parentElement?.getBoundingClientRect().height ?? 0) -
          svg.getBoundingClientRect().height,
      );
    };
    await expect.poll(() => hostGap(BAR_TITLE)).toBe(0);
    const after = page.getByText('The text after the figure');
    const below = () => Math.round(after.element().getBoundingClientRect().top);
    const tallTop = below();

    await pick('Short').click();
    await expect.element(drawing(LINE_TITLE)).toBeVisible();
    await expect.poll(() => drawnHeight(LINE_TITLE)).toBeLessThan(TALL_HEIGHT);
    await expect.poll(() => hostGap(LINE_TITLE)).toBe(0);
    // The text below moves up by exactly the difference in drawn height: no blank room is left.
    const shorter = TALL_HEIGHT - drawnHeight(LINE_TITLE);
    await expect.poll(below).toBe(tallTop - shorter);

    await pick('Tall').click();
    await expect.poll(() => drawnHeight(BAR_TITLE)).toBe(TALL_HEIGHT);
    await expect.poll(below).toBe(tallTop);
  });
});
