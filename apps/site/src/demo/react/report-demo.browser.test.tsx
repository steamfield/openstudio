import { expect, it } from 'vitest';
import { initAnalytics } from '../../lib/analytics';
import { fakeSdk } from '../../lib/analytics.test-support';
import { reportDemo } from './report-demo';

it('reports typed demo events with chapters while omitting missing ids and error text', async () => {
  const sdk = fakeSdk();
  await initAnalytics({ key: 'test-key', site: 'openstudio' }, sdk.load);
  sdk.fireLoaded();
  reportDemo(undefined, { kind: 'play' });
  reportDemo('test/report', { kind: 'play' });
  reportDemo('test/report', { kind: 'seek', chapter: 2 });
  reportDemo('test/report', { kind: 'error', message: 'Private input' });
  expect(sdk.calls.filter((call) => call[1] === 'demo_interacted')).toEqual([
    [
      'capture',
      'demo_interacted',
      { demo: 'test/report', page: location.pathname, action: 'play' },
    ],
    [
      'capture',
      'demo_interacted',
      { demo: 'test/report', page: location.pathname, action: 'seek', chapter: 2 },
    ],
    [
      'capture',
      'demo_interacted',
      { demo: 'test/report', page: location.pathname, action: 'error' },
    ],
  ]);
});
