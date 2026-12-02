/** Drives the panel through real editor commands and the custom provider's recorded network. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import suggestions from '@openstudio/assistant/test/recordings/openai/session-suggest-title.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { holdChartLock } from '../test/chart-lock';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';

const STOPPED = 'Stopped. The changes made before that are kept as one step you can undo.';
const encoder = new TextEncoder();
afterEach(async () => {
  await forgetKey('custom');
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
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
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
  await expect
    .element(studio.request)
    .toHaveAccessibleDescription('Enter sends. Shift+Enter starts a new line.');
  await studio.request.fill('  First line');
  await studio.userEvent.keyboard('{Shift>}{Enter}{/Shift}');
  await studio.userEvent.keyboard('Second line  {Enter}');
  await expect
    .element(studio.log.getByRole('article', { name: 'Your request' }))
    .toHaveTextContent('YouFirst line Second line');
  await expect
    .poll(() => studio.log.getByRole('article', { name: 'Your request' }).element().textContent)
    .toEqual('YouFirst line\nSecond line');
  await expect.element(studio.request).toHaveValue('');
  await expect.element(studio.request).toHaveFocus();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'true');
  await expect
    .element(studio.getByRole('status', { name: 'Working' }))
    .toHaveTextContent('Working');
  await studio.request.fill('Draft for later');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.request).toHaveValue('Draft for later');
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  live.end();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect.element(studio.getByRole('status', { name: 'Working' })).not.toBeInTheDocument();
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
    .toHaveTextContent(
      'YouSet a titleAssistantUpdated the title.Set the title to “Assistant title”Undo',
    );
  await studio.request.fill('Explain');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
  live.push(delta('First.'));
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'YouSet a titleAssistantUpdated the title.Set the title to “Assistant title”YouExplainAssistantFirst.Working',
    );
  live.push(delta(' Second.'));
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'YouSet a titleAssistantUpdated the title.Set the title to “Assistant title”YouExplainAssistantFirst. Second.Working',
    );
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.element(studio.request).toHaveFocus();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `YouSet a titleAssistantUpdated the title.Set the title to “Assistant title”YouExplainAssistant${STOPPED}`,
    );
  await studio.request.fill('Again');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `YouSet a titleAssistantUpdated the title.Set the title to “Assistant title”YouExplainAssistant${STOPPED}YouAgainAssistantWorking`,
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
      'YouFirstAssistantUpdated the title.Set the title to “Assistant title”YouSecondAssistantUpdated again.Set the title to “Second title”Undo',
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
      'YouFirstAssistantUpdated the title.Set the title to “Assistant title”YouSecondAssistantUpdated again.Set the title to “Second title”YouNo editsAssistantNo changes.',
    );
});

it('shows title options, applies Use this, previews the exact next body and forgets the connection', async () => {
  const live = held();
  const studio = await panel([...suggestions.exchanges.map(replay), live.response]);
  await studio.request.fill('Suggest a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent('YouSuggest a titleAssistantHere are two options.');
  await expect.element(studio.getByText('Revenue by company', { exact: true })).toBeVisible();
  await expect.element(studio.getByText('Big Tech revenue', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Use this', exact: true }).nth(1).click();
  await expect
    .element(studio.getByRole('button', { name: 'Big Tech revenue, document menu', exact: true }))
    .toBeVisible();
  await studio.getByText('Send rows for this chart', { exact: true }).click();
  await expect
    .element(studio.getByRole('switch', { name: 'Send rows for this chart', exact: true }))
    .toBeChecked();
  await expect
    .element(studio.getByText('Rows are sent for this chart.', { exact: true }))
    .toBeVisible();
  await studio.request.fill('  Explain the data  ');
  await studio.getByRole('button', { name: 'See what is sent', exact: true }).click();
  const bodyRegion = studio.getByRole('region', { name: 'Request body', exact: true });
  await expect.element(bodyRegion).toBeVisible();
  const body = bodyRegion.element().textContent;
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => studio.bodies.at(-1)).toEqual(JSON.parse(body ?? ''));
  live.end();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await studio.getByRole('button', { name: 'Forget key', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
    .toBeVisible();
  await expect.element(studio.request).toBeDisabled();
  await expect
    .element(
      studio.getByText('The assistant needs a connection. Everything else works offline.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'YouSuggest a titleAssistantHere are two options.YouExplain the dataAssistant',
    );
  await studio.getByRole('button', { name: 'See what is sent', exact: true }).click();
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
  await expect
    .element(studio.getByRole('button', { name: 'Forget key', exact: true }))
    .toBeDisabled();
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
  await studio.getByRole('button', { name: 'Forget key', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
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
