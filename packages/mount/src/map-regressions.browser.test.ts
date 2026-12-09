/**
 * The three kinds of map (a choropleth, a symbol map placed by coordinates and a symbol map on
 * regions) through the host-facing mount contract and real OpenChart: an update changes the
 * drawing in place, dark mode changes colors in place, a pinned mark is retired by an update, and
 * a failed update reports and recovers with a fresh renderer. The specs are the ones core's own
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
  /** A selector for a mark whose click pins an observation. */
  pinnable: string;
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
    pinnable: 'path.oc-map-feature:not([data-nodata])',
  },
  {
    name: 'symbol map by coordinates',
    rows: CITY_VISITS,
    changed: measured(CITY_VISITS, 'Visits'),
    build: (rows) => symbolMapOf(pastedTable(rows)).spec as SupportedSpec,
    drawsChange: ({ symbols }) => symbols.map(({ radius }) => radius),
    pinnable: 'circle.oc-map-point',
  },
  {
    name: 'symbol map on regions',
    rows: STATE_VISITS,
    changed: measured(STATE_VISITS, 'Visits'),
    build: (rows) => symbolMapOf(pastedTable(rows)).spec as SupportedSpec,
    drawsChange: ({ symbols }) => symbols.map(({ radius }) => radius),
    pinnable: 'circle.oc-map-point',
  },
];

const pairedTheme = { colors: { background: { light: '#ffffff', dark: '#111111' } } };

/** `spec` drawn without an entrance, in a fixed-size host that is removed when the test ends. */
function mount(spec: SupportedSpec, options: Partial<MountOptions> = {}) {
  const container = document.createElement('div');
  container.style.width = '480px';
  container.style.height = '320px';
  document.body.append(container);
  const mounted = mountVisualization(container, { ...spec, animation: false } as SupportedSpec, {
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
  const tooltip = container.querySelector('.oc-tooltip');
  if (!tooltip) throw new Error('No renderer is mounted.');
  return tooltip;
}

/** What a map shows: each region's name and paint, each symbol's name, size and paint, and the background. */
function observed(container: HTMLElement) {
  const svg = container.querySelector('svg');
  if (!svg) throw new Error('Nothing is drawn.');
  return {
    background: svg.querySelector(':scope > rect')?.getAttribute('fill'),
    regions: [...svg.querySelectorAll('path.oc-map-feature')].map((region) => ({
      name: region.getAttribute('aria-label'),
      fill: paint(region),
    })),
    textFills: [...svg.querySelectorAll('text')].map((text) => getComputedStyle(text).fill),
    symbols: [...svg.querySelectorAll('circle.oc-map-point')].map((symbol) => ({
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
    mounted.update(next);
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

  test(`a ${kind.name} update retires a pinned mark and says so`, async () => {
    const inspections: ReaderSelection[] = [];
    const { container, mounted } = mount(kind.build(kind.rows), {
      onInspect: (pin) => inspections.push(pin),
    });
    await mounted.whenDrawn();
    // A real pointer press on a region lands on its group and never reaches the region, so the
    // mark is reached the way the keyboard reader does: focus it and press Enter.
    container.querySelector<SVGElement>(kind.pinnable)?.focus();
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => inspections.at(-1)?.pinned.length).toBe(1);
    expect(inspections.at(-1)?.announcement).toBe('Observation pinned.');

    mounted.update(kind.build(kind.changed));
    expect(inspections.at(-1)).toEqual({
      preview: null,
      pinned: [],
      announcement:
        'The visualization changed. Select an observation to inspect its current values.',
    });
  });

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

    mounted.update(good);
    await mounted.whenDrawn();
    expect(messages.at(-1)).toBeNull();
    expect(renderer(container)).not.toBe(root);
    expect(observed(container)).toEqual(drawn);
  });
}
