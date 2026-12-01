import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import {
  announceThemeChange,
  onThemeChange,
  THEMES_CHANNEL,
  type ThemeEvent,
} from './theme-events';

afterEach(() => vi.unstubAllGlobals());
it('delivers locally once, broadcasts on its own channel and ignores its own echo', async () => {
  const received: ThemeEvent[] = [];
  onTestFinished(onThemeChange((event) => received.push(event)));
  const remote = new BroadcastChannel(THEMES_CHANNEL);
  onTestFinished(() => remote.close());
  const messages: unknown[] = [];
  remote.addEventListener('message', ({ data }) => {
    messages.push(data);
    remote.postMessage(data);
  });
  announceThemeChange({ type: 'themeChanged', id: 'herald' });
  announceThemeChange({ type: 'defaultChanged' });
  await expect
    .poll(() => messages, { timeout: 5000 })
    .toEqual([
      { type: 'themeChanged', id: 'herald', sender: expect.any(String) },
      { type: 'defaultChanged', sender: expect.any(String) },
    ]);
  // A foreign barrier arrives after both echoes on the same sending channel.
  remote.postMessage({ type: 'themeChanged', id: 'barrier' });
  await expect
    .poll(() => received, { timeout: 5000 })
    .toEqual([
      { type: 'themeChanged', id: 'herald' },
      { type: 'defaultChanged' },
      { type: 'themeChanged', id: 'barrier' },
    ]);
});
it('ignores malformed and library messages, and stops after unsubscribe', async () => {
  const received: ThemeEvent[] = [];
  const stop = onThemeChange((event) => received.push(event));
  onTestFinished(stop);
  const remote = new BroadcastChannel(THEMES_CHANNEL);
  const library = new BroadcastChannel('openstudio.library');
  onTestFinished(() => {
    remote.close();
    library.close();
  });
  for (const data of [
    null,
    1,
    {},
    { type: 'themeChanged', id: 4 },
    { type: 'themeChanged' },
    { type: 'other' },
  ])
    remote.postMessage(data);
  library.postMessage({ type: 'themeChanged', id: 'wrong-channel' });
  remote.postMessage({ type: 'defaultChanged' });
  await expect.poll(() => received, { timeout: 5000 }).toEqual([{ type: 'defaultChanged' }]);
  stop();
  const probe: ThemeEvent[] = [];
  onTestFinished(onThemeChange((event) => probe.push(event)));
  remote.postMessage({ type: 'themeChanged', id: 'after' });
  await expect
    .poll(() => probe, { timeout: 5000 })
    .toEqual([{ type: 'themeChanged', id: 'after' }]);
  expect(received).toEqual([{ type: 'defaultChanged' }]);
});
it('delivers without BroadcastChannel and isolates listener failures', () => {
  vi.stubGlobal('BroadcastChannel', undefined);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => error.mockRestore());
  onTestFinished(
    onThemeChange(() => {
      throw new Error('bad listener');
    }),
  );
  const received: ThemeEvent[] = [];
  onTestFinished(onThemeChange((event) => received.push(event)));
  expect(() => announceThemeChange({ type: 'defaultChanged' })).not.toThrow();
  expect(received).toEqual([{ type: 'defaultChanged' }]);
  expect(error.mock.calls).toEqual([
    ['Could not deliver the theme change in this tab.', expect.any(Error)],
  ]);
});
