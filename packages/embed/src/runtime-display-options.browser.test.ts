/** Reader behavior of the embed runtime display options: dark mode, data link, chrome lines, transparency and static mode. */
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import '@opendata-ai/openchart-vanilla/styles.css';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, onTestFinished, test } from 'vitest';
import { commands, page } from 'vitest/browser';
import { boot, inline, places } from './runtime.test-support';

function query(search: string) {
  const previous = location.href;
  history.replaceState(null, '', `${location.pathname}${search}${location.hash}`);
  onTestFinished(() => history.replaceState(null, '', previous));
}

declare module 'vitest/browser' {
  interface BrowserCommands {
    setEmbedColorScheme(colorScheme: 'light' | 'dark'): Promise<void>;
  }
}

test('auto dark mode follows changes in the reader system preference', async () => {
  await commands.setEmbedColorScheme('light');
  onTestFinished(() => commands.setEmbedColorScheme('light'));
  const { host } = inline(revenueSpec, 'auto');
  await boot();
  const background = () => host.querySelector('svg > rect')?.getAttribute('fill');
  await expect.poll(background).toBe('#ffffff');
  await commands.setEmbedColorScheme('dark');
  await expect.poll(background).not.toBe('#ffffff');
  const dark = background();
  expect(dark).toBeTruthy();
  await commands.setEmbedColorScheme('light');
  await expect.poll(background).toBe('#ffffff');
});

test.each([true, false])('offers the data link only when enabled: %s', async (enabled) => {
  const { fallback } = inline(revenueSpec, 'off', enabled);
  const starting = boot();
  expect(fallback.isConnected).toBe(true);
  expect(page.getByRole('link', { name: 'Get the data' }).elements()).toEqual([]);
  await starting;
  const links = page.getByRole('link', { name: 'Get the data' }).elements();
  expect(links.map((link) => [link.getAttribute('href'), link.getAttribute('download')])).toEqual(
    enabled ? [['data.csv', 'data.csv']] : [],
  );
  await expect.element(page.getByLabelText('Amazon: line with 6 data points')).toBeVisible();
});

test.each([false, true])('plain controls all four chrome lines: %s', async (plain) => {
  if (plain) query('?plain');
  const { host } = inline(revenueSpec, 'off', true);
  await boot();
  const texts = [
    'Amazon pulls away from its peers',
    'Annual revenue, 2019–2024 · $ billions',
    'Source: Company annual reports (SEC 10-K filings)',
    'Rounded example data; fiscal-year reporting periods differ.',
  ];
  expect(texts.map((text) => host.textContent?.includes(text))).toEqual(texts.map(() => !plain));
  await expect.element(page.getByLabelText('Amazon: line with 6 data points')).toBeVisible();
  await expect.element(page.getByRole('link', { name: 'Get the data' })).toBeVisible();
});

test('transparent clears the page and chart background', async () => {
  query('?transparent');
  const { host } = inline(revenueSpec, 'off', true);
  const bodyBackground = document.body.style.background;
  const htmlBackground = document.documentElement.style.background;
  document.body.style.background = '#123456';
  document.documentElement.style.background = '#123456';
  onTestFinished(() => {
    document.body.style.background = bodyBackground;
    document.documentElement.style.background = htmlBackground;
  });
  await boot();
  expect([
    getComputedStyle(document.documentElement).backgroundColor,
    getComputedStyle(document.body).backgroundColor,
    host.querySelector('svg > rect')?.getAttribute('fill'),
    getComputedStyle(page.getByRole('link', { name: 'Get the data' }).element()).backgroundColor,
  ]).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'transparent', 'rgba(0, 0, 0, 0)']);
});

test.each([false, true])(
  'uses the chart paper and secondary ink in dark mode: %s',
  async (dark) => {
    await commands.setEmbedColorScheme('light');
    if (dark) query('?dark');
    const { host } = inline(revenueSpec, 'off', true);
    await boot();
    const link = page.getByRole('link', { name: 'Get the data' }).element();
    const css = getComputedStyle(link);
    expect([css.color, css.backgroundColor]).toEqual(
      dark ? ['rgb(188, 188, 189)', 'rgb(9, 9, 11)'] : ['rgb(71, 71, 72)', 'rgb(255, 255, 255)'],
    );
    expect(host.querySelector('svg > rect')?.getAttribute('fill')).toBe(
      dark ? '#09090b' : '#ffffff',
    );
    expect(css.textDecorationLine).toBe('underline');
    const source = page
      .getByText('Source: Company annual reports (SEC 10-K filings)', { exact: true })
      .element()
      .getBoundingClientRect();
    const bounds = link.getBoundingClientRect();
    expect(Math.abs(source.top - bounds.top)).toBeLessThan(2);
    expect(bounds.left).toBeGreaterThan(source.right);
  },
);

test('static keeps the chart and data link visible without a hover tooltip', async () => {
  query('?static');
  const authored = structuredClone(revenueSpec);
  authored.data = revenueSpec.data.filter((row) => row.company === 'Amazon');
  const { host } = inline(authored, 'off', true);
  await boot();
  const plot = page.getByLabelText('Amazon: line with 6 data points');
  await expect.element(plot).toBeVisible();
  const bounds = plot.element().getBoundingClientRect();
  const area = host.getBoundingClientRect();
  await page
    .elementLocator(host)
    .hover({ position: { x: bounds.right - 1 - area.left, y: bounds.top + 1 - area.top } });
  expect(page.getByRole('tooltip').elements()).toEqual([]);
  expect(host.getAnimations({ subtree: true })).toEqual([]);
  await expect.element(page.getByRole('link', { name: 'Get the data' })).toBeVisible();
});

test('static leaves table pagination usable by mouse', async () => {
  query('?static');
  const { host } = inline(
    tableSpec([{ company: 'Alpha' }, { company: 'Beta' }, { company: 'Gamma' }], {
      columns: [{ key: 'company', label: 'Company' }],
      pagination: { pageSize: 2 },
      animation: 'fluid',
    }),
  );
  await boot();
  expect(host.getAnimations({ subtree: true })).toEqual([]);
  await page.getByRole('button', { name: /next/i }).click();
  expect(
    page
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['Company', 'Gamma']);
});

test('an animated chart without static has entrance animations', async () => {
  const { host } = inline(revenueSpec);
  await boot();
  expect(host.getAnimations({ subtree: true }).length).toBeGreaterThan(0);
});

test('static suppresses a map tooltip that shows when the same feature is hovered without static', async () => {
  const { host } = inline({ ...places, geo: { ...places.geo, projection: 'mercator' } });
  const stop = await boot();
  const feature = page.getByLabelText('Alpha: 2', { exact: true });
  await expect.element(feature).toBeVisible();
  const hover = async () => {
    const bounds = feature.element().getBoundingClientRect();
    const area = host.getBoundingClientRect();
    await page.elementLocator(host).hover({
      position: {
        x: bounds.x + bounds.width / 2 - area.x,
        y: bounds.y + bounds.height / 2 - area.y,
      },
    });
  };
  await hover();
  await expect.element(page.getByRole('tooltip')).toBeVisible();
  const text = page.getByRole('tooltip').element().textContent;
  expect(text).toBe('RegionAlpharate2');
  stop();
  expect(page.getByRole('tooltip').elements()).toEqual([]);
  query('?static');
  await boot();
  await expect.element(feature).toBeVisible();
  await hover();
  expect(page.getByRole('tooltip').elements()).toEqual([]);
  expect(host.getAnimations({ subtree: true })).toEqual([]);
});

test('a table download follows the paper and ink of the reader’s current mode', async () => {
  await commands.setEmbedColorScheme('light');
  onTestFinished(() => commands.setEmbedColorScheme('light'));
  inline(
    tableSpec([{ company: 'Delta' }], {
      theme: { colors: { background: { light: '#ffffff', dark: '#09090b' } } },
    }),
    'auto',
    true,
  );
  await boot();
  const link = page.getByRole('link', { name: 'Get the data' });
  const colors = () => {
    const style = getComputedStyle(link.element());
    return [style.color, style.backgroundColor];
  };
  expect(colors()).toEqual(['rgb(71, 71, 72)', 'rgb(255, 255, 255)']);
  await commands.setEmbedColorScheme('dark');
  await expect.poll(colors).toEqual(['rgb(188, 188, 189)', 'rgb(9, 9, 11)']);
});
