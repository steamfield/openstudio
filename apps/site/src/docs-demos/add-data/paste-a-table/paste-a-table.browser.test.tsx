import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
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
import { staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import PasteATable from './PasteATable';
import {
  CHART_TITLE,
  PASTE_TABLE_END_CALLS,
  PASTE_TABLE_END_UI,
  PASTE_TABLE_ID,
  PASTE_TABLE_SCRIPT,
  PASTE_TABLE_TSV,
} from './paste-a-table';
import { context, start, stillAlt } from './paste-a-table-project';

beforeEach(() => page.viewport(1280, 900));
const GROUP = 'Walkthrough: Paste a table';
const CAPTIONS = PASTE_TABLE_SCRIPT.map(({ caption }) => caption);
const END = { calls: PASTE_TABLE_END_CALLS, ui: PASTE_TABLE_END_UI };
const STILLS: ChapterStill[] = PASTE_TABLE_SCRIPT.map((_, chapter) => {
  const project = playCalls(
    start(),
    chapterResult(PASTE_TABLE_SCRIPT, END, chapter).calls,
    context(),
  ).project;
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(staticSvg(project, { width, idPrefix: `w2-${chapter}-${width}` }))}`;
  return { chapter, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});

type State = { controls: string[][]; rows: string[][] };
function read(root: Element): State {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('W2 has no Editor panel.');
  return {
    controls: [
      ...panel.querySelectorAll<HTMLElement>(
        'h4, h3, a[href], button, textarea, legend, [role="alert"]',
      ),
    ].map((element) => {
      const description = element.getAttribute('aria-describedby');
      return [
        element.getAttribute('role') ?? element.tagName.toLowerCase(),
        element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '',
        element instanceof HTMLTextAreaElement
          ? element.value
          : description
            ? (document.getElementById(description)?.textContent ?? '')
            : ['aria-current', 'aria-expanded', 'aria-selected']
                .map((key) => element.getAttribute(key) ?? '')
                .join(' ')
                .trim(),
      ];
    }),
    rows: [...panel.querySelectorAll('tr')].map((row) =>
      [...row.querySelectorAll('th, td')].map((cell) => cell.textContent ?? ''),
    ),
  };
}
function server(): State {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<PasteATable />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
const undo = (root: Locator) => root.getByRole('button', { name: 'Undo', exact: true });
async function mount({
  autoplay = false,
  label = PASTE_TABLE_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <PasteATable autoplay={auto} label={label} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
    edit: async () => {
      await root.getByRole('link', { name: 'Data', exact: true }).click();
      const dialog = root.getByRole('dialog', { name: 'Start with your data' });
      if (!dialog.query())
        await root.getByRole('button', { name: 'Import data', exact: true }).click();
      await root.getByRole('textbox', { name: 'Or paste data' }).fill(PASTE_TABLE_TSV);
      await root
        .getByRole('button', { name: 'Start a new chart Import action', exact: true })
        .click();
      await root
        .getByRole('option', { name: 'Replace data · keep this design', exact: true })
        .click();
      await root
        .getByRole('button', { name: 'Choose replacement column Trips', exact: true })
        .click();
      await root.getByRole('option', { name: 'Rides', exact: true }).click();
      await root.getByRole('button', { name: 'Preview your data', exact: true }).click();
    },
    reset: async () => {
      await undo(root).click();
      await root.getByRole('link', { name: 'Data', exact: true }).click();
    },
  };
}
const OLD_ALT = `Line chart titled “${CHART_TITLE}”, highlighting Student pass, 2023-01, 2023-02, 2023-03`;
const NEW_ALT = `Line chart titled “${CHART_TITLE}”, highlighting Student pass, 2024-01, 2024-02, 2024-03`;

describeDemo(demoEntry(PASTE_TABLE_ID), {
  script: PASTE_TABLE_SCRIPT,
  server,
  render: mount,
  edited: () => ({
    controls: [
      ['a', 'Data', 'step'],
      ['a', 'Visualize', ''],
      ['button', 'Undo', 'Replace data'],
      ['button', 'Import data', ''],
    ],
    rows: NEW_ROWS,
  }),
  act: async (step, root) => {
    if (step.kind !== 'paste') return false;
    await userEvent.fill(root.getByRole('textbox', { name: 'Or paste data' }), step.text);
    return true;
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  still: {
    read: (view) => {
      const image = view.root.getByRole('img', { name: /^Line chart titled/ }).element();
      return image.getAttribute('aria-label') ?? image.getAttribute('alt');
    },
    fromState: (state) =>
      state.controls.find((control) => control[1] === 'Undo')?.[2] === 'Replace data'
        ? NEW_ALT
        : OLD_ALT,
  },
});

const OLD_ROWS = [
  ['Month', 'Pass', 'Trips'],
  ['2023-01', 'Monthly pass', '20'],
  ['2023-01', 'Student pass', '40'],
  ['2023-02', 'Monthly pass', '25'],
  ['2023-02', 'Student pass', '70'],
  ['2023-03', 'Monthly pass', '30'],
  ['2023-03', 'Student pass', '100'],
];
const NEW_ROWS = [
  ['Month', 'Pass', 'Trips'],
  ['2024-01', 'Monthly pass', '30'],
  ['2024-01', 'Student pass', '50'],
  ['2024-02', 'Monthly pass', '35'],
  ['2024-02', 'Student pass', '90'],
  ['2024-03', 'Monthly pass', '40'],
  ['2024-03', 'Student pass', '140'],
];

describe('W2 replacement data', () => {
  it('replaces every row, retains the title and highlight, and undoes the replacement as one step', async () => {
    holdClock({ script: PASTE_TABLE_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    await expect.element(undo(view.root)).toHaveAccessibleDescription('Replace data');
    await view.root.getByRole('link', { name: 'Data', exact: true }).click();
    expect(view.read().rows).toEqual(NEW_ROWS);
    await undo(view.root).click();
    expect(view.read().rows).toEqual(OLD_ROWS);
    await expect.element(undo(view.root)).toHaveAccessibleDescription('Nothing to undo');
    await expect.element(undo(view.root)).toBeDisabled();
  });

  it('shows the preserved design with the old and new rows under reduced motion', async () => {
    preferReducedMotion();
    const view = await mount();
    await expect.element(view.root.getByRole('img', { name: NEW_ALT, exact: true })).toBeVisible();
    await undo(view.root).click();
    await expect.element(view.root.getByRole('img', { name: OLD_ALT, exact: true })).toBeVisible();
  });

  it('keeps malformed input and its exact refusal in the dialog without changing any rows', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.seek(0);
    const before = view.read().rows;
    const text = 'Month,Month\n2024-01,30';
    await view.root.getByRole('textbox', { name: 'Or paste data' }).fill(text);
    await view.root.getByRole('button', { name: 'Preview your data' }).click();
    await expect
      .element(view.root.getByRole('alert'))
      .toHaveTextContent('Give every column a unique, nonempty heading.');
    await expect
      .element(view.root.getByRole('textbox', { name: 'Or paste data' }))
      .toHaveValue(text);
    expect(view.read().rows).toEqual(before);
    await expect.element(undo(view.root)).toHaveAccessibleDescription('Nothing to undo');
  });

  it('replaces a reader’s own valid table through the same matching controls', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.seek(3);
    await view.root
      .getByRole('textbox', { name: 'Or paste data' })
      .fill(PASTE_TABLE_TSV.replace('140', '155'));
    await view.root.getByRole('button', { name: 'Preview your data' }).click();
    expect(view.read().rows).toEqual([
      ...NEW_ROWS.slice(0, -1),
      ['2024-03', 'Student pass', '155'],
    ]);
    await expect.element(undo(view.root)).toHaveAccessibleDescription('Replace data');
  });
});
