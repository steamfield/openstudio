import '../../styles/global.css';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import type { DemoStatus } from '../player/controller';
import { DemoControl } from './DemoControl';

function Once() {
  const [status, setStatus] = useState<DemoStatus>('playing');
  return (
    <>
      <DemoControl
        player={{ status, play: () => setStatus('playing'), pause: () => setStatus('paused') }}
      />
      <button type="button" onClick={() => setStatus('done')}>
        Finish run
      </button>
    </>
  );
}

it('plays and pauses without a replay callback and removes the finished control', async () => {
  const screen = await render(<Once />);
  await screen.getByRole('button', { name: 'Pause demo' }).click();
  await expect.element(screen.getByRole('button', { name: 'Play demo' })).toBeVisible();
  await screen.getByRole('button', { name: 'Play demo' }).click();
  await expect.element(screen.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await screen.getByRole('button', { name: 'Finish run' }).click();
  expect(
    screen
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['Finish run']);
});
