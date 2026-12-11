/** A running reply's changes show in the visible inspector without taking focus or history. */

import type { OperationCall } from '@openstudio/core/operations/types';
import { afterEach, beforeAll, expect, onTestFinished, test, vi } from 'vitest';
import {
  connectEndpoint,
  recordedCalls,
  recordedReply,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { renderStudio } from '../test/studio';
import { goToStep, preview } from '../test/visualize-step';
import { forgetKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

const SET_TITLE: OperationCall = {
  name: 'text.set',
  input: { key: 'title', text: 'Assistant title' },
};
const X_TITLE: OperationCall = { name: 'axis.setTitle', input: { axis: 'x', title: 'Quarter' } };
const WATERMARK: OperationCall = { name: 'layout.setWatermark', input: { watermark: true } };
const LEGEND_TOP: OperationCall = { name: 'legend.setPosition', input: { position: 'top' } };
const SET_SUBTITLE: OperationCall = {
  name: 'text.set',
  input: { key: 'subtitle', text: 'Assistant subtitle' },
};
const LINE_CHART: OperationCall = { name: 'chartType.choose', input: { type: 'line' } };

/** A promise the test resolves when it is ready to let a held response through. */
function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/** Serves the recorded responses in order; the one at `gateAt` (default the first) waits for `gate`. */
function provider(responses: (() => Response)[], gate?: Promise<void>, gateAt = 0) {
  const original = globalThis.fetch;
  let served = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://assistant.test/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    if (served++ === gateAt && gate) await gate;
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
}

type Studio = Awaited<ReturnType<typeof renderStudio>>;

async function connected({
  viewport,
  responses = recordedReply(SET_TITLE),
  gate,
  gateAt,
}: {
  viewport?: { width: number; height: number };
  responses?: (() => Response)[];
  gate?: Promise<void>;
  gateAt?: number;
} = {}) {
  // Keep the flash observable regardless of when the runner first reads its style.
  const still = document.createElement('style');
  // .change-flash is a style pin, not a query.
  still.textContent = '.change-flash { animation-play-state: paused !important; }';
  document.head.append(still);
  onTestFinished(() => still.remove());
  provider(responses, gate, gateAt);
  const studio = await renderStudio(viewport ? { viewport } : {});
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  return { studio, request };
}

async function settled(studio: Studio) {
  await expect
    .element(studio.getByRole('log', { name: 'Conversation', exact: true }))
    .toHaveAttribute('aria-busy', 'false');
}

async function send(studio: Studio, request: ReturnType<Studio['getByRole']>) {
  await request.fill('Retitle it');
  await studio.userEvent.keyboard('{Enter}');
  await settled(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
}

/** The named inspector section's head, the heading that carries the flash. */
function head(studio: Studio, name: RegExp) {
  return studio.getByRole('complementary', { name: 'Inspector' }).getByRole('heading', { name });
}

/** The animation the named section's head runs now, read fresh since a new flash remounts it. */
function animationOf(studio: Studio, name: RegExp): string {
  const element = head(studio, name).query();
  if (!element) throw new Error(`Expected the ${name} section head.`);
  return getComputedStyle(element).animationName;
}

/** Releases the paused flash and finishes it through the browser's animation lifecycle. */
function finishFlash(studio: Studio, name: RegExp) {
  const animations = head(studio, name).element().getAnimations();
  expect(
    animations.map((animation) =>
      animation instanceof CSSAnimation ? animation.animationName : undefined,
    ),
  ).toEqual(['change-flash']);
  for (const animation of animations) {
    animation.play();
    animation.finish();
  }
}

test('a title change opens Annotate with Text in view, keeps focus and adds no history entry', async () => {
  const { studio, request } = await connected();
  const annotate = studio.getByRole('tab', { name: 'Annotate', exact: true });
  await annotate.click();
  const inspector = studio.getByRole('complementary', { name: 'Inspector' });
  const text = inspector.getByRole('heading', { name: /^Text/ }).getByRole('button');
  await text.click();
  await expect.element(text).toHaveAttribute('aria-expanded', 'false');
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  const entries = history.length;

  await send(studio, request);
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  await expect.element(text).toHaveAttribute('aria-expanded', 'true');
  await expect.element(text).toBeInViewport();
  await expect.element(request).toHaveFocus();
  expect(history.length).toBe(entries);
  expect(location.hash).toMatch(/\/visualize\/annotate$/);
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .not.toBeInTheDocument();
});

test('with the inspector hidden, a change leaves the tab alone', async () => {
  const { studio, request } = await connected();
  await studio.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect
    .element(studio.getByRole('complementary', { name: 'Inspector', includeHidden: true }))
    .not.toBeVisible();
  await send(studio, request);
  await studio.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
});

test('with the inspector displaced by the assistant, a change leaves the tab alone', async () => {
  const { studio, request } = await connected({ viewport: { width: 1100, height: 900 } });
  await send(studio, request);
  await studio.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
});

test('a change on another tab scrolls its section into view there and flashes its head', async () => {
  const { studio, request } = await connected({ responses: recordedReply(LEGEND_TOP) });
  const refine = studio.getByRole('tab', { name: 'Refine', exact: true });
  await expect.element(refine).toHaveAttribute('aria-selected', 'true');
  const legend = head(studio, /^Legend/);
  await expect.element(legend).not.toBeInViewport();
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();

  await request.fill('Put the legend on top');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(refine).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => animationOf(studio, /^Legend/)).toBe('change-flash');
  await expect.element(legend).toBeInViewport();
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Legend position', exact: true })
        .getByRole('radio', { name: 'Top', exact: true }),
    )
    .toBeChecked();
  await expect.element(request).toHaveFocus();
});

test('an x-axis change opens and flashes Horizontal axis, not Vertical axis', async () => {
  const { studio, request } = await connected({ responses: recordedReply(X_TITLE) });
  const horizontal = head(studio, /^Horizontal axis/).getByRole('button');
  const vertical = head(studio, /^Vertical axis/).getByRole('button');
  await horizontal.click();
  await vertical.click();
  await expect.element(horizontal).toHaveAttribute('aria-expanded', 'false');
  await expect.element(vertical).toHaveAttribute('aria-expanded', 'false');

  await request.fill('Name the quarters');
  await studio.userEvent.keyboard('{Enter}');
  await expect.poll(() => animationOf(studio, /^Horizontal axis/)).toBe('change-flash');
  await expect.element(horizontal).toHaveAttribute('aria-expanded', 'true');
  expect(animationOf(studio, /^Vertical axis/)).toBe('none');
  await expect.element(vertical).toHaveAttribute('aria-expanded', 'false');
  await expect
    .element(studio.getByRole('textbox', { name: 'X axis title', exact: true }))
    .toHaveValue('Quarter');
});

test('a change after a pressed "What changed" row still reveals and drops the mark', async () => {
  const { studio, request } = await connected({
    responses: [...recordedReply(SET_TITLE), ...recordedReply(X_TITLE)],
  });
  await send(studio, request);
  await studio.getByRole('list', { name: 'What changed', exact: true }).getByRole('button').click();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .toBeVisible();

  await request.fill('Name the quarters');
  await studio.userEvent.keyboard('{Enter}');
  const refine = studio.getByRole('tab', { name: 'Refine', exact: true });
  await expect.element(refine).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => animationOf(studio, /^Horizontal axis/)).toBe('change-flash');
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .not.toBeInTheDocument();
});

test('with focus inside the inspector, a change leaves the tab and focus alone', async () => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { studio, request } = await connected({ gate });
  await request.fill('Retitle it');
  await studio.userEvent.keyboard('{Enter}');
  const vertical = head(studio, /^Vertical axis/).getByRole('button');
  await vertical.click();
  await expect.element(vertical).toHaveFocus();
  release();
  await settled(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(vertical).toHaveFocus();
  expect(location.hash).toMatch(/\/visualize\/refine$/);
});

test('a reply switches tabs at most once, to its first change elsewhere', async () => {
  const { studio, request } = await connected({ responses: recordedCalls([SET_TITLE, WATERMARK]) });
  const entries = history.length;
  await send(studio, request);
  await expect
    .element(studio.getByRole('list', { name: 'What changed', exact: true }).getByRole('button'))
    .toHaveLength(2);
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(studio.getByRole('tab', { name: 'Layout', exact: true }))
    .toHaveAttribute('aria-selected', 'false');
  expect(location.hash).toMatch(/\/visualize\/annotate$/);
  expect(history.length).toBe(entries);
});

test('a played flash clears and returning to its tab or step never replays it', async () => {
  const { studio, request } = await connected();
  await request.fill('Retitle it');
  await studio.userEvent.keyboard('{Enter}');
  const annotate = studio.getByRole('tab', { name: 'Annotate', exact: true });
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => animationOf(studio, /^Text/)).toBe('change-flash');
  finishFlash(studio, /^Text/);
  await expect.poll(() => animationOf(studio, /^Text/)).toBe('none');

  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  await annotate.click();
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  expect(animationOf(studio, /^Text/)).toBe('none');
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await expect.element(head(studio, /^Text/)).toBeVisible();
  expect(animationOf(studio, /^Text/)).toBe('none');
});

test('leaving the tab mid-flash drops the reveal, so returning never replays it', async () => {
  const { studio, request } = await connected();
  await request.fill('Retitle it');
  await studio.userEvent.keyboard('{Enter}');
  const annotate = studio.getByRole('tab', { name: 'Annotate', exact: true });
  await expect.poll(() => animationOf(studio, /^Text/)).toBe('change-flash');
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  await annotate.click();
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  expect(animationOf(studio, /^Text/)).toBe('none');
});

test('with a chart part selected, a change still flashes its own section and the selection stays', async () => {
  const { studio, request } = await connected({ responses: recordedReply(X_TITLE) });
  const horizontal = head(studio, /^Horizontal axis/).getByRole('button', {
    name: /^Horizontal axis/,
  });
  await horizontal.click();
  await expect.element(horizontal).toHaveAttribute('aria-expanded', 'false');
  await preview(studio).getByText('Revenue · $ billions', { exact: true }).first().click();
  const clearSelection = head(studio, /^Vertical axis/).getByRole('button', {
    name: 'Clear the selection',
    exact: true,
  });
  await expect.element(clearSelection).toBeVisible();

  await request.fill('Name the quarters');
  await studio.userEvent.keyboard('{Enter}');
  await expect.poll(() => animationOf(studio, /^Horizontal axis/)).toBe('change-flash');
  await expect.element(horizontal).toHaveAttribute('aria-expanded', 'true');
  await expect.element(clearSelection).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the selection', exact: true }))
    .toHaveLength(1);
  finishFlash(studio, /^Horizontal axis/);
  await expect.poll(() => animationOf(studio, /^Horizontal axis/)).toBe('none');

  await horizontal.click();
  await expect.element(horizontal).toHaveAttribute('aria-expanded', 'false');
  await clearSelection.click();
  await expect.element(clearSelection).not.toBeInTheDocument();
  await expect.element(horizontal).toHaveAttribute('aria-expanded', 'false');
  expect(animationOf(studio, /^Horizontal axis/)).toBe('none');
});

test('after the author leaves the tab a reply switched to, its later changes there never replay', async () => {
  const second = deferred();
  const { studio, request } = await connected({
    responses: recordedCalls([SET_TITLE, SET_SUBTITLE]),
    gate: second.promise,
    gateAt: 1,
  });
  const annotate = studio.getByRole('tab', { name: 'Annotate', exact: true });
  const refine = studio.getByRole('tab', { name: 'Refine', exact: true });
  await request.fill('Retitle it');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => animationOf(studio, /^Text/)).toBe('change-flash');
  await refine.click();
  await expect.element(refine).toHaveAttribute('aria-selected', 'true');
  // Focus back in the composer, so the held change is not skipped for focus in the inspector.
  await request.click();
  await expect.element(request).toHaveFocus();

  second.release();
  await settled(studio);
  await expect
    .element(studio.getByRole('list', { name: 'What changed', exact: true }).getByRole('button'))
    .toHaveLength(2);
  await expect.element(refine).toHaveAttribute('aria-selected', 'true');
  await annotate.click();
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  await expect.element(head(studio, /^Text/)).toBeVisible();
  expect(animationOf(studio, /^Text/)).toBe('none');
});

test('hiding the inspector mid-flash ends the flash, so showing it again never replays it', async () => {
  const { studio, request } = await connected();
  await request.fill('Retitle it');
  await studio.userEvent.keyboard('{Enter}');
  const annotate = studio.getByRole('tab', { name: 'Annotate', exact: true });
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => animationOf(studio, /^Text/)).toBe('change-flash');
  const toggle = studio.getByRole('button', { name: 'Inspector', exact: true });
  await toggle.click();
  await expect
    .element(studio.getByRole('complementary', { name: 'Inspector', includeHidden: true }))
    .not.toBeVisible();

  await toggle.click();
  await expect.element(head(studio, /^Text/)).toBeVisible();
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  expect(animationOf(studio, /^Text/)).toBe('none');
});

test('under reduced motion a change still opens its section and the reveal ends at once', async () => {
  const original = window.matchMedia.bind(window);
  const reduced = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((query) =>
      original(query === '(prefers-reduced-motion: reduce)' ? 'all' : query),
    );
  onTestFinished(() => reduced.mockRestore());
  // connected pauses the change flash, so only the reduced-motion path can end this reveal.
  const { studio, request } = await connected();
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  const text = head(studio, /^Text/).getByRole('button');
  await text.click();
  await expect.element(text).toHaveAttribute('aria-expanded', 'false');
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  await request.click();

  await send(studio, request);
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(text).toHaveAttribute('aria-expanded', 'true');
  await expect.element(text).toBeInViewport();
  await expect.poll(() => animationOf(studio, /^Text/)).toBe('none');
});

test('a chart type change switches to Chart type and reveals nothing, keeping a pressed mark', async () => {
  const { studio, request } = await connected({
    responses: [...recordedReply(X_TITLE), ...recordedReply(LINE_CHART)],
  });
  await request.fill('Name the quarters');
  await studio.userEvent.keyboard('{Enter}');
  await settled(studio);
  finishFlash(studio, /^Horizontal axis/);
  await expect.poll(() => animationOf(studio, /^Horizontal axis/)).toBe('none');
  await studio.getByRole('list', { name: 'What changed', exact: true }).getByRole('button').click();
  const clearMark = head(studio, /^Horizontal axis/).getByRole('button', {
    name: 'Clear the mark',
    exact: true,
  });
  await expect.element(clearMark).toBeVisible();

  await request.fill('Make it a line chart');
  await studio.userEvent.keyboard('{Enter}');
  const chartType = studio.getByRole('tab', { name: 'Chart type', exact: true });
  await expect.element(chartType).toHaveAttribute('aria-selected', 'true');
  await settled(studio);
  const heads = studio.getByRole('complementary', { name: 'Inspector' }).getByRole('heading');
  expect(heads.elements().length).toBeGreaterThan(0);
  expect(heads.elements().map((element) => getComputedStyle(element).animationName)).toEqual(
    heads.elements().map(() => 'none'),
  );
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  await expect.element(clearMark).toBeVisible();
});
