/** The static catalog's order, membership and role wiring. */

import { describe, expect, it } from 'vitest';
import { CHART_TYPES, chartTypeDef, GALLERY_GROUPS } from './registry';
import type { GalleryGroup, GalleryTypeId } from './types';

const groups: { name: GalleryGroup; types: GalleryTypeId[] }[] = [
  {
    name: 'Bars',
    types: ['bar', 'stacked-bar', 'grouped-bar', 'split-bars', 'lollipop', 'dot', 'range'],
  },
  { name: 'Columns', types: ['column', 'stacked-column', 'grouped-column'] },
  { name: 'Lines and areas', types: ['line', 'area', 'stacked-area'] },
  { name: 'Parts of a whole', types: ['pie', 'donut', 'election-donut'] },
  { name: 'Distribution', types: ['histogram'] },
  { name: 'Correlation', types: ['point'] },
  { name: 'Tables and maps', types: ['table', 'choropleth', 'symbolMap'] },
];

describe('gallery registry', () => {
  it('lists 21 unique types, each with a tile in the seven ordered groups exactly once', () => {
    const ids = CHART_TYPES.map((def) => def.id);
    expect(ids).toEqual(groups.flatMap((group) => group.types));
    expect(new Set(ids).size).toBe(21);
    expect(GALLERY_GROUPS).toEqual(groups);
  });

  it('has Choropleth map in Tables and maps with no roles, its map Refine sections and a tile', () => {
    const def = chartTypeDef('choropleth');
    expect(def).toMatchObject({
      id: 'choropleth',
      name: 'Choropleth map',
      plural: 'Choropleth maps',
      group: 'Tables and maps',
      roles: [],
      channels: {},
      smallMultiples: false,
      refine: expectedRefine.choropleth,
    });
    expect(GALLERY_GROUPS.find((group) => group.name === 'Tables and maps')?.types).toEqual([
      'table',
      'choropleth',
      'symbolMap',
    ]);
  });

  it('has Symbol map in Tables and maps with no roles, its map Refine sections and a tile', () => {
    expect(chartTypeDef('symbolMap')).toMatchObject({
      id: 'symbolMap',
      name: 'Symbol map',
      plural: 'Symbol maps',
      group: 'Tables and maps',
      roles: [],
      channels: {},
      smallMultiples: false,
      refine: expectedRefine.symbolMap,
    });
  });

  it('has no gallery definition for map or custom charts', () => {
    expect(chartTypeDef('map')).toBeUndefined();
    expect(chartTypeDef('custom')).toBeUndefined();
  });

  it('names each type’s Columns roles in the order the Columns section shows them', () => {
    expect(
      Object.fromEntries(CHART_TYPES.map((def) => [def.id, def.roles.map((role) => role.label)])),
    ).toEqual({
      bar: ['Labels', 'Values'],
      'stacked-bar': ['Labels', 'Values', 'Group by'],
      'grouped-bar': ['Labels', 'Values', 'Group by'],
      'split-bars': ['Labels', 'Values', 'Group by'],
      lollipop: ['Labels', 'Values', 'Group by'],
      dot: ['Labels', 'Values', 'Group by'],
      range: ['Labels', 'Start', 'End'],
      column: ['Labels', 'Values'],
      'stacked-column': ['Labels', 'Values', 'Group by'],
      'grouped-column': ['Labels', 'Values', 'Group by'],
      line: ['Labels', 'Values', 'Group by'],
      area: ['Labels', 'Values', 'Group by'],
      'stacked-area': ['Labels', 'Values', 'Group by'],
      pie: ['Labels', 'Values'],
      donut: ['Labels', 'Values'],
      'election-donut': ['Labels', 'Values'],
      histogram: ['Values'],
      point: ['X', 'Y', 'Size', 'Group by'],
      table: [],
      choropleth: [],
      symbolMap: [],
    });
  });

  it('offers small multiples only on line, column and parts of a whole', () => {
    expect(CHART_TYPES.filter((def) => def.smallMultiples).map((def) => def.id)).toEqual([
      'column',
      'line',
      'pie',
      'donut',
      'election-donut',
    ]);
  });
});

const axes = [
  'axis.setTitle',
  'axis.setShown',
  'axis.setFormat',
  'axis.setZeroBaseline',
  'axis.setRange',
  'axis.setTickCount',
  'axis.setGrid',
  'axis.setAffixes',
  'axis.setTickStep',
];
const valueLabels = ['labels.setDataLabels'];
const endLabels = ['labels.setEndpointLabels', 'labels.setEndpointAffixes'];
const barColors = [
  'colors.setSingleColor',
  'colors.setSeriesColor',
  'colors.setPalette',
  'colors.setHighlight',
  'colors.setHighlightColor',
];
const seriesColors = [
  'colors.setSeriesColor',
  'colors.setPalette',
  'colors.setSingleColor',
  'colors.setHighlight',
];
const sliceColors = ['colors.setSeriesColor', 'colors.setPalette', 'colors.setHighlight'];
const sorting = ['sorting.setOrder'];
const legend = ['legend.setPosition', 'legend.setShown'];
const expectedRefine: Record<GalleryTypeId, { section: string; operations: string[] }[]> = {
  bar: [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: [...barColors, 'colors.setByValue'] },
    {
      section: 'labels',
      operations: [
        ...valueLabels,
        'labels.setFormat',
        'labels.setPlacement',
        'labels.setHighlightedOnly',
      ],
    },
    { section: 'bars', operations: ['bars.setSpacing'] },
    { section: 'sorting', operations: sorting },
  ],
  'stacked-bar': [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: sliceColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat', 'labels.setPlacement'] },
    { section: 'bars', operations: ['mark.setStack', 'bars.setSpacing'] },
    { section: 'sorting', operations: sorting },
    { section: 'legend', operations: legend },
  ],
  'grouped-bar': [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: sliceColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat', 'labels.setPlacement'] },
    { section: 'bars', operations: ['mark.setStack', 'bars.setSpacing'] },
    { section: 'sorting', operations: sorting },
    { section: 'legend', operations: legend },
  ],
  'split-bars': [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: barColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat', 'labels.setPlacement'] },
    { section: 'bars', operations: ['bars.setSpacing'] },
    { section: 'sorting', operations: sorting },
  ],
  lollipop: [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: seriesColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat'] },
    { section: 'sorting', operations: sorting },
    { section: 'legend', operations: legend },
  ],
  dot: [
    { section: 'axes', operations: [...axes, 'axis.swap'] },
    { section: 'colors', operations: seriesColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat'] },
    { section: 'sorting', operations: sorting },
    { section: 'legend', operations: legend },
  ],
  range: [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: ['colors.setSingleColor'] },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat'] },
    { section: 'sorting', operations: sorting },
  ],
  column: [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: [...barColors, 'colors.setByValue'] },
    {
      section: 'labels',
      operations: [
        ...valueLabels,
        'labels.setFormat',
        'labels.setPlacement',
        'labels.setHighlightedOnly',
      ],
    },
    { section: 'bars', operations: ['bars.setSpacing'] },
    { section: 'sorting', operations: sorting },
  ],
  'stacked-column': [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: sliceColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat', 'labels.setPlacement'] },
    { section: 'bars', operations: ['mark.setStack', 'bars.setSpacing'] },
    { section: 'sorting', operations: sorting },
    { section: 'legend', operations: legend },
  ],
  'grouped-column': [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: sliceColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat', 'labels.setPlacement'] },
    { section: 'bars', operations: ['mark.setStack', 'bars.setSpacing'] },
    { section: 'sorting', operations: sorting },
    { section: 'legend', operations: legend },
  ],
  line: [
    { section: 'axes', operations: [...axes, 'axis.setScaleType'] },
    { section: 'colors', operations: seriesColors },
    { section: 'labels', operations: endLabels },
    {
      section: 'lines',
      operations: [
        'lines.setWidth',
        'lines.setSeriesStyle',
        'lines.setInterpolation',
        'lines.setPoints',
      ],
    },
    { section: 'legend', operations: legend },
  ],
  area: [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: seriesColors },
    { section: 'labels', operations: endLabels },
    { section: 'areas', operations: ['mark.setStack'] },
    { section: 'legend', operations: legend },
  ],
  'stacked-area': [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: seriesColors },
    { section: 'labels', operations: endLabels },
    { section: 'areas', operations: ['mark.setStack'] },
    { section: 'legend', operations: legend },
  ],
  pie: [
    { section: 'colors', operations: sliceColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat'] },
    { section: 'legend', operations: legend },
  ],
  donut: [
    { section: 'colors', operations: sliceColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat'] },
    { section: 'legend', operations: legend },
  ],
  'election-donut': [
    { section: 'colors', operations: sliceColors },
    { section: 'labels', operations: [...valueLabels, 'labels.setFormat'] },
    { section: 'legend', operations: legend },
  ],
  histogram: [
    { section: 'axes', operations: axes },
    { section: 'colors', operations: ['colors.setSingleColor'] },
    { section: 'labels', operations: valueLabels },
  ],
  point: [
    { section: 'axes', operations: [...axes, 'axis.swap', 'axis.setScaleType'] },
    { section: 'colors', operations: seriesColors },
    { section: 'labels', operations: valueLabels },
    { section: 'legend', operations: legend },
  ],
  table: [],
  choropleth: [
    { section: 'geography', operations: ['map.setGeography', 'map.setMatchColumns'] },
    { section: 'match', operations: ['map.assignRegion', 'map.ignorePlace'] },
    { section: 'color', operations: ['map.setMeasure', 'map.setPalette', 'map.setColorScale'] },
    { section: 'readers', operations: ['map.setTooltip', 'map.setKeys', 'map.setZoom'] },
  ],
  symbolMap: [
    { section: 'geography', operations: ['map.setGeography', 'map.setMatchColumns'] },
    { section: 'match', operations: ['map.assignRegion', 'map.ignorePlace'] },
    { section: 'symbols', operations: ['map.setSymbols'] },
    { section: 'readers', operations: ['map.setTooltip', 'map.setKeys', 'map.setZoom'] },
  ],
};

for (const group of groups) {
  describe(group.name, () => {
    it.each(group.types)('%s has its group, role channels and scaffold behavior', (id) => {
      const def = chartTypeDef(id);
      expect(def).toBeDefined();
      if (!def) throw new Error(`No catalog definition for ${id}.`);
      expect(def.group).toBe(group.name);
      expect(def.roles.map((role) => role.id).sort()).toEqual(Object.keys(def.channels).sort());
      const stacksValues =
        def.roles.some((role) => role.id === 'groupBy') || group.name === 'Parts of a whole';
      expect(def.roles.map((role) => [role.id, role.stacks])).toEqual(
        def.roles.map((role) => [role.id, role.id === 'values' && stacksValues]),
      );
      expect(def.refine).toEqual(expectedRefine[id]);
      expect(def.fits).toBeTypeOf('function');
      expect(def.build).toBeTypeOf('function');
    });
  });
}
