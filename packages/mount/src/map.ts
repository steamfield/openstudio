/** Map mounting and observation pins. */
import { createGeoMap } from '@opendata-ai/openchart-vanilla';
import { drawnMap } from '@openstudio/core/geography/drawn-map';
import { REGION_KEY_FIELD } from '@openstudio/core/geography/types';
import { mapOf } from '@openstudio/core/spec-kind';
import type { CreateRenderer } from './renderer';

/**
 * A clicked mark's row as pinned evidence: a region's name first unless a column of the row
 * already says it, and without the internal `Region id`, which names nothing a reader knows.
 */
function evidenceOf(name: string | undefined, data: Record<string, unknown>) {
  const { [REGION_KEY_FIELD]: _regionId, ...shown } = data;
  return name && !Object.values(shown).includes(name) ? { Region: name, ...shown } : shown;
}

/** Creates the map renderer and its interaction lifecycle.
 * @throws {Error} When the spec has the wrong kind or OpenChart cannot draw it.
 */
export const createRenderer: CreateRenderer = (container, spec, options) => {
  const map = mapOf(spec);
  if (!map) throw new Error('The visualization requires a map spec.');
  const instance = createGeoMap(container, drawnMap(map), {
    darkMode: options.darkMode,
    onMarkClick: (event) => {
      if (!event.data) return;
      const datum = evidenceOf(event.name, event.data);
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
      instance.update(drawnMap(next));
    },
    setDarkMode(mode) {
      instance.setTheme({ darkMode: mode });
    },
    destroy() {
      instance.destroy();
    },
  };
};
