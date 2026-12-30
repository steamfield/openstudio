/** Exercises the setup card's first run, reconnect and Change provider flows. */

import { sseResponse } from '@openstudio/assistant/test/sse';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { changeProvider, connectEndpoint, forgetProvider } from '../test/assistant';
import { answerHosts, hostIn } from '../test/network/models';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';
import { setup } from './setup-card.test-support';

const MODEL_LIST = () => Response.json({ data: [{ id: 'test-model' }, { id: 'other-model' }] });

/**
 * Answers model lists from the two test endpoints, using `second` for assistant-other.test,
 * and answers chat requests with a short text reply.
 */
function localEndpoints({
  second = MODEL_LIST,
}: {
  second?: () => Response | Promise<Response>;
} = {}) {
  answerHosts(hostIn('assistant.test', 'assistant-other.test'), async (request) => {
    const host = new URL(request.url).hostname;
    if (request.method !== 'GET')
      return sseResponse([
        `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hello.' }, finish_reason: null }] })}\n\n`,
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      ]);
    return host === 'assistant-other.test' ? second() : MODEL_LIST();
  });
}

/** Sends one request so the panel has a conversation that setup could swap out. */
async function converse(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await request.fill('Say hello');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(panel.getByRole('log')).toHaveTextContent('Say helloHello.');
  await expect.element(panel.getByRole('log')).toHaveAttribute('aria-busy', 'false');
}

/** Reads the endpoint model through its compact editor and closes the popover. */
async function expectEndpointModel(
  studio: Awaited<ReturnType<typeof renderStudio>>,
  value: string,
) {
  await studio.getByRole('button', { name: `Model: ${value}`, exact: true }).click();
  const editor = studio.getByRole('dialog', { name: 'Model', exact: true });
  await expect
    .element(editor.getByRole('textbox', { name: 'Model', exact: true }))
    .toHaveValue(value);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(editor).not.toBeInTheDocument();
}

/** Fills the endpoint form for the second local endpoint and connects. */
async function connectSecondEndpoint(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await panel
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant-other.test/v1');
  await panel.getByRole('textbox', { name: 'Model', exact: true }).fill('other-model');
  await panel.getByRole('button', { name: 'Connect', exact: true }).click();
}

/**
 * Stands in for the OpenRouter popup window, resolving with the authorization address the
 * page sends it to, so the test can answer on the page's sign-in channel.
 */
function fakeOpenRouterPopup(): Promise<URL> {
  const opened = Promise.withResolvers<URL>();
  const popup = {
    location: {
      set href(address: string) {
        opened.resolve(new URL(address));
      },
    },
    close() {},
  };
  vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  return opened.promise;
}

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('openai');
  await forgetKey('openrouter');
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it('first run shows only setup, prefills limits and keeps every connection path available', async () => {
  const studio = await setup();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Spend limit in US dollars', exact: true }))
    .toHaveValue('10');
  await expect
    .element(studio.getByRole('button', { name: /Key expires$/ }))
    .toHaveTextContent('In 30 days');
  await expect
    .element(studio.getByRole('checkbox', { name: 'Remember on this device', exact: true }))
    .not.toBeChecked();
  await expect
    .element(studio.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Paste a key', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Use an endpoint', exact: true }))
    .toBeVisible();
});

it('once connected in this browser, setup asks to connect again without the introduction', async () => {
  localEndpoints();
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await forgetProvider(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('heading', { name: 'Connect again', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('heading', { name: 'Connect a provider', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Paste a key', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Use an endpoint', exact: true }))
    .toBeVisible();
});

it('Change provider swaps the conversation for setup until a new key connects, and Cancel keeps the old one', async () => {
  localEndpoints();
  const studio = await renderStudio();
  await connectEndpoint(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await expectEndpointModel(studio, 'test-model');

  await changeProvider(studio);
  await expect
    .element(panel.getByRole('heading', { name: 'Change provider', exact: true }))
    .toBeVisible();
  await expect.element(request).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('dialog', { name: 'Provider, key and cost', exact: true })
        .getByRole('button', { name: 'Forget key', exact: true }),
    )
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('button', { name: 'Provider, key and cost', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
    .not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(request).toBeEnabled();
  await expectEndpointModel(studio, 'test-model');

  await changeProvider(studio);
  await panel.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await panel
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant-other.test/v1');
  await panel.getByRole('textbox', { name: 'Model', exact: true }).fill('other-model');
  await panel.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect.element(request).toBeEnabled();
  await expectEndpointModel(studio, 'other-model');
  await expect
    .element(panel.getByRole('heading', { name: 'Change provider', exact: true }))
    .not.toBeInTheDocument();
});

it('Change provider keeps the conversation hidden while the new endpoint is checked', async () => {
  const release = Promise.withResolvers<void>();
  localEndpoints({ second: () => release.promise.then(MODEL_LIST) });
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await converse(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });

  await changeProvider(studio);
  await connectSecondEndpoint(studio);
  await expect
    .element(panel.getByRole('button', { name: 'Connecting', exact: true }))
    .toBeDisabled();
  await expect.element(request).not.toBeInTheDocument();
  await expect.element(panel.getByRole('log')).not.toBeInTheDocument();

  release.resolve();
  await expect.element(request).toBeEnabled();
  await expectEndpointModel(studio, 'other-model');
  await expect
    .element(panel.getByRole('log'))
    .toHaveTextContent('Say helloHello.Custom endpoint · other-model');
  await request.fill('Say more');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(panel.getByRole('log'))
    .toHaveTextContent(
      'Say helloHello.Custom endpoint · other-modelEarlier messages weren’t sent.Say moreHello.',
    );
});

it('Change provider’s Cancel is disabled while an OpenRouter sign-in key is checked', async () => {
  const release = Promise.withResolvers<void>();
  answerHosts(hostIn('assistant.test', 'openrouter.ai'), async (request) => {
    if (request.url.startsWith('http://assistant.test/')) return MODEL_LIST();
    if (request.url === 'https://openrouter.ai/api/v1/auth/keys')
      return Response.json({ key: 'sk-or-v1-test' });
    if (request.url.startsWith('https://openrouter.ai/'))
      return release.promise.then(() =>
        request.url.endsWith('/key') ? Response.json({ data: { label: 'test' } }) : MODEL_LIST(),
      );
    throw new Error(`Unexpected provider request ${request.url}`);
  });
  const popupAddress = fakeOpenRouterPopup();
  const studio = await renderStudio();
  await connectEndpoint(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();

  await changeProvider(studio);
  const cancel = panel.getByRole('button', { name: 'Cancel', exact: true });
  await expect.element(cancel).toBeEnabled();
  await panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  const state = (await popupAddress).searchParams.get('state') ?? '';
  const channel = new BroadcastChannel(`openstudio-openrouter-${state}`);
  channel.postMessage({ state, code: 'returned-code' });
  channel.close();

  await expect
    .element(panel.getByRole('heading', { name: 'Change provider', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
    .toBeDisabled();
  await expect.element(cancel).toBeDisabled();

  release.resolve();
  await expect.element(request).toBeEnabled();
  // OpenRouter exposes a listed model picker instead of the endpoint's model editor.
  await expect
    .element(panel.getByRole('textbox', { name: 'Model', exact: true }))
    .not.toBeInTheDocument();
  const picker = panel.getByRole('button', { name: /Model/ });
  await expect.element(picker).toBeVisible();
  await picker.click();
  await expect.element(studio.getByRole('listbox')).toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Model', exact: true }))
    .not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(panel.getByRole('heading', { name: 'Change provider', exact: true }))
    .not.toBeInTheDocument();
});

it('a failed Change provider connect shows its error, which is gone after Cancel and reopening', async () => {
  localEndpoints({ second: () => Promise.reject(new TypeError('Failed to fetch')) });
  const studio = await renderStudio();
  await connectEndpoint(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();

  await changeProvider(studio);
  await connectSecondEndpoint(studio);
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent(
      'assistant-other.test did not answer this page. It may not be running, or it turns away requests from web pages. For Ollama, add this site to OLLAMA_ORIGINS. In LM Studio, turn on CORS in the server settings.',
    );
  await panel.getByRole('button', { name: 'Back to all providers', exact: true }).click();
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expectEndpointModel(studio, 'test-model');

  await changeProvider(studio);
  await expect
    .element(panel.getByRole('heading', { name: 'Change provider', exact: true }))
    .toBeVisible();
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
});

it.each(['error=access_denied', ''])(
  'a popup callback without a code settles sign-in and allows a fresh attempt (%s)',
  async (query) => {
    const opened = fakeOpenRouterPopup();
    const studio = await setup();
    const signIn = studio.getByRole('button', { name: 'Sign in with OpenRouter', exact: true });
    await signIn.click();
    const state = (await opened).searchParams.get('state');
    const frame = document.createElement('iframe');
    frame.title = 'OpenRouter callback';
    frame.src = `/openrouter-callback.html?state=${state}&${query}`;
    document.body.append(frame);
    onTestFinished(() => frame.remove());
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent('OpenRouter wasn’t connected. Start sign-in again.');
    const retry = fakeOpenRouterPopup();
    await signIn.click();
    expect((await retry).searchParams.get('state')).not.toBe(state);
    await studio.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect.element(signIn).toBeEnabled();
  },
);

it('a blocked popup offers same-tab sign-in with its refusal', async () => {
  vi.spyOn(window, 'open').mockReturnValue(null);
  const studio = await setup();
  await studio.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Allow popups or open OpenRouter in this tab.');
  await expect
    .element(studio.getByRole('button', { name: 'Open OpenRouter in this tab', exact: true }))
    .toBeEnabled();
});
