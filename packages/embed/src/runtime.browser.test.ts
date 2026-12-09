/** Reader behavior through an inline embed document and real OpenChart. */
import '@opendata-ai/openchart-vanilla/styles.css';
import type { EmbedDocument } from '@openstudio/core/embed-document';
import { readEmbedDocument } from '@openstudio/core/read-embed-document';
import { revenueSpec } from '@openstudio/core/samples/patterns';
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
  getTheData = false,
) {
  const host = document.createElement('div');
  host.id = 'openstudio-embed';
  host.style.width = '640px';
  const fallback = document.createElement('img');
  fallback.alt = 'The chart fallback';
  fallback.width = 640;
  fallback.height = 397;
  fallback.style.display = 'block';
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
    spec: { ...spec, animation: spec.animation ?? false },
    darkMode,
    width: 640,
    getTheData,
  };
  script.textContent = JSON.stringify(chart);
  document.body.append(host, script);
  const margin = document.body.style.margin;
  onTestFinished(() => {
    host.remove();
    script.remove();
    document.body.style.margin = margin;
  });
  return { host, script, fallback };
}

async function boot() {
  const stop = await startEmbed();
  onTestFinished(stop);
  return stop;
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
  const starting = boot();
  expect(fallback.isConnected).toBe(true);
  expect(host.getBoundingClientRect().height).toBe(397);
  await starting;
  expect(fallback.isConnected).toBe(false);
  const plot = page.getByLabelText('Amazon: line with 6 data points', { exact: true });
  await expect.element(plot).toBeVisible();
  await expect
    .poll(() => messages)
    .toEqual([
      { type: 'openstudio:height', height: 397 },
      { type: 'openstudio:height', height: Math.ceil(host.getBoundingClientRect().height) },
    ]);
  const bounds = plot.element().getBoundingClientRect();
  const area = host.getBoundingClientRect();
  await page
    .elementLocator(host)
    .hover({ position: { x: bounds.right - 1 - area.left, y: bounds.top + 1 - area.top } });
  await expect.element(page.getByRole('tooltip')).toMatchTextContent(/^2024Revenue \(\$bn\)638$/);
  const before = host.getBoundingClientRect().height;
  window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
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

test('draws the complete first table page from the inline document', async () => {
  const { host, fallback } = inline({
    type: 'table',
    columns: [
      { key: 'company', label: 'Company' },
      { key: 'rate', label: 'Rate' },
    ],
    data: [
      { company: 'Alpha', rate: 2 },
      { company: 'Beta', rate: 4 },
      { company: 'Gamma', rate: 6 },
    ],
    pagination: { pageSize: 2 },
  });
  const messages = heights();
  await boot();
  expect(fallback.isConnected).toBe(false);
  expect(
    page
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['CompanyRate', 'Alpha2', 'Beta4']);
  await expect
    .poll(() => messages.at(-1))
    .toEqual({ type: 'openstudio:height', height: Math.ceil(host.getBoundingClientRect().height) });
});

const places: EmbedDocument['spec'] = {
  type: 'map',
  geo: {
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'A', properties: { name: 'Alpha' }, arcs: [[0]] },
            { type: 'Polygon', id: 'B', properties: { name: 'Beta' }, arcs: [[1]] },
          ],
        },
      },
      arcs: [
        [
          [0, 0],
          [0, 10],
          [10, 10],
          [10, 0],
          [0, 0],
        ],
        [
          [20, 0],
          [20, 10],
          [30, 10],
          [30, 0],
          [20, 0],
        ],
      ],
    },
    objectKey: 'places',
  },
  data: [
    { id: 'A', rate: 2 },
    { id: 'B', rate: 4 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative' },
  },
};

test('draws a symbol on each region of an embedded symbol map', async () => {
  // The shape `embedDocument` gives a symbol map placed on regions: rows only on the points.
  const symbols: EmbedDocument['spec'] = {
    ...places,
    data: [],
    encoding: {},
    points: {
      data: [
        { 'Region id': 'A', Visits: 120 },
        { 'Region id': 'B', Visits: 80 },
      ],
      feature: { field: 'Region id', type: 'nominal' },
      size: { field: 'Visits', type: 'quantitative' },
      opacity: 0.85,
    },
  };
  const { fallback } = inline(symbols);
  await boot();
  expect(fallback.isConnected).toBe(false);
  await expect
    .element(page.getByLabelText('Map showing 2 regions with 2 point markers', { exact: true }))
    .toBeInTheDocument();
});

test('labels each symbol with its place name when the points are keyed on a name column', async () => {
  const symbols: EmbedDocument['spec'] = {
    ...places,
    data: [],
    encoding: {},
    points: {
      data: [
        { 'Region id': 'A', City: 'Austin', Visits: 120 },
        { 'Region id': 'B', City: 'Boston', Visits: 80 },
      ],
      feature: { field: 'Region id', type: 'nominal' },
      key: { field: 'City', type: 'nominal' },
      size: { field: 'Visits', type: 'quantitative' },
      opacity: 0.85,
    },
  };
  inline(symbols);
  await boot();
  await expect.element(page.getByLabelText('Austin', { exact: true })).toBeInTheDocument();
  await expect.element(page.getByLabelText('Boston', { exact: true })).toBeInTheDocument();
  expect(page.getByLabelText(/^[01]$/).elements()).toEqual([]);
});

test('draws every map feature with its observation label', async () => {
  const { host, fallback } = inline(places);
  const messages = heights();
  await boot();
  expect(fallback.isConnected).toBe(false);
  expect(
    page
      .getByLabelText(/: (?:[0-9]|No data)/)
      .elements()
      .map((el) => el.getAttribute('aria-label')),
  ).toEqual(['Alpha: 2', 'Beta: 4']);
  expect(host.querySelector('svg')?.getBoundingClientRect().width).toBe(640);
  expect(host.getBoundingClientRect().height).toBeGreaterThan(0);
  await expect
    .poll(() => messages.at(-1))
    .toEqual({ type: 'openstudio:height', height: Math.ceil(host.getBoundingClientRect().height) });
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
  await boot();
  expect([...host.childNodes]).toEqual([fallback]);
  expect(log.mock.calls).toEqual([['OpenStudio embed:', expect.any(Error)]]);
  await expect.poll(() => messages).toEqual([{ type: 'openstudio:height', height: 397 }]);
});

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

test('posts the fallback height again after its image loads even when the document is broken', async () => {
  const { host, script, fallback } = inline();
  script.textContent = '{';
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const messages = heights();
  await boot();
  await expect.poll(() => messages).toEqual([{ type: 'openstudio:height', height: 397 }]);
  const image = URL.createObjectURL(
    new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="640" height="430"></svg>'], {
      type: 'image/svg+xml',
    }),
  );
  onTestFinished(() => URL.revokeObjectURL(image));
  fallback.removeAttribute('width');
  fallback.removeAttribute('height');
  fallback.src = image;
  await expect.poll(() => fallback.naturalHeight).toBe(430);
  await expect.poll(() => messages.at(-1)).toEqual({ type: 'openstudio:height', height: 430 });
  expect([...host.childNodes]).toEqual([fallback]);
  expect(log.mock.calls).toEqual([['OpenStudio embed:', expect.any(Error)]]);
});

test('keeps the fallback and posts its height when a valid map document cannot draw', async () => {
  const { host, script, fallback } = inline({
    ...places,
    geo: {
      features: {
        type: 'Topology',
        objects: {
          countries: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
          },
        },
        arcs: [
          [
            [0, 0],
            [1, 0],
            [0, 1],
            [0, 0],
          ],
        ],
      },
      objectKey: 'missing',
    },
  });
  const parsed = readEmbedDocument(script.textContent ?? '');
  expect(parsed.spec).toEqual(JSON.parse(script.textContent ?? '').spec);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const messages = heights();
  await boot();
  expect([...host.childNodes]).toEqual([fallback]);
  expect(log.mock.calls).toEqual([['OpenStudio embed:', expect.any(Error)]]);
  await expect.poll(() => messages.at(-1)).toEqual({ type: 'openstudio:height', height: 397 });
});

test('a failure after the first draw destroys the mount and deliberately keeps the fallback', async () => {
  await commands.setEmbedColorScheme('light');
  onTestFinished(() => commands.setEmbedColorScheme('light'));
  const { host, fallback } = inline(revenueSpec, 'auto');
  const messages = heights();
  await boot();
  expect(fallback.isConnected).toBe(false);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const media = vi.spyOn(window, 'matchMedia').mockImplementation(() => {
    throw new Error('System preference is unavailable.');
  });
  onTestFinished(() => {
    media.mockRestore();
    log.mockRestore();
  });
  await commands.setEmbedColorScheme('dark');
  await expect.poll(() => [...host.childNodes]).toEqual([fallback]);
  await expect.poll(() => messages.at(-1)).toEqual({ type: 'openstudio:height', height: 397 });
  expect(log.mock.calls).toEqual([
    ['OpenStudio embed:', new Error('System preference is unavailable.')],
  ]);
  media.mockRestore();
  await commands.setEmbedColorScheme('light');
  expect([...host.childNodes]).toEqual([fallback]);
});

function query(search: string) {
  const previous = location.href;
  history.replaceState(null, '', `${location.pathname}${search}${location.hash}`);
  onTestFinished(() => history.replaceState(null, '', previous));
}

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

test.each([
  false,
  true,
])('uses the chart paper and secondary ink in dark mode: %s', async (dark) => {
  await commands.setEmbedColorScheme('light');
  if (dark) query('?dark');
  const { host } = inline(revenueSpec, 'off', true);
  await boot();
  const link = page.getByRole('link', { name: 'Get the data' }).element();
  const css = getComputedStyle(link);
  expect([css.color, css.backgroundColor]).toEqual(
    dark ? ['rgb(208, 214, 224)', 'rgb(9, 9, 11)'] : ['rgb(63, 63, 70)', 'rgb(255, 255, 255)'],
  );
  expect(host.querySelector('svg > rect')?.getAttribute('fill')).toBe(dark ? '#09090b' : '#ffffff');
  expect(css.textDecorationLine).toBe('underline');
  const source = page
    .getByText('Source: Company annual reports (SEC 10-K filings)', { exact: true })
    .element()
    .getBoundingClientRect();
  const bounds = link.getBoundingClientRect();
  expect(Math.abs(source.top - bounds.top)).toBeLessThan(2);
  expect(bounds.left).toBeGreaterThan(source.right);
});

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
  const { host } = inline({
    type: 'table',
    columns: [{ key: 'company', label: 'Company' }],
    data: [{ company: 'Alpha' }, { company: 'Beta' }, { company: 'Gamma' }],
    pagination: { pageSize: 2 },
    animation: 'fluid',
  });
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
