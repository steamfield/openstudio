/** Drives Data-step suggestions through the real editor and recorded provider streams. */

import auth from '@openstudio/assistant/test/recordings/openai/acceptance-http-401.json';
import length from '@openstudio/assistant/test/recordings/openai/length.json';
import candidates from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { svgDataUrl } from '../shared/svg-data-url';
import { openStore } from '../store/open-store';
import { forgetProvider, openSentOptions } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { renderStudio } from '../test/studio';
import { readDocument, type Studio } from '../test/visualize-step';
import { announceKeyChange } from './key-present';
import { forgetKey, getKey } from './keys/vault';

const HEADING = 'Request';
const REQUEST = 'Show how revenue compares across companies';
const TITLES = ['Revenue by company', 'Revenue trend', 'Revenue by firm'];
const CAPTIONS = ['Compares each company', 'Shows the change over time', 'Names each firm'];
const FIRST_CALLS: OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: TITLES[0] } },
  {
    name: 'chartType.choose',
    input: {
      type: 'stacked-area',
      assignment: { labels: ['year'], values: ['revenue'], groupBy: ['company'] },
    },
  },
];

afterEach(async () => {
  await forgetKey('custom');
  announceKeyChange(false);
  vi.restoreAllMocks();
});

function provider(exchanges: readonly RecordedExchange[] = candidates.exchanges, holdAt = -1) {
  const original = globalThis.fetch;
  let turn = 0;
  const requests: unknown[] = [];
  let heldSignal: AbortSignal | undefined;
  const held = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    requests.push(JSON.parse(await request.text()));
    const current = turn++;
    if (current === holdAt) {
      heldSignal = request.signal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          held.resolve();
          // Hold cancellation settlement so the next message must work before finally runs.
          request.signal.addEventListener(
            'abort',
            () => {
              void release.promise.then(() => controller.error(request.signal.reason));
            },
            { once: true },
          );
        },
      });
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    }
    const exchange = exchanges[current];
    if (!exchange) throw new Error('No recorded candidate response remains.');
    if (exchange.status !== 200)
      return new Response(exchange.events.map(({ frame }) => frame).join(''), {
        status: exchange.status,
        headers: { 'content-type': 'application/json' },
      });
    return sseResponse(
      exchange.events.map(({ frame }) => frame),
      exchange.status,
      request.signal,
    );
  });
  onTestFinished(() => release.resolve());
  return {
    requests,
    held: held.promise,
    release: () => release.resolve(),
    aborted: () => heldSignal?.aborted === true,
  };
}

/** A documented OpenAI turn with two model sequencing errors. */
function failedTurn(): RecordedExchange {
  const event = (choices: unknown[]) => ({
    frame: `data: ${JSON.stringify({
      id: 'chatcmpl-failed',
      object: 'chat.completion.chunk',
      created: 1796140900,
      model: 'test-model',
      choices,
    })}\n\n`,
  });
  return {
    ...candidates.exchanges[0],
    events: [
      event([
        {
          index: 0,
          delta: {
            role: 'assistant',
            tool_calls: [0, 1].map((index) => ({
              index,
              id: `bad${index}`,
              type: 'function',
              function: {
                name: 'start_candidate',
                arguments: JSON.stringify({ title: '', caption: 'Compare revenue' }),
              },
            })),
          },
          finish_reason: null,
        },
      ]),
      event([{ index: 0, delta: {}, finish_reason: 'tool_calls' }]),
      { frame: 'data: [DONE]\n\n' },
    ],
  };
}

async function connect(studio: Studio, remember = false) {
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://localhost:11434/v1');
  await studio.getByLabelText('Key, if it needs one', { exact: true }).fill('FAKE-5B-TEST-KEY');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  if (remember) await studio.getByText('Remember on this device', { exact: true }).click();
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
}

async function suggest(studio: Studio) {
  await studio.getByRole('textbox', { name: HEADING, exact: true }).fill(REQUEST);
  await studio
    .getByRole('region', { name: 'Assistant request', exact: true })
    .getByRole('button', { name: 'Suggest charts', exact: true })
    .click();
}

it('shows the entry only with a connection, rows and an editable Data step, and states whether rows are sent', async () => {
  provider();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  const entry = studio.getByRole('region', { name: 'Assistant request' });
  await expect.element(entry).toBeVisible();
  await expect.element(entry.getByRole('button', { name: 'Suggest charts' })).toBeDisabled();
  await studio.getByRole('textbox', { name: HEADING }).fill('   ');
  await expect.element(entry.getByRole('button', { name: 'Suggest charts' })).toBeDisabled();
  const options = await openSentOptions(studio);
  await expect
    .element(
      options.getByText('No rows are sent. A suggestion sends the column names and types.', {
        exact: true,
      }),
    )
    .toHaveTextContent('No rows are sent. A suggestion sends the column names and types.');
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await expect
    .element(
      options.getByText(
        'Rows are sent for this chart. A suggestion sends the column names and types and rows.',
        {
          exact: true,
        },
      ),
    )
    .toHaveTextContent(
      'Rows are sent for this chart. A suggestion sends the column names and types and rows.',
    );
  await studio.userEvent.keyboard('{Escape}');
  for (const step of ['Visualize', 'Publish']) {
    await studio.getByRole('link', { name: step, exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'Suggest charts', exact: true }))
      .not.toBeInTheDocument();
    await studio.getByRole('link', { name: 'Data', exact: true }).click();
    await expect.element(entry.getByRole('button', { name: 'Suggest charts' })).toBeVisible();
  }
  await forgetProvider(studio);
  await expect.element(studio.getByRole('button', { name: 'Use an endpoint' })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Suggest charts', exact: true }))
    .not.toBeInTheDocument();
  await connect(studio);
  await expect.element(entry).toBeVisible();
  const { store } = await openStore();
  const [chart] = await store.list();
  await holdChartLock(chart.id, true);
  await expect
    .element(studio.getByText('This chart is open in another tab.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Suggest charts', exact: true }))
    .not.toBeInTheDocument();
});

it('removes the entry after importing a points-only map with no rows', async () => {
  provider();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  const entry = studio.getByRole('region', { name: 'Assistant request' });
  await expect.element(entry).toBeVisible();
  const mapSpec = referencePatterns.find(({ id }) => id === 'map')?.spec;
  if (!mapSpec || !('type' in mapSpec) || mapSpec.type !== 'map') throw new Error('Missing map.');
  const spec = {
    ...mapSpec,
    data: [],
    points: {
      data: [{ lat: 40, lon: -74 }],
      latitude: { field: 'lat', type: 'quantitative' },
      longitude: { field: 'lon', type: 'quantitative' },
    },
  };
  await studio
    .getByRole('banner')
    .getByRole('button', { name: /, document menu$/ })
    .click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  await dialog.getByRole('textbox', { name: 'JSON spec', exact: true }).fill(JSON.stringify(spec));
  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await expect.element(studio.getByText('Loading', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(
      studio.getByText('No observations. Import data to start a visualization.', { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Suggest charts', exact: true }))
    .not.toBeInTheDocument();
});

it.each([
  'chart',
  'table',
])('draws each candidate from a %s, picks into Visualize and restores the whole chart with one named Undo', async (kind) => {
  provider();
  const project = newProject(
    kind === 'chart'
      ? structuredClone(revenueSpec)
      : {
          type: 'table',
          data: structuredClone(revenueSpec.data),
          columns: [{ key: 'year' }, { key: 'revenue' }, { key: 'company' }],
        },
  );
  const studio = await renderStudio({ hash: '#/data', project });
  const before = await readDocument(studio);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(TITLES.map((title, index) => `${title}${CAPTIONS[index]}`));
  const changed = applyOperations(project, FIRST_CALLS, { now: Date.now, newId: () => 'id' });
  if (!changed.ok) throw new Error(changed.message);
  const renamed = applyOperations(
    project,
    [{ name: 'data.renameColumn', input: { column: 'company', name: 'Firm' } }],
    { now: Date.now, newId: () => 'id' },
  );
  if (!renamed.ok) throw new Error(renamed.message);
  const specs = [changed.project.spec, project.spec, renamed.project.spec];
  for (const [index, title] of TITLES.entries()) {
    const button = group.getByRole('button', { name: title, exact: true });
    await expect.element(button).toHaveAccessibleDescription(CAPTIONS[index]);
    if (kind === 'table' && index > 0) {
      await expect
        .element(button.getByLabelText('table chart type sketch', { exact: true }))
        .toBeInTheDocument();
    } else {
      const svg = thumbnailFor(specs[index], { width: 280, height: 160 });
      if (!svg) throw new Error(`Expected an SVG thumbnail for ${title}.`);
      await expect
        .element(button.getByAltText('', { exact: true }))
        .toHaveAttribute('src', svgDataUrl(svg));
    }
  }
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();
  await group.getByRole('button', { name: TITLES[0], exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toHaveFocus();
  await expect
    .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect.element(undo).toHaveAccessibleDescription('Assistant: Revenue by company');
  expect(await readDocument(studio)).toEqual(changed.project.spec);
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(undo).toBeDisabled();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(group).not.toBeInTheDocument();
});

it('Picks a finished suggestion while the next is still building', async () => {
  const network = provider(candidates.exchanges, 1);
  const project = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ hash: '#/data', project });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  await network.held;
  await expect
    .element(studio.getByRole('status', { name: 'Building Revenue trend', exact: true }))
    .toHaveTextContent('Building Revenue trend');
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[0], exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  await group.getByRole('button', { name: TITLES[0], exact: true }).click();
  await expect
    .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Assistant: Revenue by company');
  const changed = applyOperations(project, FIRST_CALLS, { now: Date.now, newId: () => 'id' });
  if (!changed.ok) throw new Error(changed.message);
  expect(await readDocument(studio)).toEqual(changed.project.spec);
  network.release();
});

it('Picking mid-run stops the run', async () => {
  const network = provider(candidates.exchanges, 1);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  await network.held;
  const beforePick = structuredClone(network.requests);
  await studio
    .getByRole('group', { name: 'Suggested charts' })
    .getByRole('button', { name: TITLES[0], exact: true })
    .click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await expect
    .element(studio.getByRole('button', { name: 'Stop', exact: true }))
    .not.toBeInTheDocument();
  expect(network.requests).toEqual(beforePick);
  expect(network.aborted()).toBe(true);
  await request.fill('Update the title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log').getByText('Here are three candidates.', { exact: true }))
    .toBeVisible();
  await expect.element(request).toBeEnabled();
  const messageRequests = structuredClone(network.requests);
  expect(messageRequests.slice(0, -1)).toEqual(beforePick);
  expect(messageRequests.at(-1)).toEqual(
    expect.objectContaining({
      messages: [
        expect.objectContaining({ role: 'system' }),
        expect.objectContaining({
          role: 'user',
          content: expect.stringContaining('Update the title'),
        }),
      ],
    }),
  );
  network.release();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Chart suggestions' }))
    .not.toBeInTheDocument();
  expect(network.requests).toEqual(messageRequests);
});

it('shows finished candidates during a run, stops through the composer and clears them without an edit', async () => {
  const network = provider(candidates.exchanges, 1);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[0], exact: true })).toBeEnabled();
  await expect
    .element(studio.getByRole('status', { name: 'Building Revenue trend', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Clear suggestions' })).toBeDisabled();
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  network.release();
  await expect.element(group.getByRole('button', { name: TITLES[0], exact: true })).toBeEnabled();
  await expect
    .element(studio.getByRole('status', { name: 'Building Revenue trend', exact: true }))
    .not.toBeInTheDocument();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Clear suggestions', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: HEADING, exact: true })).toHaveFocus();
  await expect.element(group).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Clear suggestions' }))
    .not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Assistant request', exact: true })
        .getByRole('button', { name: 'Suggest charts' }),
    )
    .toBeDisabled();
});

it('A refused pick explains the mismatch and offers Suggest again', async () => {
  provider([...candidates.exchanges, ...candidates.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  await studio
    .getByRole('button', { name: 'company column, Text. Open column menu', exact: true })
    .click();
  await studio.getByRole('menuitem', { name: /^Rename/ }).click();
  const dialog = studio.getByRole('dialog', { name: /^Rename/ });
  await dialog.getByRole('textbox').fill('Business');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  const before = await readDocument(studio);
  await group.getByRole('button', { name: TITLES[2], exact: true }).click();
  const notice = studio.getByRole('region', { name: 'Chart suggestions' }).getByRole('status');
  await expect
    .element(notice.getByText('This suggestion no longer fits the data', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      notice.getByText('“company” is not in the table. Choose a column in the table to edit.', {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(await readDocument(studio)).toEqual(before);
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Rename company to Business');
  await notice.getByRole('button', { name: 'Suggest again', exact: true }).click();
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  await expect.element(notice).not.toBeInTheDocument();
});

it('A failed suggestion run offers Try again above the list', async () => {
  provider([candidates.exchanges[0], failedTurn(), ...candidates.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  const before = await readDocument(studio);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const region = studio.getByRole('region', { name: 'Chart suggestions' });
  const notice = region.getByRole('alert');
  await expect.element(notice.getByText("Couldn't suggest charts", { exact: true })).toBeVisible();
  await expect.element(notice.getByText('Your chart is unchanged.', { exact: true })).toBeVisible();
  const retry = notice.getByRole('button', { name: 'Try again', exact: true });
  await expect.element(retry).toBeEnabled();
  const group = region.getByRole('group', { name: 'Suggested charts' });
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  expect(retry.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    group.element().getBoundingClientRect().top,
  );
  expect(await readDocument(studio)).toEqual(before);
  await retry.click();
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  await expect.element(notice).not.toBeInTheDocument();
});

it("A failed run's model text is under Details", async () => {
  provider([failedTurn()]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const notice = studio.getByRole('region', { name: 'Chart suggestions' }).getByRole('alert');
  await expect.element(notice.getByText("Couldn't suggest charts", { exact: true })).toBeVisible();
  await expect.element(notice.getByText('Your chart is unchanged.', { exact: true })).toBeVisible();
  const details = notice.getByRole('button', { name: 'Details', exact: true });
  await expect.element(details).toHaveAttribute('aria-expanded', 'false');
  await expect
    .element(notice.getByText('“title” must be 1 to 80 characters; it has 0.', { exact: true }))
    .not.toBeVisible();
  await details.click();
  await expect
    .element(notice.getByText('“title” must be 1 to 80 characters; it has 0.', { exact: true }))
    .toHaveTextContent('“title” must be 1 to 80 characters; it has 0.');
});

it('shows the session limit message and allows a new suggestion run', async () => {
  provider([...length.exchanges, ...candidates.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const message = studio.getByText(
    'The assistant reached its limit before finishing. Only the charts it finished are shown.',
    { exact: true },
  );
  await expect.element(message).toBeVisible();
  await expect
    .element(studio.getByRole('group', { name: 'Suggested charts' }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await studio.getByRole('textbox', { name: HEADING, exact: true }).fill(REQUEST);
  await studio
    .getByRole('region', { name: 'Assistant request', exact: true })
    .getByRole('button', { name: 'Suggest charts', exact: true })
    .click();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Suggested charts' })
        .getByRole('button', { name: TITLES[2], exact: true }),
    )
    .toBeEnabled();
  await expect.element(message).not.toBeInTheDocument();
});

it('keeps finished candidates pickable after an auth error and explains that new suggestions need a connection', async () => {
  provider([candidates.exchanges[0], ...auth.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio, true);
  await suggest(studio);
  const entry = studio.getByRole('region', { name: 'Chart suggestions' });
  await expect.poll(() => getKey('custom')).toBeNull();
  await expect
    .element(entry.getByRole('textbox', { name: HEADING, exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(entry.getByText('Connect a provider to suggest charts.', { exact: true }))
    .toBeVisible();
  await expect
    .element(entry.getByRole('button', { name: 'Suggest charts', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(entry.getByRole('alert'))
    .toHaveTextContent(
      'Custom endpoint no longer accepts this key. Sign in again or paste a new key.',
    );
  const group = entry.getByRole('group', { name: 'Suggested charts' });
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  const pick = group.getByRole('button', { name: TITLES[0], exact: true });
  await expect.element(pick).toBeEnabled();
  await pick.click();
  await expect
    .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Assistant: Revenue by company');
});

it('Shift+Enter and IME composition keep the shared suggestion draft editable', async () => {
  provider();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  const request = studio.getByRole('textbox', { name: HEADING, exact: true });
  await expect.element(request).not.toHaveAccessibleDescription();
  await request.fill('Compare revenue');
  await studio.userEvent.keyboard('{Shift>}{Enter}{/Shift}');
  await studio.userEvent.keyboard('across companies');
  await expect.element(request).toHaveValue('Compare revenue\nacross companies');
  request.element().dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    }),
  );
  request
    .element()
    .dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true }),
    );
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Assistant request', exact: true })
        .getByRole('button', { name: 'Suggest charts', exact: true }),
    )
    .toBeEnabled();
  await studio
    .getByRole('region', { name: 'Assistant request', exact: true })
    .getByRole('button', { name: 'Suggest charts', exact: true })
    .click();
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(TITLES.map((title, index) => `${title}${CAPTIONS[index]}`));
  await expect.element(request).toHaveFocus();
});
