/**
 * On the demo, a tab on the server's library and a tab on the browser's share one origin. Their
 * library notices travel on separate channels, so neither refreshes or drops the other's charts.
 */
import { expect, onTestFinished, test } from 'vitest';
import { enterLibrary, scopedName } from '../store/library-scope';
import { demoPage } from '../test/demo';
import { LIBRARY_CHANNEL, onLibraryChange } from './library-events';

/** Posts as another tab would, on the channel name that tab's library uses. */
function postFromOtherTab(name: string, id: string) {
  const channel = new BroadcastChannel(name);
  channel.postMessage({ type: 'changed', id, revision: null, sender: 'other-tab' });
  channel.close();
}

test('a demo tab on the server library hears only changes from tabs on the same library', async () => {
  demoPage();
  enterLibrary({ kind: 'server', host: location.host });
  onTestFinished(() => enterLibrary({ kind: 'browser' }));
  const heard: string[] = [];
  onTestFinished(onLibraryChange((id) => heard.push(id)));
  // The browser library's tab posts first, so a shared channel would deliver it first.
  postFromOtherTab(LIBRARY_CHANNEL, 'browser-chart');
  postFromOtherTab(scopedName(LIBRARY_CHANNEL), 'server-chart');
  await expect.poll(() => heard).toEqual(['server-chart']);
});

test('outside the demo a server library keeps the shared channel', async () => {
  enterLibrary({ kind: 'server', host: location.host });
  onTestFinished(() => enterLibrary({ kind: 'browser' }));
  const heard: string[] = [];
  onTestFinished(onLibraryChange((id) => heard.push(id)));
  postFromOtherTab(LIBRARY_CHANNEL, 'shared-chart');
  await expect.poll(() => heard).toEqual(['shared-chart']);
});
