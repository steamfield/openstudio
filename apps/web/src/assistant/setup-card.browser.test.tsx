/** Covers setup validation and refusals using the real session and network-only fakes. */
import rejected from '@openstudio/assistant/test/recordings/openai/acceptance-key-401.json';
import rateLimit from '@openstudio/assistant/test/recordings/openai/error-429.json';
import credit from '@openstudio/assistant/test/recordings/openrouter/error-402.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { afterEach, expect, it, vi } from 'vitest';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('openai');
  vi.restoreAllMocks();
});

async function setup() {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  return studio;
}

it('first run disables Request, previews without a provider, and prefills sign-in limits', async () => {
  const studio = await setup();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toBeDisabled();
  await expect
    .element(
      studio.getByText('The assistant needs a connection. Everything else works offline.', {
        exact: true,
      }),
    )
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
  await studio.getByRole('button', { name: 'See what is sent', exact: true }).click();
  await expect
    .element(studio.getByRole('dialog', { name: 'What is sent', exact: true }))
    .toHaveTextContent(
      'What is sentEach request goes from this browser to the provider you connect and nowhere else. This is the next one.Your wordsThe request you are writingThe chartIts settings: type, title, colors, axes, labels and notesColumnsyear, date, 2019-01-01 to 2024-01-01; revenue, number, 71 to 638; company, text, 5 valuesRowsNot sent. Turn on Send rows for this chart to send all 30.ToolsEvery edit it can make, described so the model can call itConnect a provider to see the request body.',
    );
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
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toBeDisabled();
});

it('endpoint requires its URL and model, accepts no key, and shows unreachable help', async () => {
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (new Request(input, init).url.startsWith('http://localhost:11434/'))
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
    .fill('http://localhost:11434/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill(' ');
  await expect.element(connect).toBeDisabled();
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await expect.element(connect).toBeEnabled();
  await connect.click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'localhost:11434 did not answer this page. It may not be running, or it turns away requests from web pages. For Ollama, add this site to OLLAMA_ORIGINS. In LM Studio, turn on CORS in the server settings.',
    );
  await studio.getByRole('button', { name: 'Back to all providers', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
    .toBeVisible();
});

async function endpoint(exchange: RecordedExchange) {
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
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
    .fill('http://localhost:11434/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  return { ...studio, request, log: studio.getByRole('log') };
}
for (const [recording, copy] of [
  [
    rateLimit,
    'Custom endpoint declined the request: rate limited. Try again in a minute, or choose another model.',
  ],
  [
    credit,
    'Custom endpoint declined the request: out of credit. Add credit or choose another model.',
  ],
] as const)
  it(`shows the exact ${recording.exchanges[0].status} ending inside the log`, async () => {
    const studio = await endpoint(recording.exchanges[0]);
    const before = studio
      .getByRole('region', { name: 'Chart preview', exact: true })
      .element().textContent;
    await studio.request.fill('Change it');
    await studio.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.element(studio.log).toHaveTextContent(`YouChange itAssistant${copy}`);
    await expect.element(studio.log.getByRole('alert')).not.toBeInTheDocument();
    expect(
      studio.getByRole('region', { name: 'Chart preview', exact: true }).element().textContent,
    ).toEqual(before);
  });
