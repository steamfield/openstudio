import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type ChapterStill, demoEntry, playCalls, STILLS_ATTRIBUTE } from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { holdClock, playUntil, preferReducedMotion } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { demoContext, runOperation, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import FindPublicData from './FindPublicData';
import {
  FIND_PUBLIC_DATA_END_CALLS,
  FIND_PUBLIC_DATA_END_UI,
  FIND_PUBLIC_DATA_ID,
  FIND_PUBLIC_DATA_SCRIPT,
  FIND_PUBLIC_DATA_TITLE,
  IMPORT,
} from './find-public-data';
import { SAMPLE_NOTICE } from './find-public-data-panels';
import { start, stillAlt } from './find-public-data-project';
import { DATASET, PROPOSAL, QUERY, REQUEST, RESULT, RETRIEVED_AT } from './fixture';

beforeEach(() => page.viewport(1280, 900));
const GROUP = `Walkthrough: ${FIND_PUBLIC_DATA_TITLE}`;
const CAPTIONS = FIND_PUBLIC_DATA_SCRIPT.map(({ caption }) => caption);
const STILLS: ChapterStill[] = FIND_PUBLIC_DATA_SCRIPT.map((_, chapter) => {
  const { calls } = chapterResult(
    FIND_PUBLIC_DATA_SCRIPT,
    { calls: FIND_PUBLIC_DATA_END_CALLS, ui: FIND_PUBLIC_DATA_END_UI },
    chapter,
  );
  const project = calls.length ? playCalls(start(), calls, demoContext('w4')).project : null;
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(project ? staticSvg(project, { width }) : '<svg xmlns="http://www.w3.org/2000/svg"/>')}`;
  return { chapter, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});
/** Read the entire visible panel, values and operation label, independent of generated ids. */
function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('W4 has no Editor panel.');
  return {
    text: panel.textContent,
    values: [
      ...panel.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'),
    ].map((element) => [
      element.getAttribute('aria-label') ?? element.labels?.[0]?.textContent,
      element.value,
    ]),
    undo:
      [...panel.querySelectorAll('[id]')].find(
        (element) =>
          element.id ===
          panel.querySelector('button[aria-label="Undo"]')?.getAttribute('aria-describedby'),
      )?.textContent ?? null,
  };
}
type State = ReturnType<typeof read>;
function server(): State {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<FindPublicData />);
  return read(root);
}
async function reset(root: Locator) {
  // Start a fresh search through the panel's New chart link.
  await root.getByRole('link', { name: 'New chart', exact: true }).click();
  await root.getByRole('textbox', { name: 'Search public data', exact: true }).fill('');
}
async function edit(root: Locator) {
  await reset(root);
  await root
    .getByRole('textbox', { name: 'Search public data', exact: true })
    .fill('another question');
}
function edited(): State {
  return {
    text: 'New chartPublic dataSearch public dataSearchYour search is sent to OpenData.Recorded example. Nothing is sent from this page.',
    values: [['Search public data', 'another question']],
    undo: null,
  };
}
async function mount({
  autoplay = false,
  label = FIND_PUBLIC_DATA_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const island = (play: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <FindPublicData autoplay={play} label={label} timing={timing} script={script} />
    </div>
  );
  const view = await render(island(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    unmount: view.unmount,
    read: () => read(root.element()),
    reset: () => reset(root),
    edit: () => edit(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    rebuild: () => view.rerender(island(!autoplay)),
  };
}
describeDemo(demoEntry(FIND_PUBLIC_DATA_ID), {
  script: FIND_PUBLIC_DATA_SCRIPT,
  server,
  edited,
  render: mount,
  still: {
    read: (view) => {
      const image = view.root
        .getByRole('img', { name: /^(No chart yet|Global Electricity Generation)$/ })
        .element();
      return image.getAttribute('aria-label') ?? image.getAttribute('alt');
    },
    fromState: (state) => (state.undo === 'Use OpenData data' ? DATASET.name : 'No chart yet'),
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((element) => element.textContent ?? ''),
});

describe('Find public data', () => {
  it('imports the recorded rows with core’s Undo label and Undo restores the empty table', async () => {
    preferReducedMotion();
    const view = await mount();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toBeEnabled();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Use OpenData data');
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toBeDisabled();
    await expect
      .element(view.root.getByRole('img', { name: 'No chart yet', exact: true }))
      .toBeInTheDocument();
    const use = view.root.getByRole('button', { name: 'Use this data', exact: true });
    await use.click();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toBeEnabled();
    expect(view.read()).toEqual(server());
    const imported = runOperation(start(), IMPORT, demoContext('check-recording'));
    if (!imported.ok) throw new Error(imported.message);
    expect({
      label: imported.label,
      rows: imported.project.source.map((row) => RESULT.columns.map((column) => row[column])),
      origin: imported.project.dataOrigin,
      source: imported.project.spec.chrome?.source,
    }).toEqual({
      label: 'Use OpenData data',
      rows: RESULT.rows,
      origin: {
        kind: 'opendata',
        title: PROPOSAL.title,
        datasets: [DATASET.ref],
        sql: PROPOSAL.sql,
        params: [],
        retrievedAt: RETRIEVED_AT,
        url: DATASET.pageUrl,
      },
      source: { text: 'EIA', href: DATASET.pageUrl },
    });
    expect(
      view.root
        .getByRole('table', { name: 'First 8 rows', exact: true })
        .getByRole('row')
        .elements()
        .map((element) => element.textContent),
    ).toEqual([RESULT.columns.join(''), ...RESULT.rows.slice(0, 8).map((row) => row.join(''))]);
  });
  it('keeps arbitrary searches and requests local and explains the recorded sample', async () => {
    preferReducedMotion();
    const view = await mount();
    await edit(view.root);
    await view.root.getByRole('button', { name: 'Search', exact: true }).click();
    await expect.element(view.root.getByText(SAMPLE_NOTICE, { exact: true })).toBeVisible();
    await view.root.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUERY);
    await view.root.getByRole('button', { name: 'Search', exact: true }).click();
    await view.root.getByRole('option', { name: DATASET.name, exact: true }).click();
    await view.root.getByRole('button', { name: 'Use this dataset', exact: true }).click();
    const request = view.root.getByRole('textbox', { name: 'Request', exact: true });
    await expect.element(request).toHaveValue(QUERY);
    await request.fill('my own request');
    await view.root.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.element(view.root.getByText(SAMPLE_NOTICE, { exact: true })).toBeVisible();
    await expect
      .element(view.root.getByRole('button', { name: 'Use this data', exact: true }))
      .not.toBeInTheDocument();
    await request.fill(REQUEST);
    await view.root.getByRole('button', { name: 'Send', exact: true }).click();
    await expect
      .element(view.root.getByRole('button', { name: 'Use this data', exact: true }))
      .toBeVisible();
  });
  it('plays the recorded search and transcript without sending a network request', async () => {
    holdClock({ script: FIND_PUBLIC_DATA_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    const sent: string[] = [];
    const original = globalThis.fetch;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (/tryopendata|chat\/completions/.test(url)) {
        sent.push(url);
        return Promise.resolve(Response.json({}));
      }
      return original(input, init);
    });
    onTestFinished(() => spy.mockRestore());
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    expect({ sent, state: view.read() }).toEqual({ sent: [], state: server() });
  });
});
