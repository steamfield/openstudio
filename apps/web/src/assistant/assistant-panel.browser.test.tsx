/** Drives the panel through real editor commands and the custom provider's recorded network. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import suggestions from '@openstudio/assistant/test/recordings/openai/session-suggest-title.json';
import twiceFailed from '@openstudio/assistant/test/recordings/openai/session-twice-failed.json';
import outOfCredit from '@openstudio/assistant/test/recordings/openrouter/error-402.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { parseProject } from '@openstudio/core/project';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { App } from '../app/App';
import { openStore } from '../store/open-store';
import {
  forgetProvider,
  openProviderMenu,
  openSentOptions,
  seeSentPreview,
} from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { renderStudio } from '../test/studio';
import { buildTurnMessage } from './assistant-preview';
import { forgetKey, keepKey } from './keys/vault';

const STOPPED = 'Stopped. The changes made before that are kept as one step you can undo.';
const encoder = new TextEncoder();
afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('openrouter');
  vi.restoreAllMocks();
});

async function panel(
  responses: (() => Response)[] = [],
  models: () => Response | Promise<Response> = () =>
    Response.json({ data: [{ id: 'test-model' }] }),
  remember = false,
) {
  const original = globalThis.fetch;
  const bodies: unknown[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (
      !request.url.startsWith('http://localhost:11434/') &&
      !request.url.startsWith('https://openrouter.ai/')
    )
      return original(input, init);
    if (request.method === 'GET') return models();
    bodies.push(await request.json());
    const next = responses.shift();
    if (!next) throw new Error('No recorded provider response remains.');
    return next();
  });
  const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://localhost:11434/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  if (remember) await studio.getByText('Remember on this device', { exact: true }).click();
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  const log = studio.getByRole('log');
  return { ...studio, request, log, bodies };
}
function replay(exchange: RecordedExchange) {
  return () =>
    sseResponse(
      exchange.events.map(({ frame }) => frame),
      exchange.status,
    );
}
function held() {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(next) {
      controller = next;
    },
  });
  return {
    response: () => new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
    push: (frame: string) => controller.enqueue(encoder.encode(frame)),
    end: () => {
      controller.enqueue(
        encoder.encode(
          'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        ),
      );
      controller.close();
    },
  };
}
const delta = (text: string) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] })}\n\n`;

it('Enter sends trimmed multiline text, clears and focuses the field, and blank cannot send', async () => {
  const live = held();
  const studio = await panel([live.response]);
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await studio.request.fill('   ');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.log.getByRole('article')).not.toBeInTheDocument();
  await expect.element(studio.getByText('Request', { exact: true })).not.toBeInTheDocument();
  await expect.element(studio.request).toHaveAccessibleName('Request');
  await expect.element(studio.request).not.toHaveAccessibleDescription();
  await studio.request.fill('  First line');
  for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
    studio.request.element().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        ...composition,
      }),
    );
  }
  await expect.element(studio.request).toHaveValue('  First line');
  expect(studio.bodies).toEqual([]);
  await studio.userEvent.keyboard('{Shift>}{Enter}{/Shift}');
  await studio.userEvent.keyboard('Second line  {Enter}');
  await expect
    .element(studio.log.getByRole('article', { name: 'Your request' }))
    .toHaveTextContent('First line Second line');
  await expect
    .poll(() => studio.log.getByRole('article', { name: 'Your request' }).element().textContent)
    .toEqual('First line\nSecond line');
  await expect.element(studio.request).toHaveValue('');
  await expect.element(studio.request).toHaveFocus();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'true');
  await expect
    .element(studio.getByRole('status', { name: 'Thinking' }))
    .toHaveTextContent('Thinking');
  await studio.request.fill('Draft for later');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.request).toHaveValue('Draft for later');
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  live.end();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect.element(studio.getByRole('status', { name: 'Thinking' })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Stop', exact: true }))
    .not.toBeInTheDocument();
});

it('deltas append in order without changing earlier turns, and Stop returns focus and keeps its changes', async () => {
  const live = held();
  const next = held();
  const studio = await panel([...title.exchanges.map(replay), live.response, next.response]);
  await studio.request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent('Set a titleUpdated the title.Set the title to “Assistant title”Undo');
  await studio.request.fill('Explain');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
  live.push(delta('First.'));
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Set a titleUpdated the title.Set the title to “Assistant title”ExplainFirst.Thinking',
    );
  live.push(delta(' Second.'));
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Set a titleUpdated the title.Set the title to “Assistant title”ExplainFirst. Second.Thinking',
    );
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.element(studio.request).toHaveFocus();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `Set a titleUpdated the title.Set the title to “Assistant title”ExplainFirst. Second.${STOPPED}`,
    );
  await studio.request.fill('Again');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `Set a titleUpdated the title.Set the title to “Assistant title”ExplainFirst. Second.${STOPPED}AgainThinking`,
    );
  next.end();
});

it('only the latest settled reply with changes offers Undo, and undo restores its whole step', async () => {
  const second = title.exchanges.map(
    (exchange) => () =>
      sseResponse(
        exchange.events.map(({ frame }) =>
          frame
            .replaceAll('Assistant title', 'Second title')
            .replaceAll('Updated the title.', 'Updated again.'),
        ),
        exchange.status,
      ),
  );
  const studio = await panel([
    ...title.exchanges.map(replay),
    ...second,
    () =>
      sseResponse([
        delta('No changes.'),
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      ]),
  ]);
  for (const text of ['First', 'Second']) {
    await studio.request.fill(text);
    await studio.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  }
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'FirstUpdated the title.Set the title to “Assistant title”SecondUpdated again.Set the title to “Second title”Undo',
    );
  await studio.log.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.log.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
  await studio.request.fill('No edits');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'FirstUpdated the title.Set the title to “Assistant title”SecondUpdated again.Set the title to “Second title”No editsNo changes.',
    );
});

it('shows title options, applies Use this, previews the exact next body and forgets the connection', async () => {
  const live = held();
  const studio = await panel([...suggestions.exchanges.map(replay), live.response]);
  await studio.request.fill('Suggest a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveTextContent('Suggest a titleHere are two options.');
  await expect.element(studio.getByText('Revenue by company', { exact: true })).toBeVisible();
  await expect.element(studio.getByText('Big Tech revenue', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Use this', exact: true }).nth(1).click();
  await expect
    .element(studio.getByRole('button', { name: 'Big Tech revenue, document menu', exact: true }))
    .toBeVisible();
  const rowOptions = await openSentOptions(studio);
  await rowOptions.getByText('Send rows for this chart', { exact: true }).click();
  await expect
    .element(studio.getByRole('switch', { name: 'Send rows for this chart', exact: true }))
    .toBeChecked();
  await expect
    .element(studio.getByText('Rows are sent for this chart.', { exact: true }))
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await studio.request.fill('  Explain the data  ');
  await seeSentPreview(studio);
  const bodyRegion = studio.getByRole('region', { name: 'Request body', exact: true });
  await expect.element(bodyRegion).toBeVisible();
  const body = bodyRegion.element().textContent;
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => studio.bodies.at(-1)).toEqual(JSON.parse(body ?? ''));
  live.end();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await forgetProvider(studio);
  await expect
    .element(studio.getByRole('heading', { name: 'Connect again', exact: true }))
    .toBeVisible();
  await expect.element(studio.request).toBeDisabled();
  await expect
    .element(studio.log)
    .toHaveTextContent('Suggest a titleHere are two options.Explain the data');
  await seeSentPreview(studio);
  await expect
    .element(studio.getByRole('dialog', { name: 'What is sent', exact: true }))
    .toHaveTextContent(
      'What is sentEach request goes from this browser to the provider you connect and nowhere else. This is the next one.Your wordsThe request you are writingThe chartIts settings: type, title, colors, axes, labels and notesColumnsyear, date, 2019-01-01 to 2024-01-01; revenue, number, 71 to 638; company, text, 5 valuesRowsAll 30 rows.ToolsEvery edit it can make, described so the model can call itConnect a provider to see the request body.Close',
    );
});

it('a viewer keeps the composer disabled and never gets reply Undo', async () => {
  const studio = await panel(title.exchanges.map(replay));
  await studio.request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const { store } = await openStore();
  const [chart] = await store.list();
  await holdChartLock(chart.id);
  await studio.getByRole('link', { name: 'Assistant title', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toBeDisabled();
  await expect.element(studio.getByText(/This chart is open in another tab/)).toBeVisible();
  const provider = await openProviderMenu(studio);
  await expect
    .element(provider.getByRole('button', { name: 'Forget key', exact: true }))
    .toBeDisabled();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('log').getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
});

it('restoring shows Connecting until the saved connection is ready, without first-run controls', async () => {
  const release = Promise.withResolvers<Response>();
  let held = false;
  const studio = await panel([], () =>
    held ? release.promise : Response.json({ data: [{ id: 'test-model' }] }),
  );
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Amazon pulls away from its peers', exact: true }).click();
  held = true;
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.getByText('Connecting', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .not.toBeInTheDocument();
  release.resolve(Response.json({ data: [{ id: 'test-model' }] }));
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await expect.element(studio.getByText('Connecting', { exact: true })).not.toBeInTheDocument();
});

it.each([
  false,
  true,
])('disconnects and shows setup when storage denies forgetting (remembered: %s)', async (remember) => {
  const studio = await panel([], undefined, remember);
  const denied = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('Storage denied', 'SecurityError');
  });
  onTestFinished(() => denied.mockRestore());
  await forgetProvider(studio);
  await expect
    .element(studio.getByRole('heading', { name: 'Connect again', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .not.toBeInTheDocument();
  const error = studio.getByRole('alert');
  if (remember)
    await expect
      .element(error)
      .toHaveTextContent('This browser can’t remember keys here. Keep the key for this tab only.');
  else await expect.element(error).not.toBeInTheDocument();
  denied.mockRestore();
});

it('renders duplicate text suggestions as separate usable rows without React key errors', async () => {
  const errors = vi.spyOn(console, 'error');
  const studio = await panel(
    suggestions.exchanges.map(
      (exchange) => () =>
        sseResponse(
          exchange.events.map(({ frame }) =>
            frame.replaceAll('Big Tech revenue', 'Revenue by company'),
          ),
          exchange.status,
        ),
    ),
  );
  await studio.request.fill('Suggest titles');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  expect(
    studio
      .getByText('Revenue by company', { exact: true })
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['Revenue by company', 'Revenue by company']);
  await studio.getByRole('button', { name: 'Use this', exact: true }).nth(1).click();
  await expect
    .element(studio.getByRole('button', { name: 'Revenue by company, document menu', exact: true }))
    .toBeVisible();
  expect(errors.mock.calls).toEqual([]);
});

const STOP_FRAME =
  'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';

/** A reply that sets the title, then gets the same empty-note refusal twice. */
const FAILING_REPLY = [replay(twiceFailed.exchanges[0]), replay(twiceFailed.exchanges[1])];

function lastUserContent(body: unknown): unknown {
  return (body as { messages: { role: string; content: unknown }[] }).messages.at(-1)?.content;
}

async function failedReply(after: (() => Response)[] = []) {
  const studio = await panel([...FAILING_REPLY, ...after]);
  await studio.request.fill('Set the title and add an empty note');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  return studio;
}

it('a failed reply keeps its change and shows the plain sentence, what was kept, the exact refusal and retries', async () => {
  const studio = await failedReply();
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .toBeVisible();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent(
      'Set the title to “Temporary change”It couldn’t finish: a chart change kept failing.The changes above are kept as one step you can undo.DetailsEnter text for the annotation.Try againUndo and try againUndo',
    );
  const details = reply.getByRole('button', { name: 'Details', exact: true });
  await expect.element(details).toHaveAttribute('aria-expanded', 'false');
  await expect
    .element(reply.getByText('Enter text for the annotation.', { exact: true }))
    .not.toBeVisible();
  await details.click();
  await expect.element(details).toHaveAttribute('aria-expanded', 'true');
  await expect
    .element(reply.getByText('Enter text for the annotation.', { exact: true }))
    .toBeVisible();
  await expect.element(studio.request).not.toHaveFocus();
});

it('Try again sends the same request on top of the kept change', async () => {
  const studio = await failedReply([() => sseResponse([delta('Added nothing.'), STOP_FRAME])]);
  await studio.log.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect
    .element(studio.log.getByRole('article', { name: 'Your request' }).nth(1))
    .toHaveTextContent('Set the title and add an empty note');
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .toBeVisible();
  expect(studio.bodies).toHaveLength(3);
  // The project it describes now has the kept title, so the request differs from the first.
  expect(lastUserContent(studio.bodies[2])).not.toEqual(lastUserContent(studio.bodies[0]));
  expect(lastUserContent(studio.bodies[2])).toContain('Temporary change');
  // The settled retry has no error, so the failed reply's buttons are gone.
  await expect
    .element(studio.log.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
});

it('Undo and try again reverts the kept change before sending the same request', async () => {
  const studio = await failedReply([() => sseResponse([delta('Added nothing.'), STOP_FRAME])]);
  await studio.log.getByRole('button', { name: 'Undo and try again', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .not.toBeInTheDocument();
  expect(studio.bodies).toHaveLength(3);
  // The same text on the same starting project builds the same request as the first send.
  expect(lastUserContent(studio.bodies[2])).toEqual(lastUserContent(studio.bodies[0]));
});

it('an out-of-credit ending offers no retry and says nothing was changed', async () => {
  const studio = await panel([replay(outOfCredit.exchanges[0])]);
  await studio.request.fill('Summarize');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect
    .element(studio.log.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(
      'Custom endpoint declined the request: out of credit. Add credit or choose another model.Nothing was changed.DetailsYour account or API key has insufficient credits. Add more credits and retry the request.',
    );
  await expect
    .element(studio.log.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
});

it('a failed reply offers no retry once the key is forgotten, and its kept change stays', async () => {
  const studio = await failedReply();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect.element(reply.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await forgetProvider(studio);
  await expect
    .element(studio.getByRole('heading', { name: 'Connect again', exact: true }))
    .toBeVisible();
  await expect
    .element(reply)
    .toHaveTextContent(
      'Set the title to “Temporary change”It couldn’t finish: a chart change kept failing.The changes above are kept.DetailsEnter text for the annotation.',
    );
  await expect
    .element(reply.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(reply.getByRole('button', { name: 'Undo and try again', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .toBeVisible();
});

/** The early-ending note for the failed reply once its change is undone. */
const UNDONE_NOTE =
  '[This reply ended before it finished: annotation_add kept failing; its last error was: Enter text for the annotation.. These changes were applied, then the author undid them: Set the title to “Temporary change”.]';

/** The history a body sends ahead of its new request: every message but the last. */
function historyOf(body: unknown): unknown {
  return (body as { messages: unknown[] }).messages.slice(0, -1);
}

/** The history a request after the undone failed reply should send. */
function undoneHistory(firstBody: unknown): unknown {
  return [
    ...(historyOf(firstBody) as unknown[]),
    { role: 'user', content: lastUserContent(firstBody) },
    { role: 'assistant', content: UNDONE_NOTE },
  ];
}

it('Undo and try again tells the model the failed reply’s changes were undone', async () => {
  const studio = await failedReply([() => sseResponse([delta('Added nothing.'), STOP_FRAME])]);
  await studio.log.getByRole('button', { name: 'Undo and try again', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  expect(studio.bodies).toHaveLength(3);
  expect(historyOf(studio.bodies[2])).toEqual(undoneHistory(studio.bodies[0]));
});

it('Undo on a failed reply tells the next request its changes were undone', async () => {
  const studio = await failedReply([() => sseResponse([delta('Nothing to do.'), STOP_FRAME])]);
  await studio.log.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .not.toBeInTheDocument();
  await studio.request.fill('Anything else?');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  expect(studio.bodies).toHaveLength(3);
  expect(historyOf(studio.bodies[2])).toEqual(undoneHistory(studio.bodies[0]));
});

/** The canvas toolbar's Undo or Redo, which steps the editor's history directly. */
function editorHistoryButton(studio: Awaited<ReturnType<typeof panel>>, name: 'Undo' | 'Redo') {
  return studio.getByRole('main', { name: 'Canvas' }).getByRole('button', { name, exact: true });
}

it('the editor’s Undo on a failed reply tells the next request its changes were undone', async () => {
  const studio = await failedReply([() => sseResponse([delta('Nothing to do.'), STOP_FRAME])]);
  await expect.element(studio.log.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await editorHistoryButton(studio, 'Undo').click();
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .not.toBeInTheDocument();
  // The step is no longer current, so the reply stops offering its own Undo.
  await expect
    .element(studio.log.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
  await studio.request.fill('Anything else?');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  expect(studio.bodies).toHaveLength(3);
  expect(historyOf(studio.bodies[2])).toEqual(undoneHistory(studio.bodies[0]));
});

/** The early-ending note for the failed reply while its change stands. */
const KEPT_NOTE =
  '[This reply ended before it finished: annotation_add kept failing; its last error was: Enter text for the annotation.. These changes were applied and kept: Set the title to “Temporary change”.]';

it('redoing an undone failed reply tells the next request its changes were kept', async () => {
  const studio = await failedReply([() => sseResponse([delta('Nothing to do.'), STOP_FRAME])]);
  const titleMenu = studio.getByRole('button', {
    name: 'Temporary change, document menu',
    exact: true,
  });
  await studio.log.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(titleMenu).not.toBeInTheDocument();
  await editorHistoryButton(studio, 'Redo').click();
  await expect.element(titleMenu).toBeVisible();
  await studio.request.fill('Anything else?');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  expect(studio.bodies).toHaveLength(3);
  expect(historyOf(studio.bodies[2])).toEqual([
    ...(historyOf(studio.bodies[0]) as unknown[]),
    { role: 'user', content: lastUserContent(studio.bodies[0]) },
    { role: 'assistant', content: KEPT_NOTE },
  ]);
});

it('New conversation clears the transcript and the model history but keeps the chart edits', async () => {
  const second = title.exchanges.map(
    (exchange) => () =>
      sseResponse(
        exchange.events.map(({ frame }) =>
          frame
            .replaceAll('Assistant title', 'Second title')
            .replaceAll('Updated the title.', 'Updated again.'),
        ),
        exchange.status,
      ),
  );
  const studio = await panel([...title.exchanges.map(replay), ...second], undefined, true);
  const options = studio.getByRole('button', { name: 'Assistant options', exact: true });
  await options.click();
  await expect
    .element(studio.getByRole('menuitem', { name: 'New conversation', exact: true }))
    .not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Escape}');
  await studio.request.fill('First');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent('FirstUpdated the title.Set the title to “Assistant title”Undo');
  const firstReplyRequests = studio.bodies.length;

  await options.click();
  await studio.getByRole('menuitem', { name: 'New conversation', exact: true }).click();
  await expect.element(studio.log.getByRole('article')).not.toBeInTheDocument();
  await expect.element(studio.request).toHaveFocus();
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Assistant title', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.request).toBeEnabled();
  await expect.element(studio.log.getByRole('article')).not.toBeInTheDocument();

  await studio.request.fill('Second');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent('SecondUpdated again.Set the title to “Second title”Undo');
  expect(historyOf(studio.bodies[firstReplyRequests])).toEqual(historyOf(studio.bodies[0]));
});

/** Streams a batch of edit calls in one model round. */
function editRound(inputs: { key: string; text: string }[]) {
  return () =>
    sseResponse([
      `data: ${JSON.stringify({
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: inputs.map((input, index) => ({
                index,
                id: `edit-${index}`,
                type: 'function',
                function: { name: 'text_set', arguments: JSON.stringify(input) },
              })),
            },
            finish_reason: null,
          },
        ],
      })}\n\n`,
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n',
    ]);
}

const SETUP_TITLES = Array.from(
  { length: 39 },
  (_, i) =>
    `Setup ${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`,
);
const SETUP_LABELS = [
  ...SETUP_TITLES.map((text) => `Set the title to “${text}”`),
  'Set the description to “Setup description”',
];
const TOOL_LIMIT_COPY =
  'Stopped at 40 edits and data checks, the most one reply can make, so a single request can’t run on indefinitely. The changes so far are kept as one step you can undo.';

async function limitedReply(after: (() => Response)[] = []) {
  const studio = await panel([
    editRound([
      ...SETUP_TITLES.map((text) => ({ key: 'title', text })),
      { key: 'subtitle', text: 'Setup description' },
      { key: 'title', text: 'Over the limit' },
    ]),
    ...after,
  ]);
  await studio.request.fill('Set up this chart');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent(`${SETUP_LABELS.join('')}${TOOL_LIMIT_COPY}UndoContinue`);
  await expect.element(reply.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await expect.element(reply.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue(SETUP_TITLES[38]);
  await expect
    .element(studio.getByRole('textbox', { name: 'Description', exact: true }))
    .toHaveValue('Setup description');
  return studio;
}

it('Continue after the tool-call limit sends the typed request and exact early-ending note, keeping both replies’ edits', async () => {
  const live = held();
  const studio = await limitedReply([
    editRound([{ key: 'source', text: 'Agency data' }]),
    live.response,
  ]);
  const replies = studio.log.getByRole('article', { name: 'Assistant reply' });
  const first = replies.nth(0);
  // The preview of a typed Continue must match the button's entire request, including context.
  await studio.request.fill('Continue');
  await seeSentPreview(studio);
  const bodyRegion = studio.getByRole('region', { name: 'Request body', exact: true });
  await expect.element(bodyRegion).toBeVisible();
  const expectedBody: unknown = JSON.parse(bodyRegion.element().textContent ?? '');
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  await studio.request.fill('Draft for later');
  await first.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect
    .element(replies.nth(1).getByRole('list', { name: 'What changed' }))
    .toHaveTextContent('Set the source to “Agency data”');
  expect(studio.bodies[1]).toEqual(expectedBody);
  expect(historyOf(studio.bodies[1])).toEqual([
    ...(historyOf(studio.bodies[0]) as unknown[]),
    { role: 'user', content: lastUserContent(studio.bodies[0]) },
    {
      role: 'assistant',
      content: `[This reply ended before it finished: it reached the toolCalls limit. These changes were applied and kept: ${SETUP_LABELS.join('; ')}.]`,
    },
  ]);
  await expect
    .element(studio.log.getByRole('article', { name: 'Your request' }).nth(1))
    .toHaveTextContent('Continue');
  await expect.element(studio.request).toHaveValue('Draft for later');
  await expect
    .element(first.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(replies.nth(1).getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  live.end();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  const second = replies.nth(1);
  await expect.element(second).toHaveTextContent('Set the source to “Agency data”Undo');
  await expect
    .element(second.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(first.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue(SETUP_TITLES[38]);
  await expect
    .element(studio.getByRole('textbox', { name: 'Description', exact: true }))
    .toHaveValue('Setup description');
  await expect
    .element(studio.getByRole('textbox', { name: 'Source name', exact: true }))
    .toHaveValue('Agency data');
  await second.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Source name', exact: true }))
    .toHaveValue('Source: Company annual reports (SEC 10-K filings)');
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue(SETUP_TITLES[38]);
  await editorHistoryButton(studio, 'Undo').click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue('Amazon pulls away from its peers');
  await expect
    .element(studio.getByRole('textbox', { name: 'Description', exact: true }))
    .toHaveValue('Annual revenue, 2019–2024 · $ billions');
});

it('Continue on a limit reply is absent for a viewer', async () => {
  const studio = await limitedReply();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const { store } = await openStore();
  const [chart] = await store.list();
  await holdChartLock(chart.id);
  await studio.getByRole('link', { name: SETUP_TITLES[38], exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toBeDisabled();
  const reply = studio.getByRole('log').getByRole('article', { name: 'Assistant reply' });
  await expect.element(reply.getByText(TOOL_LIMIT_COPY, { exact: true })).toBeVisible();
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
});

it('Continue on a token limit needs no edits and disappears when disconnected', async () => {
  const studio = await panel([
    () =>
      sseResponse([
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
      ]),
  ]);
  await studio.request.fill('Explain this chart');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent(
      'Stopped because the model’s answer reached the longest one reply allows. The changes so far are kept as one step you can undo.Continue',
    );
  await expect.element(reply.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  await expect
    .element(reply.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
  await forgetProvider(studio);
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
});

it('Continue disappears after remounting the saved limit transcript', async () => {
  const studio = await limitedReply();
  const hash = location.hash;
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const { store } = await openStore();
  const [chart] = await store.list();
  const saved = await store.get(chart.id);
  if (!saved?.assistant) throw new Error('Expected saved transcript');
  await studio.rerender(<p>Reopening the saved chart</p>);
  history.replaceState(null, '', hash);
  await studio.rerender(<App />);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Model: test-model', exact: true }))
    .toBeVisible();
  const reply = studio.getByRole('log').getByRole('article', { name: 'Assistant reply' });
  await expect.element(reply).toHaveTextContent(`${SETUP_LABELS.join('')}${TOOL_LIMIT_COPY}`);
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
});

it('Continue disappears after choosing another model', async () => {
  const studio = await limitedReply();
  await studio.getByRole('button', { name: 'Model: test-model', exact: true }).click();
  await studio
    .getByRole('dialog', { name: 'Model', exact: true })
    .getByRole('textbox', { name: 'Model', exact: true })
    .fill('another-model');
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('button', { name: 'Model: another-model', exact: true }))
    .toBeVisible();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect.element(reply).toHaveTextContent(`${SETUP_LABELS.join('')}${TOOL_LIMIT_COPY}`);
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
});

it('Continue leaves pending publish checks in the composer and sends none of them', async () => {
  const studio = await limitedReply([() => sseResponse([delta('Finished.'), STOP_FRAME])]);
  await studio.getByRole('link', { name: /^Publish/ }).click();
  const message = 'Alt text is automatic. Write one in Annotate.';
  await studio
    .getByRole('region', { name: 'Checks' })
    .getByRole('listitem')
    .filter({ hasText: message })
    .getByRole('button', { name: 'Fix with assistant', exact: true })
    .click();
  await expect.element(studio.request).toHaveValue(message);
  await seeSentPreview(studio);
  const body = studio.getByRole('region', { name: 'Request body', exact: true });
  await expect.element(body).toBeVisible();
  const pending: unknown = JSON.parse(body.element().textContent ?? '');
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  const { store } = await openStore();
  const [chart] = await store.list();
  const saved = await store.get(chart.id);
  if (!saved) throw new Error('Expected saved chart');
  const project = parseProject(saved.body);
  expect(lastUserContent(pending)).toBe(
    buildTurnMessage(project, false, message, { checks: [message] }).text,
  );
  await studio.log.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  expect(lastUserContent(studio.bodies.at(-1))).toBe(
    buildTurnMessage(project, false, 'Continue').text,
  );
  await expect.element(studio.request).toHaveValue(message);
  await seeSentPreview(studio);
  await expect.element(body).toBeVisible();
  const after: unknown = JSON.parse(body.element().textContent ?? '');
  expect(lastUserContent(after)).toBe(lastUserContent(pending));
});

it('Continue is absent with a connected key and no chosen model', async () => {
  const studio = await limitedReply();
  await forgetProvider(studio);
  await keepKey('openrouter', 'test-openrouter-key', { remember: false });
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: SETUP_TITLES[38], exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Model: Choose a model', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await expect
    .element(studio.log.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.log.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(`${SETUP_LABELS.join('')}${TOOL_LIMIT_COPY}`);
});
