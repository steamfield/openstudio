/** The host-facing mount contract through real OpenChart renderers. */
import '@opendata-ai/openchart-core/styles.css';
import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { type MountOptions, mountVisualization } from './index';

const bars: ChartSpec = {
  width: 320,
  height: 240,
  mark: 'bar',
  animation: false,
  data: [
    { name: 'A', value: 10 },
    { name: 'B', value: 20 },
  ],
  encoding: { x: { field: 'value', type: 'quantitative' }, y: { field: 'name', type: 'nominal' } },
  chrome: { title: 'Before' },
};
const map = referencePatterns.find((pattern) => pattern.id === 'map')?.spec;
if (!map || !('type' in map) || map.type !== 'map') throw new Error('Expected the map sample.');
const table: TableSpec = {
  type: 'table',
  data: [
    { name: 'B', value: 20 },
    { name: 'A', value: 10 },
  ],
  columns: [{ key: 'name' }, { key: 'value' }],
  sort: { column: 'name', direction: 'asc' },
};
function mount(spec: SupportedSpec, options: Partial<MountOptions> = {}) {
  const container = document.createElement('div');
  container.style.width = '320px';
  container.style.height = '240px';
  document.body.append(container);
  const mounted = mountVisualization(container, spec, {
    darkMode: 'off',
    interaction: 'read',
    reader: false,
    ...options,
  });
  onTestFinished(() => {
    mounted.destroy();
    container.remove();
  });
  return { container, mounted };
}

test('destroying before lazy loading completes leaves the host empty and sends no draw', async () => {
  const onDrawn = vi.fn();
  const { container, mounted } = mount(bars, { onDrawn });
  expect(container.childNodes.length).toBe(0);
  mounted.destroy();
  // Wait for the same lazy module through another public mount.
  await mount(bars).mounted.whenDrawn();
  expect(container.childNodes.length).toBe(0);
  expect(onDrawn).not.toHaveBeenCalled();
});

test('an update before the first lazy draw renders the complete latest spec', async () => {
  const { container, mounted } = mount(table);
  expect(container.childNodes.length).toBe(0);
  const next: TableSpec = {
    type: 'table',
    chrome: { title: 'Latest table' },
    columns: [{ key: 'city' }, { key: 'total' }],
    data: [
      { city: 'Chicago', total: 30 },
      { city: 'Houston', total: 40 },
    ],
  };
  mounted.update(next);
  await mounted.whenDrawn();
  await expect.element(page.getByText('Latest table', { exact: true })).toBeVisible();
  expect(
    page
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['citytotal', 'Chicago30', 'Houston40']);
});

test('updating a drawn chart retains its first child and shows the complete new data', async () => {
  const { container, mounted } = mount(bars);
  await mounted.whenDrawn();
  const first = container.firstChild;
  expect(first).not.toBeNull();
  mounted.update({ ...bars, chrome: { title: 'After' }, data: [{ name: 'C', value: 30 }] });
  await expect.element(page.getByText('After', { exact: true })).toBeVisible();
  expect(container.firstChild).toBe(first);
  expect(
    page
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['valuename', '30C']);
  expect(bars.chrome?.title).toBe('Before');
});

test('a failed update reports the engine message and a good update recovers with a fresh renderer', async () => {
  const errors: (string | null)[] = [];
  const { container, mounted } = mount(bars, { onError: (message) => errors.push(message) });
  await mounted.whenDrawn();
  const first = container.firstChild;
  mounted.update({
    ...bars,
    labels: { placement: 'column' },
    data: [
      { name: 'A', value: 10 },
      { name: 'A', value: 20 },
    ],
  });
  expect(errors.at(-1)).toBe(
    'Invalid spec:\n/labels/placement: Spec error: column requires a simple horizontal bar with one value per category in each facet; grouped, stacked and ranged bars are unsupported',
  );
  expect(mounted.layout).toBeNull();
  expect(first?.isConnected).toBe(false);
  mounted.update({ ...bars, chrome: { title: 'Recovered' } });
  await mounted.whenDrawn();
  await expect.element(page.getByText('Recovered', { exact: true })).toBeVisible();
  expect(errors.at(-1)).toBeNull();
  expect(container.firstChild).not.toBe(first);

  const initialErrors: (string | null)[] = [];
  const initiallyBad = mount(
    {
      ...bars,
      labels: { placement: 'column' },
      data: [
        { name: 'A', value: 10 },
        { name: 'A', value: 20 },
      ],
    },
    {
      onError: (message) => initialErrors.push(message),
    },
  ).mounted;
  await expect.poll(() => initialErrors.at(-1)).toBe(errors.find((message) => message !== null));
  initiallyBad.update(bars);
  await initiallyBad.whenDrawn();
  expect(initialErrors.at(-1)).toBeNull();
});

test('SVG export embeds supplied font faces and preserves all chart text', async () => {
  const { mounted } = mount({ ...bars, theme: { fonts: { family: 'MountFont' } } });
  await mounted.whenDrawn();
  // The serializer embeds the caller's bytes verbatim; it does not decode the font.
  const exported = await mounted.export({
    format: 'svg',
    scale: 1,
    fonts: [400, 600].map((weight) => ({
      family: 'MountFont',
      weight,
      data: new Uint8Array([0, 1, 2, 3]),
    })),
  });
  if (typeof exported !== 'string') throw new Error('Expected SVG text.');
  const svg = new DOMParser().parseFromString(exported, 'image/svg+xml');
  expect(svg.querySelector('parsererror')).toBeNull();
  const rules = [...svg.querySelectorAll('style')].flatMap((style) =>
    [...style.textContent.matchAll(/@font-face\s*\{[^}]+\}/g)].map(([rule]) => rule),
  );
  // OpenChart 9.8 emits equal-width faces in reverse supplied order so the first match wins in CSS.
  expect(rules).toEqual([
    "@font-face { font-family: 'MountFont'; font-weight: 600; font-style: normal; src: url('data:font/woff2;base64,AAECAw==') format('woff2'); }",
    "@font-face { font-family: 'MountFont'; font-weight: 400; font-style: normal; src: url('data:font/woff2;base64,AAECAw==') format('woff2'); }",
  ]);
  expect([...svg.querySelectorAll('text')].map((text) => text.textContent)).toEqual([
    '0',
    '10',
    '20',
    'A',
    'B',
    '10',
    '20',
    'Before',
    'OpenChart',
  ]);
});

test('a table refuses jpg export with the format in the error', async () => {
  const { mounted } = mount(table);
  await mounted.whenDrawn();
  await expect(mounted.export({ format: 'jpg', scale: 1 })).rejects.toThrow(
    'Tables do not support jpg export.',
  );
});

test.each([
  ['chart', bars],
  ['table', table],
  ['map', map],
] satisfies [
  string,
  SupportedSpec,
][])('whenDrawn waits for fonts and a %s draw, including an updated draw', async (_kind, spec) => {
  const draws: { width: number; height: number }[] = [];
  const { container, mounted } = mount(spec, {
    onDrawn: (drawn) => draws.push({ width: drawn.width, height: drawn.height }),
  });
  await mounted.whenDrawn();
  expect(document.fonts.status).toBe('loaded');
  expect(draws.at(-1)).toEqual(mounted.size());
  expect(mounted.size().width).toBeGreaterThan(0);
  expect(mounted.size().height).toBeGreaterThan(0);
  const before = draws.length;
  await mounted.whenDrawn();
  expect(draws.length).toBeGreaterThan(before);
  container.style.width = '480px';
  container.style.height = '360px';
  mounted.update({ ...spec, width: 480, height: 360, chrome: { title: 'A later draw' } });
  const afterUpdate = draws.length;
  await mounted.whenDrawn();
  expect(draws.length).toBeGreaterThan(afterUpdate);
  expect(draws.at(-1)).toEqual(mounted.size());
  expect(draws.at(-1)?.width).toBe(480);
  await expect.element(page.getByText('A later draw', { exact: true })).toBeVisible();
});

test('PNG export scales the drawn chart dimensions by the requested multiplier', async () => {
  const { mounted } = mount(bars);
  await mounted.whenDrawn();
  const sizes = [];
  for (const scale of [1, 2] as const) {
    const exported = await mounted.export({ format: 'png', scale });
    if (typeof exported === 'string') throw new Error('Expected a PNG blob.');
    const image = await createImageBitmap(exported);
    sizes.push({ width: image.width, height: image.height });
    image.close();
  }
  expect(sizes).toEqual([
    { width: 320, height: 240 },
    { width: 640, height: 480 },
  ]);
});

test('waiting for a drawn table preserves its pinned observation and announcement', async () => {
  const inspections: unknown[] = [];
  const { mounted } = mount(table, { onInspect: (selection) => inspections.push(selection) });
  await mounted.whenDrawn();
  await page.getByText('A', { exact: true }).click();
  expect(inspections.at(-1)).toEqual({
    preview: null,
    pinned: [
      {
        observation: '{"name":"A","value":10}',
        persistent: false,
        datum: { name: 'A', value: 10 },
        state: 'visible',
      },
    ],
    announcement: 'Observation pinned.',
  });
  const before = structuredClone(inspections);
  await mounted.whenDrawn();
  expect(inspections).toEqual(before);
});

test('repeated SVG exports warn only once for each missing font family', async () => {
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const { mounted } = mount({ ...bars, theme: { fonts: { family: 'MissingMountFont' } } });
  await mounted.whenDrawn();
  await mounted.export({ format: 'svg', scale: 1 });
  await mounted.export({ format: 'svg', scale: 1 });
  mounted.update({ ...bars, theme: { fonts: { family: 'OtherMissingFont' } } });
  await mounted.whenDrawn();
  await mounted.export({ format: 'svg', scale: 1 });
  await mounted.export({ format: 'svg', scale: 1 });
  expect(log.mock.calls).toEqual([
    [
      'The export could not embed the MissingMountFont font.',
      { family: 'MissingMountFont', weight: '400', style: 'normal', reason: 'no-source' },
    ],
    [
      'The export could not embed the OtherMissingFont font.',
      { family: 'OtherMissingFont', weight: '400', style: 'normal', reason: 'no-source' },
    ],
  ]);
});

const pairedTheme = { colors: { background: { light: '#ffffff', dark: '#111111' } } };

function background(container: HTMLElement) {
  const svg = container.querySelector('svg');
  const rect = svg?.querySelector(':scope > rect');
  if (!rect) throw new Error('Missing SVG background');
  return rect.getAttribute('fill');
}

test('a chart changes dark mode without replacing its SVG or replaying entrance', async () => {
  const spec = { ...bars, animation: { enter: { trigger: 'mount' as const } } };
  const { container, mounted } = mount({ ...spec, theme: pairedTheme });
  await expect.poll(() => container.querySelector('svg'), { timeout: 5000 }).not.toBeNull();
  const svg = container.querySelector('svg');
  expect(background(container)).toBe('#ffffff');
  await expect.poll(() => svg?.getAnimations({ subtree: true }).length, { timeout: 5000 }).toBe(0);
  mounted.setDarkMode('force');
  await expect.poll(() => background(container)).toBe('#111111');
  expect(container.querySelector('svg')).toBe(svg);
  expect(svg?.getAnimations({ subtree: true })).toEqual([]);
  expect(svg?.classList.contains('oc-animate')).toBe(false);
  mounted.setDarkMode('off');
  await expect.poll(() => background(container)).toBe('#ffffff');
  expect(container.querySelector('svg')).toBe(svg);
});

test('a map changes dark mode without replaying entrance', async () => {
  const { container, mounted } = mount({
    ...map,
    animation: { enter: { trigger: 'mount' } },
    theme: pairedTheme,
  });
  await expect.poll(() => container.querySelector('svg')).not.toBeNull();
  expect(background(container)).toBe('#ffffff');
  await expect
    .poll(
      () => {
        const svg = container.querySelector('svg');
        return (
          svg &&
          !svg.style.getPropertyValue('--oc-play-state') &&
          svg.getAnimations({ subtree: true }).length === 0
        );
      },
      { timeout: 5000 },
    )
    .toBe(true);
  mounted.setDarkMode('force');
  await expect.poll(() => background(container)).toBe('#111111');
  const svg = container.querySelector('svg');
  expect(svg?.classList.contains('oc-animate')).toBe(false);
  expect(svg?.getAnimations({ subtree: true })).toEqual([]);
  mounted.setDarkMode('off');
  await expect.poll(() => background(container)).toBe('#ffffff');
});

test('a table keeps its reader sort when dark mode changes', async () => {
  const { container, mounted } = mount({ ...table, theme: pairedTheme });
  await mounted.whenDrawn();
  const rows = () =>
    page
      .getByRole('row')
      .elements()
      .map((row) => row.textContent);
  const fill = () => {
    const grid = container.querySelector('[role="grid"]');
    return grid ? getComputedStyle(grid).getPropertyValue('--oc-bg').trim() : '';
  };
  expect(rows()).toEqual(['namevalue', 'A10', 'B20']);
  expect(fill()).toBe('#ffffff');
  // The column is already shown sorted ascending, so one press flips it.
  (await page.getByRole('columnheader', { name: /name/ }).element()).focus();
  await userEvent.keyboard('{Enter}');
  await expect.poll(rows).toEqual(['namevalue', 'B20', 'A10']);
  mounted.setDarkMode('force');
  await expect.poll(fill).toBe('#111111');
  expect(rows()).toEqual(['namevalue', 'B20', 'A10']);
});

test('a table keeps dark mode when interaction remounts it', async () => {
  const { container, mounted } = mount({ ...table, theme: pairedTheme });
  await mounted.whenDrawn();
  mounted.setDarkMode('force');
  mounted.setInteraction('select');
  const grid = container.querySelector('[role="grid"]');
  if (!grid) throw new Error('Missing remounted table grid');
  expect(getComputedStyle(grid).getPropertyValue('--oc-bg').trim()).toBe('#111111');
});

test('dark mode survives updates and recovery from a failed update', async () => {
  const errors: (string | null)[] = [];
  const spec = { ...bars, theme: pairedTheme };
  const { container, mounted } = mount(spec, { onError: (message) => errors.push(message) });
  await mounted.whenDrawn();
  expect(background(container)).toBe('#ffffff');
  mounted.setDarkMode('force');
  await expect.poll(() => background(container)).toBe('#111111');
  mounted.update({ ...spec, chrome: { title: 'Updated' } });
  await mounted.whenDrawn();
  expect(background(container)).toBe('#111111');
  mounted.update({
    ...spec,
    labels: { placement: 'column' },
    data: [
      { name: 'A', value: 10 },
      { name: 'A', value: 20 },
    ],
  });
  expect(errors.at(-1)).toBe(
    'Invalid spec:\n/labels/placement: Spec error: column requires a simple horizontal bar with one value per category in each facet; grouped, stacked and ranged bars are unsupported',
  );
  mounted.update({ ...spec, chrome: { title: 'Recovered dark' } });
  await mounted.whenDrawn();
  await expect.element(page.getByText('Recovered dark', { exact: true })).toBeVisible();
  expect(errors.at(-1)).toBeNull();
  expect(background(container)).toBe('#111111');
});

test('changing dark mode after destruction does nothing and never throws', async () => {
  const errors: (string | null)[] = [];
  const { container, mounted } = mount(bars, { onError: (message) => errors.push(message) });
  await mounted.whenDrawn();
  expect(container.querySelector('svg')).not.toBeNull();
  mounted.destroy();
  const before = [...errors];
  expect(() => mounted.setDarkMode('force')).not.toThrow();
  expect(container.querySelector('svg')).toBeNull();
  expect(errors).toEqual(before);
});

test('setting the current dark mode does not redraw', async () => {
  const onDrawn = vi.fn();
  const { mounted } = mount(bars, { darkMode: 'force', onDrawn });
  await mounted.whenDrawn();
  expect(onDrawn).toHaveBeenCalled();
  const before = onDrawn.mock.calls.length;
  mounted.setDarkMode('force');
  await Promise.resolve();
  expect(onDrawn).toHaveBeenCalledTimes(before);
});

test('a dark mode draw failure is reported and the next update mounts in the new mode', async () => {
  const errors: (string | null)[] = [];
  const spec: ChartSpec = {
    width: 320,
    height: 240,
    mark: 'point',
    animation: false,
    data: Array.from({ length: 1001 }, (_, x) => ({ x, y: x % 11 })),
    encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
    theme: pairedTheme,
  };
  const { container, mounted } = mount(spec, { onError: (error) => errors.push(error) });
  await mounted.whenDrawn();
  expect(container.querySelector('svg')?.getAttribute('data-theme')).toBe('light');
  const svg = container.querySelector('svg');
  if (!svg) throw new Error('Missing chart SVG');
  const detached = document.createElement('div');
  detached.append(svg);
  expect(mounted.layout?.markRenderMode).toBe('canvas');
  mounted.setDarkMode('force');
  expect(errors.at(-1)).toBe(
    "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
  );
  expect(mounted.layout).toBeNull();
  mounted.update({ ...spec, chrome: { title: 'Recovered after switch' } });
  await mounted.whenDrawn();
  expect(errors.at(-1)).toBeNull();
  expect(container.querySelector('svg')?.getAttribute('data-theme')).toBe('dark');
  await expect.element(page.getByText('Recovered after switch', { exact: true })).toBeVisible();
});

for (const focus of [undefined, true, false]) {
  test(`chart selection with focus ${focus} draws the part and preserves page scroll`, async () => {
    const selected: unknown[] = [];
    const { container, mounted } = mount(bars, {
      interaction: 'select',
      onSelect: (part) => selected.push(part),
    });
    await mounted.whenDrawn();
    const reader = document.createElement('button');
    reader.textContent = 'Reader control';
    document.body.prepend(reader);
    onTestFinished(() => reader.remove());
    container.style.marginTop = '2000px';
    reader.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const before = { x: scrollX, y: scrollY };
    mounted.select({ type: 'chrome', key: 'title', path: '/chrome/title' }, { focus });
    expect({
      selected,
      outlined: container.querySelector('.oc-selection-overlay') !== null,
      active:
        document.activeElement === (focus === false ? reader : container.querySelector('svg')),
      scroll: { x: scrollX, y: scrollY },
    }).toEqual({
      selected: [{ type: 'chrome', key: 'title', path: '/chrome/title' }],
      outlined: true,
      active: true,
      scroll: before,
    });
  });
}

test('restoring a selected chart part during update leaves focus on the reader control', async () => {
  const selected: unknown[] = [];
  const { container, mounted } = mount(bars, {
    interaction: 'select',
    onSelect: (part) => selected.push(part),
  });
  await mounted.whenDrawn();
  const reader = document.createElement('button');
  reader.textContent = 'Reader control';
  document.body.prepend(reader);
  onTestFinished(() => reader.remove());
  reader.focus({ preventScroll: true });
  mounted.update(
    { ...bars, chrome: { title: 'Updated' } },
    {
      selectedElement: { type: 'chrome', key: 'title', path: '/chrome/title' },
    },
  );
  await mounted.whenDrawn();
  expect({
    title: page.getByText('Updated', { exact: true }).element().textContent,
    selected,
    outlined: container.querySelector('.oc-selection-overlay') !== null,
    active: document.activeElement?.textContent,
  }).toEqual({
    title: 'Updated',
    selected: [{ type: 'chrome', key: 'title', path: '/chrome/title' }],
    outlined: true,
    active: 'Reader control',
  });
});

test('table selection ignores the focus option while selecting and clearing its column', async () => {
  const { mounted } = mount(table, { interaction: 'select' });
  await mounted.whenDrawn();
  const reader = document.createElement('button');
  reader.textContent = 'Reader control';
  document.body.prepend(reader);
  onTestFinished(() => reader.remove());
  reader.focus();
  const columns = () =>
    page
      .getByRole('columnheader')
      .elements()
      .map((column) => ({
        text: column.textContent,
        selected: column.hasAttribute('data-selected'),
      }));
  for (const focus of [true, false]) {
    mounted.select({ type: 'column', key: 'value', index: 1 }, { focus });
    expect({ columns: columns(), active: document.activeElement?.textContent }).toEqual({
      columns: [
        { text: 'name', selected: false },
        { text: 'value', selected: true },
      ],
      active: 'Reader control',
    });
    mounted.select(null, { focus });
    expect({ columns: columns(), active: document.activeElement?.textContent }).toEqual({
      columns: [
        { text: 'name', selected: false },
        { text: 'value', selected: false },
      ],
      active: 'Reader control',
    });
  }
});

test('map selection ignores the focus option and leaves the drawing and focus alone', async () => {
  const { container, mounted } = mount(map, { interaction: 'select' });
  await mounted.whenDrawn();
  const reader = document.createElement('button');
  reader.textContent = 'Reader control';
  document.body.prepend(reader);
  onTestFinished(() => reader.remove());
  reader.focus();
  const drawing = container.innerHTML;
  for (const focus of [true, false]) {
    mounted.select({ type: 'chrome', key: 'title', path: '/chrome/title' }, { focus });
    expect({ drawing: container.innerHTML, active: document.activeElement?.textContent }).toEqual({
      drawing,
      active: 'Reader control',
    });
  }
});

/** `#rrggbb` as the `rgb(r, g, b)` a computed style reports. */
function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * The regions of the map in `container` whose color at the end of the entrance is not their own:
 * every entrance is held on its last frame, which it keeps until OpenChart ends the entrance.
 */
function wrongEndColors(container: HTMLElement) {
  const regions = [
    ...container.querySelectorAll<SVGPathElement>('path.oc-map-feature:not([data-nodata])'),
  ];
  expect(regions.length).toBeGreaterThan(20);
  for (const animation of container.querySelector('svg')?.getAnimations({ subtree: true }) ?? []) {
    animation.pause();
    animation.currentTime = Number(animation.effect?.getComputedTiming().endTime ?? 0);
  }
  return regions
    .map((region) => ({
      drawn: getComputedStyle(region).fill,
      own: rgb(region.getAttribute('fill') ?? ''),
    }))
    .filter(({ drawn, own }) => drawn !== own);
}

/**
 * `wrongEndColors` at the first animation frame an entrance plays on the map's regions before
 * `drawn` settles, else once it settles. OpenChart's entrance runs before the draw settles and
 * leaves no trace after it, so a map that fades to black and back is caught only while it plays.
 */
async function wrongColorsWhileDrawing(container: HTMLElement, drawn: Promise<void>) {
  let settled = false;
  const settle = () => {
    settled = true;
  };
  void drawn.then(settle, settle);
  while (!settled) {
    const svg = container.querySelector('svg');
    if (svg?.querySelector('path.oc-map-feature') && svg.getAnimations({ subtree: true }).length)
      return wrongEndColors(container);
    await new Promise((frame) => requestAnimationFrame(frame));
  }
  return wrongEndColors(container);
}

const ENTRANCE = { enter: { trigger: 'mount' } } as const;
// A named topology object makes OpenChart draw the map in views, as every choropleth here is.
const inViews = { ...map, geo: { ...map.geo, objectKey: 'countries' }, animation: ENTRANCE };

test("a map drawn in views never ends its entrance on a color other than each region's own", async () => {
  const { container, mounted } = mount(inViews);
  expect(await wrongColorsWhileDrawing(container, mounted.whenDrawn())).toEqual([]);
});

test("a map not drawn in views keeps its entrance and ends it on each region's own color", async () => {
  const { container, mounted } = mount({ ...map, animation: ENTRANCE });
  // The entrance runs while the first draw settles, so it is caught playing, not after whenDrawn.
  const playing = () => container.querySelector('svg')?.getAnimations({ subtree: true }) ?? [];
  await expect.poll(() => playing().length).toBeGreaterThan(0);
  expect(container.querySelector('svg')?.classList.contains('oc-animate')).toBe(true);
  expect(wrongEndColors(container)).toEqual([]);
  await mounted.whenDrawn();
});

test("a map updated from one not drawn in views to one drawn in views ends on each region's own color", async () => {
  const { container, mounted } = mount({ ...map, animation: ENTRANCE });
  await mounted.whenDrawn();
  mounted.update(inViews);
  // OpenChart 9.14 plays no entrance on update, so this holds without the views guard too; it
  // fails if an update ever replays the entrance that ends black.
  expect(await wrongColorsWhileDrawing(container, mounted.whenDrawn())).toEqual([]);
});
