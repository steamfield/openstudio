/**
 * W1 inside its walkthrough as a reader meets it: the demo contract, the
 * editor's Undo and Redo labels chapter by chapter, an ending that highlights
 * the series the title names, no download, a second chart made the way the
 * editor makes one, and the chart following the reader's own changes under
 * reduced motion.
 */
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry, playCalls } from '../../demo';
import {
  type ChapterStill,
  chapterResult,
  STILLS_ATTRIBUTE,
} from '../../demo/react/WalkthroughIsland';
import { type DemoRenderOptions, describeDemo } from '../../demo/test/describe-demo';
import { holdClock, playUntil, preferReducedMotion } from '../../demo/test/landing-demo';
import { FAST_TIMING } from '../../demo/test/timing';
import { demoContext, staticSvg } from '../../lib/studio-demo';
import '../../styles/global.css';
import FirstChart from './FirstChart';
import {
  FIRST_CHART_CHART_TITLE,
  FIRST_CHART_END_CALLS,
  FIRST_CHART_END_UI,
  FIRST_CHART_ID,
  FIRST_CHART_SCRIPT,
  FIRST_CHART_TITLE,
  FIRST_CHART_TSV,
  PASS_TYPES,
} from './first-chart';
import { start, stillAlt } from './first-chart-project';
import { inEditor, uiFromCheckpoint } from './first-chart-ui';

// A docs walkthrough is read on a laptop; below 640px a seek shows the chapter's result
// instead (WalkthroughIsland.browser.test.tsx covers the phone).
beforeEach(() => page.viewport(1280, 900));

const ENTRY = demoEntry(FIRST_CHART_ID);
const CAPTIONS = FIRST_CHART_SCRIPT.map(({ caption }) => caption);
const GROUP = `Walkthrough: ${FIRST_CHART_TITLE}`;
const DEFAULT_TITLE = 'What does your data show?';

/**
 * The chapter stills Walkthrough.astro lists, drawn in the browser as data
 * URLs: each chapter's result, "No chart yet" before Create chart, named as
 * W1's own still is.
 */
const STILLS: ChapterStill[] = FIRST_CHART_SCRIPT.map((_, chapter) => {
  const result = chapterResult(
    FIRST_CHART_SCRIPT,
    { calls: FIRST_CHART_END_CALLS, ui: FIRST_CHART_END_UI },
    chapter,
  );
  const project = inEditor(uiFromCheckpoint(result.ui).screen)
    ? playCalls(
        start(),
        result.calls,
        demoContext('first-chart', () => 1000),
      ).project
    : null;
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(
      project
        ? staticSvg(project, { width, idPrefix: `w1-${chapter}-${width}` })
        : '<svg xmlns="http://www.w3.org/2000/svg"/>',
    )}`;
  return { chapter, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});

/** One control as a reader meets it: its role, accessible name and visible state. */
type Control = [role: string, name: string, state: string];
type W1State = Control[];

function nameOf(element: HTMLElement): string {
  const labelled =
    element.getAttribute('aria-label') ??
    (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      ? element.labels?.[0]?.textContent
      : null);
  return (labelled ?? element.textContent ?? '').trim();
}

function stateOf(element: HTMLElement): string {
  // The editor's Undo names the change in its description, not its name.
  const described = element.getAttribute('aria-describedby');
  if (described) return document.getElementById(described)?.textContent ?? '';
  if (element instanceof HTMLInputElement && ['radio', 'checkbox'].includes(element.type))
    return element.checked ? 'checked' : '';
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)
    return element.value;
  return ['aria-current', 'aria-selected', 'aria-expanded']
    .map((attribute) => element.getAttribute(attribute) ?? '')
    .join(' ')
    .trim();
}

/** Every heading and control in the editor panel, in order, with Undo's text. */
function read(root: Element): W1State {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!(panel instanceof HTMLElement)) throw new TypeError('W1 has no Editor panel.');
  return [...panel.querySelectorAll<HTMLElement>('h3, a[href], button, input, textarea')].map(
    (element) => [
      element.getAttribute('role') ?? element.tagName.toLowerCase(),
      nameOf(element),
      stateOf(element),
    ],
  );
}

function server(): W1State {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<FirstChart />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}

/** The chart's name as a reader gets it: the build still's alt, or W1's own still's label. */
function chartName(root: Locator): string | null {
  const image = root.getByRole('img', { name: /^(No chart yet|Line chart titled)/ }).element();
  return image.getAttribute('aria-label') ?? image.getAttribute('alt');
}

/** What the editor's Undo describes: the change it takes back, or "Nothing to undo"; undefined off the editor's steps. */
const undoOf = (state: W1State) => state.find(([, name]) => name === 'Undo')?.[2];
/** What the editor's Redo describes: the change it puts back, or "Nothing to redo"; undefined off the editor's steps. */
const redoOf = (state: W1State) => state.find(([, name]) => name === 'Redo')?.[2];
const HIGHLIGHT_STUDENT = `Line chart titled “${FIRST_CHART_CHART_TITLE}”, highlighting Student pass`;

/** The still each Undo description belongs with: the history it names is the chart the still draws. */
const STILL_FOR_UNDO: Record<string, string> = {
  '': 'No chart yet',
  'Nothing to undo': 'No chart yet',
  'Change chart type to Line': `Line chart titled “${DEFAULT_TITLE}”`,
  [`Set the title to “${FIRST_CHART_CHART_TITLE}”`]: `Line chart titled “${FIRST_CHART_CHART_TITLE}”`,
  'Highlight 2 series': `Line chart titled “${FIRST_CHART_CHART_TITLE}”, highlighting Monthly pass and Student pass`,
  'Highlight Monthly pass': `Line chart titled “${FIRST_CHART_CHART_TITLE}”, highlighting Monthly pass`,
  'Highlight Student pass': HIGHLIGHT_STUDENT,
};

/** What the panel shows after a reader creates the chart: the Data step, its Undo and Redo. */
const AFTER_CREATE: W1State = [
  ['a', 'OpenStudio', ''],
  ['a', 'Data', 'step'],
  ['a', 'Visualize', ''],
  ['a', 'Publish', ''],
  ['button', 'Undo', 'Change chart type to Line'],
  ['button', 'Redo', 'Nothing to redo'],
];

async function createAsReader(root: Locator) {
  const newChart = root.getByRole('link', { name: 'New chart', exact: true });
  if (newChart.query()) await newChart.click();
  await userEvent.fill(root.getByRole('textbox', { name: 'Your data' }), FIRST_CHART_TSV);
  await root.getByRole('button', { name: 'Create chart', exact: true }).click();
}

/** Back to the script's start the way a reader gets there: undo everything, clear the box, return to the list. */
async function resetAsReader(root: Locator) {
  const undo = root.getByRole('button', { name: 'Undo', exact: true });
  while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
  const brand = root.getByRole('link', { name: 'OpenStudio', exact: true });
  if (brand.query()) await brand.click();
  await root.getByRole('link', { name: 'New chart', exact: true }).click();
  await userEvent.fill(root.getByRole('textbox', { name: 'Your data' }), '');
  await brand.click();
}

async function mount({
  autoplay = false,
  label = FIRST_CHART_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  // Every W1 shares the group's name, so a view is the one rendered after those already there.
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const inWrapper = (autoplayed: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <FirstChart autoplay={autoplayed} label={label} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(inWrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    reset: () => resetAsReader(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    edit: () => createAsReader(root),
    rebuild: () => rendered.rerender(inWrapper(!autoplay)),
  };
}

describeDemo(ENTRY, {
  script: FIRST_CHART_SCRIPT,
  server,
  edited: () => AFTER_CREATE,
  act: async (step, root) => {
    if (step.kind !== 'paste') return false;
    await userEvent.fill(root.getByRole('textbox', { name: 'Your data' }), step.text);
    return true;
  },
  still: {
    read: (view) => chartName(view.root),
    fromState: (state) => STILL_FOR_UNDO[undoOf(state) ?? ''],
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  render: mount,
});

describe('W1 make your first chart', () => {
  it('a full play shows each chapter’s change on Undo and Redo, in order, as the editor names them', async () => {
    holdClock({ script: FIRST_CHART_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    const labels: [undo: string, redo: string][] = [];
    const recordHistory = () => {
      const state = view.read();
      const undo = undoOf(state);
      const redo = redoOf(state);
      const last = labels.at(-1);
      if (undo !== undefined && redo !== undefined && (undo !== last?.[0] || redo !== last?.[1]))
        labels.push([undo, redo]);
    };
    const watcher = new MutationObserver(recordHistory);
    watcher.observe(view.root.element(), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    onTestFinished(() => watcher.disconnect());
    recordHistory();
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    recordHistory();
    // Chapter 3 picks Line, 4 sets the title, 5 highlights the first series, ticks
    // the story's and unticks the first, 6 undoes the untick and redoes it; 1, 2
    // and 7 change nothing. Off the editor's steps (the chart list, New chart)
    // there is no Undo or Redo.
    const nothing = 'Nothing to redo';
    expect(labels).toEqual([
      ['Highlight Student pass', nothing],
      ['Change chart type to Line', nothing],
      [`Set the title to “${FIRST_CHART_CHART_TITLE}”`, nothing],
      ['Highlight Monthly pass', nothing],
      ['Highlight 2 series', nothing],
      ['Highlight Student pass', nothing],
      ['Highlight 2 series', 'Highlight Student pass'],
      ['Highlight Student pass', nothing],
    ]);
    // Visualize remembers Refine, where Colors shows what the chart highlights.
    await view.root.getByRole('link', { name: 'Visualize', exact: true }).click();
    const tick = (series: string) =>
      view.root.getByRole('checkbox', { name: `Highlight ${series}`, exact: true });
    for (const series of PASS_TYPES) {
      if (series === 'Student pass') await expect.element(tick(series)).toBeChecked();
      else await expect.element(tick(series)).not.toBeChecked();
    }
  });

  it('before Play, the page shows the chart highlighting the series its title names', async () => {
    preferReducedMotion();
    const view = await mount();
    await expect.poll(() => chartName(view.root)).toBe(HIGHLIGHT_STUDENT);
    const undo = view.root.getByRole('button', { name: 'Undo', exact: true });
    const redo = view.root.getByRole('button', { name: 'Redo', exact: true });
    await expect.element(undo).toHaveAccessibleDescription('Highlight Student pass');
    await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
    await expect.element(redo).toBeDisabled();
    await undo.hover();
    await expect
      .element(view.root.getByText('Undo: highlight Student pass', { exact: true }))
      .toBeVisible();
  });

  it('plays chapter 7 to its end without starting a download', async () => {
    holdClock({ script: FIRST_CHART_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    await view.seek(6);
    const downloads: string[] = [];
    const recordDownload = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[download]') : null;
      if (anchor) downloads.push(anchor.getAttribute('download') ?? '');
    };
    const blobs = vi.spyOn(URL, 'createObjectURL');
    document.addEventListener('click', recordDownload, true);
    onTestFinished(() => {
      blobs.mockRestore();
      document.removeEventListener('click', recordDownload, true);
    });
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    expect({ downloads, blobs: blobs.mock.calls.length, state: view.read() }).toEqual({
      downloads: [],
      blobs: 0,
      state: server(),
    });
  });

  it('a reader pressing Export image downloads nothing either', async () => {
    preferReducedMotion();
    const view = await mount();
    const blobs = vi.spyOn(URL, 'createObjectURL');
    onTestFinished(() => blobs.mockRestore());
    const before = view.read();
    await view.root.getByRole('button', { name: 'Export image', exact: true }).click();
    expect({ blobs: blobs.mock.calls.length, state: view.read() }).toEqual({
      blobs: 0,
      state: before,
    });
  });

  it('Create chart on a reader’s own table says the demo charts its sample', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.seek(1);
    await userEvent.fill(view.root.getByRole('textbox', { name: 'Your data' }), 'a,b\nx,1');
    await view.root.getByRole('button', { name: 'Create chart', exact: true }).click();
    await expect
      .element(
        view.root.getByText('This demo charts its sample table. Try your own data in the editor.', {
          exact: true,
        }),
      )
      .toBeVisible();
    expect(undoOf(view.read())).toBe(undefined);
  });

  it('Create chart after New chart makes a new chart with its own history, as the editor does', async () => {
    preferReducedMotion();
    const view = await mount();
    const undo = view.root.getByRole('button', { name: 'Undo', exact: true });
    await expect.element(undo).toHaveAccessibleDescription('Highlight Student pass');
    await view.root.getByRole('link', { name: 'OpenStudio', exact: true }).click();
    await createAsReader(view.root);
    await expect.element(undo).toHaveAccessibleDescription('Change chart type to Line');
    await undo.hover();
    await expect
      .element(view.root.getByText('Undo: change chart type to Line', { exact: true }))
      .toBeVisible();
    await view.root.getByRole('link', { name: 'Visualize', exact: true }).click();
    await expect
      .element(view.root.getByRole('tab', { name: 'Refine', exact: true }))
      .toHaveAttribute('aria-selected', 'true');
    await view.root.getByRole('tab', { name: 'Annotate', exact: true }).click();
    await expect
      .element(view.root.getByRole('textbox', { name: 'Title', exact: true }))
      .toHaveValue(DEFAULT_TITLE);
    await undo.click();
    await expect.element(undo).toHaveAccessibleDescription('Nothing to undo');
    await expect.element(undo).toBeDisabled();
  });

  it('under reduced motion the chart follows the reader’s own Create chart, Highlight, Undo and Redo', async () => {
    preferReducedMotion();
    const view = await mount();
    const chart = () => chartName(view.root);
    // Chapter 2's result: the sample pasted on New chart, no chart yet.
    await view.seek(1);
    await expect.poll(chart).toBe('No chart yet');
    await view.root.getByRole('button', { name: 'Create chart', exact: true }).click();
    await expect.poll(chart).toBe(`Line chart titled “${DEFAULT_TITLE}”`);
    await view.root.getByRole('link', { name: 'Visualize', exact: true }).click();
    await view.root
      .getByRole('radiogroup', { name: 'Color mode' })
      .getByText('Highlight', { exact: true })
      .click();
    await expect
      .poll(chart)
      .toBe(`Line chart titled “${DEFAULT_TITLE}”, highlighting Monthly pass`);
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(chart).toBe(`Line chart titled “${DEFAULT_TITLE}”`);
    const redo = view.root.getByRole('button', { name: 'Redo', exact: true });
    await expect.element(redo).toHaveAccessibleDescription('Highlight Monthly pass');
    await redo.hover();
    await expect
      .element(view.root.getByText('Redo: highlight Monthly pass', { exact: true }))
      .toBeVisible();
    await redo.click();
    await expect
      .poll(chart)
      .toBe(`Line chart titled “${DEFAULT_TITLE}”, highlighting Monthly pass`);
    await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
    await expect.element(redo).toBeDisabled();
  });

  it('typing in the Title field leaves nothing to redo, as the editor records it live', async () => {
    preferReducedMotion();
    const view = await mount();
    const undo = view.root.getByRole('button', { name: 'Undo', exact: true });
    const redo = view.root.getByRole('button', { name: 'Redo', exact: true });
    await undo.click();
    await expect.element(redo).toHaveAccessibleDescription('Highlight Student pass');
    await expect.element(redo).toBeEnabled();
    await view.root.getByRole('link', { name: 'Visualize', exact: true }).click();
    await view.root.getByRole('tab', { name: 'Annotate', exact: true }).click();
    await userEvent.type(view.root.getByRole('textbox', { name: 'Title', exact: true }), '!');
    await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
    await expect.element(redo).toBeDisabled();
  });

  it('a new change after Undo clears Redo and the chart shows the new highlight', async () => {
    preferReducedMotion();
    const view = await mount();
    const chart = () => chartName(view.root);
    await view.seek(1);
    await view.root.getByRole('button', { name: 'Create chart', exact: true }).click();
    await view.root.getByRole('link', { name: 'Visualize', exact: true }).click();
    await view.root
      .getByRole('radiogroup', { name: 'Color mode' })
      .getByText('Highlight', { exact: true })
      .click();
    await expect
      .poll(chart)
      .toBe(`Line chart titled “${DEFAULT_TITLE}”, highlighting Monthly pass`);
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    const redo = view.root.getByRole('button', { name: 'Redo', exact: true });
    await expect.element(redo).toHaveAccessibleDescription('Highlight Monthly pass');
    await expect.poll(chart).toBe(`Line chart titled “${DEFAULT_TITLE}”`);
    await view.root
      .getByRole('radiogroup', { name: 'Color mode' })
      .getByText('Highlight', { exact: true })
      .click();
    await view.root
      .getByRole('tabpanel', { name: 'Refine' })
      .getByText('Annual pass', { exact: true })
      .click();
    await expect
      .poll(chart)
      .toBe(`Line chart titled “${DEFAULT_TITLE}”, highlighting Monthly pass and Annual pass`);
    await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
    await expect.element(redo).toBeDisabled();
  });

  it('seeking to an earlier chapter after Undo leaves nothing to redo and the chapter’s own state', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.seek(3);
    const checkpoint = view.read();
    await view.seek(6);
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    const redo = view.root.getByRole('button', { name: 'Redo', exact: true });
    await expect.element(redo).toHaveAccessibleDescription('Highlight Student pass');
    await view.seek(3);
    await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
    await expect.element(redo).toBeDisabled();
    expect(view.read()).toEqual(checkpoint);
  });
});
