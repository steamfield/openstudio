/** A running reply's changes show in the visible inspector without taking focus or history. */

import type { OperationCall } from '@openstudio/core/operations/types';
import { afterEach, expect, test, vi } from 'vitest';
import { connectEndpoint, recordedCalls, recordedReply } from '../test/assistant';
import { renderStudio } from '../test/studio';
import { goToStep } from '../test/visualize-step';
import { forgetKey } from './keys/vault';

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

/** Serves the recorded responses in order; the first one waits for `gate` when given. */
function provider(responses: (() => Response)[], gate?: Promise<void>) {
  const original = globalThis.fetch;
  let first = true;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    if (first && gate) await gate;
    first = false;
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
}: {
  viewport?: { width: number; height: number };
  responses?: (() => Response)[];
  gate?: Promise<void>;
} = {}) {
  provider(responses, gate);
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
