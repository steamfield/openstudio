/** Map mounting and observation pins. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { createGeoMap } from '@opendata-ai/openchart-vanilla';
import { mapOf } from '@openstudio/core/spec-kind';
import type { CreateRenderer } from './renderer';

/**
 * Whether OpenChart draws `map` in views: a named topology object, a fit object, a source plane,
 * detail layers or insets, the same settings its compiler checks.
 */
function drawsInViews({ geo }: GeoMapSpec): boolean {
  return (
    geo.objectKey !== undefined ||
    geo.fitObjectKey !== undefined ||
    geo.sourcePlane !== undefined ||
    !!geo.detailLayers?.length ||
    !!geo.insets?.length
  );
}

/**
 * `map` without its entrance when OpenChart draws it in views. OpenChart 9.14 renders the
 * features of a map in views without their entrance color (`--oc-feature-fill`), so the entrance
 * fades every region to black until it ends; drawing such a map at once shows its real colors.
 */
function withSafeEntrance(map: GeoMapSpec): GeoMapSpec {
  return drawsInViews(map) ? { ...map, animation: false } : map;
}

/** Creates the map renderer and its interaction lifecycle.
 * @throws {Error} When the spec has the wrong kind or OpenChart cannot draw it.
 */
export const createRenderer: CreateRenderer = (container, spec, options) => {
  const map = mapOf(spec);
  if (!map) throw new Error('The visualization requires a map spec.');
  const instance = createGeoMap(container, withSafeEntrance(map), {
    darkMode: options.darkMode,
    onMarkClick: (event) => {
      if (!event.data) return;
      const datum = event.name ? { Region: event.name, ...event.data } : event.data;
      options.onInspect?.({
        preview: null,
        pinned: [
          { observation: JSON.stringify(datum), persistent: false, datum, state: 'visible' },
        ],
        announcement: 'Observation pinned.',
      });
    },
  });
  return {
    drawn: { kind: 'map', instance },
    layout: null,
    update(spec) {
      const next = mapOf(spec);
      if (!next) throw new Error('The visualization requires a map spec.');
      instance.update(withSafeEntrance(next));
    },
    setDarkMode(mode) {
      instance.setTheme({ darkMode: mode });
    },
    destroy() {
      instance.destroy();
    },
  };
};
