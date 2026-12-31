/** Exercises a failed assistant reply: kept changes, Try again, Undo and try again, and New conversation. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import twiceFailed from '@openstudio/assistant/test/recordings/openai/session-twice-failed.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, expect, it, vi } from 'vitest';
import { forgetProvider, openSentOptions } from '../test/assistant';
import { findDataKeys } from '../test/find-data';
import { network } from '../test/network/browser';
import { modelText, modelTools, stubCustomModel } from '../test/network/models';
import { refuseRequests, STUDIO_V1 } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { preview } from '../test/visualize-step';
import {
  delta,
  editorHistoryButton,
  historyOf,
  lastUserContent,
  panel,
  replay,
  STOP_FRAME,
} from './assistant-panel.test-support';
import { forgetKey } from './keys/vault';
import { CHAT, close, open, send, setup } from './organization.test-support';

/** A reply that sets the title, then gets the same empty-note refusal twice. */
const FAILING_REPLY = [replay(twiceFailed.exchanges[0]), replay(twiceFailed.exchanges[1])];

/** The early-ending note for the failed reply once its change is undone. */
const UNDONE_NOTE =
  '[This reply ended before it finished: annotation_add kept failing; its last error was: Enter text for the annotation.. These changes were applied, then the author undid them: Set the title to “Temporary change”.]';

/** The history a request after the undone failed reply should send. */
function undoneHistory(firstBody: unknown): unknown {
  return [
    ...(historyOf(firstBody) as unknown[]),
    { role: 'user', content: lastUserContent(firstBody) },
    { role: 'assistant', content: UNDONE_NOTE },
  ];
}

async function failedReply(after: (() => Response)[] = []) {
  const studio = await panel([...FAILING_REPLY, ...after]);
  await studio.request.fill('Set the title and add an empty note');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  return studio;
}

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('openrouter');
  vi.restoreAllMocks();
});

it('a failed reply keeps its change and shows the plain sentence, what was kept, the exact refusal and retries', async () => {
  const studio = await failedReply([() => sseResponse([delta('Nothing to do.'), STOP_FRAME])]);
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .toBeVisible();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent(
      'Changed 1 setting.Set the title to “Temporary change”It couldn’t finish: a chart change kept failing.DetailsEnter text for the annotation.Try againUndo and try againPartially appliedUndoEdit request',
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
  // The canvas toolbar's Undo reaches the session through useAssistant, which retires the
  // reply's Undo and rewrites the note the next request carries.
  await editorHistoryButton(studio, 'Undo').click();
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(reply.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
  await studio.request.fill('Anything else?');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  expect(studio.bodies).toHaveLength(3);
  expect(historyOf(studio.bodies[2])).toEqual(undoneHistory(studio.bodies[0]));
});

it('Try again skips a kept note but a separate request can add the same note', async () => {
  const note = {
    name: 'annotation_add',
    input: { draft: { kind: 'text', x: '2024', y: '600', text: 'Peak' } },
  };
  const add = () => modelTools([note]);
  const studio = await panel([
    add,
    () => Response.json({ error: { message: 'Bad request' } }, { status: 400 }),
    add,
    () => modelText('Finished.'),
    add,
    () => modelText('Added another.'),
  ]);
  const notes = () =>
    preview(studio)
      .getByText('Peak', { exact: true })
      .elements()
      .map((el) => el.textContent);
  await studio.request.fill('Add a Peak note');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.log.getByRole('button', { name: 'Try again', exact: true }))
    .toBeVisible();
  await expect.poll(notes).toEqual(['Peak']);
  await studio.log.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(studio.log.getByText('Finished.', { exact: true })).toBeVisible();
  expect(notes()).toEqual(['Peak']);
  await studio.request.fill('Add another identical Peak note');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.log.getByText('Added another.', { exact: true })).toBeVisible();
  await expect.poll(notes).toEqual(['Peak', 'Peak']);
  await editorHistoryButton(studio, 'Undo').click();
  await expect.poll(notes).toEqual(['Peak']);
});

it('a request too large with rows off offers a new conversation that can send', async () => {
  const studio = await panel([
    () => Response.json({ error: { message: 'Too long' } }, { status: 413 }),
    () => modelText('Ready.'),
  ]);
  await studio.request.fill('Describe it');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(
      studio.log.getByText(
        'This request is too large for the model. Start a new conversation or choose a larger model.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await studio.getByRole('button', { name: 'Assistant options' }).click();
  await studio.getByRole('menuitem', { name: 'New conversation' }).click();
  await studio.request.fill('Describe it');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.log).toHaveTextContent('Describe itReady.');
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

it('Undo and try again reverts the kept change and resends the request with the undo in its history', async () => {
  const studio = await failedReply([() => sseResponse([delta('Added nothing.'), STOP_FRAME])]);
  await studio.log.getByRole('button', { name: 'Undo and try again', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  await expect
    .element(studio.getByRole('button', { name: 'Temporary change, document menu', exact: true }))
    .not.toBeInTheDocument();
  expect(studio.bodies).toHaveLength(3);
  // The same text on the same starting project builds the same request as the first send.
  expect(lastUserContent(studio.bodies[2])).toEqual(lastUserContent(studio.bodies[0]));
  expect(historyOf(studio.bodies[2])).toEqual(undoneHistory(studio.bodies[0]));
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
      'Changed 1 setting.Set the title to “Temporary change”It couldn’t finish: a chart change kept failing.DetailsEnter text for the annotation.Partially appliedUndoEdit request',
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
    .toHaveTextContent('FirstUpdated the title.Set the title to “Assistant title”AppliedUndo');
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
    .toHaveTextContent('SecondUpdated again.Set the title to “Second title”AppliedUndo');
  expect(historyOf(studio.bodies[firstReplyRequests])).toEqual(historyOf(studio.bodies[0]));
});

const rowsCall = { name: 'compute_rows', input: { transforms: [] } };
const needsRows = 'This needs individual chart rows. They are off.';
const scope =
  'Custom endpoint will receive all rows up to 5,000, otherwise the first 200, for this reply and its tool calls. Later requests may include values in the answer or chart text.';
const share = 'Share once and retry';

it('offers a single share below the applied edits and retries only unfinished work', async () => {
  const studio = await panel([
    () =>
      modelTools([
        { name: 'text_set', input: { key: 'title', text: 'Annual revenue' } },
        rowsCall,
        rowsCall,
      ]),
    () => modelText('Finished.'),
  ]);
  await send(studio, 'Title and list companies');
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent(
      `Changed 1 setting.Set the title to “Annual revenue”${needsRows}The changes above were applied. The rest of the request is unfinished.${scope}DetailsRows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.${share}Keep rows offUndo and try againPartially appliedUndoEdit request`,
    );
  await reply.getByRole('button', { name: share, exact: true }).click();
  await expect.element(studio.log.getByText('Finished.', { exact: true })).toBeVisible();
  expect(String(lastUserContent(studio.bodies[1])).split('Author request:\n').at(-1)).toBe(
    'Title and list companies\n\nComplete only the unfinished work. Keep these applied changes: Set the title to “Annual revenue”.',
  );
  await expect.element(studio.log.getByRole('button', { name: share })).not.toBeInTheDocument();
});

it('Keep rows off closes the offer without a generic retry', async () => {
  const studio = await panel([() => modelTools([rowsCall, rowsCall])]);
  await send(studio, 'List companies');
  await studio.log.getByRole('button', { name: 'Keep rows off' }).click();
  await expect
    .element(studio.log.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(
      `${needsRows}Nothing was changed.DetailsRows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.Edit request`,
    );
  await expect
    .element(studio.log.getByRole('button', { name: /retry|try again|keep rows off/i }))
    .not.toBeInTheDocument();
  expect(studio.bodies).toHaveLength(1);
});

it('gives the workspace reason without offering a share or retry', async () => {
  const { server, studio } = await setup({ sendRows: false });
  const frames = (await modelTools([rowsCall, rowsCall]).text())
    .split('\n\n')
    .filter(Boolean)
    .map((frame) => `${frame}\n\n`);
  await server.provider.queue(CHAT, { frames });
  await open(studio);
  await send(studio, 'List companies');
  await expect
    .element(studio.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(
      'Your workspace does not send rows.DetailsRows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.Edit request',
    );
  await expect
    .element(
      studio.getByRole('log').getByRole('button', { name: /retry|try again|keep rows off/i }),
    )
    .not.toBeInTheDocument();
});

it('withdraws the share offer and explains when workspace settings become unavailable', async () => {
  const { server, studio } = await setup();
  const frames = (await modelTools([rowsCall, rowsCall]).text())
    .split('\n\n')
    .filter(Boolean)
    .map((frame) => `${frame}\n\n`);
  await server.provider.queue(CHAT, { frames });
  await open(studio);
  await send(studio, 'List companies');
  const reply = studio.getByRole('article', { name: 'Assistant reply' });
  const offer = reply.getByRole('button', { name: share });
  await expect.element(offer).toBeVisible();
  await close(studio);
  network.use(refuseRequests('GET', (path) => path === `${STUDIO_V1}/assistant`, { status: 500 }));
  await open(studio);
  const reason =
    'Row sharing is paused until workspace settings are available. Reopen the assistant to try again.';
  await expect.element(reply.getByText(reason, { exact: true })).toBeVisible();
  await expect.element(offer).not.toBeInTheDocument();
  const options = await openSentOptions(studio);
  await expect
    .element(options.getByRole('switch', { name: 'Send rows for this chart' }))
    .toBeDisabled();
  await expect.element(options.getByText(reason, { exact: true })).toBeVisible();
});

it.each([
  {
    request: 'What was South’s exact 2023 value? Check the South row only.',
    transforms: [
      { filter: { field: 'Region', equal: 'South' } },
      { aggregate: [{ op: 'max', field: '2023', as: 'Sales' }], groupby: [] },
    ],
    rows: [{ Sales: 100 }],
    answer: 'South had 100 in 2023.',
  },
  {
    request: 'List mean 2023 sales by Region.',
    transforms: [{ aggregate: [{ op: 'mean', field: '2023', as: 'Sales' }], groupby: ['Region'] }],
    rows: [
      { Region: 'North', Sales: 80 },
      { Region: 'South', Sales: 100 },
    ],
    answer: 'North averaged 80 and South averaged 100.',
  },
])(
  'offers one-time sharing after a single refusal for $request',
  async ({ request, transforms, rows, answer }) => {
    await findDataKeys({ openData: false });
    const advice = 'Tell me the values so I can answer.';
    const compute = () => modelTools([{ name: 'compute_rows', input: { transforms } }]);
    const { bodies } = stubCustomModel([
      compute,
      () => modelText(advice),
      compute,
      () => modelText(answer),
    ]);
    const project = newProject(
      tableSpec([
        { Region: 'North', 2023: 80 },
        { Region: 'South', 2023: 100 },
      ]),
    );
    const studio = await renderStudio({ project });
    await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
      .toBeVisible();
    await send(studio, request);
    const log = studio.getByRole('log', { name: 'Conversation' });
    await expect.element(log.getByText(needsRows, { exact: true })).toBeVisible();
    await expect.element(log.getByText(advice)).not.toBeInTheDocument();
    await expect.element(log.getByRole('button', { name: 'Keep rows off' })).toBeVisible();
    await log.getByRole('button', { name: share }).click();
    await expect.element(log.getByText(answer, { exact: true })).toBeVisible();
    expect(JSON.stringify(bodies[2])).not.toContain(advice);
    expect(JSON.parse(String(bodies[3].messages.at(-1)?.content)).rows).toEqual(rows);
    await expect
      .element(studio.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
      .toBeVisible();
  },
);
