/** Covers policy, model ordering and the credential-free member configuration. */

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import {
  DEFAULTS,
  type Fixture,
  fixture,
  invalid,
  MODELS,
  POLICY,
  putKey,
  refusal,
  success,
} from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(async () => {
  await f.close();
});

test('fresh settings return the complete defaults for admin and member', async () => {
  await success(await f.request('/admin/assistant'), DEFAULTS);
  await success(await f.request('/assistant', 'GET', undefined, f.bea), {
    enabled: false,
    models: [],
    defaultModel: null,
    sendRows: true,
    ownKeys: true,
  });
});

test('policy stores all settings, whole cents and null, and allows enabling without keys or models', async () => {
  const policy = {
    ...POLICY,
    enabled: true,
    sendRows: false,
    ownKeys: false,
    defaultWeeklyLimitUsd: 25.5,
  };
  await success(await f.request('/admin/assistant', 'PUT', policy), { ...DEFAULTS, ...policy });
  expect(
    f.deps.db.query("SELECT value FROM setting WHERE key = 'assistant.defaultWeeklyMicros'").get(),
  ).toEqual({ value: '25500000' });
  await success(await f.request('/admin/assistant'), { ...DEFAULTS, ...policy });
  await success(
    await f.request('/admin/assistant', 'PUT', { ...policy, defaultWeeklyLimitUsd: null }),
    { ...DEFAULTS, ...policy, defaultWeeklyLimitUsd: null },
  );
  expect(
    f.deps.db.query("SELECT value FROM setting WHERE key = 'assistant.defaultWeeklyMicros'").all(),
  ).toEqual([]);
});

test.each([
  [25.555, 'Use at most two decimal places for cents, such as 25.50.'],
  [-1, 'Enter a weekly limit between $0 and $1,000,000.'],
  [1_000_001, 'Enter a weekly limit between $0 and $1,000,000.'],
] as const)(
  'invalid default weekly limit %s leaves every setting untouched',
  async (defaultWeeklyLimitUsd, message) => {
    await invalid(
      await f.request('/admin/assistant', 'PUT', {
        ...POLICY,
        enabled: true,
        defaultWeeklyLimitUsd,
      }),
      'defaultWeeklyLimitUsd',
      message,
    );
    await success(await f.request('/admin/assistant'), DEFAULTS);
  },
);

test('default model must be in the allowed list', async () => {
  await invalid(
    await f.request('/admin/assistant', 'PUT', {
      ...POLICY,
      defaultModel: { provider: 'openrouter', id: 'missing' },
    }),
    'defaultModel',
    'Choose a default model from the allowed models.',
  );
  await success(await f.request('/admin/assistant'), DEFAULTS);
});

test('models preserve order, reject duplicates and clear a removed default', async () => {
  await success(await f.request('/admin/assistant/models', 'PUT', { models: MODELS }), MODELS);
  expect(
    f.deps.db.query('SELECT provider, model, position FROM model_allow ORDER BY position').all(),
  ).toEqual(MODELS.map((m, position) => ({ provider: m.provider, model: m.id, position })));
  const defaultModel = { provider: 'openrouter', id: 'vendor/fit' };
  await success(await f.request('/admin/assistant', 'PUT', { ...POLICY, defaultModel }), {
    ...DEFAULTS,
    models: MODELS,
    defaultModel,
  });
  await invalid(
    await f.request('/admin/assistant/models', 'PUT', { models: [MODELS[0], MODELS[0]] }),
    'models',
    'Each model can be listed once.',
  );
  await success(await f.request('/admin/assistant'), { ...DEFAULTS, models: MODELS, defaultModel });
  const remaining = MODELS.slice(1);
  await success(
    await f.request('/admin/assistant/models', 'PUT', { models: remaining }),
    remaining,
  );
  await success(await f.request('/admin/assistant'), { ...DEFAULTS, models: remaining });
  await success(await f.request('/admin/assistant/models', 'PUT', { models: [] }), []);
});

test('member config filters unkeyed models, hides credentials and keeps only an available default', async () => {
  const key = await putKey(f);
  await success(await f.request('/admin/assistant/models', 'PUT', { models: MODELS }), MODELS);
  const defaultModel = { provider: 'openrouter', id: 'vendor/fit' };
  await success(
    await f.request('/admin/assistant', 'PUT', { ...POLICY, enabled: true, defaultModel }),
    { ...DEFAULTS, enabled: true, models: MODELS, keys: [key], defaultModel },
  );
  const config = {
    enabled: true,
    models: MODELS.slice(0, 1),
    defaultModel,
    sendRows: true,
    ownKeys: true,
  };
  await success(await f.request('/assistant', 'GET', undefined, f.bea), config);
  await success(await f.request('/admin/assistant', 'PUT', { ...POLICY, defaultModel }), {
    ...DEFAULTS,
    models: MODELS,
    keys: [key],
    defaultModel,
  });
  await success(await f.request('/assistant', 'GET', undefined, f.bea), {
    ...config,
    enabled: false,
    models: [],
    defaultModel: null,
  });
  await f.request('/admin/assistant', 'PUT', { ...POLICY, enabled: true, defaultModel });
  await success(await f.request('/admin/assistant/keys/openrouter', 'DELETE'), '', 204);
  await success(await f.request('/assistant', 'GET', undefined, f.bea), {
    ...config,
    models: [],
    defaultModel: null,
  });
  await success(await f.request('/admin/assistant'), {
    ...DEFAULTS,
    enabled: true,
    models: MODELS,
    defaultModel,
  });
});

test('policy database failures roll back all five settings', async () => {
  await success(await f.request('/admin/assistant', 'PUT', POLICY), DEFAULTS);
  f.deps.db.run(
    `CREATE TRIGGER refuse_policy_update BEFORE UPDATE ON setting WHEN NEW.key = 'assistant.ownKeys' BEGIN SELECT RAISE(ABORT, 'disk write refused'); END`,
  );
  const response = await f.request('/admin/assistant', 'PUT', {
    ...POLICY,
    enabled: true,
    sendRows: false,
    ownKeys: false,
    defaultWeeklyLimitUsd: 25,
  });
  await refusal(response, 500, 'internal', 'Internal server error.');
  await success(await f.request('/admin/assistant'), DEFAULTS);
});

test('allowlist database failures roll back list replacement and default clearing together', async () => {
  await success(await f.request('/admin/assistant/models', 'PUT', { models: MODELS }), MODELS);
  const defaultModel = { provider: 'openrouter', id: 'vendor/fit' };
  await success(await f.request('/admin/assistant', 'PUT', { ...POLICY, defaultModel }), {
    ...DEFAULTS,
    models: MODELS,
    defaultModel,
  });
  f.deps.db.run(
    `CREATE TRIGGER refuse_default_clear BEFORE DELETE ON setting WHEN OLD.key = 'assistant.defaultModel' BEGIN SELECT RAISE(ABORT, 'disk write refused'); END`,
  );
  await refusal(
    await f.request('/admin/assistant/models', 'PUT', { models: [] }),
    500,
    'internal',
    'Internal server error.',
  );
  await success(await f.request('/admin/assistant'), { ...DEFAULTS, models: MODELS, defaultModel });
});

wireUpstreams();
