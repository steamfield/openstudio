import { useEffect, useState } from 'react';
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { wait } from '..';
import { holdClock, playUntil } from './landing-demo';

function DelayedResult({ after }: { after: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), after);
    return () => clearTimeout(timer);
  }, [after]);
  return <output>{ready ? 'Finished' : 'Waiting'}</output>;
}

it('finishes a long script within its configured held-time budget', async () => {
  holdClock({ script: [wait(65_000)] });
  await render(<DelayedResult after={65_000} />);
  await playUntil(page.getByRole('status').filter({ hasText: 'Finished' }));
  expect(page.getByRole('status').element().textContent).toBe('Finished');
});

it('fails a stuck run with the configured held-time budget in its message', async () => {
  holdClock({ script: [wait(1200)], timing: { settleTimeoutMs: 5000 } });
  await render(<DelayedResult after={6201} />);
  await expect(playUntil(page.getByRole('status').filter({ hasText: 'Finished' }))).rejects.toThrow(
    /within 6200 ms of held time/,
  );
  expect(page.getByRole('status').element().textContent).toBe('Waiting');
});
