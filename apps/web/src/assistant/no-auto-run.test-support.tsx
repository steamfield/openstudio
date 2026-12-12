/** Shared helpers for the no-auto-run browser tests: the provider network stubs, the waiting-composer wait and the provider paste. */

import { expect, onTestFinished, vi } from 'vitest';
import { type buildFindDataChart, DATASET, QUESTION, RESULT } from '../test/find-data';
import { modelText } from '../test/network/custom-model';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { connectedResponse } from '../test/opendata-connect';
import { forgetKey } from './keys/vault';

export const CHOICE_KEY = 'openstudio.assistant.modelChoice';

export const CHOICE = 'shared/model';

export const LABEL = 'Shared model';

export function network() {
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
    '/v1/auth/app-keys': connectedResponse,
  });
}

export function listedNetwork() {
  const original = globalThis.fetch;
  const bodies: unknown[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (
      !['openrouter.ai', 'api.anthropic.com', 'generativelanguage.googleapis.com'].includes(
        new URL(request.url).hostname,
      )
    )
      return original(input, init);
    if (request.url.endsWith('/auth/keys')) return Response.json({ key: 'model-key' });
    if (request.method === 'GET') {
      if (request.url.includes('generativelanguage'))
        return Response.json({
          models: [
            {
              name: 'models/gemini-3.8-flash',
              displayName: 'Gemini Flash',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        });
      if (request.url.includes('anthropic'))
        return Response.json({
          data: [{ id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet' }],
          has_more: false,
        });
      return Response.json({
        data: [
          { id: CHOICE, name: LABEL, supported_parameters: ['tools'] },
          { id: 'other/model', name: 'Other model', supported_parameters: ['tools'] },
        ],
      });
    }
    bodies.push(await request.json());
    return modelText('Ready.');
  });
  onTestFinished(async () => {
    for (const provider of ['openrouter', 'anthropic', 'gemini'] as const)
      await forgetKey(provider);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  return { bodies };
}

export type Studio = Awaited<ReturnType<typeof buildFindDataChart>>;

export async function waiting(
  studio: Studio,
  model: { bodies: unknown[] },
  selected = 'test-model',
) {
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(QUESTION);
  await expect.element(request).toBeEnabled();
  await expect.element(request).toHaveFocus();
  await expect
    .element(composer.getByText(`Dataset: ${DATASET.name}`, { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(composer.getByRole('button', { name: `Model: ${selected}`, exact: true }))
    .toHaveTextContent(selected);
  expect(model.bodies).toEqual([]);
  return composer;
}

export async function pasteProvider(studio: Studio, provider = 'OpenRouter') {
  await studio.getByRole('button', { name: 'Paste a key', exact: true }).click();
  if (provider !== 'OpenRouter') {
    await studio.getByRole('button', { name: /Provider$/ }).click();
    await studio.getByRole('option', { name: provider, exact: true }).click();
  }
  await studio.getByLabelText(`${provider} key`, { exact: true }).fill('model-key');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
}
