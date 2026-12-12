/** Exercises Continue after the tool-call limit and the token limit. */

import { sseResponse } from '@openstudio/assistant/test/sse';
import { parseProject } from '@openstudio/core/project';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { openStore } from '../store/open-store';
import { forgetProvider, seeSentPreview } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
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

const SETUP_TITLES = Array.from(
  { length: 39 },
  (_, i) =>
    `Setup ${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`,
);

const SETUP_LABELS = [
  ...SETUP_TITLES.map((text) => `Set the title to “${text}”`),
  'Set the description to “Setup description”',
];

const TOOL_LIMIT_COPY = 'Stopped at the 40-edit limitChanges so far are one undo step.';

async function limitedReply(after: (() => Response)[] = []) {
  // Send must finish before processing 40 edits can block the browser’s click acknowledgement.
  const sent = Promise.withResolvers<void>();
  const edits = editRound([
    ...SETUP_TITLES.map((text) => ({ key: 'title', text })),
    { key: 'subtitle', text: 'Setup description' },
    { key: 'title', text: 'Over the limit' },
  ]);
  const studio = await panel([() => sent.promise.then(edits), ...after]);
  await studio.request.fill('Set up this chart');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  sent.resolve();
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

// Runs the 40-edit limit end to end; each edit re-renders the editor, so it took up to 27.5 s
// in a loaded six-shard Linux run. The waits inside keep the 5 s default.
const TOOL_LIMIT_TIMEOUT = 90_000;

const TOKEN_LIMIT_COPY = 'Stopped at the answer length limitChanges so far are one undo step.';

/**
 * A reply that ends on the model's token limit with no edits. Continue's offer doesn't depend
 * on which limit ended the reply, so the cases about when it shows start here, not from 40 edits.
 */
async function tokenLimitedReply(after: (() => Response)[] = []) {
  const studio = await panel([
    () =>
      sseResponse([
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
      ]),
    ...after,
  ]);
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

it(
  'Continue after the tool-call limit sends the typed request and exact early-ending note, keeping both replies’ edits',
  async () => {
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
  },
  TOOL_LIMIT_TIMEOUT,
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
  await expect.element(reply).toHaveTextContent(TOKEN_LIMIT_COPY);
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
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
  await expect.element(reply).toHaveTextContent(TOKEN_LIMIT_COPY);
  await expect
    .element(reply.getByRole('button', { name: 'Continue', exact: true }))
    .not.toBeInTheDocument();
});

it('Continue leaves pending publish checks in the composer and sends none of them', async () => {
  const studio = await tokenLimitedReply([() => sseResponse([delta('Finished.'), STOP_FRAME])]);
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
