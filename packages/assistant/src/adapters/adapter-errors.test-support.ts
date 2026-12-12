/** Shared failure contract; each invocation runs the real provider adapter and SDK. */

import type { RequestLog } from '@openstudio/test-network/request-log';
import { HttpResponse, type HttpResponseResolver } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  type ModelClient,
  ProviderError,
  type ProviderErrorKind,
  type TurnEvent,
  type TurnRequest,
} from '../model-client';
import { signal } from './adapter.test-support';

interface AdapterErrors {
  provider: 'openai' | 'anthropic' | 'gemini';
  client: () => ModelClient;
  fixture: (path: string) => RequestLog;
  answer: (resolver: HttpResponseResolver) => RequestLog;
  collect: (client: ModelClient, signal: AbortSignal) => Promise<TurnEvent[]>;
  request: () => TurnRequest;
  abortRecording: string;
  contextMessage: string;
}

export function describeAdapterErrors({
  provider,
  client: createClient,
  fixture,
  answer,
  collect,
  request,
  abortRecording,
  contextMessage,
}: AdapterErrors) {
  const statuses: [number, ProviderErrorKind][] = [
    [401, 'auth'],
    [429, 'rateLimit'],
    [413, 'contextLength'],
    [500, 'overloaded'],
    [529, 'overloaded'],
  ];
  if (provider !== 'openai') statuses.splice(1, 0, [402, 'credit']);
  describe(`${provider} adapter`, () => {
    it.each(statuses)('maps HTTP %i to %s with the provider message', async (status, kind) => {
      fixture(`${provider}/acceptance-http-${status}.json`);
      const client = createClient();
      const turn = collect(client, signal());
      await expect(turn).rejects.toBeInstanceOf(ProviderError);
      await expect(turn).rejects.toMatchObject({
        kind,
        provider,
        message: 'Provider refused this request',
        status,
      });
    });

    it('rethrows the abort reason before streaming', async () => {
      const sent = answer(() => HttpResponse.error());
      const client = createClient();
      const controller = new AbortController();
      const reason = new DOMException('Stopped', 'AbortError');
      controller.abort(reason);
      await expect(collect(client, controller.signal)).rejects.toBe(reason);
      expect(await sent.sent()).toEqual([]);
    });

    it('reports a fetch TypeError as a network error', async () => {
      answer(() => HttpResponse.error());
      const client = createClient();
      const turn = collect(client, signal());
      await expect(turn).rejects.toBeInstanceOf(ProviderError);
      await expect(turn).rejects.toMatchObject({
        kind: 'network',
        provider,
        message: expect.stringMatching(/\S/),
      });
    });
  });

  describe(`${provider} network and credential boundaries`, () => {
    it('maps an unparseable SSE data payload to a network ProviderError', async () => {
      fixture(`${provider}/acceptance-invalid-payload.json`);
      const turn = collect(createClient(), signal());
      await expect(turn).rejects.toBeInstanceOf(ProviderError);
      await expect(turn).rejects.toMatchObject({
        kind: 'network',
        provider,
        message: expect.stringMatching(/\S/),
      });
    });

    it.each<['context' | 'bad', 'contextLength' | 'badRequest', string]>([
      ['context', 'contextLength', contextMessage],
      ['bad', 'badRequest', 'The request is invalid.'],
    ])('maps 400 %s to %s', async (name, kind, message) => {
      fixture(`${provider}/acceptance-400-${name}.json`);
      const turn = collect(createClient(), signal());
      await expect(turn).rejects.toBeInstanceOf(ProviderError);
      await expect(turn).rejects.toMatchObject({ kind, provider, status: 400, message });
    });

    it('classifies a stream without its terminal event as network', async () => {
      fixture(`${provider}/acceptance-truncated.json`);
      const turn = collect(createClient(), signal());
      await expect(turn).rejects.toBeInstanceOf(ProviderError);
      await expect(turn).rejects.toMatchObject({ kind: 'network', provider });
    });

    it('rethrows an abort between stream events', async () => {
      fixture(abortRecording);
      const client = createClient();
      const controller = new AbortController();
      const reason = new DOMException('Stopped', 'AbortError');
      const turn = (async () => {
        for await (const event of client.streamTurn(request(), controller.signal)) {
          if (event.type === 'text') controller.abort(reason);
        }
      })();
      await expect(turn).rejects.toBe(reason);
    });

    it.each([401, 403])('checkKey maps HTTP %i to auth', async (status) => {
      fixture(`${provider}/acceptance-key-${status}.json`);
      const client = createClient();
      const check = client.checkKey(signal());
      await expect(check).rejects.toBeInstanceOf(ProviderError);
      await expect(check).rejects.toMatchObject({
        kind: 'auth',
        provider,
        message: 'Provider refused this request',
        status,
      });
    });
  });
}
