/** Shared helpers for the organization assistant browser tests: the proxy network capture, panel open and close, sending and workspace policy setup. */

import type { OrganizationAssistant } from '@openstudio/assistant/proxy-wire';
import { HttpResponse, http } from 'msw';
import { expect } from 'vitest';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import {
  exchangeOf,
  recordStudioExchanges,
  type StudioExchange,
} from '../test/network/studio-server';
import { enableAssistant, json } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';

export const CHAT = '/openrouter.ai/api/v1/chat/completions';

export const DEEPSEEK = 'deepseek/deepseek-v4.1-flash-1017';

export const OFF = 'The assistant is turned off for this workspace. Ask an admin to turn it on.';

export function refusal(message: string): string {
  return `${message}Nothing was changed.Details${message}`;
}

export async function open(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  return studio.getByRole('region', { name: 'Assistant', exact: true });
}

export async function close(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await studio.getByRole('button', { name: 'Close the assistant', exact: true }).click();
}

export async function send(
  studio: Awaited<ReturnType<typeof renderStudio>>,
  text = 'Describe revenue',
) {
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill(text);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByRole('log')).toHaveAttribute('aria-busy', 'false');
}

/**
 * Records every request the app sends to its own server, answered by the real one, and refuses
 * any the app sends straight to OpenRouter (a 500 that is logged too), so a test can check which
 * requests the browser made.
 */
export function traffic(): StudioExchange[] {
  // The chart store reads its own chart's assistant record through a `fetch` it took when the
  // editor opened, which the tests that call this never counted; leave those requests out.
  const requests = recordStudioExchanges((path) => !path.startsWith('/_studio/v1/charts/'));
  network.use(
    http.all('https://openrouter.ai/*', async ({ request }) => {
      requests.push(await exchangeOf(request, 500));
      return HttpResponse.json(
        { error: { message: 'Unexpected direct browser request.' } },
        { status: 500 },
      );
    }),
  );
  return requests;
}

export async function policy(
  server: Awaited<ReturnType<typeof accountsServer>>,
  patch: { enabled?: boolean; sendRows?: boolean },
) {
  const config: OrganizationAssistant = await (await server.request('/assistant')).json();
  return server.as(server.accounts.admin.email).request(
    '/admin/assistant',
    json('PUT', {
      enabled: config.enabled,
      sendRows: config.sendRows,
      ownKeys: config.ownKeys,
      defaultModel: config.defaultModel,
      defaultWeeklyLimitUsd: null,
      ...patch,
    }),
  );
}

export async function setup(options: Parameters<typeof enableAssistant>[1] = {}) {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, options);
  const studio = await renderStudio();
  return { server, studio, ada: server.as(server.accounts.admin.email) };
}
