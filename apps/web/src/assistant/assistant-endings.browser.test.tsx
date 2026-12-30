/** The assistant's endings describe what happened and keep recovery in the panel. */
import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { HttpResponse, http, passthrough } from 'msw';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { connectEndpoint, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { stubCustomModel } from '../test/network/models';
import { STUDIO_V1 } from '../test/network/studio-server';
import { enableAssistant } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

const edit = () => sseResponse(title.exchanges[0].events.map(({ frame }) => frame));
const done = () => sseResponse(title.exchanges[1].events.map(({ frame }) => frame));
const crash = () =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.error(new Error('Stream crashed unexpectedly'));
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );

async function connected(responses: (() => Response)[]) {
  stubCustomModel(responses.map((response) => () => response()));
  const studio = await renderStudio();
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  return {
    ...studio,
    request,
    panel: studio.getByRole('region', { name: 'Assistant', exact: true }),
    log: studio.getByRole('log', { name: 'Conversation', exact: true }),
  };
}

async function send(studio: Awaited<ReturnType<typeof connected>>) {
  await studio.request.fill('Rename the title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
}

it('Stop counts the applied changes and preserves the ending after Undo', async () => {
  const studio = await connected([
    edit,
    () => new Response(new ReadableStream(), { headers: { 'content-type': 'text/event-stream' } }),
  ]);
  await send(studio);
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Rename the titleSet the title to “Assistant title”Working on the chartRound 2',
    );
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply.getByText('Stopped. 1 change was applied.', { exact: true }))
    .toBeVisible();
  await expect.element(reply.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(reply.getByRole('status')).not.toBeInTheDocument();
  await expect
    .element(reply)
    .toHaveTextContent(
      'Changed 1 setting.Set the title to “Assistant title”Stopped. 1 change was applied.UndoEdit requestTry againUndo and try again',
    );
  await expect
    .element(reply.getByRole('button', { name: 'Edit request', exact: true }))
    .toBeVisible();
  await expect.element(reply.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  const restart = reply.getByRole('button', { name: 'Undo and try again' });
  await expect.element(restart).toBeVisible();
  await reply.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(restart).not.toBeInTheDocument();
  await expect
    .element(reply)
    .toHaveTextContent(
      'Changed 1 setting.Set the title to “Assistant title”Stopped. 1 change was applied. · UndoneRedoEdit requestTry again',
    );
  await expect
    .element(
      studio.getByRole('button', {
        name: 'Amazon pulls away from its peers, document menu',
        exact: true,
      }),
    )
    .toBeVisible();
});

it('A reply limit is a short warning with Continue', async () => {
  const studio = await connected([
    () =>
      sseResponse([
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
      ]),
    done,
  ]);
  await send(studio);
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent('Stopped at the answer length limitNothing was changed.Continue');
  await expect
    .element(reply.getByText('Stopped at the answer length limit', { exact: true }))
    .toBeVisible();
  await expect.element(reply.getByText('Nothing was changed.', { exact: true })).toBeVisible();
  await expect.element(reply.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(reply.getByRole('status')).not.toBeInTheDocument();
  await reply.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect
    .element(studio.log.getByRole('article', { name: 'Your request' }).last())
    .toHaveTextContent('Continue');
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
});

it('An unexpected stop is danger, says what is kept and offers Try again', async () => {
  const studio = await connected([edit, crash]);
  await send(studio);
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent(
      'Changed 1 setting.Set the title to “Assistant title”The assistant hit an errorTry againUndo and try againPartially appliedUndoEdit request',
    );
  await expect
    .element(reply.getByText('The assistant hit an error', { exact: true }))
    .toBeVisible();
  await expect.element(reply.getByText('Partially applied', { exact: true })).toBeVisible();
  await expect.element(reply.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(reply.getByRole('status')).not.toBeInTheDocument();
  await expect.element(reply.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
});

it('An unexpected failure before the first edit says nothing was changed', async () => {
  const studio = await connected([crash]);
  await send(studio);
  const reply = studio.log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .element(reply)
    .toHaveTextContent('The assistant hit an errorNothing was changed.Try againEdit request');
  await expect.element(reply.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(reply.getByRole('status')).not.toBeInTheDocument();
});

it('Try again resends the last request and keeps the earlier changes', async () => {
  const studio = await connected([edit, crash, done]);
  await send(studio);
  await studio.log.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(studio.log).toHaveAttribute('aria-busy', 'false');
  expect(
    studio.log
      .getByRole('article', { name: 'Your request' })
      .elements()
      .map((entry) => entry.textContent),
  ).toEqual(['Rename the title', 'Rename the title']);
  await expect
    .element(studio.log.getByRole('article', { name: 'Assistant reply' }).last())
    .toHaveTextContent('Updated the title.');
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
});

it('An organization read failure appears once under the assistant header and clears on recovery', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await panel.getByRole('button', { name: 'Close the assistant', exact: true }).click();
  let failed = true;
  network.use(
    http.get(`${STUDIO_V1}/assistant`, () =>
      failed ? new HttpResponse(null, { status: 500 }) : passthrough(),
    ),
  );
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const message = "OpenStudio's server is not answering. Try again in a minute.";
  await expect.element(panel.getByRole('alert')).toHaveTextContent(message);
  expect(
    studio
      .getByText(message, { exact: true })
      .elements()
      .map((entry) => panel.element().contains(entry)),
  ).toEqual([true]);
  const header = panel.getByRole('heading', { name: 'Assistant', exact: true }).element();
  expect(panel.getByRole('alert').element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    header.getBoundingClientRect().bottom,
  );
  await expect
    .element(studio.getByRole('button', { name: 'Dismiss notification', exact: true }))
    .not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Close the assistant', exact: true }).click();
  failed = false;
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(panel.getByText(message, { exact: true })).not.toBeInTheDocument();
});
