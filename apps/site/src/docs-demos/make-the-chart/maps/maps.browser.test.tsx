import { renderToString } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type DemoStep, demoEntry } from '../../../demo';
import { performStep } from '../../../demo/player/perform-step';
import { type DemoRenderOptions, describeDemo, readChart } from '../../../demo/test/describe-demo';
import { holdClock, playUntil, preferReducedMotion } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import '../../../styles/global.css';
import MakeAMap from './MakeAMap';
import { loadStates } from './maps-boundaries';
import { MAPS_ID, MAPS_SCRIPT, MAPS_TITLE } from './maps-script';

// The island renders the map from the first render once the boundaries are in this page, as the
// server render the contract compares against does; loading them is the hydrated page's first act.
beforeAll(async () => {
  await loadStates();
});
beforeEach(() => page.viewport(1280, 900));

const GROUP = `Walkthrough: ${MAPS_TITLE}`;
const CAPTIONS = MAPS_SCRIPT.map(({ caption }) => caption);

/** `element`'s text without the "Try this in the editor." hints of its inert controls. */
function shownText(element: Element | null | undefined): string | null {
  if (!element) return null;
  const copy = element.cloneNode(true) as Element;
  for (const hint of copy.querySelectorAll('[role="tooltip"]')) hint.remove();
  return copy.textContent;
}

/** Reads the panel, from the server's HTML as well as the hydrated island. */
function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('The maps walkthrough has no Editor panel.');
  const undo = panel.querySelector('button[aria-label="Undo"]');
  if (!undo) throw new Error('The maps walkthrough has no Undo.');
  const scale = panel.querySelector<HTMLInputElement>(
    '[role="radiogroup"][aria-label="Scale"] input:checked',
  );
  return {
    tab: panel.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
    picker: shownText(panel.querySelector('[role="dialog"]')),
    tiles: [...panel.querySelectorAll('[role="grid"] [role="row"]')].map((row) => [
      row.getAttribute('aria-label'),
      row.getAttribute('aria-selected'),
    ]),
    sections: [...panel.querySelectorAll('.walkthrough-section')].map(shownText),
    match: shownText(panel.querySelector('section[aria-label="Match"] > div')),
    scale: scale?.parentElement?.textContent ?? null,
    undo: document.getElementById(undo.getAttribute('aria-describedby') ?? '')?.textContent ?? '',
  };
}
type State = ReturnType<typeof read>;

function server(): State {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<MakeAMap />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}

async function mount({
  label = MAPS_ID,
  autoplay = false,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapped = (auto: boolean) => (
    <MakeAMap label={label} autoplay={auto} timing={timing} script={script} />
  );
  const rendered = await render(wrapped(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  const tab = (name: string) => root.getByRole('tab', { name, exact: true });
  return {
    root,
    read: () => read(root.element()),
    unmount: rendered.unmount,
    reset: async () => {
      const undo = root.getByRole('button', { name: 'Undo', exact: true });
      while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
      await tab('Chart type').click();
    },
    edit: async () => {
      await tab('Chart type').click();
      await root.getByRole('row', { name: 'Table', exact: true }).click();
    },
    seek: (chapter: number) =>
      root.getByRole('button', { name: CAPTIONS[chapter], exact: true }).click(),
    rebuild: () => rendered.rerender(wrapped(!autoplay)),
  };
}

const GALLERY_ON_TABLE = [
  ['Table', 'true'],
  ['Choropleth map', 'false'],
  ['Symbol map', 'false'],
];

const harness = {
  script: MAPS_SCRIPT,
  server,
  render: mount,
  // The edit shows the gallery and presses Table: a map becomes a table again, a table stays one.
  edited: (before: State): State => ({
    tab: 'Chart type',
    picker: null,
    tiles: GALLERY_ON_TABLE,
    sections: [],
    match: null,
    scale: null,
    undo:
      before.undo === 'Nothing to undo' || before.sections.length === 0
        ? before.undo
        : 'Change chart type to Table',
  }),
  captions: (view: { root: Locator }) =>
    view.root
      .getByRole('list', { name: 'Steps', exact: true })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  // A reader scrolls Refine to Color the way the script does.
  act: async (step: DemoStep, root: Locator) => {
    if (step.kind !== 'scrollWithin') return false;
    await performStep(root.element() as HTMLElement, step, () => ({}), false, 'maps').done;
    return true;
  },
};
describeDemo(demoEntry(MAPS_ID), harness);

/** The live map's region for `state`, named as OpenChart names it: "Ohio: 3.40". */
function regionNames(root: Locator): string[] {
  return root
    .getByRole('region', { name: 'Chart', exact: true })
    .getByRole('listitem')
    .elements()
    .map((item) => item.getAttribute('aria-label') ?? '');
}

describe('maps walkthrough', () => {
  it('plays real operations with core’s exact Undo labels and ends as the server renders it', async () => {
    holdClock({ script: MAPS_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    const labels: string[] = [];
    const record = () => {
      const label = view.read().undo;
      if (labels.at(-1) !== label) labels.push(label);
    };
    const observer = new MutationObserver(record);
    observer.observe(view.root.element(), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    onTestFinished(() => observer.disconnect());
    record();
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    record();
    expect(labels).toEqual([
      'Color the map in 5 steps with equal counts',
      'Nothing to undo',
      'Change chart type to Choropleth map',
      'Match “Pennsylvnia” to Pennsylvania',
      'Color the map in 5 steps with equal counts',
    ]);
    expect(view.read()).toEqual(server());
  });

  it('the chart comparison ignores a pattern’s id number between mounts, not a region’s paint', async () => {
    preferReducedMotion();
    const first = await mount();
    const second = await mount({ label: `${MAPS_ID} second` });
    // Chapter 4's result: Pennsylvania matched and colored by its rate.
    await first.seek(3);
    await second.seek(3);
    await expect.poll(() => readChart(first, true).length).toBeGreaterThan(0);
    await expect.poll(() => readChart(second, true)).toEqual(readChart(first, true));
    const pennsylvania = (view: typeof first) =>
      view.root.getByRole('listitem', { name: /^Pennsylvania: / }).element();
    const paintBoth = (one: string, other: string) => {
      pennsylvania(first).setAttribute('fill', one);
      pennsylvania(second).setAttribute('fill', other);
    };
    // A value that moves the region to another color is a different chart.
    paintBoth('rgb(148, 196, 223)', 'rgb(8, 48, 107)');
    expect(readChart(second, true)).not.toEqual(readChart(first, true));
    // The same pattern under OpenChart's page-wide id counter is the same chart.
    paintBoth('url(#oc-pattern-81)', 'url(#oc-pattern-82)');
    expect(readChart(second, true)).toEqual(readChart(first, true));
    // Another pattern is not.
    paintBoth('url(#oc-pattern-81)', 'url(#oc-hatch-81)');
    expect(readChart(second, true)).not.toEqual(readChart(first, true));
  });

  it('counts the places US states matches in the picker, and Cancel leaves the table', async () => {
    preferReducedMotion();
    const view = await mount();
    // Chapter 1's result is the picker open over the table.
    await view.seek(0);
    const picker = view.root.getByRole('dialog', { name: 'Choose a geography for the map' });
    await expect
      .poll(() =>
        picker
          .getByRole('option')
          .elements()
          .map((option) => [
            option.getAttribute('aria-label'),
            option.getAttribute('aria-selected'),
          ]),
      )
      .toEqual([
        ['World countries None match Country names or codes. Source: Natural Earth', 'false'],
        [
          'US states 50 of 51 match State names, postal codes or Census codes. Source: US Census Bureau',
          'true',
        ],
        [
          'US counties None match Census codes, or county and state names. Source: US Census Bureau',
          'false',
        ],
        ['Europe countries None match Country names or codes. Source: Natural Earth', 'false'],
      ]);
    await picker.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(view.read()).toMatchObject({
      picker: null,
      tiles: GALLERY_ON_TABLE,
      undo: 'Nothing to undo',
    });
  });

  it('colors the misspelled state once its near match is pressed, and Undo grays it again', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.seek(2);
    const match = () => view.read().match;
    await expect
      .poll(match)
      .toBe(
        '50 of 51 places matched.The rest are gray on the map. Choose a region for each, or leave it off the map.Not matched 1Pennsylvnia1 rowUse PennsylvaniaLeave off',
      );
    await expect.poll(() => regionNames(view.root)).toContain('Pennsylvania: no data');
    await view.root.getByRole('button', { name: 'Use Pennsylvania', exact: true }).click();
    await expect.poll(match).toBe('All 51 places matched.');
    await expect.poll(() => regionNames(view.root)).toContain('Pennsylvania: 3.50');
    expect(regionNames(view.root)).not.toContain('Pennsylvania: no data');
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(() => regionNames(view.root)).toContain('Pennsylvania: no data');
    expect(view.read().sections).toEqual([
      'Geography US states',
      'Match 50 of 51',
      'Color Continuous',
      'Readers Tooltips and legend',
    ]);
  });
});
