/**
 * The three kinds of map (a choropleth, a symbol map placed by coordinates and a symbol map on
 * regions) through the host-facing mount contract and real OpenChart: an update changes the
 * drawing in place, dark mode changes colors in place, a mark pinned by a click or from the
 * keyboard is retired by an update, a failed update reports and recovers with a fresh renderer,
 * and every mark draws in a host down to 320 by 240. The specs are the ones core's own
 * operations build on its hand-made sets, as the editor builds them.
 */
import '@opendata-ai/openchart-core/styles.css';
import type { DataRow, ReaderSelection } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { choroplethProject, STATE_ROWS } from '@openstudio/core/test/fixtures/map-geographies';
import {
  CITY_VISITS,
  pastedTable,
  STATE_VISITS,
  symbolMapOf,
} from '@openstudio/core/test/fixtures/symbol-map-tables';
import { expect, onTestFinished, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { regionMarks, symbolMarks, tooltipOf } from '../test/map-marks';
import { type MountOptions, mountVisualization } from './index';

/** One kind of map: how to build its spec from a table, and the column its marks are sized or colored by. */
interface MapKind {
  name: string;
  rows: DataRow[];
  /** The same table with every number changed. */
  changed: DataRow[];
  build: (rows: DataRow[]) => SupportedSpec;
  /** What an update to the changed table must change: the regions' paint or the symbols' sizes. */
  drawsChange: (shown: ReturnType<typeof observed>) => unknown;
  /** A mark whose click pins an observation, found in the drawn map. */
  pinnable: (root: ParentNode) => SVGElement | undefined;
}

const measured = (rows: DataRow[], column: string): DataRow[] =>
  rows.map((row) => ({ ...row, [column]: Number(row[column]) * 3 + 1 }));

const KINDS: MapKind[] = [
  {
    name: 'choropleth',
    rows: STATE_ROWS,
    changed: measured(STATE_ROWS, 'Rate'),
    build: (rows) => choroplethProject({ rows }).spec as SupportedSpec,
    drawsChange: ({ regions }) => regions.map(({ fill }) => fill),
    pinnable: (root) => regionMarks(root, { withData: true })[0],
  },
  {
    name: 'symbol map by coordinates',
    rows: CITY_VISITS,
    changed: measured(CITY_VISITS, 'Visits'),
    build: (rows) => symbolMapOf(pastedTable(rows)).spec as SupportedSpec,
    drawsChange: ({ symbols }) => symbols.map(({ radius }) => radius),
    pinnable: (root) => symbolMarks(root)[0],
  },
  {
    name: 'symbol map on regions',
    rows: STATE_VISITS,
    changed: measured(STATE_VISITS, 'Visits'),
    build: (rows) => symbolMapOf(pastedTable(rows)).spec as SupportedSpec,
    drawsChange: ({ symbols }) => symbols.map(({ radius }) => radius),
    pinnable: (root) => symbolMarks(root)[0],
  },
];

/** The two ways a reader pins a mark: a pointer click on it, or keyboard focus and Enter. */
const PRESSES: { name: string; pin: (mark: SVGElement) => Promise<void> }[] = [
  { name: 'by a click', pin: (mark) => userEvent.click(mark) },
  {
    name: 'from the keyboard',
    pin: async (mark) => {
      mark.focus();
      await userEvent.keyboard('{Enter}');
    },
  },
];

const pairedTheme = { colors: { background: { light: '#ffffff', dark: '#111111' } } };

/**
 * `spec` without motion: no entrance on a fresh draw and no color tween on an update, so a test
 * reads the drawing it asserts at once.
 */
function still(spec: SupportedSpec): SupportedSpec {
  return { ...spec, animation: false } as SupportedSpec;
}

/** `spec` drawn without an entrance, in a fixed-size host that is removed when the test ends. */
function mount(
  spec: SupportedSpec,
  options: Partial<MountOptions> = {},
  { width, height } = { width: 480, height: 320 },
) {
  const container = document.createElement('div');
  container.style.width = `${width}px`;
  container.style.height = `${height}px`;
  document.body.append(container);
  const mounted = mountVisualization(container, still(spec), {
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

/** The paint of a mark, with OpenChart's per-draw pattern number left out of the url. */
function paint(mark: Element, property: 'fill' | 'stroke' = 'fill'): string {
  return getComputedStyle(mark)[property].replace(/oc-pattern-\d+/, 'oc-pattern');
}

/**
 * The element that stands for the renderer: OpenChart rebuilds a map's SVG on every draw but keeps
 * its tooltip element for as long as the same renderer lives, and removes it when it is destroyed.
 */
function renderer(container: HTMLElement): Element {
  const tooltip = tooltipOf(container);
  if (!tooltip) throw new Error('No renderer is mounted.');
  return tooltip;
}

/** What a map shows: each region's name and paint, each symbol's name, size and paint, and the background. */
function observed(container: HTMLElement) {
  const svg = container.querySelector('svg');
  if (!svg) throw new Error('Nothing is drawn.');
  return {
    background: svg.querySelector(':scope > rect')?.getAttribute('fill'),
    regions: regionMarks(svg).map((region) => ({
      name: region.getAttribute('aria-label'),
      fill: paint(region),
    })),
    textFills: [...svg.querySelectorAll('text')].map((text) => getComputedStyle(text).fill),
    symbols: symbolMarks(svg).map((symbol) => ({
      name: symbol.getAttribute('aria-label'),
      radius: symbol.getAttribute('r'),
      fill: paint(symbol),
    })),
  };
}

for (const kind of KINDS) {
  test(`a ${kind.name} updated with changed data keeps its root and draws what a fresh mount draws`, async () => {
    const { container, mounted } = mount(kind.build(kind.rows));
    await mounted.whenDrawn();
    const root = renderer(container);
    const before = observed(container);

    const next = kind.build(kind.changed);
    mounted.update(still(next));
    await mounted.whenDrawn();

    const fresh = mount(next);
    await fresh.mounted.whenDrawn();
    const after = observed(container);
    expect(renderer(container)).toBe(root);
    expect(after).toEqual(observed(fresh.container));
    expect(kind.drawsChange(after)).not.toEqual(kind.drawsChange(before));
  });

  test(`a ${kind.name} changes dark mode in place and back`, async () => {
    const { container, mounted } = mount({
      ...kind.build(kind.rows),
      theme: pairedTheme,
    } as SupportedSpec);
    await mounted.whenDrawn();
    const root = renderer(container);
    const light = observed(container);
    expect(light.background).toBe('#ffffff');

    mounted.setDarkMode('force');
    await expect.poll(() => observed(container).background).toBe('#111111');
    expect(renderer(container)).toBe(root);
    const dark = observed(container);
    expect(dark.regions.map(({ name }) => name)).toEqual(light.regions.map(({ name }) => name));
    expect(dark.symbols.map(({ radius }) => radius)).toEqual(
      light.symbols.map(({ radius }) => radius),
    );
    expect(dark.textFills).not.toEqual(light.textFills);

    mounted.setDarkMode('off');
    await expect.poll(() => observed(container)).toEqual(light);
    expect(renderer(container)).toBe(root);
  });

  for (const press of PRESSES) {
    test(`a ${kind.name} mark pinned ${press.name} is retired by an update that says so`, async () => {
      const inspections: ReaderSelection[] = [];
      const { container, mounted } = mount(kind.build(kind.rows), {
        onInspect: (pin) => inspections.push(pin),
      });
      await mounted.whenDrawn();
      const mark = kind.pinnable(container);
      if (!mark) throw new Error(`The ${kind.name} drew no mark to pin.`);
      const before = inspections.length;
      await press.pin(mark);
      await expect.poll(() => inspections.length).toBe(before + 1);
      expect(inspections.at(-1)).toEqual({
        preview: null,
        pinned: [expect.objectContaining({ persistent: false, state: 'visible' })],
        announcement: 'Observation pinned.',
      });

      mounted.update(kind.build(kind.changed));
      expect(inspections.at(-1)).toEqual({
        preview: null,
        pinned: [],
        announcement:
          'The visualization changed. Select an observation to inspect its current values.',
      });
    });
  }

  test(`a ${kind.name} failed update reports, never throws, and the next good spec mounts fresh`, async () => {
    const good = kind.build(kind.rows);
    const messages: (string | null)[] = [];
    const { container, mounted } = mount(good, { onError: (message) => messages.push(message) });
    await mounted.whenDrawn();
    const root = renderer(container);
    const drawn = observed(container);

    const bad = structuredClone(good) as SupportedSpec & { geo: { objectKey?: string } };
    bad.geo.objectKey = 'missing';
    expect(() => mounted.update(bad)).not.toThrow();
    expect(messages.at(-1)).toEqual(expect.stringContaining('missing'));
    expect(root?.isConnected).toBe(false);

    mounted.update(still(good));
    await mounted.whenDrawn();
    expect(messages.at(-1)).toBeNull();
    expect(renderer(container)).not.toBe(root);
    expect(observed(container)).toEqual(drawn);
  });

  test(`a ${kind.name} fills a phone-sized host with every region and symbol, from 320 by 240 up`, async () => {
    const spec = kind.build(kind.rows);
    const reference = mount(spec);
    await reference.mounted.whenDrawn();
    const names = (shown: ReturnType<typeof observed>) => ({
      regions: shown.regions.map(({ name }) => name),
      symbols: shown.symbols.map(({ name }) => name),
    });
    const expected = names(observed(reference.container));
    for (const size of [
      { width: 320, height: 240 },
      { width: 375, height: 240 },
      { width: 480, height: 300 },
    ]) {
      const messages: (string | null)[] = [];
      const { container, mounted } = mount(
        spec,
        { onError: (message) => messages.push(message) },
        size,
      );
      await mounted.whenDrawn();
      const svg = container.querySelector('svg')?.getBoundingClientRect();
      expect({ size: [svg?.width, svg?.height], errors: messages.filter(Boolean) }).toEqual({
        size: [size.width, size.height],
        errors: [],
      });
      expect(names(observed(container))).toEqual(expected);
    }
  });
}

test('a region pinned by a click holds focus, and an arrow key moves on from it', async () => {
  const { container, mounted } = mount(
    choroplethProject({ rows: STATE_ROWS }).spec as SupportedSpec,
  );
  await mounted.whenDrawn();
  const [mark] = regionMarks(container, { withData: true });
  if (!mark) throw new Error('The choropleth drew no region to pin.');
  const name = mark.getAttribute('aria-label');

  await userEvent.click(mark);
  await expect.poll(() => document.activeElement?.getAttribute('aria-label')).toBe(name);

  await userEvent.keyboard('{ArrowRight}');
  const focused = document.activeElement;
  expect(regionMarks(container)).toContain(focused);
  expect(focused?.getAttribute('aria-label')).not.toBe(name);
});
