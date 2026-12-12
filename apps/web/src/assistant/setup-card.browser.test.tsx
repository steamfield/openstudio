/** Covers setup validation and refusals using the real session and network-only fakes. */
import rejected from '@openstudio/assistant/test/recordings/openai/acceptance-key-401.json';
import rateLimit from '@openstudio/assistant/test/recordings/openai/error-429.json';
import credit from '@openstudio/assistant/test/recordings/openrouter/error-402.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { afterEach, expect, it, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { changeProvider, connectEndpoint, forgetProvider } from '../test/assistant';
import { holdAutosave } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { OPENROUTER_CALLBACK_KEY, OPENROUTER_SESSION_KEY } from './keys/openrouter-names';
import { forgetKey } from './keys/vault';

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('openai');
  await forgetKey('openrouter');
  sessionStorage.clear();
  vi.restoreAllMocks();
});

async function setup() {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  return studio;
}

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
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const host = new URL(request.url).hostname;
    if (host !== 'assistant.test' && host !== 'assistant-other.test') return original(input, init);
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
});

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

it('Change provider’s Cancel is disabled while an OpenRouter sign-in key is checked', async () => {
  const release = Promise.withResolvers<void>();
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (request.url.startsWith('http://assistant.test/')) return MODEL_LIST();
    if (request.url === 'https://openrouter.ai/api/v1/auth/keys')
      return Response.json({ key: 'sk-or-v1-test' });
    if (request.url.startsWith('https://openrouter.ai/'))
      return release.promise.then(() =>
        request.url.endsWith('/key') ? Response.json({ data: { label: 'test' } }) : MODEL_LIST(),
      );
    return original(input, init);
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

it('paste requires a key and displays the provider refusal under the key field', async () => {
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('https://api.openai.com/')) return original(input, init);
    const exchange = rejected.exchanges[0];
    return sseResponse(
      exchange.events.map(({ frame }) => frame),
      exchange.status,
    );
  });
  const studio = await setup();
  await studio.getByRole('button', { name: 'Paste a key', exact: true }).click();
  await studio.getByRole('button', { name: /Provider$/ }).click();
  await studio.getByRole('option', { name: 'OpenAI', exact: true }).click();
  const connect = studio.getByRole('button', { name: 'Connect', exact: true });
  await expect.element(connect).toBeDisabled();
  const key = studio.getByLabelText('OpenAI key', { exact: true });
  await key.fill('   ');
  await expect.element(connect).toBeDisabled();
  await key.fill('sk-or-v1-test0000');
  await expect.element(connect).toBeEnabled();
  await connect.click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'OpenAI refused this key: “Provider refused this request”. Check that you copied all of it.',
    );
  await expect.element(key).toHaveAttribute('aria-invalid', 'true');
  expect(key.element().getAttribute('type')).toBe('password');
  const link = studio.getByRole('link', {
    name: 'Make a key with a spend limit at platform.openai.com',
    exact: true,
  });
  await expect.element(link).toHaveAttribute('target', '_blank');
  await expect.element(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect
    .element(studio.getByText('OpenRouter, OpenAI, Anthropic or Google Gemini.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .not.toBeInTheDocument();
});

it('endpoint requires its URL and model, accepts no key, and shows unreachable help', async () => {
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (new Request(input, init).url.startsWith('http://assistant.test/'))
      throw new TypeError('Failed to fetch');
    return original(input, init);
  });
  const studio = await setup();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  const connect = studio.getByRole('button', { name: 'Connect', exact: true });
  await expect.element(connect).toBeDisabled();
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await expect.element(connect).toBeDisabled();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant.test/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill(' ');
  await expect.element(connect).toBeDisabled();
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await expect.element(connect).toBeEnabled();
  await connect.click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'assistant.test did not answer this page. It may not be running, or it turns away requests from web pages. For Ollama, add this site to OLLAMA_ORIGINS. In LM Studio, turn on CORS in the server settings.',
    );
  await expect
    .element(studio.getByRole('button', { name: 'Try again', exact: true }))
    .toBeEnabled();
  await studio.getByRole('button', { name: 'Back to all providers', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
    .toBeVisible();
});

it('Enter in the endpoint form connects once its URL and model are filled', async () => {
  const original = globalThis.fetch;
  const checks: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://assistant.test/')) return original(input, init);
    checks.push(`${request.method} ${request.url}`);
    return Response.json({ data: [{ id: 'test-model' }] });
  });
  const studio = await setup();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  const model = studio.getByRole('textbox', { name: 'Model', exact: true });
  await model.fill('test-model');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled();
  expect(checks).toEqual([]);
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant.test/v1');
  await model.click();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  // One connect checks the endpoint, then lists its models.
  expect(checks).toEqual([
    'GET http://assistant.test/v1/models',
    'GET http://assistant.test/v1/models',
  ]);
});

async function endpoint(exchange: RecordedExchange) {
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://assistant.test/')) return original(input, init);
    return request.method === 'GET'
      ? Response.json({ data: [{ id: 'test-model' }] })
      : sseResponse(
          exchange.events.map(({ frame }) => frame),
          exchange.status,
        );
  });
  const studio = await setup();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant.test/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  return { ...studio, request, log: studio.getByRole('log') };
}
for (const [recording, copy, retries] of [
  [
    rateLimit,
    'Custom endpoint declined the request: rate limited. Try again in a minute, or choose another model.Nothing was changed.DetailsRate limit reached for requests-per-minute (RPM) on model gpt-6.1-sol: Limit 500, Used 501, Requested 1. Please try again in 120ms.Try again',
    true,
  ],
  [
    credit,
    'Custom endpoint declined the request: out of credit. Add credit or choose another model.Nothing was changed.DetailsYour account or API key has insufficient credits. Add more credits and retry the request.',
    false,
  ],
] as const)
  it(`shows the exact ${recording.exchanges[0].status} ending inside the log`, async () => {
    const studio = await endpoint(recording.exchanges[0]);
    // Nothing changed means no edit reached history. The preview's text is no measure: its tick
    // labels thin as the canvas settles beside the opened panel.
    const undo = studio
      .getByRole('main', { name: 'Canvas' })
      .getByRole('button', { name: 'Undo', exact: true });
    await expect.element(undo).toBeDisabled();
    await studio.request.fill('Change it');
    await studio.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.element(studio.log).toHaveTextContent(`Change it${copy}`);
    await expect
      .element(studio.log.getByRole('article', { name: 'Assistant reply' }))
      .toHaveTextContent(copy);
    await expect.element(studio.log.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(undo).toBeDisabled();
    // Out of credit can't succeed on a resend, so only the rate limit offers one.
    const retry = studio.log.getByRole('button', { name: 'Try again', exact: true });
    if (retries) await expect.element(retry).toBeVisible();
    else await expect.element(retry).not.toBeInTheDocument();
  });

it('unexpected sign-in failures show fixed copy and log only their error class', async () => {
  vi.spyOn(window, 'open').mockImplementation(() => {
    throw new Error('Private response text');
  });
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const studio = await setup();
  await studio.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('OpenRouter sign-in stopped unexpectedly. Start sign-in again.');
  expect(errors.mock.calls).toEqual([['OpenRouter sign-in failed', { errorClass: 'Error' }]]);
});

it('a failed chart save keeps this tab on the chart and offers the OpenRouter window', async () => {
  vi.spyOn(window, 'open').mockReturnValue(null);
  const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
  holdAutosave();
  failChartWrites();
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Title', exact: true }).fill('Unsaved chart');
  await expect
    .element(studio.getByRole('button', { name: 'Unsaved chart, document menu', exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  await studio.getByRole('button', { name: 'Open OpenRouter in this tab', exact: true }).click();
  await expect
    .element(
      studio.getByText(
        "The chart could not be saved, so this tab can't leave yet. Use the OpenRouter window instead.",
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(sessionStorage.getItem('openstudio-openrouter-signin')).toBeNull();
});

for (const next of ['connect', 'new sign-in']) {
  it(`a callback refusal clears after ${next}`, async () => {
    const original = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      if (request.url === 'https://openrouter.ai/api/v1/auth/keys')
        return Response.json({ error: 'Refused' }, { status: 400 });
      if (request.url.startsWith('http://assistant.test/'))
        return Response.json({ data: [{ id: 'test-model' }] });
      return original(input, init);
    });
    sessionStorage.setItem(
      OPENROUTER_SESSION_KEY,
      JSON.stringify({
        verifier: 'v'.repeat(43),
        state: 'callback-state',
        returnTo: location.href,
      }),
    );
    sessionStorage.setItem(
      OPENROUTER_CALLBACK_KEY,
      JSON.stringify({ code: 'test-code', state: 'callback-state' }),
    );
    const studio = await renderStudio();
    const refusal = 'OpenRouter refused sign-in. Start sign-in again.';
    await expect.element(studio.getByRole('alert')).toHaveTextContent(refusal);
    if (next === 'connect') {
      await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
      await studio
        .getByRole('textbox', { name: 'Base URL', exact: true })
        .fill('http://assistant.test/v1');
      await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
      await studio.getByRole('button', { name: 'Connect', exact: true }).click();
      await expect
        .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
        .toBeEnabled();
      await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
    } else {
      vi.spyOn(window, 'open').mockReturnValue(null);
      await studio.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
      await expect
        .element(studio.getByRole('alert'))
        .toHaveTextContent('Allow popups or open OpenRouter in this tab.');
    }
    await expect.element(studio.getByText(refusal, { exact: true })).not.toBeInTheDocument();
  });
}

it.each(['paste', 'endpoint'] as const)('ignores incomplete %s form submission', async (kind) => {
  const studio = await setup();
  await studio
    .getByRole('button', {
      name: kind === 'paste' ? 'Paste a key' : 'Use an endpoint',
      exact: true,
    })
    .click();
  if (kind === 'endpoint')
    await studio
      .getByRole('textbox', { name: 'Base URL', exact: true })
      .fill('http://assistant.test/v1');
  const before = await import('./keys/vault').then((vault) => vault.keyLines());
  const requests: string[] = [];
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin === location.origin) return original(input, init);
    requests.push(request.url);
    return Response.json({ data: [] });
  });
  studio
    .getByRole('form', { name: 'Connect assistant provider' })
    .element()
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await expect.element(studio.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled();
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  expect(requests).toEqual([]);
  expect(await import('./keys/vault').then((vault) => vault.keyLines())).toEqual(before);
});

it('disables endpoint fields and ignores a complete form when its chart becomes read only', async () => {
  const studio = await setup();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  const url = studio.getByRole('textbox', { name: 'Base URL', exact: true });
  const model = studio.getByRole('textbox', { name: 'Model', exact: true });
  await url.fill('http://assistant.test/v1');
  await model.fill('test-model');
  const { store } = await openStore();
  const [meta] = await store.list();
  await holdChartLock(meta.id, true);
  await expect.element(studio.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled();
  await expect.element(url).toBeDisabled();
  await expect.element(model).toBeDisabled();
  const requests: string[] = [];
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin === location.origin) return original(input, init);
    requests.push(request.url);
    return Response.json({ data: [{ id: 'test-model' }] });
  });
  studio
    .getByRole('form', { name: 'Connect assistant provider' })
    .element()
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await expect.element(studio.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled();
  await expect
    .element(studio.getByRole('heading', { name: 'Use an OpenAI-compatible endpoint' }))
    .toBeVisible();
  expect(await import('./keys/vault').then((vault) => vault.keyLines())).toEqual([]);
  expect(requests).toEqual([]);
});

it('ignores another complete form submission while the connection is being checked', async () => {
  const waiting = Promise.withResolvers<Response>();
  const original = globalThis.fetch;
  const requests: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin === location.origin) return original(input, init);
    requests.push(`${request.method} ${request.url}`);
    if (requests.length === 1) return waiting.promise;
    return Response.json({ data: [{ id: 'test-model' }] });
  });
  const studio = await setup();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant.test/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Connecting', exact: true }))
    .toBeDisabled();
  await expect.poll(() => requests).toEqual(['GET http://assistant.test/v1/models']);
  studio
    .getByRole('form', { name: 'Connect assistant provider' })
    .element()
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  waiting.resolve(Response.json({ data: [{ id: 'test-model' }] }));
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  expect(requests).toEqual([
    'GET http://assistant.test/v1/models',
    'GET http://assistant.test/v1/models',
  ]);
});
