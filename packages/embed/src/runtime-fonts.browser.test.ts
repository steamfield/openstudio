/** A running embed remeasures a bundled face registered after boot. */
import '@opendata-ai/openchart-vanilla/styles.css';
import { mountVisualization } from '@openstudio/mount';
import { drawnGeometry, fontSpec, loadLateFace } from '@openstudio/mount/test/fonts';
import { expect, onTestFinished, test } from 'vitest';
import { boot, inline } from './runtime.test-support';

test('embed remeasures a bundled face registered after its first draw', async () => {
  const family = 'Late embed face';
  const spec = fontSpec('bar', family);
  const { host } = inline(spec);
  host.style.width = '320px';
  await boot();
  const fallback = drawnGeometry(host);
  await loadLateFace(family);
  const reference = document.createElement('div');
  reference.style.width = '320px';
  document.body.append(reference);
  const fresh = mountVisualization(reference, spec, {
    darkMode: 'off',
    interaction: 'read',
    reader: false,
  });
  onTestFinished(() => {
    fresh.destroy();
    reference.remove();
  });
  await fresh.whenDrawn();
  const expected = drawnGeometry(reference);
  expect(expected).not.toEqual(fallback);
  await expect.poll(() => drawnGeometry(host)).toEqual(expected);
});
