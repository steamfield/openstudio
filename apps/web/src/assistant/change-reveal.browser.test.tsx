/** A running reply's changes show in the visible inspector without taking focus or history. */

import type { OperationCall } from '@openstudio/core/operations/types';
import { afterEach, expect, test, vi } from 'vitest';
import { connectEndpoint, recordedReply } from '../test/assistant';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';

afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

const SET_TITLE: OperationCall = {
  name: 'text.set',
  input: { key: 'title', text: 'Assistant title' },
};

function provider(call: OperationCall) {
  const responses = recordedReply(call);
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
}

type Studio = Awaited<ReturnType<typeof renderStudio>>;

async function connected(viewport?: { width: number; height: number }) {
  provider(SET_TITLE);
  const studio = await renderStudio(viewport ? { viewport } : {});
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  return { studio, request };
}

async function send(studio: Studio, request: ReturnType<Studio['getByRole']>) {
  await request.fill('Retitle it');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByRole('log', { name: 'Conversation', exact: true }))
    .toHaveAttribute('aria-busy', 'false');
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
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
  const { studio, request } = await connected({ width: 1100, height: 900 });
  await send(studio, request);
  await studio.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
});
