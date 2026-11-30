/** A refused Take over tells the author what to do without the browser's exception text. */

import { expect, test, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { holdChartLock } from '../test/chart-lock';
import { SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';

test('a refused take over shows a fixed sentence and keeps the chart read-only', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);
  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  const takeOver = studio.getByRole('button', { name: 'Take over', exact: true });
  await expect.element(takeOver).toBeVisible();

  const request = (navigator.locks.request as (...args: unknown[]) => Promise<unknown>).bind(
    navigator.locks,
  );
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const locks = vi
    .spyOn(navigator.locks, 'request')
    .mockImplementation(((name: string, options: unknown, callback: unknown) =>
      typeof options === 'object' && options !== null && 'steal' in options
        ? Promise.reject(new DOMException('Lock was stolen by the browser', 'InvalidStateError'))
        : request(name, options, callback)) as never);
  await takeOver.click();

  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('alert'))
    .toHaveTextContent(
      'Could not take over this chart. Close it in the other tab, then try again.',
    );
  await expect.element(notice).not.toHaveTextContent('Lock was stolen');
  await expect.element(takeOver).toBeEnabled();
  locks.mockRestore();
  log.mockRestore();
});
