import { renderToString } from 'react-dom/server';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../demo';
import { type DemoRenderOptions, describeDemo } from '../../demo/test/describe-demo';
import { holdClock, playUntil, preferReducedMotion } from '../../demo/test/landing-demo';
import { FAST_TIMING } from '../../demo/test/timing';
import '../../styles/global.css';
import FirstChart from './FirstChart';
import {
  FIRST_CHART_CHART_TITLE,
  FIRST_CHART_ID,
  FIRST_CHART_SCRIPT,
  FIRST_CHART_TSV,
} from './first-chart';

const ENTRY = demoEntry(FIRST_CHART_ID);
const CAPTIONS = FIRST_CHART_SCRIPT.map(({ caption }) => caption);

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

const undoOf = (state: W1State) =>
  state.find(([, name]) => /^(Undo:|Nothing to undo)/.test(name))?.[1];

/** The still each Undo label belongs with: the history it names is the chart the still draws. */
const STILL_FOR_UNDO: Record<string, string> = {
  'Nothing to undo yet': 'No chart yet',
  'Undo: Change chart type to Line': 'Line chart titled “What does your data show?”',
  [`Undo: Set the title to “${FIRST_CHART_CHART_TITLE}”`]: `Line chart titled “${FIRST_CHART_CHART_TITLE}”`,
  'Undo: Highlight 2 series': `Line chart titled “${FIRST_CHART_CHART_TITLE}”, highlighting Monthly pass and Student pass`,
  'Undo: Highlight Monthly pass': `Line chart titled “${FIRST_CHART_CHART_TITLE}”, highlighting Monthly pass`,
};

/** What the panel shows after a reader creates the chart: the Data step and its Undo. */
const AFTER_CREATE: W1State = [
  ['a', 'OpenStudio', ''],
  ['a', 'Data', 'page'],
  ['a', 'Visualize', ''],
  ['a', 'Publish', ''],
  ['button', 'Undo: Change chart type to Line', ''],
];

async function createAsReader(root: Locator) {
  const newChart = root.getByRole('link', { name: 'New chart', exact: true });
  if (newChart.query()) await newChart.click();
  await userEvent.fill(root.getByRole('textbox', { name: 'Your data' }), FIRST_CHART_TSV);
  await root.getByRole('button', { name: 'Create chart', exact: true }).click();
}

/** Back to the script's start the way a reader gets there: undo everything, clear the box, return to the list. */
async function resetAsReader(root: Locator) {
  const undo = root.getByRole('button', { name: /^(Undo:|Nothing to undo)/ });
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
  const rendered = await render(
    <FirstChart autoplay={autoplay} label={label} timing={timing} script={script} />,
  );
  const root = page.getByRole('region', { name: label, exact: true });
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    reset: () => resetAsReader(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    edit: () => createAsReader(root),
    rebuild: () =>
      rendered.rerender(<FirstChart autoplay={!autoplay} label={label} timing={timing} />),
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
    read: (view) =>
      view.root
        .getByRole('img', { name: /^(No chart yet|Line chart titled)/ })
        .element()
        .getAttribute('aria-label'),
    fromState: (state) => STILL_FOR_UNDO[undoOf(state) ?? ''],
  },
  captions: (view) =>
    view.root
      .getByRole('navigation', { name: `${FIRST_CHART_ID} chapters` })
      .getByRole('list')
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  render: mount,
});

describe('W1 make your first chart', () => {
  it('a full play shows each chapter’s change on Undo, in order, as the editor names it', async () => {
    holdClock({ script: FIRST_CHART_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    const labels: string[] = [];
    const recordUndo = () => {
      const label = undoOf(view.read());
      if (label && label !== labels.at(-1)) labels.push(label);
    };
    const watcher = new MutationObserver(recordUndo);
    watcher.observe(view.root.element(), { subtree: true, childList: true, characterData: true });
    onTestFinished(() => watcher.disconnect());
    recordUndo();
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    recordUndo();
    // Chapter 3 picks Line, 4 sets the title, 5 highlights the first series then
    // the story's, 6 takes back only the tick; 1, 2 and 7 change nothing.
    expect(labels).toEqual([
      'Undo: Highlight Monthly pass',
      'Nothing to undo yet',
      'Undo: Change chart type to Line',
      `Undo: Set the title to “${FIRST_CHART_CHART_TITLE}”`,
      'Undo: Highlight Monthly pass',
      'Undo: Highlight 2 series',
      'Undo: Highlight Monthly pass',
    ]);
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
      .element(view.root.getByRole('status'))
      .toHaveTextContent('This demo charts its sample table. Try your own data in the editor.');
    expect(undoOf(view.read())).toBe('Nothing to undo yet');
  });
});
