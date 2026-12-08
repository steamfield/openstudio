/** Checks bounded stream revocations without discarding recent in-flight guard refusals. */
import { expect, test } from 'bun:test';
import { SESSION_CACHE_SECONDS } from '../../src/accounts/auth';
import { createStreamRegistry } from '../../src/accounts/streams';

for (const target of ['session', 'member'] as const) {
  test(`${target} revocation expires after the cache window and keeps recent guards refused`, () => {
    let now = 1_000_000;
    const registry = createStreamRegistry(() => now);
    const closed: string[] = [];
    const session = {
      userId: 'ada',
      sessionId: 'browser',
      startedAt: performance.now(),
      expiresAt: now + 86_400_000,
    };
    if (target === 'session') registry.closeSession(session.sessionId);
    else registry.closeMember(session.userId);
    now += (SESSION_CACHE_SECONDS + 30) * 1000 - 1;
    registry.register(session, () => closed.push('recent'))();
    expect(closed).toEqual(['recent']);
    now += 1;
    const disconnect = registry.register(session, () => closed.push('stale'));
    expect(closed).toEqual(['recent']);
    disconnect();
  });
}
