/** Exercises the assistant panel's composer, streaming, Stop, Undo, title suggestions and viewer limits. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import suggestions from '@openstudio/assistant/test/recordings/openai/session-suggest-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { parseAssistantRecord } from '@openstudio/library/assistant-record';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { openStore } from '../store/open-store';
import {
  forgetProvider,
  openProviderMenu,
  openSentOptions,
  seeSentPreview,
} from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { modelText, modelTools } from '../test/network/models';
import { openedChartId } from '../test/opened-chart-id';
import { delta, held, panel, replay } from './assistant-panel.test-support';
import { forgetKey } from './keys/vault';

const STOPPED = 'Stopped. Nothing changed.';

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('openrouter');
  vi.restoreAllMocks();
});

it('a blank request cannot be sent', async () => {
  const studio = await panel();
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await studio.request.fill('   ');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.log.getByRole('article')).not.toBeInTheDocument();
  await expect.element(studio.getByText('Request', { exact: true })).not.toBeInTheDocument();
  await expect.element(studio.request).toHaveAccessibleName('Request');
  await expect.element(studio.request).not.toHaveAccessibleDescription();
  expect(studio.bodies).toEqual([]);
});

it('Enter during IME composition keeps the draft without sending', async () => {
  const studio = await panel();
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
  await expect.element(studio.log.getByRole('article')).not.toBeInTheDocument();
  expect(studio.bodies).toEqual([]);
});

it('Enter sends trimmed multiline text, clears and focuses the field and shows Thinking', async () => {
  const live = held();
  const studio = await panel([live.response]);
  await studio.request.fill('  First line');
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
});

it('Enter while a reply runs keeps the draft unsent until the reply ends', async () => {
  const live = held();
  const studio = await panel([live.response]);
  await studio.request.fill('First');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'true');
  await studio.request.fill('Draft for later');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.request).toHaveValue('Draft for later');
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  expect(studio.bodies).toHaveLength(1);
  live.end();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect.element(studio.getByRole('status', { name: 'Thinking' })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Stop', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.request).toHaveValue('Draft for later');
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
      'Set a titleUpdated the title.Set the title to “Assistant title”AppliedUndo',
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
      'Set a titleUpdated the title.Set the title to “Assistant title”AppliedExplainFirst.Writing a reply',
    );
  live.push(delta(' Second.'));
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Set a titleUpdated the title.Set the title to “Assistant title”AppliedExplainFirst. Second.Writing a reply',
    );
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.element(studio.request).toHaveFocus();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `Set a titleUpdated the title.Set the title to “Assistant title”AppliedUndoExplainFirst. Second.${STOPPED}Edit requestTry again`,
    );
  await studio.request.fill('Again');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `Set a titleUpdated the title.Set the title to “Assistant title”AppliedExplainFirst. Second.${STOPPED}AgainThinking`,
    );
  next.end();
});

it('only the reply whose step is current offers Undo, and undoing it hands Undo to the reply before', async () => {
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
      'FirstUpdated the title.Set the title to “Assistant title”SupersededSecondUpdated again.Set the title to “Second title”AppliedUndo',
    );
  await studio.log.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'FirstUpdated the title.Set the title to “Assistant title”AppliedUndoSecondUpdated again.Set the title to “Second title”UndoneRedo',
    );
  await studio.request.fill('No edits');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'FirstUpdated the title.Set the title to “Assistant title”AppliedUndoSecondUpdated again.Set the title to “Second title”UndoneRedoNo editsNo changes.No chart changes in this reply.',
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
  await expect
    .element(studio.log)
    .toHaveTextContent('Suggest a titleHere are two options.Set the title to “Big Tech revenue”');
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
    .toHaveTextContent(
      'Suggest a titleHere are two options.Set the title to “Big Tech revenue”Explain the data',
    );
  await seeSentPreview(studio);
  await expect
    .element(studio.getByRole('dialog', { name: 'What is sent', exact: true }))
    .toHaveTextContent(
      'What is sentSend routes your chart request directly to the provider you connect.Your wordsThe request you are writingThe chartIts settings: type, title, colors, axes, labels and notesColumnsyear, date, 2019-01-01 to 2024-01-01; revenue, number, 71 to 638; company, text, 5 category valuesRowsCurrent chart rows: off.ToolsAvailable edits and calculations. Results may follow during the reply.Connect a provider to see the request body.Close',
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

it.each([false, true])(
  'disconnects and shows setup when storage denies forgetting (remembered: %s)',
  async (remember) => {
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
        .toHaveTextContent(
          'This browser can’t remember keys here. Keep the key for this tab only.',
        );
    else await expect.element(error).not.toBeInTheDocument();
    denied.mockRestore();
  },
);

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

it('Stop keeps finished title choices usable in one undo step', async () => {
  const live = held();
  const studio = await panel([replay(suggestions.exchanges[0]), live.response]);
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await studio.request.fill('Suggest a title');
  await button('Send').click();
  await expect.element(studio.getByText('Revenue by company', { exact: true })).toBeVisible();
  await button('Stop').click();
  await expect
    .element(studio.log)
    .toHaveTextContent('Suggest a titleStopped. Nothing changed.Edit requestTry again');
  await button('Use this').nth(0).click();
  await expect.element(button('Revenue by company, document menu')).toBeVisible();
  const undo = studio
    .getByRole('main', { name: 'Canvas' })
    .getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Set the title to “Revenue by company”');
  await undo.click();
  await expect.element(button('Amazon pulls away from its peers, document menu')).toBeVisible();
  await expect.element(undo).toBeDisabled();
});

it('Stop restores the unfinished request and retry after reopening', async () => {
  const live = held();
  const studio = await panel(
    [replay(suggestions.exchanges[0]), live.response, ...suggestions.exchanges.map(replay)],
    undefined,
    true,
  );
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  const prompt = 'Suggest a title';
  await studio.request.fill(prompt);
  await button('Send').click();
  live.push(delta('Here are'));
  await expect.element(studio.log.getByText('Here are', { exact: true })).toBeVisible();
  await expect.element(studio.getByText('Revenue by company', { exact: true })).toBeVisible();
  await button('Stop').click();
  await expect
    .element(studio.log)
    .toHaveTextContent(`${prompt}Here are${STOPPED}Edit requestTry again`);
  await expect.element(button('Use this').nth(1)).toBeEnabled();
  await expect.element(button('Try again')).toBeVisible();
  await expect.element(button('Edit request')).toBeVisible();
  const id = openedChartId();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const { store } = await openStore();
  await expect
    .poll(async () => (await store.getAssistant(id))?.transcript.entries.at(-1))
    .toMatchObject({ role: 'assistant', status: 'stopped', text: 'Here are', changes: [] });
  const record = await store.getAssistant(id);
  expect(parseAssistantRecord(record)).toEqual(record);
  await studio.getByRole('link', { name: 'Amazon pulls away from its peers', exact: true }).click();
  await button('Assistant').click();
  await expect
    .element(studio.log)
    .toHaveTextContent(`${prompt}Here are${STOPPED}Edit requestTry again`);
  await expect.element(button('Undo and try again')).not.toBeInTheDocument();
  await studio.log
    .getByRole('article', { name: 'Assistant reply' })
    .getByRole('region', { name: 'Unfinished request' })
    .getByRole('button', { name: 'Edit request' })
    .click();
  await expect.element(studio.request).toHaveValue(prompt);
  await button('Try again').click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      `${prompt}Here are${STOPPED}Earlier messages weren’t sent.${prompt}Here are two options.`,
    );
});

it('an ordinary chart ideas request cannot apply a list as descriptions', async () => {
  const studio = await panel([
    () =>
      modelTools([
        {
          name: 'suggest_text',
          input: {
            field: 'description',
            options: ['A table of both measures', 'A bar chart of revenue'],
          },
        },
      ]),
    () => modelText('Here are two chart ideas.'),
  ]);
  await studio.request.fill('Suggest charts with titles and descriptions.');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.log)
    .toHaveTextContent('Suggest charts with titles and descriptions.Here are two chart ideas.');
  await expect.element(studio.getByText('A table of both measures', { exact: true })).toBeVisible();
  await expect.element(studio.getByText('A bar chart of revenue', { exact: true })).toBeVisible();
  expect(
    studio
      .getByRole('button', { name: 'Use this', exact: true })
      .elements()
      .map((button) => button.textContent),
  ).toEqual([]);
});

it('Stop keeps recovery in view under a long reply at minimum panel width', async () => {
  const live = held();
  const studio = await panel([live.response]);
  const separator = studio.getByRole('separator', { name: 'Resize assistant' });
  await separator.element().focus();
  await studio.userEvent.keyboard('{Home}');
  await expect.element(separator).toHaveAttribute('aria-valuenow', '280');
  await studio.request.fill('Explain every company');
  await studio.userEvent.keyboard('{Enter}');
  live.push(delta('A long explanation. '.repeat(300)));
  await expect.element(studio.log.getByText(/^A long explanation/)).toBeVisible();
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.element(studio.log.getByText(STOPPED, { exact: true })).toBeVisible();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .poll(() => {
      const log = studio.log.element().getBoundingClientRect();
      return reply
        .getByRole('button')
        .elements()
        .filter((button) => {
          const bounds = button.getBoundingClientRect();
          return bounds.top >= log.top && bounds.bottom <= log.bottom && bounds.right <= log.right;
        })
        .map((button) => button.textContent);
    })
    .toEqual(['Edit request', 'Try again']);
});
