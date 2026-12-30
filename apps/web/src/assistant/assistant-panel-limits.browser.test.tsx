/** Exercises Continue after the provider's answer length limit, with and without edits. */

import { SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { parseProject } from '@openstudio/core/project';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { openStore } from '../store/open-store';
import { forgetProvider, seeSentPreview } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { importData } from '../test/data-step';
import { modelText } from '../test/network/models';
import {
  delta,
  editorHistoryButton,
  held,
  historyOf,
  lastUserContent,
  panel,
  STOP_FRAME,
} from './assistant-panel.test-support';
import { buildTurnMessage } from './assistant-preview';
import { forgetKey } from './keys/vault';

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

const SETUP_LABELS = [
  'Set the title to “Setup title”',
  'Set the description to “Setup description”',
];

const LENGTH_FRAME =
  'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n';

const TOKEN_LIMIT_COPY = 'Stopped at the answer length limitNothing was changed.';

/** A reply that makes two edits, then is cut off by the provider's own length limit. */
async function limitedReply(after: (() => Response)[] = []) {
  const studio = await panel([
    editRound([
      { key: 'title', text: 'Setup title' },
      { key: 'subtitle', text: 'Setup description' },
    ]),
    () => sseResponse([LENGTH_FRAME]),
    ...after,
  ]);
  await studio.request.fill('Set up this chart');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent(
      `Changed 2 settings.${SETUP_LABELS.join('')}Stopped at the answer length limitPartially appliedUndoContinue`,
    );
  await expect.element(reply.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await expect.element(reply.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue('Setup title');
  await expect
    .element(studio.getByRole('textbox', { name: 'Description', exact: true }))
    .toHaveValue('Setup description');
  return studio;
}

/**
 * A reply that ends on the model's token limit with no edits. Continue's offer doesn't depend
 * on whether the reply made edits, so the cases about when it shows start here.
 */
async function tokenLimitedReply(after: (() => Response)[] = []) {
  const studio = await panel([() => sseResponse([LENGTH_FRAME]), ...after]);
  await studio.request.fill('Explain this chart');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect.element(reply).toHaveTextContent(`${TOKEN_LIMIT_COPY}Continue`);
  await expect.element(reply.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  await expect
    .element(reply.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
  return studio;
}

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('openrouter');
  vi.restoreAllMocks();
});

it('Continue after a length-limited reply with edits sends the typed request and exact early-ending note, keeping both replies’ edits', async () => {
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
  // The first reply took two requests: its edits, then the round the provider cut off.
  expect(studio.bodies[2]).toEqual(expectedBody);
  expect(historyOf(studio.bodies[2])).toEqual([
    ...(historyOf(studio.bodies[0]) as unknown[]),
    { role: 'user', content: lastUserContent(studio.bodies[0]) },
    {
      role: 'assistant',
      content: `[This reply ended before it finished: it reached the maxTokens limit. These changes were applied and kept: ${SETUP_LABELS.join('; ')}.]`,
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
  await expect
    .element(second)
    .toHaveTextContent('Changed 1 setting.Set the source to “Agency data”AppliedUndo');
  await expect
    .element(second.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(first.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue('Setup title');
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
    .toHaveValue('Setup title');
  await editorHistoryButton(studio, 'Undo').click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue('Amazon pulls away from its peers');
  await expect
    .element(studio.getByRole('textbox', { name: 'Description', exact: true }))
    .toHaveValue('Annual revenue, 2019–2024 · $ billions');
});

it.each(['model', 'reopen', 'replace'])(
  'explains once when earlier messages stay private after %s',
  async (kind) => {
    const studio = await panel(
      [
        editRound([{ key: 'title', text: 'Revenue' }]),
        () => modelText('Changed.'),
        () => modelText('Shorter.'),
        () => modelText('Done.'),
      ],
      undefined,
      true,
    );
    const button = (name: string) => studio.getByRole('button', { name, exact: true });
    const request = studio.getByRole('textbox', { name: 'Request', exact: true });
    const log = studio.getByRole('log');
    const line = 'Earlier messages weren’t sent.';
    await request.fill('Set the title to Revenue');
    await button('Send').click();
    await expect.element(log.getByText('Changed.', { exact: true })).toBeVisible();
    await expect.element(log.getByText(line)).not.toBeInTheDocument();
    if (kind === 'model') {
      await button('Model: test-model').click();
      await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('larger');
      await studio.userEvent.keyboard('{Escape}');
    } else if (kind === 'reopen') {
      await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
      await studio.getByRole('link', { name: 'Revenue', exact: true }).click();
      await button('Assistant').click();
    } else {
      await studio.getByRole('link', { name: 'Data', exact: true }).click();
      await importData(
        studio,
        'year,company,revenue\n2025-01-01,Apple,400\n2026-01-01,Apple,450',
        {},
      );
    }
    await expect.element(request).toBeEnabled();
    await expect.element(log.getByText(line)).not.toBeInTheDocument();
    const words = 'Make it shorter';
    await request.fill(words);
    await seeSentPreview(studio);
    const preview = JSON.parse(
      studio.getByRole('region', { name: 'Request body', exact: true }).element().textContent ?? '',
    );
    await button('Close').click();
    await button('Send').click();
    await expect.element(log.getByText('Shorter.', { exact: true })).toBeVisible();
    const message = lastUserContent(studio.bodies[2]);
    expect(historyOf(studio.bodies[2])).toEqual([{ role: 'system', content: SYSTEM_PROMPT }]);
    expect(message).toContain(words);
    expect(studio.bodies[2]).toEqual(preview);
    await expect.element(log.getByText(line, { exact: true })).toBeVisible();
    await request.fill('Thanks');
    await button('Send').click();
    await expect.element(log.getByText('Done.', { exact: true })).toBeVisible();
    expect(log.getByText(line, { exact: true }).elements()).toHaveLength(1);
    expect(historyOf(studio.bodies[3])).toEqual([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: message },
      { role: 'assistant', content: 'Shorter.' },
    ]);
  },
);

it('Continue on a limit reply is absent for a viewer', async () => {
  const studio = await tokenLimitedReply();
  const { store } = await openStore();
  const [chart] = await store.list();
  // Another tab takes the chart while this reply is still the one Continue would extend.
  await holdChartLock(chart.id, true);
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toBeDisabled();
  const reply = studio.getByRole('log').getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply.getByText('Stopped at the answer length limit', { exact: true }))
    .toBeVisible();
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
});

it('Continue on a token limit needs no edits and disappears when disconnected', async () => {
  const studio = await tokenLimitedReply();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await forgetProvider(studio);
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await reply.getByRole('button', { name: 'Edit request', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('Explain this chart');
});

it('Continue disappears after remounting the saved limit transcript', async () => {
  const studio = await tokenLimitedReply();
  const hash = location.hash;
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const { store } = await openStore();
  const [chart] = await store.list();
  const saved = await store.get(chart.id);
  if (!saved?.assistant) throw new Error('Expected saved transcript');
  await studio.rerender(<p>Reopening the saved chart</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect
    .element(studio.getByText('Reopening the saved chart', { exact: true }))
    .toBeVisible();
  history.replaceState(null, '', hash);
  await studio.rerender(<App />);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Model: test-model', exact: true }))
    .toBeVisible();
  const reply = studio.getByRole('log').getByRole('article', { name: 'Assistant reply' });
  await expect.element(reply).toHaveTextContent(`${TOKEN_LIMIT_COPY}Edit request`);
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await reply.getByRole('button', { name: 'Edit request', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('Explain this chart');
});

it('Continue disappears after choosing another model', async () => {
  const studio = await tokenLimitedReply();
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
  await expect.element(reply).toHaveTextContent(`${TOKEN_LIMIT_COPY}Edit request`);
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
  await reply.getByRole('button', { name: 'Edit request', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('Explain this chart');
});

it('Continue leaves pending publish checks in the composer and sends none of them', async () => {
  const studio = await tokenLimitedReply([() => sseResponse([delta('Finished.'), STOP_FRAME])]);
  await studio.getByRole('link', { name: /^Publish/ }).click();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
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
