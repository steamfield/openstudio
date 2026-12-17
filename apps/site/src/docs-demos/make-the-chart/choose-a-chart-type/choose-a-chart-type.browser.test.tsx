import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { performStep } from '../../../demo/player/perform-step';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { preferReducedMotion } from '../../../demo/test/landing-demo';
import '../../../styles/global.css';
import ChooseAChartType from './ChooseAChartType';
import { CHOOSE_TYPE_ID, CHOOSE_TYPE_SCRIPT, CHOOSE_TYPE_TITLE } from './choose-a-chart-type';
import { NOTE } from './choose-a-chart-type-project';

beforeEach(() => page.viewport(1280, 900));
const CAPTIONS = CHOOSE_TYPE_SCRIPT.map(({ caption }) => caption);
const GROUP = `Walkthrough: ${CHOOSE_TYPE_TITLE}`;
function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('No Editor panel');
  const undo = panel.querySelector('[aria-label="Undo"]');
  const description = undo?.getAttribute('aria-describedby');
  // Read panel fields and the live chart summary from the rendered page.
  const chart = root.querySelector(
    'section[aria-label$="membership drive"], section[aria-label$="no notes"]',
  );
  return {
    undo: description ? document.getElementById(description)?.textContent : null,
    tab: panel.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
    fields: [...panel.querySelectorAll('button[aria-haspopup="listbox"]')].map((element) =>
      element.getAttribute('aria-label'),
    ),
    chosen: [...panel.querySelectorAll('[role="row"][aria-selected="true"]')].map((element) =>
      element.getAttribute('aria-label'),
    ),
    chart: chart?.getAttribute('aria-label'),
  };
}
function server() {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<ChooseAChartType />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
async function reset(root: Locator) {
  const undo = root.getByRole('button', { name: 'Undo', exact: true });
  while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
  await root.getByRole('tab', { name: 'Chart type', exact: true }).click();
  await root.getByRole('button', { name: /What do you want to show\?$/ }).click();
  await root.getByRole('option', { name: 'Anything', exact: true }).click();
  await root.getByRole('tab', { name: 'Refine', exact: true }).click();
}
async function chooseArea(root: Locator) {
  await reset(root);
  await root.getByRole('tab', { name: 'Chart type', exact: true }).click();
  await root
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Area', exact: true })
    .click();
}
async function mount({
  autoplay = false,
  label = CHOOSE_TYPE_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <>
      <ChooseAChartType autoplay={auto} label={label} timing={timing} script={script} />
    </>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    reset: () => reset(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    edit: () => chooseArea(root),
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
const areaState = () => ({
  undo: 'Change chart type to Area',
  tab: 'Chart type',
  fields: ['Date Labels', 'Trips Values', 'Pass Group by', 'Anything What do you want to show?'],
  chosen: ['Area', 'Area'],
  chart: `Area chart of Trips, ${NOTE}`,
});
describeDemo(demoEntry(CHOOSE_TYPE_ID), {
  script: CHOOSE_TYPE_SCRIPT,
  server,
  edited: areaState,
  render: mount,
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  act: async (step, root) => {
    if (step.kind !== 'scrollWithin') return false;
    await performStep(root.element() as HTMLElement, step, () => ({}), false, 'choose type').done;
    return true;
  },
});
describe('Choose a chart type', () => {
  it('uses core’s exact column Undo label and restores a note removed by switching axes', async () => {
    preferReducedMotion();
    const view = await mount();
    expect(view.read()).toEqual({
      undo: 'Show Members as values',
      tab: 'Chart type',
      fields: [
        'Date Labels',
        'Members Values',
        'Pass Group by',
        'Change over time What do you want to show?',
      ],
      chosen: ['Grouped column'],
      chart: `Grouped column chart of Members, ${NOTE}`,
    });
    await view.root.getByRole('row', { name: 'Grouped bar', exact: true }).click();
    expect(view.read()).toEqual({
      undo: 'Change chart type to Grouped bar',
      tab: 'Chart type',
      fields: [
        'Date Labels',
        'Members Values',
        'Pass Group by',
        'Change over time What do you want to show?',
      ],
      chosen: ['Grouped bar'],
      chart: 'Grouped bar chart of Members, no notes',
    });
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(view.read()).toEqual(server());
  });
  it('narrows suggestions without editing the chart, then commits a Values choice with real Undo', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    await view.root.getByRole('tab', { name: 'Chart type', exact: true }).click();
    const before = view.read();
    await view.root.getByRole('button', { name: /What do you want to show\?$/ }).click();
    await view.root.getByRole('option', { name: 'Relationship', exact: true }).click();
    expect(view.read()).toEqual({
      ...before,
      chosen: ['Line'],
      fields: [...before.fields.slice(0, -1), 'Relationship What do you want to show?'],
    });
    await expect
      .element(
        view.root.getByText('Choose one column. Changing it replaces the current value.', {
          exact: true,
        }),
      )
      .toBeVisible();
    await view.root.getByRole('button', { name: 'Trips Values', exact: true }).click();
    await view.root.getByRole('option', { name: 'Members', exact: true }).click();
    expect(view.read()).toEqual({
      ...before,
      undo: 'Show Members as values',
      chosen: ['Line'],
      fields: [
        'Date Labels',
        'Members Values',
        'Pass Group by',
        'Relationship What do you want to show?',
      ],
      chart: `Line chart of Members, ${NOTE}`,
    });
  });
});
