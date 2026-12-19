/** The host-facing mount contract: lazy loading, in-place updates, recovery from a failed update, exports and maps drawn in views. */
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import '@opendata-ai/openchart-core/styles.css';
import type { TableSpec } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { regionMarks } from '../test/map-marks';
import { bars, map, mount, table } from './mount.test-support';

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
  const regions = regionMarks(container, { withData: true });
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
    if (svg && regionMarks(svg).length && svg.getAnimations({ subtree: true }).length)
      return wrongEndColors(container);
    await new Promise((frame) => requestAnimationFrame(frame));
  }
  return wrongEndColors(container);
}

const ENTRANCE = { enter: { trigger: 'mount' } } as const;

// A named topology object makes OpenChart draw the map in views, as every choropleth here is.
const inViews = { ...map, geo: { ...map.geo, objectKey: 'countries' }, animation: ENTRANCE };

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
  const next: TableSpec = tableSpec(
    [
      { city: 'Chicago', total: 30 },
      { city: 'Houston', total: 40 },
    ],
    { chrome: { title: 'Latest table' }, columns: [{ key: 'city' }, { key: 'total' }] },
  );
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

test('a rejected sequence update clears the old chart until the point is restored', async () => {
  const { spec } = monthlyRates();
  const sequence = { ...springSequence(), start: 'manual' as const };
  const errors: (string | null)[] = [];
  const { mounted } = mount(
    spec,
    { sequence, onError: (message) => errors.push(message) },
    { width: 640, height: 400 },
  );
  await mounted.whenDrawn();
  const note = page.getByText('April low', { exact: true });
  mounted.sequence?.goTo('zoom');
  await expect.element(note).toBeVisible();

  mounted.update({
    ...spec,
    data: spec.data.filter((row) => row.Region !== 'North' || row.Date !== '2024-04-01'),
  });
  const problem =
    'zoom · annotations[1].point · Annotation "low" matches no plotted observation. · Check the transformed fields, series filter, axis limits and missing values.';
  expect(errors.at(-1)).toBe(problem);
  expect(mounted.sequence).toBeNull();
  expect(mounted.layout).toBeNull();
  await expect.element(note).not.toBeInTheDocument();
  await expect(mounted.whenDrawn()).rejects.toThrow(problem);

  mounted.update({ ...spec, chrome: { title: 'Restored rates' } });
  await mounted.whenDrawn();
  expect(errors.at(-1)).toBeNull();
  await expect.element(page.getByText('Restored rates', { exact: true })).toBeVisible();
  mounted.sequence?.goTo('zoom');
  await expect.element(note).toBeVisible();
});

test('initially rejected playback reports the bad step and removes the base-only renderer', async () => {
  const { spec } = monthlyRates();
  const sequence = springSequence();
  sequence.steps[2].spec.annotations = [{ ref: 'missing' }];
  const { mounted } = mount(spec, { sequence });
  await expect(mounted.whenDrawn()).rejects.toThrow(
    'zoom · steps[2].spec.annotations[0].ref · Annotation "missing" is unavailable at this width. · Reference an active chart annotation or a sequence definition.',
  );
  expect(mounted.sequence).toBeNull();
  expect(mounted.layout).toBeNull();
});

test('a layout warning on an accepted sequence update still shows the new chart', async () => {
  const { spec } = monthlyRates();
  const sequence = springSequence();
  sequence.start = 'manual';
  if (!sequence.annotations) throw Error('Missing notes');
  sequence.annotations[1].responsive = 'hide';
  const errors: string[] = [];
  const { mounted } = mount(
    spec,
    {
      sequence,
      onError: (message) => {
        if (message) errors.push(message);
      },
    },
    { width: 320, height: 400 },
  );
  await mounted.whenDrawn();
  mounted.update({ ...spec, chrome: { title: 'Updated rates' } });
  await mounted.whenDrawn();
  mounted.sequence?.goTo('zoom');
  await expect.element(page.getByText('Updated rates', { exact: true })).toBeVisible();
  await expect.element(page.getByText('Spring', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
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
] satisfies [string, SupportedSpec][])(
  'whenDrawn waits for fonts and a %s draw, including an updated draw',
  async (_kind, spec) => {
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
    // Table dimensions belong to the host. Charts and maps may also author a fixed size.
    const size = _kind === 'table' ? {} : { width: 480, height: 360 };
    mounted.update({ ...spec, ...size, chrome: { title: 'A later draw' } });
    const afterUpdate = draws.length;
    await mounted.whenDrawn();
    expect(draws.length).toBeGreaterThan(afterUpdate);
    expect(draws.at(-1)).toEqual(mounted.size());
    expect(draws.at(-1)?.width).toBe(480);
    await expect.element(page.getByText('A later draw', { exact: true })).toBeVisible();
  },
);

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

test.each([
  ['drawn in views', inViews],
  ['not drawn in views', { ...map, animation: ENTRANCE }],
])("a map %s keeps its entrance and ends it on each region's own color", async (_, spec) => {
  const { container, mounted } = mount(spec);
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
  // OpenChart plays no entrance on update; this fails if an update ever replays an entrance that
  // ends on another color.
  expect(await wrongColorsWhileDrawing(container, mounted.whenDrawn())).toEqual([]);
});

test('A filtered table keeps search out of images, recounts after edits and clears on interaction changes', async () => {
  const spec = tableSpec(
    [
      { Stop: 'East', Trips: 20 },
      { Stop: 'West', Trips: 30 },
    ],
    { search: true, totalRow: { label: 'All trips' }, pagination: false },
  );
  const { mounted } = mount(spec, {}, { width: 640, height: 400 });
  await mounted.whenDrawn();
  const search = page.getByRole('searchbox', { name: 'Search table' });
  await search.fill('East');
  await expect.element(page.getByText('1 matching row', { exact: true })).toBeVisible();
  const cells = () =>
    page
      .getByRole('gridcell')
      .elements()
      .map((cell) => cell.textContent);
  await expect.poll(cells).toEqual(['East', '20', 'All trips', '20']);
  const svg = await mounted.export({ format: 'svg', scale: 1 });
  if (typeof svg !== 'string') throw new Error('Expected SVG text');
  const image = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect([...image.querySelectorAll('text')].map((text) => text.textContent)).toEqual([
    'STOP',
    'TRIPS',
    'East',
    '20',
    'West',
    '30',
    'All trips',
    '50',
    'OpenChart',
  ]);
  mounted.update({ ...spec, data: [...spec.data, { Stop: 'Northeast', Trips: 40 }] });
  const count = page.getByText('2 matching rows', { exact: true });
  await expect.element(count).toBeVisible();
  expect(getComputedStyle(count.element()).color).toBe('rgb(63, 63, 70)');
  mounted.setDarkMode('force');
  await expect.poll(() => getComputedStyle(count.element()).color).toBe('rgb(208, 214, 224)');
  await expect.poll(cells).toEqual(['East', '20', 'Northeast', '40', 'All trips', '60']);
  mounted.setInteraction('select');
  await expect.element(search).toHaveValue('');
  await expect.element(count).not.toBeInTheDocument();
  await expect
    .poll(cells)
    .toEqual(['East', '20', 'West', '30', 'Northeast', '40', 'All trips', '90']);
});
