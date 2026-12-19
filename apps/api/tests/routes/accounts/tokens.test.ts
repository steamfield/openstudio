/** Covers one-time agent-token secrets, listing, expiry validation and ownership. */

import { afterEach, beforeEach, expect, it } from 'bun:test';
import type { AgentTokenInfo } from '../../../src/accounts/agent-tokens';
import { resolveAgentToken } from '../../../src/accounts/agent-tokens';
import { addMember } from '../../helpers/accounts';
import { type Fixture, fixture, refusal, success } from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.deps.db.close());

it.each([null, 60_000])(
  'creates, lists and revokes a token with expiry offset %j without leaking its secret',
  async (offset) => {
    await success(await f.request('/me/tokens'), 200, []);
    const expiresAt = offset === null ? null : f.deps.clock.now() + offset;
    const response = await f.request('/me/tokens', 'POST', {
      name: ' Claude on laptop ',
      expiresAt,
    });
    const body: { token: string; info: AgentTokenInfo } = await response.clone().json();
    expect(body.token).toMatch(/^os_[A-Za-z0-9_-]{43}$/);
    expect(body.info.id).toMatch(/^[a-f0-9]{32}$/);
    await success(response, 201, {
      token: body.token,
      info: {
        id: body.info.id,
        name: 'Claude on laptop',
        createdAt: f.deps.clock.now(),
        lastUsedAt: null,
        expiresAt,
      },
    });
    await success(await f.request('/me/tokens'), 200, [body.info]);
    expect(resolveAgentToken(f.deps.db, body.token, f.deps.clock.now())).toEqual(f.admin);
    await success(await f.request(`/me/tokens/${body.info.id}`, 'DELETE'), 204, '');
    await success(await f.request('/me/tokens'), 200, []);
    expect(resolveAgentToken(f.deps.db, body.token, f.deps.clock.now())).toBeNull();
  },
);

it('another member cannot list or delete the owner token', async () => {
  const created = await f.request('/me/tokens', 'POST', { name: 'Mine', expiresAt: null });
  const body: { token: string; info: AgentTokenInfo } = await created.json();
  const other = await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' });
  f.actAs(other);
  await success(await f.request('/me/tokens'), 200, []);
  await refusal(await f.request(`/me/tokens/${body.info.id}`, 'DELETE'), 404, {
    code: 'not_found',
    message: 'Resource not found.',
  });
  f.actAs(f.admin);
  await success(await f.request('/me/tokens'), 200, [body.info]);
});

it('an unknown token returns 404', async () => {
  await refusal(await f.request(`/me/tokens/${'0'.repeat(32)}`, 'DELETE'), 404, {
    code: 'not_found',
    message: 'Resource not found.',
  });
});

it.each([-1, 0])('refuses a token expiry %i milliseconds from now', async (offset) => {
  await refusal(
    await f.request('/me/tokens', 'POST', {
      name: 'Token',
      expiresAt: f.deps.clock.now() + offset,
    }),
    400,
    {
      code: 'invalid_input',
      message: 'Choose a time in the future.',
      issues: [{ path: 'expiresAt', message: 'Choose a time in the future.' }],
    },
  );
  await success(await f.request('/me/tokens'), 200, []);
});

it.each(['', 't'.repeat(61)])('refuses invalid token name %j', async (name) => {
  const message = 'Name the token with 1 to 60 characters, such as "Claude on my laptop".';
  await refusal(await f.request('/me/tokens', 'POST', { name, expiresAt: null }), 400, {
    code: 'invalid_input',
    message: message,
    issues: [{ path: 'name', message }],
  });
});
