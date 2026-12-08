/** Exercises cancellation, heartbeat timing and usage-event durability through streamed HTTP. */
import { afterAll, beforeAll, beforeEach, expect, jest, test } from 'bun:test';
import { readTurnFrames } from '@openstudio/assistant/proxy-wire';
import anthropic from '@openstudio/assistant/test/recordings/anthropic/tool-call-thinking.json';
import kimi from '@openstudio/assistant/test/recordings/openrouter/sdk-kimi-k3.1-pro-reasoning.json';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import { startServer } from '../../../src/server';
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

test('client abort after first text charges an exact estimate without error logs', async () => {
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
  await until(
    'estimated abort charge',
    () => deps.db.query('SELECT * FROM assistant_usage').all().length > 0,
  );
  expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
    {
      userId: bea.member.id,
      day: now,
      provider: 'openrouter',
      model: kimi.model,
      inputTokens: 23,
      outputTokens: 6,
      costMicros: 70,
      turns: 1,
    },
  ]);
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
    await macrotask();
    expect(read).toBe(false);
    jest.advanceTimersByTime(1);
    expect(await next).toBe(': ping\n\n');
  } finally {
    await heldReader.cancel();
    heldReader.releaseLock();
    await until(
      'heartbeat cancellation charged',
      () => deps.db.query('SELECT * FROM assistant_usage').get() !== null,
    );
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

/** Settles stream writes through a real event-loop turn while application timers are held. */
async function macrotask(): Promise<void> {
  await new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

test('real socket abort after first text charges the estimate and closes upstream', async () => {
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events
      .filter((e) => e.frame.includes('The title has been set'))
      .map((e) => e.frame),
    hold: true,
  });
  const server = await startServer(app, 0);
  const abort = new AbortController();
  try {
    const response = await fetch(`http://127.0.0.1:${server.port}/_studio/v1/assistant/turn`, {
      method: 'POST',
      signal: abort.signal,
      headers: {
        host: deps.site.host,
        origin: deps.site.origin,
        cookie: bea.cookie,
        'x-openstudio-token': bea.csrf,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        provider: 'openrouter',
        request: { model: kimi.model, system: '', messages: [], tools: [], maxTokens: 4096 },
      }),
    });
    expect(response.status).toBe(200);
    if (!response.body) throw new Error('Missing socket stream');
    const frames = readTurnFrames(response.body, 'openrouter', new AbortController().signal);
    expect(await frames.next()).toEqual({
      done: false,
      value: { type: 'text', delta: 'The title has been set' },
    });
    abort.abort();
    await frames.return(undefined).catch((error: unknown) => {
      if (!(error instanceof DOMException) || error.name !== 'AbortError') throw error;
    });
    await until('socket upstream disconnected', () => fake.requests[0]?.hungUp === true);
    await macrotask();
    expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
      {
        userId: bea.member.id,
        day: now,
        provider: 'openrouter',
        model: kimi.model,
        inputTokens: 23,
        outputTokens: 6,
        costMicros: 70,
        turns: 1,
      },
    ]);
    expect(logs.filter((record) => record.level === 'warn' || record.level === 'error')).toEqual(
      [],
    );
  } finally {
    abort.abort();
    await server.close();
  }
});

test('abort during an Anthropic tool-call batch charges arrived real usage', async () => {
  const key = await deps.assistant.keyring.seal('anthropic', 'organization-key-secret');
  deps.db
    .prepare("INSERT INTO provider_key VALUES ('anthropic', 'Org', ?, ?, ?, NULL)")
    .run(key.nonce, key.ciphertext, now);
  deps.db
    .prepare("INSERT INTO model_allow VALUES ('anthropic', ?, 'Claude', 2, 4, NULL, 0)")
    .run(anthropic.model);
  fake.enqueue('/v1/messages', { frames: anthropic.exchanges[0].events.map((e) => e.frame) });
  const response = await app.request(`${deps.site.origin}/_studio/v1/assistant/turn`, {
    method: 'POST',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: bea.cookie,
      'x-openstudio-token': bea.csrf,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      provider: 'anthropic',
      request: { model: anthropic.model, system: '', messages: [], tools: [], maxTokens: 4096 },
    }),
  });
  if (!response.body) throw new Error('Missing Anthropic stream');
  const frames = readTurnFrames(response.body, 'anthropic', new AbortController().signal);
  expect(await frames.next()).toEqual({
    done: false,
    value: {
      type: 'toolCall',
      id: 'toolu_redacted_1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
  });
  await frames.return(undefined);
  await until(
    'real batch usage charge',
    () => deps.db.query('SELECT * FROM assistant_usage').all().length > 0,
  );
  expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
    {
      userId: bea.member.id,
      day: now,
      provider: 'anthropic',
      model: anthropic.model,
      inputTokens: 120,
      outputTokens: 48,
      costMicros: 432,
      turns: 1,
    },
  ]);
});

test('120 seconds without a provider event ends the stream, hangs up and charges an estimate', async () => {
  fake.enqueue('/api/v1/chat/completions', { frames: [], hold: true });
  jest.useFakeTimers();
  const response = await post();
  if (!response.body) throw new Error('Missing stalled stream');
  const frames = readTurnFrames(response.body, 'openrouter', new AbortController().signal);
  const received = Array.fromAsync(frames);
  try {
    await until('held request', () => fake.requests.length === 1);
    jest.advanceTimersByTime(119999);
    await macrotask();
    expect(fake.requests.map(({ hungUp }) => ({ hungUp }))).toEqual([{ hungUp: false }]);
    jest.advanceTimersByTime(1);
    expect(await received).toEqual([
      {
        type: 'error',
        kind: 'overloaded',
        message: 'OpenRouter stopped answering. Try again in a minute.',
      },
    ]);
    await until('stalled provider disconnected', () => fake.requests[0]?.hungUp === true);
    expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
      {
        userId: bea.member.id,
        day: now,
        provider: 'openrouter',
        model: kimi.model,
        inputTokens: 23,
        outputTokens: 0,
        costMicros: 46,
        turns: 1,
      },
    ]);
  } finally {
    await frames.return(undefined);
    jest.useRealTimers();
  }
});

test('provider text resets the stall deadline while heartbeat comments do not', async () => {
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events
      .filter((e) => e.frame.includes('The title has been set'))
      .map((e) => e.frame),
    hold: true,
  });
  jest.useFakeTimers();
  const response = await post();
  if (!response.body) throw new Error('Missing delayed stream');
  const frames = readTurnFrames(response.body, 'openrouter', new AbortController().signal);
  try {
    jest.advanceTimersByTime(90000);
    expect(await frames.next()).toEqual({
      done: false,
      value: { type: 'text', delta: 'The title has been set' },
    });
    let ended = false;
    const remaining = Array.fromAsync(frames).then((events) => {
      ended = true;
      return events;
    });
    jest.advanceTimersByTime(119999);
    await macrotask();
    expect(ended).toBe(false);
    jest.advanceTimersByTime(1);
    expect(await remaining).toEqual([
      {
        type: 'error',
        kind: 'overloaded',
        message: 'OpenRouter stopped answering. Try again in a minute.',
      },
    ]);
    await until('reset deadline hang-up', () => fake.requests[0]?.hungUp === true);
    expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
      {
        userId: bea.member.id,
        day: now,
        provider: 'openrouter',
        model: kimi.model,
        inputTokens: 23,
        outputTokens: 6,
        costMicros: 70,
        turns: 1,
      },
    ]);
  } finally {
    await frames.return(undefined);
    jest.useRealTimers();
  }
});
