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
  { name: 'Tables and maps', types: ['table'] },
];

describe('gallery registry', () => {
  it('lists 19 unique types in the seven ordered groups, exactly once each', () => {
    const ids = CHART_TYPES.map((def) => def.id);
    expect(ids).toHaveLength(19);
    expect(new Set(ids).size).toBe(19);
    expect(GALLERY_GROUPS).toEqual(groups);
    expect(ids).toEqual(groups.flatMap((group) => group.types));
    expect(GALLERY_GROUPS.flatMap((group) => group.types)).toEqual(ids);
  });

  it('has no gallery definition for map or custom charts', () => {
    expect(chartTypeDef('map')).toBeUndefined();
    expect(chartTypeDef('custom')).toBeUndefined();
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
      expect(def.refine).toEqual([]);
      expect(def.fits).toBeTypeOf('function');
      expect(def.build).toBeTypeOf('function');
    });
  });
}
