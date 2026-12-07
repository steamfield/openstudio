import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type ChapterStill, demoEntry, playCalls, STILLS_ATTRIBUTE } from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { holdClock, playUntil, preferReducedMotion } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { demoContext, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import UploadAFile from './UploadAFile';
import {
  UPLOAD_FILE_END_CALLS,
  UPLOAD_FILE_END_UI,
  UPLOAD_FILE_ID,
  UPLOAD_FILE_SCRIPT,
  UPLOAD_FILE_TITLE,
} from './upload-a-file';
import { start, stillAlt } from './upload-a-file-project';
import { OWN_FILE_NOTICE } from './use-upload-a-file';

beforeEach(() => page.viewport(1280, 900));
const GROUP = `Walkthrough: ${UPLOAD_FILE_TITLE}`;
const CAPTIONS = UPLOAD_FILE_SCRIPT.map(({ caption }) => caption);
const STILLS: ChapterStill[] = UPLOAD_FILE_SCRIPT.map((_, index) => {
  const result = chapterResult(
    UPLOAD_FILE_SCRIPT,
    { calls: UPLOAD_FILE_END_CALLS, ui: UPLOAD_FILE_END_UI },
    index,
  );
  const project =
    result.ui?.step === 'new'
      ? null
      : playCalls(start(), result.calls, demoContext('upload')).project;
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(project ? staticSvg(project, { width, idPrefix: `w3-${index}-${width}` }) : '<svg xmlns="http://www.w3.org/2000/svg"/>')}`;
  return { chapter: index, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});

type State = { controls: string[][]; rows: string[][]; notice: string | null; chart: string };
function read(root: Element): State {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('W3 has no Editor panel.');
  return {
    chart: root.querySelector('div[role="img"][aria-label]')?.getAttribute('aria-label') ?? '',
    controls: [...panel.querySelectorAll('h3, a, button, input, textarea')].map((element) => {
      const input =
        element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
          ? element
          : null;
      const name =
        element.getAttribute('aria-label') ??
        input?.labels?.[0]?.textContent ??
        element.textContent ??
        '';
      return [
        element.getAttribute('role') ?? element.tagName.toLowerCase(),
        name.trim(),
        input
          ? input instanceof HTMLInputElement && input.type === 'radio'
            ? input.checked
              ? 'checked'
              : ''
            : input.value
          : ([...panel.querySelectorAll('[id]')].find(
              (description) => description.id === element.getAttribute('aria-describedby'),
            )?.textContent ??
            element.getAttribute('aria-current') ??
            ''),
      ];
    }),
    rows: [...panel.querySelectorAll('tr')].map((row) =>
      [...row.children].map((cell) => cell.textContent ?? ''),
    ),
    notice: panel.querySelector('[role="alert"]')?.textContent ?? null,
  };
}
function server(): State {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<UploadAFile />);
  return read(root);
}
const chartName = (root: Locator) => {
  const img = root.getByRole('img', { name: /^(No chart yet|Line chart of trips)/ }).element();
  return img.getAttribute('aria-label') ?? img.getAttribute('alt');
};
async function importAsReader(root: Locator, sheet = '2024') {
  await root.getByRole('link', { name: 'New chart', exact: true }).click();
  await root.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await root
    .getByRole('radiogroup', { name: 'Sheet', exact: true })
    .getByText(sheet, { exact: true })
    .click();
  await root.getByRole('button', { name: 'Import sheet', exact: true }).click();
}
async function mount({
  autoplay = false,
  label = UPLOAD_FILE_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (autoplay: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <UploadAFile autoplay={autoplay} label={label} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    reset: async () => {
      await root.getByRole('link', { name: 'New chart', exact: true }).click();
      await root.getByRole('button', { name: 'Choose a file', exact: true }).click();
      await root.getByRole('button', { name: 'Cancel', exact: true }).click();
    },
    edit: () => importAsReader(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
const END_ALT = 'Line chart of trips by month: 2024-01, 160; 2024-02, 210; 2024-03, 280.';
const FIRST_ALT = 'Line chart of trips by month: 2023-01, 120; 2023-02, 150; 2023-03, 180.';
const AFTER_IMPORT: State = {
  chart: END_ALT,
  controls: [
    ['a', 'New chart', ''],
    ['a', 'Data', 'step'],
    ['a', 'Visualize', ''],
    ['button', 'Undo', 'Change chart type to Line'],
  ],
  rows: [
    ['Row', 'Month', 'Trips'],
    ['1', '2024-01', '160'],
    ['2', '2024-02', '210'],
    ['3', '2024-03', '280'],
  ],
  notice: null,
};

describeDemo(demoEntry(UPLOAD_FILE_ID), {
  script: UPLOAD_FILE_SCRIPT,
  server,
  edited: () => AFTER_IMPORT,
  render: mount,
  act: async (step, root) => {
    if (step.kind !== 'dropFile') return false;
    await root.getByRole('button', { name: 'Choose a file', exact: true }).click();
    return true;
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((element) => element.textContent ?? ''),
  still: {
    read: (view) => chartName(view.root),
    fromState: (state) => state.chart,
  },
});

describe('W3 upload a file', () => {
  it('plays the file handler, chooses the second sheet and shows every imported row with core’s Undo label', async () => {
    holdClock({ script: UPLOAD_FILE_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    await view.root.getByRole('link', { name: 'Data', exact: true }).click();
    expect(view.read()).toEqual(AFTER_IMPORT);
    await expect.element(view.root.getByText('3 rows, 2 columns', { exact: true })).toBeVisible();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Change chart type to Line');
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(view.read()).toEqual({
      ...AFTER_IMPORT,
      chart: 'No chart yet',
      controls: AFTER_IMPORT.controls.map((control) =>
        control[1] === 'Undo' ? ['button', 'Undo', 'Nothing to undo'] : control,
      ),
    });
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toBeDisabled();
  });

  it('imports the first sheet when you choose it, then starts fresh when you import the second', async () => {
    preferReducedMotion();
    const view = await mount();
    await importAsReader(view.root, '2023');
    expect(view.read()).toEqual({
      ...AFTER_IMPORT,
      chart: FIRST_ALT,
      rows: [
        ['Row', 'Month', 'Trips'],
        ['1', '2023-01', '120'],
        ['2', '2023-02', '150'],
        ['3', '2023-03', '180'],
      ],
    });
    await importAsReader(view.root);
    expect(view.read()).toEqual(AFTER_IMPORT);
    await expect.poll(() => chartName(view.root)).toBe(END_ALT);
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(() => chartName(view.root)).toBe('No chart yet');
  });

  it('cancelling the workbook leaves New chart ready for another choice', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    const before = view.read();
    await view.root.getByRole('button', { name: 'Choose a file', exact: true }).click();
    await expect
      .element(view.root.getByRole('dialog', { name: 'Which sheet?', exact: true }))
      .toBeVisible();
    await view.root.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(view.read()).toEqual(before);
    await expect.poll(() => chartName(view.root)).toBe('No chart yet');
  });
  it('declines a reader’s own file with a clear notice and leaves the import screen unchanged', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    const before = view.read();
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(['not a workbook'], 'own.xlsx', { type: 'application/octet-stream' }),
    );
    view.root
      .getByRole('heading', { name: 'Paste a table or drop a file', exact: true })
      .element()
      .dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
    await expect.element(view.root.getByRole('alert')).toHaveTextContent(OWN_FILE_NOTICE);
    expect(view.read()).toEqual({ ...before, notice: OWN_FILE_NOTICE });
  });
});
