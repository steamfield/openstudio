/**
 * The Highlight control on the annotate demo: line stroke easing, option boxes before hydration, and choosing one series.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in annotate.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, it, onTestFinished } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY } from '../../../demo';
import {
  browserMatches,
  finishDockedRun,
  holdClock,
  preferReducedMotion,
  region,
} from '../../../demo/test/landing-demo';
import { ANNOTATE_SERIES, NOTE_TEXT } from '../../../landing/annotate';
import { seriesNames } from '../../../lib/studio-data';
import { chartSvg } from '../../../test/chart-svg';
import {
  END_STEPS,
  highlightOptions,
  Island,
  liveChart,
  panelOf,
  undoAll,
} from './annotate.test-support';
import { annotateEnd } from './annotate-states';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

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

it.each([1280, 375])(
  'Highlight keeps its base row box and stable option positions at %ipx',
  async (width) => {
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
  },
);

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
