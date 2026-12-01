/** Map mounting and observation pins. */
import { createGeoMap } from '@opendata-ai/openchart-vanilla';
import { mapOf } from '@openstudio/core/spec-kind';
import type { CreateRenderer } from './renderer';

/** Creates the map renderer and its interaction lifecycle.
 * @throws {Error} When the spec has the wrong kind or OpenChart cannot draw it.
 */
export const createRenderer: CreateRenderer = (container, spec, options) => {
  const map = mapOf(spec);
  if (!map) throw new Error('The visualization requires a map spec.');
  const instance = createGeoMap(container, map, {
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
      instance.update(next);
    },
    setDarkMode(mode) {
      instance.setTheme({ darkMode: mode });
    },
    destroy() {
      instance.destroy();
    },
  };
};
