/** The host-facing mount contract for mark clicks: reported only to a host that asks. */
import '@opendata-ai/openchart-core/styles.css';
import type { MarkEvent } from '@opendata-ai/openchart-core';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { bars, mount } from './mount.test-support';

test('a chart that asks for mark clicks reports the clicked row after its selection', async () => {
  const events: unknown[] = [];
  const { mounted } = mount(bars, {
    interaction: 'select',
    onSelect: (element) => events.push(['select', element.type]),
    onMarkClick: ({ datum }: MarkEvent) => events.push(['mark', datum]),
  });
  await mounted.whenDrawn();
  await page.getByLabelText('B: 20', { exact: true }).click();
  expect(events).toEqual([
    ['select', 'series'],
    ['mark', { name: 'B', value: 20 }],
  ]);
});

test.each([
  ['listens on its bars when asked', { onMarkClick: () => {} }, true],
  ['listens on no bar when not asked', {}, false],
])('a chart %s', async (_name, options, expected) => {
  // A listener leaves nothing visible in the drawing, so the spy records each registration and
  // calls through to the browser's own method.
  const added = vi.spyOn(EventTarget.prototype, 'addEventListener');
  onTestFinished(() => added.mockRestore());
  const { mounted } = mount(bars, { interaction: 'select', ...options });
  await mounted.whenDrawn();
  const listening = ['A: 10', 'B: 20'].map((label) => {
    const mark = page.getByLabelText(label, { exact: true }).element();
    return added.mock.contexts.some(
      (target, index) => target === mark && added.mock.calls[index]?.[0] === 'click',
    );
  });
  expect(listening).toEqual([expected, expected]);
});
