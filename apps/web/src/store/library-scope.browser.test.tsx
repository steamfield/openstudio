/** Theme notices on the demo stay with the library that sent them. */
import { expect, onTestFinished, test } from 'vitest';
import { demoPage } from '../test/demo';
import { onThemeChange, THEMES_CHANNEL } from '../themes/theme-events';
import { enterLibrary, scopedName } from './library-scope';

function postFromOtherTab(name: string, id: string) {
  const channel = new BroadcastChannel(name);
  channel.postMessage({ type: 'themeChanged', id, sender: 'other-tab' });
  channel.close();
}

test('a demo tab on the server library hears only theme changes from its own library', async () => {
  demoPage();
  enterLibrary({ kind: 'server', host: location.host });
  onTestFinished(() => enterLibrary({ kind: 'browser' }));
  const heard: string[] = [];
  onTestFinished(
    onThemeChange((event) => {
      if (event.type === 'themeChanged') heard.push(event.id);
    }),
  );
  // The browser library's tab posts first, so a shared channel would deliver it first.
  postFromOtherTab(THEMES_CHANNEL, 'browser-theme');
  postFromOtherTab(scopedName(THEMES_CHANNEL), 'server-theme');
  await expect.poll(() => heard).toEqual(['server-theme']);
});
