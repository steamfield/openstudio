/** Model responders log only the requests they actually answer. */
import { expect, it } from 'vitest';
import { answerHosts, hostIn, MODEL_BASE } from './network/models';

it('leaves an overridden model responder out of its request log', async () => {
  const first = answerHosts(hostIn('assistant.test'), () => Response.json({ source: 'first' }));
  const second = answerHosts(hostIn('assistant.test'), () => Response.json({ source: 'second' }));
  const url = `${MODEL_BASE}/models`;
  expect(await (await fetch(url)).json()).toEqual({ source: 'second' });
  await expect
    .poll(() => second.requests)
    .toEqual([{ method: 'GET', url, headers: {}, body: undefined }]);
  expect(first.requests).toEqual([]);
});
