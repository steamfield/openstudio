import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry, playCalls } from '../../../demo';
import {
  type ChapterStill,
  chapterResult,
  STILLS_ATTRIBUTE,
} from '../../../demo/react/WalkthroughIsland';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { holdClock, playUntil, preferReducedMotion } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { demoContext, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import HighlightAndColor from './HighlightAndColor';
import {
  HIGHLIGHT_END_CALLS,
  HIGHLIGHT_END_UI,
  HIGHLIGHT_ID,
  HIGHLIGHT_SCRIPT,
  HIGHLIGHT_TITLE,
} from './highlight-and-color';
import { start, stillAlt } from './highlight-and-color-project';

beforeEach(() => page.viewport(1280, 900));
const GROUP = `Walkthrough: ${HIGHLIGHT_TITLE}`;
const CAPTIONS = HIGHLIGHT_SCRIPT.map(({ caption }) => caption);
const SERIES = ['Oil', 'Natural Gas', 'Coal', 'Renewables', 'Nuclear'];
const STILLS: ChapterStill[] = HIGHLIGHT_SCRIPT.map((_, chapter) => {
  const result = chapterResult(
    HIGHLIGHT_SCRIPT,
    { calls: HIGHLIGHT_END_CALLS, ui: HIGHLIGHT_END_UI },
    chapter,
  );
  const project = playCalls(
    start(),
    result.calls,
    demoContext('highlight', () => 1000),
  ).project;
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(staticSvg(project, { width, idPrefix: `w8-${chapter}-${width}` }))}`;
  return { chapter, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});

function read(root: Locator) {
  const panel = root.getByRole('group', { name: 'Editor', exact: true, includeHidden: true });
  const tab = panel
    .getByRole('tab', { includeHidden: true })
    .elements()
    .find((element) => element.getAttribute('aria-selected') === 'true')?.textContent;
  const colors = panel.getByRole('button', { name: /^Colors/, includeHidden: true }).query();
  const mode =
    panel
      .getByRole('radio', { includeHidden: true })
      .elements()
      .find((element) => (element as HTMLInputElement).checked)
      ?.getAttribute('value') ?? null;
  const palette =
    panel
      .getByRole('button', { name: /(^|\s)Palette$/, includeHidden: true })
      .query()
      ?.getAttribute('aria-label') ?? null;
  const selected = SERIES.filter(
    (name) =>
      panel
        .getByRole('group', { name: `${name} series`, exact: true, includeHidden: true })
        .query()
        ?.getAttribute('aria-current') === 'true',
  );
  const undo = panel
    .getByRole('button', { name: 'Undo', exact: true, includeHidden: true })
    .element()
    .getAttribute('aria-describedby');
  return {
    tab,
    open: colors?.getAttribute('aria-expanded') ?? null,
    mode,
    palette,
    selected,
    highlighted: panel
      .getByRole('checkbox', { includeHidden: true })
      .elements()
      .map((element) => [
        element.getAttribute('aria-label'),
        (element as HTMLInputElement).checked,
      ]),
    undo: undo ? document.getElementById(undo)?.textContent : null,
  };
}
type State = ReturnType<typeof read>;
function server(): State {
  const host = document.createElement('div');
  host.innerHTML = renderToString(<HighlightAndColor />);
  document.body.append(host);
  try {
    return read(page.getByRole('group', { name: GROUP, exact: true, includeHidden: true }).last());
  } finally {
    host.remove();
  }
}
const chartName = (root: Locator) => {
  const image = root.getByRole('img', { name: /^World energy mix/ }).element();
  return image.getAttribute('alt') ?? image.getAttribute('aria-label');
};
const STILL_FOR_UNDO: Record<string, string> = {
  'Nothing to undo': 'World energy mix by source, 2015 to 2022; theme palette',
  'Highlight Oil': 'World energy mix by source, 2015 to 2022; highlighting Oil',
  'Highlight 2 series': 'World energy mix by source, 2015 to 2022; highlighting Oil and Renewables',
  'Turn off highlight': 'World energy mix by source, 2015 to 2022; theme palette',
  'Use the Teals palette': 'World energy mix by source, 2015 to 2022; Teals palette',
};
async function mode(root: Locator, name: string) {
  await root
    .getByRole('radiogroup', { name: 'Color mode', exact: true })
    .getByText(name, { exact: true })
    .click();
}
async function mount({
  autoplay = false,
  label = HIGHLIGHT_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <HighlightAndColor autoplay={auto} label={label} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    read: () => read(root),
    unmount: rendered.unmount,
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    reset: async () => {
      await root.getByRole('tab', { name: 'Refine', exact: true }).click();
      const undo = root.getByRole('button', { name: 'Undo', exact: true });
      while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
      const clear = root.getByRole('button', { name: 'Clear the selection', exact: true });
      if (clear.query()) await clear.click();
      const colors = root.getByRole('button', { name: /^Colors/ });
      if (colors.element().getAttribute('aria-expanded') === 'false') await colors.click();
      await root.getByRole('tab', { name: 'Refine', exact: true }).click();
    },
    edit: async () => {
      await root.getByRole('tab', { name: 'Refine', exact: true }).click();
      const colors = root.getByRole('button', { name: /^Colors/ });
      if (colors.element().getAttribute('aria-expanded') === 'false') await colors.click();
      await mode(root, 'Series');
      await mode(root, 'Highlight');
    },
  };
}

describeDemo(demoEntry(HIGHLIGHT_ID), {
  script: HIGHLIGHT_SCRIPT,
  server,
  render: mount,
  edited: (state) => ({
    ...state,
    tab: 'Refine',
    open: 'true',
    mode: 'highlight',
    palette: null,
    highlighted: SERIES.map((name) => [`Highlight ${name}`, name === 'Oil']),
    undo: 'Highlight Oil',
  }),
  still: {
    read: (view) => chartName(view.root),
    fromState: (state) => STILL_FOR_UNDO[state.undo ?? ''],
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
});

describe('W8 highlight and color', () => {
  it('plays the real highlight and palette edits with core’s exact Undo labels', async () => {
    holdClock({ script: HIGHLIGHT_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    const labels: string[] = [];
    const record = () => {
      const label = view.read().undo;
      if (label && labels.at(-1) !== label) labels.push(label);
    };
    const watcher = new MutationObserver(record);
    watcher.observe(view.root.element(), { subtree: true, childList: true, characterData: true });
    onTestFinished(() => watcher.disconnect());
    record();
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    record();
    expect(labels).toEqual([
      'Use the Teals palette',
      'Nothing to undo',
      'Highlight Oil',
      'Highlight 2 series',
      'Turn off highlight',
      'Use the Teals palette',
    ]);
    expect(
      view.root
        .getByRole('textbox')
        .elements()
        .map((element) => (element as HTMLInputElement).value),
    ).toEqual(['#06b6d4', '#05a3be', '#0490a8', '#037d92', '#026a7c']);
    expect(view.read()).toEqual({
      tab: 'Refine',
      open: 'true',
      mode: 'normal',
      palette: 'Teals Palette',
      selected: ['Renewables'],
      highlighted: [],
      undo: 'Use the Teals palette',
    });
  });

  it('undoes Teals and restores the highlighted lines after a reader changes the palette', async () => {
    preferReducedMotion();
    const view = await mount();
    const undo = view.root.getByRole('button', { name: 'Undo', exact: true });
    await undo.click();
    await expect.element(undo).toHaveAccessibleDescription('Turn off highlight');
    await expect.poll(() => chartName(view.root)).toBe(STILL_FOR_UNDO['Turn off highlight']);
    expect(
      view.root
        .getByRole('textbox')
        .elements()
        .map((element) => (element as HTMLInputElement).value),
    ).toEqual(['#0a879e', '#8a5b16', '#2c55a2', '#85315f', '#2c764b']);
    await undo.click();
    await expect.element(undo).toHaveAccessibleDescription('Highlight 2 series');
    await expect.poll(() => chartName(view.root)).toBe(STILL_FOR_UNDO['Highlight 2 series']);
    expect(view.read()).toEqual({
      tab: 'Refine',
      open: 'true',
      mode: 'highlight',
      palette: null,
      selected: ['Renewables'],
      highlighted: SERIES.map((name) => [
        `Highlight ${name}`,
        ['Oil', 'Renewables'].includes(name),
      ]),
      undo: 'Highlight 2 series',
    });
    await view.root.getByRole('button', { name: 'Clear the selection', exact: true }).click();
    expect(view.read()).toEqual({
      tab: 'Refine',
      open: 'true',
      mode: 'highlight',
      palette: null,
      selected: [],
      highlighted: SERIES.map((name) => [
        `Highlight ${name}`,
        ['Oil', 'Renewables'].includes(name),
      ]),
      undo: 'Highlight 2 series',
    });
  });

  it('keeps Colors collapsible after takeover and redraws a reader’s highlight choice', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.seek(2);
    const colors = view.root.getByRole('button', { name: /^Colors/ });
    await colors.click();
    await expect.element(colors).toHaveAttribute('aria-expanded', 'false');
    await expect
      .element(view.root.getByRole('radiogroup', { name: 'Color mode' }))
      .not.toBeInTheDocument();
    await colors.click();
    await view.root
      .getByRole('group', { name: 'Oil series', exact: true })
      .getByText('Oil', { exact: true })
      .click();
    expect(view.read()).toEqual({
      tab: 'Refine',
      open: 'true',
      mode: 'highlight',
      palette: null,
      selected: [],
      highlighted: SERIES.map((name) => [`Highlight ${name}`, name === 'Renewables']),
      undo: 'Highlight Renewables',
    });
    await expect
      .poll(() => chartName(view.root))
      .toBe('World energy mix by source, 2015 to 2022; highlighting Renewables');
    await expect
      .element(view.root.getByRole('textbox', { name: 'Renewables color', exact: true }))
      .toHaveAttribute('aria-disabled', 'true');
  });

  it('leaves the unused tabs inert while Color mode keeps the editor’s framed radio controls', async () => {
    preferReducedMotion();
    const view = await mount();
    const before = view.read();
    for (const name of ['Chart type', 'Annotate', 'Layout']) {
      const tab = view.root.getByRole('tab', { name, exact: true });
      await expect.element(tab).toHaveAttribute('aria-disabled', 'true');
      await expect.element(tab).toHaveAttribute('title', 'Try this in the editor.');
      await tab.click({ force: true });
    }
    expect(view.read()).toEqual(before);
    await view.root
      .getByRole('radiogroup', { name: 'Color mode' })
      .getByText('Series', { exact: true })
      .click();
    await userEvent.keyboard('{ArrowRight}');
    await expect
      .element(view.root.getByRole('radio', { name: 'Highlight', exact: true }))
      .toBeChecked();
    await expect
      .element(view.root.getByRole('radio', { name: 'Series', exact: true }))
      .not.toBeChecked();
  });
});
