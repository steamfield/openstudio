/** Executes the delivered inline countdown with bounded timer input. */
import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { PASSWORD } from '../helpers/accounts';
import { expectPage, pages, signInHtml } from './fixtures';

test.each([
  ['0', false, ''],
  ['901', true, 'Try again in 15:00'],
  ['not a number', false, ''],
] as const)(
  'countdown handles Retry-After %s without an unbounded disabled button',
  async (seconds, disabled, text) => {
    const f = await pages();
    for (let i = 0; i < 4; i++) f.deps.backoff.failed('ada@example.org');
    const response = await f.post('/sign-in', { email: 'ada@example.org', password: PASSWORD });
    const html = await response.text();
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map((match) => match[1])
      .join('\n');
    const button = { disabled: false };
    const countdown = { dataset: { retryAfter: seconds }, textContent: '' };
    const timers: (() => void)[] = [];
    runInNewContext(script, {
      location: { hash: '' },
      document: {
        getElementById: (id: string) => (id === 'countdown' ? countdown : null),
        querySelector: () => button,
      },
      setInterval: (callback: () => void) => {
        timers.push(callback);
        return 1;
      },
      clearInterval: () => {},
    });
    expect({ button, countdown }).toEqual({
      button: { disabled },
      countdown: { dataset: { retryAfter: seconds }, textContent: text },
    });
    for (let tick = 0; tick < 900; tick++) timers[0]?.();
    expect({ button, countdown }).toEqual({
      button: { disabled: false },
      countdown: { dataset: { retryAfter: seconds }, textContent: '' },
    });
  },
);

test('a clock moving backwards caps the page Retry-After at 900 seconds', async () => {
  const f = await pages();
  for (let i = 0; i < 4; i++) f.deps.backoff.failed('ada@example.org');
  f.tick(-1_000_000);
  const response = await f.post('/sign-in', { email: 'ada@example.org', password: PASSWORD });
  expect(response.headers.get('retry-after')).toBe('900');
  await expectPage(
    response,
    429,
    signInHtml({
      values: { email: 'ada@example.org' },
      retryAfterSeconds: 900,
      message:
        'Too many attempts. Wait 900 seconds, then try again. Each wrong password for this email adds to the wait.',
    }),
  );
});
