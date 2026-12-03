/** The model picker over a long OpenRouter list, through the real setup card and session. */

import { afterEach, expect, it, vi } from 'vitest';
import { forgetProvider } from '../test/assistant';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';

afterEach(async () => {
  await forgetKey('openrouter');
  vi.restoreAllMocks();
});

const VENDORS = ['Anthropic', 'Google', 'Mistral', 'OpenAI', 'Qwen'];

/** About 300 tool-capable models, shaped like OpenRouter's /models response. */
function longModelList() {
  const data: unknown[] = [
    {
      id: '~openai/gpt-sol-latest',
      name: 'OpenAI: GPT Sol Latest',
      supported_parameters: ['tools'],
      context_length: 400000,
      pricing: { prompt: '0.000002', completion: '0.00001' },
    },
    {
      id: 'vendorx/slow-model:batch',
      name: 'VendorX: Slow Model (batch)',
      supported_parameters: ['tools'],
      context_length: 200000,
    },
    {
      id: 'openrouter/auto',
      name: 'Auto Router',
      supported_parameters: ['tools'],
      context_length: 2000000,
    },
    {
      id: '~anthropic/claude-opus-latest',
      name: 'Anthropic: Claude Opus Latest',
      supported_parameters: ['tools'],
      context_length: 200000,
      pricing: { prompt: '0.000005', completion: '0.000025' },
    },
    {
      id: 'moonshotai/kimi-k3.1-pro',
      name: 'MoonshotAI: Kimi K3.1 Pro',
      supported_parameters: ['tools'],
      context_length: 262144,
      pricing: { prompt: '0.0000006', completion: '0.0000025' },
    },
    {
      id: 'deepseek/deepseek-v4.1-flash-1017',
      name: 'DeepSeek: DeepSeek V4.1 Flash',
      supported_parameters: ['tools'],
      context_length: 128000,
    },
    {
      id: 'anthropic/claude-sonnet-5.5',
      name: 'Anthropic: Claude Sonnet 5.5',
      supported_parameters: ['tools'],
      context_length: 200000,
      pricing: { prompt: '0.000003', completion: '0.000015' },
    },
    {
      id: 'meta-llama/llama-5-scout:free',
      name: 'Meta: Llama 5 Scout (free)',
      supported_parameters: ['tools'],
      context_length: 131072,
      pricing: { prompt: '0', completion: '0' },
    },
    {
      id: 'solo/one-model',
      name: 'Solo: One Model',
      supported_parameters: ['tools'],
    },
  ];
  for (let i = 0; i < 300; i += 1) {
    const vendor = VENDORS[i % VENDORS.length];
    data.push({
      id: `${vendor.toLowerCase()}/model-${i}`,
      name: `${vendor}: Model ${i}`,
      supported_parameters: ['tools'],
      context_length: 32000,
      pricing: { prompt: '0.000001', completion: '0.000002' },
    });
  }
  return { data };
}

async function connectOpenRouter() {
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('https://openrouter.ai/')) return original(input, init);
    if (request.url.endsWith('/key')) return Response.json({ data: { label: 'test' } });
    if (request.url.endsWith('/models')) return Response.json(longModelList());
    throw new Error(`Unexpected provider request ${request.url}`);
  });
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Paste a key', exact: true }).click();
  await studio.getByLabelText('OpenRouter key', { exact: true }).fill('sk-or-v1-test0000');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const trigger = studio
    .getByRole('region', { name: 'Assistant request' })
    .getByRole('button', { name: /^Model:/ });
  await expect.element(trigger).toHaveTextContent('Choose a model');
  await expect.element(trigger).toHaveAccessibleName('Model: Choose a model');
  return { studio, trigger };
}

function optionNames(listbox: ReturnType<Awaited<ReturnType<typeof renderStudio>>['getByRole']>) {
  return (
    listbox
      .getByRole('option')
      .elements()
      // The accessible name: the row's label, which leaves out the context and price description.
      .map((option) =>
        (option.getAttribute('aria-labelledby') ?? '')
          .split(' ')
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim(),
      )
  );
}

it('groups recommended models first and shows context and price', async () => {
  const { studio, trigger } = await connectOpenRouter();
  await trigger.click();
  const listbox = studio.getByRole('listbox');
  await expect.element(listbox).toBeVisible();

  // Each section is a group named by its header.
  const headers = listbox
    .getByRole('group')
    .elements()
    .map(
      (group) => document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent,
    );
  expect(headers).toEqual([
    'Suggested',
    'Anthropic',
    'Google',
    'Mistral',
    'OpenAI',
    'Qwen',
    'Other',
  ]);
  await expect
    .element(listbox.getByRole('option', { name: /^MoonshotAI: Kimi K3\.1 Pro/ }))
    .toHaveTextContent('MoonshotAI: Kimi K3.1 Pro262K · $0.60 / $2.50');
  await expect
    .element(listbox.getByRole('option', { name: /Claude Sonnet 5\.5/ }))
    .toHaveTextContent('Claude Sonnet 5.5200K · $3 / $15');
  await expect.element(studio.getByText('307 models', { exact: true })).toBeVisible();
});

it('lists suggested models first in the suggested order and hides unfit entries', async () => {
  const { studio, trigger } = await connectOpenRouter();
  await trigger.click();
  const listbox = studio.getByRole('listbox');
  await expect.element(listbox).toBeVisible();

  const suggested = listbox.getByRole('group', { name: 'Suggested' });
  await expect
    .poll(() => optionNames(suggested))
    .toEqual([
      'Anthropic: Claude Opus Latest',
      'OpenAI: GPT Sol Latest',
      'MoonshotAI: Kimi K3.1 Pro',
      'DeepSeek: DeepSeek V4.1 Flash',
    ]);
  // A model appears once: the Suggested rows are not repeated in their vendor section.
  await expect
    .poll(() => optionNames(listbox).filter((name) => name?.includes('Latest')))
    .toEqual(['Anthropic: Claude Opus Latest', 'OpenAI: GPT Sol Latest']);

  const search = studio.getByRole('searchbox', { name: 'Search models' });
  await search.fill('slow model');
  await expect.element(studio.getByText('No models match.', { exact: true })).toBeVisible();
  await search.fill('auto router');
  await expect.element(studio.getByText('No models match.', { exact: true })).toBeVisible();
  await search.fill('latest');
  // A search flattens the sections, so the rows follow the provider's own order.
  await expect
    .poll(() => optionNames(listbox))
    .toEqual(['OpenAI: GPT Sol Latest', 'Anthropic: Claude Opus Latest']);
  await search.fill('');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(trigger).toHaveTextContent('Choose a model');
});

it('searches by every typed word in any order and filters to free models', async () => {
  const { studio, trigger } = await connectOpenRouter();
  await trigger.click();
  const listbox = studio.getByRole('listbox');
  const search = studio.getByRole('searchbox', { name: 'Search models' });
  await expect.element(search).toHaveFocus();

  await search.fill('sonnet claude');
  await expect.poll(() => optionNames(listbox)).toEqual(['Anthropic: Claude Sonnet 5.5']);
  await expect.element(studio.getByText('1 model', { exact: true })).toBeVisible();

  await search.fill('');
  await studio.getByRole('radiogroup', { name: 'Show' }).getByText('Free', { exact: true }).click();
  await expect.poll(() => optionNames(listbox)).toEqual(['Meta: Llama 5 Scout (free)']);
});

it('picks a first model far down the list without adding a conversation divider', async () => {
  const { studio, trigger } = await connectOpenRouter();
  await trigger.click();
  const listbox = studio.getByRole('listbox');
  await studio.getByRole('searchbox', { name: 'Search models' }).fill('qwen model 294');
  await listbox.getByRole('option', { name: /Qwen: Model 294/ }).click();

  await expect.element(listbox).not.toBeInTheDocument();
  await expect.element(trigger).toHaveTextContent('Qwen: Model 294');
  await expect.element(trigger).toHaveAccessibleName('Model: Qwen: Model 294');
  await expect
    .element(studio.getByRole('log').getByText('OpenRouter · qwen/model-294', { exact: true }))
    .not.toBeInTheDocument();
  await forgetProvider(studio);
});

it('a click that opens the picker and Escape both keep the current model', async () => {
  const { studio, trigger } = await connectOpenRouter();
  await trigger.click();
  const listbox = studio.getByRole('listbox');
  await expect.element(listbox).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(listbox).not.toBeInTheDocument();
  await expect.element(trigger).toHaveTextContent('Choose a model');
  await expect
    .poll(() =>
      studio
        .getByRole('log')
        .getByText(/^OpenRouter · /)
        .elements()
        .map((divider) => divider.textContent),
    )
    // A model change adds a divider (see the far-pick case); keeping the model adds none.
    .toEqual([]);
});
