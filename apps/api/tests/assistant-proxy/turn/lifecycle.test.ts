/** Exercises cancellation, heartbeat timing and usage-event durability through streamed HTTP. */
import { afterAll, beforeAll, beforeEach, expect, jest, test } from 'bun:test';
import { readTurnFrames } from '@openstudio/assistant/proxy-wire';
import kimi from '@openstudio/assistant/test/recordings/openrouter/sdk-kimi-k3.1-pro-reasoning.json';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { connectTo, fakeProvider } from '../../helpers/fake-provider';
import { until } from '../../helpers/until';

const now = Date.UTC(2026, 11, 9);
const fake = fakeProvider();
const deps = accountsDeps({ now: () => now, connect: connectTo(fake) });
let bea: Browser;
const logs: Record<string, unknown>[] = [];
const app = createApp({
  mode: 'accounts',
  accounts: deps,
  site: deps.site,
  folder: '/charts',
  token: '',
  version: 'test',
  assets: { embedded: new Map() },
  store: createMemoryStore(),
  logger: createLogger('debug', {
    write: (line) => {
      logs.push(JSON.parse(line));
    },
  }),
});
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  bea = await signIn(deps, 'bea@example.org');
});
beforeEach(async () => {
  deps.db.run(
    'DELETE FROM setting; DELETE FROM assistant_usage; DELETE FROM provider_key; DELETE FROM model_allow',
  );
  deps.db.run("INSERT INTO setting VALUES ('assistant.enabled', '1')");
  deps.db
    .prepare("INSERT INTO model_allow VALUES ('openrouter', ?, 'Kimi', 2, 4, NULL, 0)")
    .run(kimi.model);
  const key = await deps.assistant.keyring.seal('openrouter', 'organization-key-secret');
  deps.db
    .prepare("INSERT INTO provider_key VALUES ('openrouter', 'Org', ?, ?, ?, NULL)")
    .run(key.nonce, key.ciphertext, now);
  fake.requests.length = 0;
  logs.length = 0;
});
afterAll(async () => {
  await fake.close();
  deps.db.close();
});

/** Posts an admitted turn, through the authenticated interface. */
function post() {
  return app.request(`${deps.site.origin}/_studio/v1/assistant/turn`, {
    method: 'POST',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: bea.cookie,
      'x-openstudio-token': bea.csrf,
      'x-request-id': 'lifecycle',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      provider: 'openrouter',
      request: { model: kimi.model, system: '', messages: [], tools: [], maxTokens: 4096 },
    }),
  });
}

test('client abort after first text closes the provider request without usage or error logs', async () => {
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events
      .filter((e) => e.frame.includes('The title has been set'))
      .map((e) => e.frame),
    hold: true,
  });
  const response = await post();
  expect(response.status).toBe(200);
  if (!response.body) throw new Error('Missing stream');
  const abort = new AbortController();
  const frames = readTurnFrames(response.body, 'openrouter', abort.signal);
  expect(await frames.next()).toEqual({
    done: false,
    value: { type: 'text', delta: 'The title has been set' },
  });
  abort.abort();
  await frames.return(undefined);
  await until('upstream request disconnected', () => fake.requests[0]?.hungUp === true);
  expect(fake.requests.map(({ hungUp }) => ({ hungUp }))).toEqual([{ hungUp: true }]);
  expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([]);
  expect(logs.filter((record) => record.level === 'warn' || record.level === 'error')).toEqual([]);
});

test('heartbeat arrives immediately and again at heartbeatMs while the provider holds', async () => {
  fake.enqueue('/api/v1/chat/completions', { frames: [], hold: true });
  jest.useFakeTimers();
  const held = await post();
  if (!held.body) throw new Error('Missing held stream');
  const heldReader = held.body.getReader();
  try {
    expect(new TextDecoder().decode((await heldReader.read()).value)).toBe(': ping\n\n');
    await until('held provider request', () => fake.requests.length === 1);
    jest.advanceTimersByTime(14999);
    let read = false;
    const next = heldReader.read().then((chunk) => {
      read = true;
      return new TextDecoder().decode(chunk.value);
    });
    await Promise.resolve();
    expect(read).toBe(false);
    jest.advanceTimersByTime(1);
    expect(await next).toBe(': ping\n\n');
  } finally {
    await heldReader.cancel();
    heldReader.releaseLock();
    jest.useRealTimers();
  }
});

test('usage is durable before done reaches the browser', async () => {
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events.map((e) => e.frame),
  });
  const response = await post();
  if (!response.body) throw new Error('Missing stream');
  const frames = readTurnFrames(response.body, 'openrouter', new AbortController().signal);
  const received = [];
  for await (const frame of frames) {
    received.push(frame);
    if (frame.type === 'usage') {
      expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
        {
          userId: bea.member.id,
          day: now,
          provider: 'openrouter',
          model: kimi.model,
          inputTokens: 320,
          outputTokens: 48,
          costMicros: 832,
          turns: 1,
        },
      ]);
      break;
    }
  }
  expect(received).toEqual([
    { type: 'text', delta: 'The title has been set' },
    { type: 'text', delta: ' to “Provider spike.”' },
    { type: 'usage', inputTokens: 320, outputTokens: 48, costUsd: 0.000832 },
  ]);
});

test('unexpected usage write failure sends a fixed error and logs classes and frames only', async () => {
  deps.db.run(
    "CREATE TRIGGER refuse_usage BEFORE INSERT ON assistant_usage BEGIN SELECT RAISE(FAIL, 'private-db-message organization-key-secret'); END",
  );
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events.map((e) => e.frame),
  });
  try {
    const response = await post();
    if (!response.body) throw new Error('Missing stream');
    expect(
      await Array.fromAsync(
        readTurnFrames(response.body, 'openrouter', new AbortController().signal),
      ),
    ).toEqual([
      { type: 'text', delta: 'The title has been set' },
      { type: 'text', delta: ' to “Provider spike.”' },
      { type: 'error', kind: 'network', message: 'The assistant stopped on a server error.' },
    ]);
    const errors = logs
      .filter((record) => record.level === 'error' || record.level === 'warn')
      .map(({ time, ...record }) => record);
    expect(errors).toEqual([
      {
        level: 'error',
        msg: 'unhandled error',
        requestId: 'lifecycle',
        errorClass: 'Error',
        stack: expect.stringMatching(/^\s+at\s/),
      },
    ]);
    expect(JSON.stringify(errors)).not.toContain('private-db-message');
    expect(JSON.stringify(errors)).not.toContain('organization-key-secret');
    expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([]);
  } finally {
    deps.db.run('DROP TRIGGER refuse_usage');
  }
});
