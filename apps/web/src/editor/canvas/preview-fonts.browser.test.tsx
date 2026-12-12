/** Preview uses the shared mount's late bundled-face layout. */
import '@opendata-ai/openchart-core/styles.css';
import { drawnGeometry, fontSpec, loadLateFace } from '@openstudio/mount/test/fonts';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { Preview } from './Preview';

test('Preview remeasures a bundled face registered after its first draw', async () => {
  onTestFinished(cleanup);
  const family = 'Late Preview face';
  const spec = fontSpec('bar', family);
  const view = await render(
    <section aria-label="Late preview" style={{ width: 320 }}>
      <Preview darkMode="off" spec={spec} replay={0} onInspect={() => {}} />
    </section>,
  );
  const root = view.getByRole('region', { name: 'Late preview' });
  await expect.element(root.getByRole('img').first()).toBeVisible();
  const fallback = drawnGeometry(root.element());
  await loadLateFace(family);
  const fresh = await render(
    <section aria-label="Fresh preview" style={{ width: 320 }}>
      <Preview darkMode="off" spec={spec} replay={0} onInspect={() => {}} />
    </section>,
  );
  const reference = fresh.getByRole('region', { name: 'Fresh preview' });
  await expect.element(reference.getByRole('img').first()).toBeVisible();
  const expected = drawnGeometry(reference.element());
  expect(expected).not.toEqual(fallback);
  await expect.poll(() => drawnGeometry(root.element())).toEqual(expected);
});
