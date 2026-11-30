/** Reader behavior through an inline embed document and real OpenChart. */
import '@opendata-ai/openchart-vanilla/styles.css';
import type { EmbedDocument } from '@openstudio/core/embed-document';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { isSupported } from '@openstudio/core/spec-kind';
import { expect, onTestFinished, test, vi } from 'vitest';
import { commands, page } from 'vitest/browser';
import { type HeightMessage, startEmbed } from './runtime';

declare module 'vitest/browser' {
  interface BrowserCommands {
    setEmbedColorScheme(colorScheme: 'light' | 'dark'): Promise<void>;
  }
}

function inline(
  spec: EmbedDocument['spec'] = revenueSpec,
  darkMode: EmbedDocument['darkMode'] = 'off',
) {
  const host = document.createElement('div');
  host.id = 'openstudio-embed';
  host.style.width = '640px';
  const fallback = document.createElement('img');
  fallback.alt = 'The chart fallback';
  host.append(fallback);
  const script = document.createElement('script');
  script.id = 'openstudio-chart';
  script.type = 'application/json';
  const chart: EmbedDocument = {
    format: 'openstudio-embed',
    version: 1,
    runtime: 'test',
    title: 'Revenue',
    alt: fallback.alt,
    spec: { ...spec, animation: false },
    darkMode,
    width: 640,
    getTheData: false,
  };
  script.textContent = JSON.stringify(chart);
  document.body.append(host, script);
  const margin = document.body.style.margin;
  onTestFinished(() => {
    window.dispatchEvent(new Event('pagehide'));
    host.remove();
    script.remove();
    document.body.style.margin = margin;
  });
  return { host, script, fallback };
}

function heights() {
  const messages: HeightMessage[] = [];
  const receive = (event: MessageEvent) => {
    if (event.data?.type === 'openstudio:height') messages.push(event.data);
  };
  window.parent.addEventListener('message', receive);
  onTestFinished(() => window.parent.removeEventListener('message', receive));
  return messages;
}

test('draws the authored chart, replaces the fallback, resizes and shows only the authored tooltip', async () => {
  const authored = structuredClone(revenueSpec);
  authored.data = revenueSpec.data.filter((row) => row.company === 'Amazon');
  authored.encoding.tooltip = [
    { field: 'year', type: 'temporal' },
    { field: 'revenue', type: 'quantitative', title: 'Revenue ($bn)' },
  ];
  const { host, fallback } = inline(authored);
  const messages = heights();
  const starting = startEmbed();
  expect(fallback.isConnected).toBe(true);
  await starting;
  expect(fallback.isConnected).toBe(false);
  const plot = page.getByLabelText('Amazon: line with 6 data points', { exact: true });
  await expect.element(plot).toBeVisible();
  await expect
    .poll(() => messages.at(-1))
    .toEqual({
      type: 'openstudio:height',
      height: Math.ceil(host.getBoundingClientRect().height),
    });
  const bounds = plot.element().getBoundingClientRect();
  const area = host.getBoundingClientRect();
  await page
    .elementLocator(host)
    .hover({ position: { x: bounds.right - 1 - area.left, y: bounds.top + 1 - area.top } });
  await expect.element(page.getByRole('tooltip')).toMatchTextContent(/^2024Revenue \(\$bn\)638$/);
  const before = host.getBoundingClientRect().height;
  host.style.width = '320px';
  await expect.poll(() => host.querySelector('svg')?.getBoundingClientRect().width).toBe(320);
  await expect.poll(() => host.getBoundingClientRect().height).not.toBe(before);
  await expect
    .poll(() => messages.at(-1))
    .toEqual({
      type: 'openstudio:height',
      height: Math.ceil(host.getBoundingClientRect().height),
    });
});

test.each(['table', 'map'])('draws a %s from the same inline document interface', async (kind) => {
  const spec = referencePatterns.find((pattern) => pattern.id === kind)?.spec;
  if (!spec || !isSupported(spec)) throw new Error(`Missing ${kind} sample.`);
  const { host, fallback } = inline(spec);
  const messages = heights();
  await startEmbed();
  expect(fallback.isConnected).toBe(false);
  await expect
    .poll(() => messages.at(-1))
    .toEqual({ type: 'openstudio:height', height: Math.ceil(host.getBoundingClientRect().height) });
  if (kind === 'table') {
    expect(
      page
        .getByRole('columnheader')
        .elements()
        .map((cell) => cell.textContent),
    ).toEqual(
      'type' in spec && spec.type === 'table'
        ? spec.columns.map((column) => column.label ?? column.key)
        : [],
    );
  } else {
    expect(host.querySelector('svg')?.getBoundingClientRect().width).toBe(640);
    expect(host.getBoundingClientRect().height).toBeGreaterThan(0);
  }
});

test.each([
  '{',
  '{"format":"other"}',
])('keeps the fallback and logs once for broken inline JSON: %s', async (json) => {
  const { host, script, fallback } = inline();
  script.textContent = json;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const messages = heights();
  await startEmbed();
  expect([...host.childNodes]).toEqual([fallback]);
  expect(log.mock.calls).toEqual([['OpenStudio embed:', expect.any(Error)]]);
  expect(messages).toEqual([]);
});

test('auto dark mode follows changes in the reader system preference', async () => {
  await commands.setEmbedColorScheme('light');
  onTestFinished(() => commands.setEmbedColorScheme('light'));
  const { host } = inline(revenueSpec, 'auto');
  await startEmbed();
  const background = () => host.querySelector('svg rect')?.getAttribute('fill');
  await expect.poll(background).toBe('#ffffff');
  await commands.setEmbedColorScheme('dark');
  await expect.poll(background).not.toBe('#ffffff');
  const dark = background();
  expect(dark).toBeTruthy();
  await commands.setEmbedColorScheme('light');
  await expect.poll(background).toBe('#ffffff');
});
